import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type Query,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  OperationType,
  db,
  handleFirestoreError,
} from './firebase';
import { isBootstrappedAdminEmail, resolveEffectiveCloudRole } from '../domain/researcherAccess';
import {
  getOutboxStorageKey,
  isOfflineOrNetworkError,
  isQuotaExceededError,
  isServerTimestampNewer,
  toIsoTimestamp,
} from './offlineWorkspaceCache';
import type {
  CashbookEntry,
  CoffeeBlock,
  CoopAnnouncement,
  CoopDueRecord,
  CoopSettings,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  HotspotTree,
  OfflineOutboxItem,
  PostHarvestLog,
  UserProfile,
  UserRole,
} from '../types/coffee';
import { DEMO_COOP_SETTINGS } from '../data/demoSeedData';
import {
  buildBlockWritePayload,
  normalizeIntegerFields,
  resolveOutboxPayload,
  sanitizeFirestorePayload,
  sanitizeFirestoreValue,
} from './firestoreSanitize';
import {
  compactOutboxQueue,
  extractParentBlockIdFromPath,
  getOutboxDocKey,
} from './offlineOutboxEngine';

export { sanitizeFirestorePayload, sanitizeFirestoreValue };

const SERVER_READ_TIMEOUT_MS = 8000;
const WRITE_TIMEOUT_MS = 10000;
const FLUSH_WRITE_TIMEOUT_MS = 12000;

function withNetworkTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`offline timeout: ${label} melebihi ${Math.round(timeoutMs / 1000)} detik.`));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const LEGACY_OUTBOX_STORAGE_KEY = 'bpk_offline_outbox_v1';

function migrateLegacyOutboxForUid(uid: string): OfflineOutboxItem[] {
  if (!uid || typeof localStorage === 'undefined') return [];
  try {
    const rawLegacy = localStorage.getItem(LEGACY_OUTBOX_STORAGE_KEY);
    if (!rawLegacy) return [];
    const parsed = JSON.parse(rawLegacy);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      localStorage.removeItem(LEGACY_OUTBOX_STORAGE_KEY);
      return [];
    }
    const mine: OfflineOutboxItem[] = [];
    const others: OfflineOutboxItem[] = [];
    for (const item of parsed as OfflineOutboxItem[]) {
      const payloadOwner =
        item?.payload && typeof item.payload === 'object' && typeof item.payload.ownerUid === 'string'
          ? item.payload.ownerUid
          : undefined;
      const belongsToUser =
        item?.ownerUid === uid ||
        payloadOwner === uid ||
        (item?.collectionPath === 'users' && item?.docId === uid);
      if (belongsToUser) {
        mine.push({ ...item, ownerUid: uid });
      } else {
        others.push(item);
      }
    }
    if (others.length === 0) {
      localStorage.removeItem(LEGACY_OUTBOX_STORAGE_KEY);
    } else if (mine.length > 0) {
      localStorage.setItem(LEGACY_OUTBOX_STORAGE_KEY, JSON.stringify(others));
    }
    return mine;
  } catch {
    return [];
  }
}

export function readOfflineOutbox(uid?: string): OfflineOutboxItem[] {
  if (typeof localStorage === 'undefined') return [];
  if (!uid) return [];
  const key = getOutboxStorageKey(uid);
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    const current = Array.isArray(parsed) ? (parsed as OfflineOutboxItem[]) : [];
    const migrated = migrateLegacyOutboxForUid(uid);
    if (migrated.length > 0) {
      const merged = [...current, ...migrated];
      writeOfflineOutbox(merged, uid);
      return merged;
    }
    return current;
  } catch {
    return [];
  }
}

export function writeOfflineOutbox(
  items: OfflineOutboxItem[],
  uid?: string
): { ok: boolean; storageFull?: boolean } {
  if (typeof localStorage === 'undefined' || !uid) return { ok: false };
  const key = getOutboxStorageKey(uid);
  try {
    if (items.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(items));
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, storageFull: isQuotaExceededError(err) };
  }
}

export function enqueueOfflineItem(
  item: Omit<OfflineOutboxItem, 'id' | 'createdAtIso'>,
  uid?: string
): OfflineOutboxItem[] {
  const effectiveUid =
    uid ||
    item.ownerUid ||
    (typeof item.payload?.ownerUid === 'string' ? item.payload.ownerUid : '') ||
    '';
  if (!effectiveUid) {
    throw new Error('Tidak dapat menyimpan antrean offline tanpa identitas akun aktif.');
  }
  const cur = readOfflineOutbox(effectiveUid);
  const appended: OfflineOutboxItem[] = [
    ...cur,
    {
      ...item,
      ownerUid: effectiveUid,
      payload: sanitizeFirestorePayload(item.payload),
      id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAtIso: new Date().toISOString(),
    },
  ];
  const next = compactOutboxQueue(appended);
  const res = writeOfflineOutbox(next, effectiveUid);
  if (!res.ok) {
    throw new Error(
      res.storageFull
        ? 'Penyimpanan lokal perangkat penuh sehingga catatan offline tidak dapat disimpan. Hapus cache browser atau sinkronkan saat online.'
        : 'Gagal menyimpan catatan ke antrean offline perangkat.'
    );
  }
  return next;
}

export function discardOfflineOutboxItem(itemId: string, uid: string): OfflineOutboxItem[] {
  const next = readOfflineOutbox(uid).filter((i) => i.id !== itemId);
  writeOfflineOutbox(next, uid);
  return next;
}

export function clearConflictedOutboxItems(uid: string): OfflineOutboxItem[] {
  const next = readOfflineOutbox(uid).filter((i) => !i.conflictReason);
  writeOfflineOutbox(next, uid);
  return next;
}

export async function flushOfflineOutbox(uid: string): Promise<{
  flushed: number;
  remaining: OfflineOutboxItem[];
  conflicts: OfflineOutboxItem[];
  permissionDenied: boolean;
}> {
  const rawItems = readOfflineOutbox(uid);
  const items = compactOutboxQueue(rawItems);
  if (items.length !== rawItems.length) {
    writeOfflineOutbox(items, uid);
  }
  if (items.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return {
      flushed: 0,
      remaining: items,
      conflicts: items.filter((x) => Boolean(x.conflictReason)),
      permissionDenied: false,
    };
  }
  const remaining: OfflineOutboxItem[] = [];
  const conflicts: OfflineOutboxItem[] = [];
  const failedDocKeys = new Set<string>();
  const failedNewBlockIds = new Set<string>();
  let flushed = 0;
  let permissionDenied = false;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (permissionDenied) {
      remaining.push(item);
      continue;
    }
    if (item.conflictReason) {
      conflicts.push(item);
      remaining.push(item);
      continue;
    }

    const docKey = getOutboxDocKey(item.collectionPath, item.docId);
    const parentBlockId = extractParentBlockIdFromPath(item.collectionPath);
    if (failedDocKeys.has(docKey) || (parentBlockId && failedNewBlockIds.has(parentBlockId))) {
      remaining.push(item);
      continue;
    }

    try {
      const ref = doc(db, item.collectionPath, item.docId);
      const isUserProfileDoc = item.collectionPath === 'users';
      const isDueDoc = item.collectionPath === 'coop_dues';
      const isAnnouncementDoc = item.collectionPath === 'coop_announcements';
      const isCoopSettingsDoc = item.collectionPath === 'coop_settings';
      const needsUpdatedAt =
        item.collectionPath === 'blocks' ||
        item.collectionPath.endsWith('/hotspot_trees') ||
        item.collectionPath.endsWith('/post_harvest_logs') ||
        isUserProfileDoc ||
        isDueDoc ||
        isAnnouncementDoc ||
        isCoopSettingsDoc;

      if (item.action === 'delete') {
        await withNetworkTimeout(deleteDoc(ref), FLUSH_WRITE_TIMEOUT_MS, item.label || 'hapus data');
      } else if (item.action === 'update') {
        // Optimistic conflict detection when the document tracks updatedAt
        if (needsUpdatedAt && item.baseUpdatedAtIso) {
          try {
            const serverSnap = await withNetworkTimeout(
              getDocFromServer(ref),
              SERVER_READ_TIMEOUT_MS,
              `cek versi ${item.label || item.docId}`
            );
            if (serverSnap.exists()) {
              const serverUpdatedAt = serverSnap.data()?.updatedAt;
              if (isServerTimestampNewer(serverUpdatedAt, item.baseUpdatedAtIso)) {
                const flagged: OfflineOutboxItem = {
                  ...item,
                  conflictReason:
                    'Data di cloud telah diubah perangkat lain atau admin saat Anda offline. Perubahan lokal ditahan agar tidak menimpa data terbaru.',
                };
                conflicts.push(flagged);
                remaining.push(flagged);
                failedDocKeys.add(docKey);
                continue;
              }
            }
          } catch (checkErr) {
            if (isOfflineOrNetworkError(checkErr)) {
              failedDocKeys.add(docKey);
              remaining.push(item);
              continue;
            }
          }
        }
        const cleaned = resolveOutboxPayload(item.payload, 'update', deleteField());
        await withNetworkTimeout(
          updateDoc(ref, {
            ...cleaned,
            ...(needsUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
          }),
          FLUSH_WRITE_TIMEOUT_MS,
          item.label || 'perbarui data'
        );
      } else {
        const cleaned = resolveOutboxPayload(item.payload, 'set', deleteField());
        await withNetworkTimeout(
          setDoc(ref, {
            ...cleaned,
            ...(isDueDoc || isCoopSettingsDoc ? {} : { createdAt: serverTimestamp() }),
            ...(needsUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
          }),
          FLUSH_WRITE_TIMEOUT_MS,
          item.label || 'simpan data'
        );
      }
      flushed += 1;
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
      if (msg.includes('permission-denied') || msg.includes('missing or insufficient permissions')) {
        permissionDenied = true;
      }
      failedDocKeys.add(docKey);
      if (item.collectionPath === 'blocks' && item.action === 'set') {
        failedNewBlockIds.add(item.docId);
      }
      remaining.push(item);
    }
  }

  writeOfflineOutbox(remaining, uid);
  return { flushed, remaining, conflicts, permissionDenied };
}

export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const safeConc = Math.max(1, Math.min(concurrency, items.length || 1));
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: safeConc }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx;
      nextIdx += 1;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

async function fetchAllPaginated<T>(
  baseQuery: Query<DocumentData>,
  pageSize: number,
  maxPages: number,
  mapDoc: (d: QueryDocumentSnapshot<DocumentData>) => T
): Promise<{ items: T[]; truncated: boolean }> {
  const items: T[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    const pagedQuery: Query<DocumentData> = lastDoc
      ? query(baseQuery, startAfter(lastDoc), limit(pageSize))
      : query(baseQuery, limit(pageSize));
    const snap = await getDocs(pagedQuery);
    for (const d of snap.docs) {
      items.push(mapDoc(d));
    }
    if (snap.docs.length < pageSize) {
      return { items, truncated: false };
    }
    lastDoc = snap.docs[snap.docs.length - 1];
    if (page === maxPages - 1) {
      truncated = true;
    }
  }

  return { items, truncated };
}

export async function fetchFreshCloudUserProfileFromServer(uid: string): Promise<UserProfile | null> {
  const snap = await withNetworkTimeout(
    getDocFromServer(doc(db, 'users', uid)),
    SERVER_READ_TIMEOUT_MS,
    'verifikasi status akun'
  );
  if (!snap.exists()) return null;
  return snap.data() as UserProfile;
}

export function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function ensureCloudUserProfile(
  firebaseUser: User,
  registrationIdentity?: { fullName?: string; villageName?: string; farmerGroup?: string }
): Promise<UserProfile> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const isBootstrappedAdmin = isBootstrappedAdminEmail(firebaseUser.email, firebaseUser.emailVerified);

  const preferServer = typeof navigator === 'undefined' || navigator.onLine !== false;
  let isInAdminsCollection = false;
  if (firebaseUser.emailVerified) {
    try {
      const adminRef = doc(db, 'admins', firebaseUser.uid);
      const adminSnap = preferServer
        ? await withNetworkTimeout(
            getDocFromServer(adminRef),
            SERVER_READ_TIMEOUT_MS,
            'cek hak admin'
          ).catch(() => getDoc(adminRef))
        : await getDoc(adminRef);
      isInAdminsCollection = adminSnap.exists();
    } catch {
      isInAdminsCollection = false;
    }
  }

  const resolvedRole = resolveEffectiveCloudRole({
    email: firebaseUser.email,
    emailVerified: firebaseUser.emailVerified,
    isInAdminsCollection,
  });
  const isAuthorizedResearcher = resolvedRole === 'researcher_admin';

  try {
    const snap = preferServer
      ? await withNetworkTimeout(
          getDocFromServer(userRef),
          SERVER_READ_TIMEOUT_MS,
          'muat profil pengguna'
        ).catch(() => getDoc(userRef))
      : await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      if (isAuthorizedResearcher && (existing.role !== 'researcher_admin' || existing.approvalStatus !== 'approved')) {
        await updateDoc(userRef, {
          role: 'researcher_admin',
          approvalStatus: 'approved',
          updatedAt: serverTimestamp(),
        });
        return { ...existing, role: 'researcher_admin', approvalStatus: 'approved' };
      }
      if (!isAuthorizedResearcher && existing.role === 'researcher_admin') {
        return { ...existing, role: 'farmer_binaan' };
      }
      return existing;
    }

    const fullName = registrationIdentity?.fullName?.trim() || firebaseUser.displayName || 'Petani Kopi';
    const profile: UserProfile = {
      uid: firebaseUser.uid,
      email: firebaseUser.email || '',
      displayName: firebaseUser.displayName || fullName,
      fullName,
      ...(registrationIdentity?.villageName?.trim()
        ? { villageName: registrationIdentity.villageName.trim() }
        : {}),
      ...(registrationIdentity?.farmerGroup?.trim()
        ? { farmerGroup: registrationIdentity.farmerGroup.trim() }
        : {}),
      role: resolvedRole,
      approvalStatus: isBootstrappedAdmin || isAuthorizedResearcher ? 'approved' : 'pending',
      detailMode: 'sederhana',
    };

    await setDoc(userRef, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  patch: Partial<Pick<UserProfile, 'displayName' | 'fullName' | 'villageName' | 'farmerGroup' | 'detailMode'>>
): Promise<void> {
  const cleanPatch = sanitizeFirestorePayload(patch as Record<string, unknown>);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem(
      {
        ownerUid: uid,
        collectionPath: 'users',
        docId: uid,
        action: 'update',
        payload: cleanPatch,
        label: 'Perbarui profil / preferensi tampilan',
      },
      uid
    );
    return;
  }
  try {
    await withNetworkTimeout(
      updateDoc(doc(db, 'users', uid), {
        ...cleanPatch,
        updatedAt: serverTimestamp(),
      }),
      WRITE_TIMEOUT_MS,
      'perbarui profil'
    );
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem(
        {
          ownerUid: uid,
          collectionPath: 'users',
          docId: uid,
          action: 'update',
          payload: cleanPatch,
          label: 'Perbarui profil / preferensi tampilan',
        },
        uid
      );
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminUpdateMemberStatus(
  targetUid: string,
  approvalStatus: UserProfile['approvalStatus'],
  rejectionReason?: string,
  actorUid?: string,
  baseUpdatedAt?: unknown
): Promise<void> {
  const payload = {
    approvalStatus,
    ...(rejectionReason !== undefined ? { rejectionReason } : {}),
  };
  const baseUpdatedAtIso = toIsoTimestamp(baseUpdatedAt);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem(
      {
        ownerUid: actorUid,
        collectionPath: 'users',
        docId: targetUid,
        action: 'update',
        payload,
        label: `Status anggota (${approvalStatus})`,
        ...(baseUpdatedAtIso ? { baseUpdatedAtIso } : {}),
      },
      actorUid
    );
    return;
  }
  try {
    await withNetworkTimeout(
      updateDoc(doc(db, 'users', targetUid), {
        ...payload,
        updatedAt: serverTimestamp(),
      }),
      WRITE_TIMEOUT_MS,
      'perbarui status anggota'
    );
  } catch (error) {
    if (isOfflineOrNetworkError(error) && actorUid) {
      enqueueOfflineItem(
        {
          ownerUid: actorUid,
          collectionPath: 'users',
          docId: targetUid,
          action: 'update',
          payload,
          label: `Status anggota (${approvalStatus})`,
          ...(baseUpdatedAtIso ? { baseUpdatedAtIso } : {}),
        },
        actorUid
      );
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetMemberRole(
  targetUid: string,
  targetEmail: string,
  nextRole: UserRole
): Promise<void> {
  try {
    const adminRef = doc(db, 'admins', targetUid);
    if (nextRole === 'researcher_admin') {
      const normalizedEmail = targetEmail.trim();
      if (normalizedEmail.length < 5 || normalizedEmail.length > 200) {
        throw new Error('Email anggota tidak valid untuk ditambahkan sebagai peneliti.');
      }
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: targetUid,
          email: normalizedEmail,
          createdAt: serverTimestamp(),
        });
      }
      await updateDoc(doc(db, 'users', targetUid), {
        role: 'researcher_admin',
        approvalStatus: 'approved',
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await deleteDoc(adminRef);
    await updateDoc(doc(db, 'users', targetUid), {
      role: 'farmer_binaan',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function loadCloudCoopBundle(
  uid: string,
  isAdmin: boolean,
  userEmail?: string
): Promise<{
  settings: CoopSettings;
  announcements: CoopAnnouncement[];
  dues: CoopDueRecord[];
  members: UserProfile[];
  blocks: CoffeeBlock[];
  truncatedCollections: string[];
}> {
  const truncatedCollections: string[] = [];

  let settings: CoopSettings = DEMO_COOP_SETTINGS;
  try {
    const settingsSnap = await getDoc(doc(db, 'coop_settings', 'default'));
    if (settingsSnap.exists()) {
      settings = { id: settingsSnap.id, ...(settingsSnap.data() as Omit<CoopSettings, 'id'>) };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'coop_settings/default');
  }

  let announcements: CoopAnnouncement[] = [];
  try {
    const annRes = await fetchAllPaginated<CoopAnnouncement>(
      collection(db, 'coop_announcements'),
      100,
      5,
      (d) => ({ id: d.id, ...(d.data() as Omit<CoopAnnouncement, 'id'>) })
    );
    announcements = annRes.items;
    if (annRes.truncated) truncatedCollections.push('pengumuman koperasi');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coop_announcements');
  }

  let dues: CoopDueRecord[] = [];
  try {
    const duesBase = isAdmin
      ? collection(db, 'coop_dues')
      : query(collection(db, 'coop_dues'), where('memberUid', '==', uid));
    const duesRes = await fetchAllPaginated<CoopDueRecord>(
      duesBase,
      isAdmin ? 300 : 100,
      isAdmin ? 15 : 5,
      (d) => ({ id: d.id, ...(d.data() as Omit<CoopDueRecord, 'id'>) })
    );
    dues = duesRes.items;
    if (duesRes.truncated) truncatedCollections.push('riwayat iuran kas');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coop_dues');
  }

  let members: UserProfile[] = [];
  if (isAdmin) {
    try {
      const memRes = await fetchAllPaginated<UserProfile>(
        collection(db, 'users'),
        200,
        10,
        (d) => d.data() as UserProfile
      );
      members = memRes.items;
      if (memRes.truncated) truncatedCollections.push('daftar anggota');
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }

  let blocks: CoffeeBlock[] = [];
  try {
    const blocksBase = isAdmin
      ? collection(db, 'blocks')
      : query(collection(db, 'blocks'), where('ownerUid', '==', uid));
    const blockRes = await fetchAllPaginated<CoffeeBlock>(
      blocksBase,
      200,
      isAdmin ? 10 : 5,
      (d) => ({ id: d.id, ...(d.data() as Omit<CoffeeBlock, 'id'>) })
    );
    const mergedMap = new Map<string, CoffeeBlock>();
    for (const b of blockRes.items) {
      mergedMap.set(b.id, b);
    }
    if (blockRes.truncated) truncatedCollections.push('daftar blok kebun');

    const normalizedEmail = (userEmail || '').trim().toLowerCase();
    if (!isAdmin && normalizedEmail.length >= 5) {
      try {
        const sharedQuery = query(
          collection(db, 'blocks'),
          where('managerEmails', 'array-contains', normalizedEmail)
        );
        const sharedRes = await fetchAllPaginated<CoffeeBlock>(
          sharedQuery,
          100,
          3,
          (d) => ({ id: d.id, ...(d.data() as Omit<CoffeeBlock, 'id'>) })
        );
        for (const sb of sharedRes.items) {
          if (!mergedMap.has(sb.id)) {
            mergedMap.set(sb.id, sb);
          }
        }
        if (sharedRes.truncated) truncatedCollections.push('blok mandor');
      } catch {
        // Non-fatal: owned blocks remain accessible if shared query index is unavailable
      }
    }

    blocks = Array.from(mergedMap.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'blocks');
  }

  return { settings, announcements, dues, members, blocks, truncatedCollections };
}

async function fetchBlockSubcollection<T>(blockId: string, sub: string): Promise<{ items: T[]; truncated: boolean }> {
  try {
    return await fetchAllPaginated<T>(
      collection(db, `blocks/${blockId}/${sub}`),
      250,
      10,
      (d) => ({ id: d.id, ...d.data() }) as T
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `blocks/${blockId}/${sub}`);
  }
}

export async function loadCloudBlockSummaryDetails(blockId: string): Promise<{
  harvests: HarvestLog[];
  cashbook: CashbookEntry[];
  fieldLogs: FieldLog[];
  truncated: string[];
}> {
  const [harvRes, cashRes, flogRes] = await Promise.all([
    fetchBlockSubcollection<HarvestLog>(blockId, 'harvest_logs'),
    fetchBlockSubcollection<CashbookEntry>(blockId, 'cashbook_entries'),
    fetchBlockSubcollection<FieldLog>(blockId, 'field_logs'),
  ]);
  const truncated: string[] = [];
  if (harvRes.truncated) truncated.push('panen');
  if (cashRes.truncated) truncated.push('buku kas');
  if (flogRes.truncated) truncated.push('field log');
  return {
    harvests: harvRes.items,
    cashbook: cashRes.items,
    fieldLogs: flogRes.items,
    truncated,
  };
}

export async function loadCloudBlockResearchExtras(blockId: string): Promise<{
  fertilizations: FertilizationLog[];
  postHarvestLogs: PostHarvestLog[];
  truncated: string[];
}> {
  const [fertRes, phRes] = await Promise.all([
    fetchBlockSubcollection<FertilizationLog>(blockId, 'fertilization_logs'),
    fetchBlockSubcollection<PostHarvestLog>(blockId, 'post_harvest_logs'),
  ]);
  const truncated: string[] = [];
  if (fertRes.truncated) truncated.push('pemupukan');
  if (phRes.truncated) truncated.push('pasca-panen');
  return {
    fertilizations: fertRes.items,
    postHarvestLogs: phRes.items,
    truncated,
  };
}

export async function loadCloudBlockDetails(
  blockId: string,
  options?: { skipCashbook?: boolean }
): Promise<{
  fertilizations: FertilizationLog[];
  harvests: HarvestLog[];
  cashbook: CashbookEntry[];
  fieldLogs: FieldLog[];
  hotspots: HotspotTree[];
  postHarvestLogs: PostHarvestLog[];
  truncated: string[];
}> {
  const [fertRes, harvRes, cashRes, flogRes, hsRes, phRes] = await Promise.all([
    fetchBlockSubcollection<FertilizationLog>(blockId, 'fertilization_logs'),
    fetchBlockSubcollection<HarvestLog>(blockId, 'harvest_logs'),
    options?.skipCashbook
      ? Promise.resolve({ items: [] as CashbookEntry[], truncated: false })
      : fetchBlockSubcollection<CashbookEntry>(blockId, 'cashbook_entries'),
    fetchBlockSubcollection<FieldLog>(blockId, 'field_logs'),
    fetchBlockSubcollection<HotspotTree>(blockId, 'hotspot_trees'),
    fetchBlockSubcollection<PostHarvestLog>(blockId, 'post_harvest_logs'),
  ]);
  const truncated: string[] = [];
  if (fertRes.truncated) truncated.push('pemupukan');
  if (harvRes.truncated) truncated.push('panen');
  if (cashRes.truncated) truncated.push('buku kas');
  if (flogRes.truncated) truncated.push('field log');
  if (hsRes.truncated) truncated.push('hotspot');
  if (phRes.truncated) truncated.push('pasca-panen');

  return {
    fertilizations: fertRes.items,
    harvests: harvRes.items,
    cashbook: cashRes.items,
    fieldLogs: flogRes.items,
    hotspots: hsRes.items,
    postHarvestLogs: phRes.items,
    truncated,
  };
}

export async function saveCloudBlock(
  block: CoffeeBlock,
  isNew: boolean,
  actorUid?: string
): Promise<void> {
  const { id, createdAt: _c, updatedAt: prevUpdatedAt, ...rest } = block;
  const outboxPayload = buildBlockWritePayload(rest, { isNew, forOutbox: true });
  const queueUid = actorUid || block.ownerUid;
  const baseUpdatedAtIso = !isNew ? toIsoTimestamp(prevUpdatedAt) : undefined;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem(
      {
        ownerUid: queueUid,
        collectionPath: 'blocks',
        docId: id,
        action: isNew ? 'set' : 'update',
        payload: outboxPayload,
        label: `${isNew ? 'Daftar' : 'Perbarui'} blok ${block.blockName}`,
        ...(baseUpdatedAtIso ? { baseUpdatedAtIso } : {}),
      },
      queueUid
    );
    return;
  }

  try {
    const ref = doc(db, 'blocks', id);
    const directPayload = buildBlockWritePayload(rest, {
      isNew,
      forOutbox: false,
      deleteFieldValue: deleteField(),
    });
    if (isNew) {
      await withNetworkTimeout(
        setDoc(ref, {
          ...directPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        WRITE_TIMEOUT_MS,
        `simpan blok ${block.blockName}`
      );
    } else {
      await withNetworkTimeout(
        updateDoc(ref, {
          ...directPayload,
          updatedAt: serverTimestamp(),
        }),
        WRITE_TIMEOUT_MS,
        `perbarui blok ${block.blockName}`
      );
    }
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem(
        {
          ownerUid: queueUid,
          collectionPath: 'blocks',
          docId: id,
          action: isNew ? 'set' : 'update',
          payload: outboxPayload,
          label: `${isNew ? 'Daftar' : 'Perbarui'} blok ${block.blockName}`,
          ...(baseUpdatedAtIso ? { baseUpdatedAtIso } : {}),
        },
        queueUid
      );
      return;
    }
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `blocks/${id}`);
  }
}

export async function saveCloudSubDoc(
  blockId: string,
  subcollection: 'fertilization_logs' | 'harvest_logs' | 'cashbook_entries' | 'field_logs' | 'hotspot_trees' | 'post_harvest_logs',
  docId: string,
  payload: Record<string, unknown>,
  label: string,
  isNew = true,
  actorUid?: string
): Promise<void> {
  const path = `blocks/${blockId}/${subcollection}`;
  const baseUpdatedAtIso = !isNew ? toIsoTimestamp(payload.updatedAt) : undefined;
  const queueUid = actorUid || (typeof payload.ownerUid === 'string' ? payload.ownerUid : '');
  const cleanPayload = normalizeIntegerFields(sanitizeFirestorePayload(payload));
  delete cleanPayload.id;
  delete cleanPayload.createdAt;
  delete cleanPayload.updatedAt;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const outboxPayload = isNew
      ? cleanPayload
      : (({ ownerUid: _o, blockId: _b, rowIndex: _r, treeIndex: _t, ...updatable }) => updatable)(cleanPayload);
    enqueueOfflineItem(
      {
        ownerUid: queueUid,
        collectionPath: path,
        docId,
        action: isNew ? 'set' : 'update',
        payload: outboxPayload,
        label,
        ...(baseUpdatedAtIso ? { baseUpdatedAtIso } : {}),
      },
      queueUid
    );
    return;
  }

  try {
    const ref = doc(db, path, docId);
    if (isNew) {
      await withNetworkTimeout(
        setDoc(ref, {
          ...cleanPayload,
          createdAt: serverTimestamp(),
          ...(subcollection === 'hotspot_trees' || subcollection === 'post_harvest_logs'
            ? { updatedAt: serverTimestamp() }
            : {}),
        }),
        WRITE_TIMEOUT_MS,
        label
      );
    } else {
      const { ownerUid: _o, blockId: _b, rowIndex: _r, treeIndex: _t, ...updatable } = cleanPayload;
      await withNetworkTimeout(
        updateDoc(ref, {
          ...updatable,
          ...(subcollection === 'hotspot_trees' || subcollection === 'post_harvest_logs'
            ? { updatedAt: serverTimestamp() }
            : {}),
        }),
        WRITE_TIMEOUT_MS,
        label
      );
    }
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      const outboxPayload = isNew
        ? cleanPayload
        : (({ ownerUid: _o, blockId: _b, rowIndex: _r, treeIndex: _t, ...updatable }) => updatable)(cleanPayload);
      enqueueOfflineItem(
        {
          ownerUid: queueUid,
          collectionPath: path,
          docId,
          action: isNew ? 'set' : 'update',
          payload: outboxPayload,
          label,
          ...(baseUpdatedAtIso ? { baseUpdatedAtIso } : {}),
        },
        queueUid
      );
      return;
    }
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `${path}/${docId}`);
  }
}

export async function deleteCloudSubDoc(
  blockId: string,
  subcollection: 'fertilization_logs' | 'harvest_logs' | 'cashbook_entries' | 'field_logs' | 'hotspot_trees' | 'post_harvest_logs',
  docId: string,
  label: string,
  actorUid?: string
): Promise<void> {
  const path = `blocks/${blockId}/${subcollection}`;
  if (typeof navigator !== 'undefined' && !navigator.onLine && actorUid) {
    enqueueOfflineItem(
      {
        ownerUid: actorUid,
        collectionPath: path,
        docId,
        action: 'delete',
        payload: {},
        label,
      },
      actorUid
    );
    return;
  }
  try {
    await withNetworkTimeout(deleteDoc(doc(db, path, docId)), WRITE_TIMEOUT_MS, label);
  } catch (error) {
    if (isOfflineOrNetworkError(error) && actorUid) {
      enqueueOfflineItem(
        {
          ownerUid: actorUid,
          collectionPath: path,
          docId,
          action: 'delete',
          payload: {},
          label,
        },
        actorUid
      );
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, `${path}/${docId}`);
  }
}

export async function saveCloudDue(due: CoopDueRecord, adminUid: string): Promise<void> {
  const payload = {
    memberUid: due.memberUid,
    year: Math.round(due.year),
    month: Math.round(due.month),
    status: due.status,
    amountIdr: due.amountIdr,
    ...(due.paidAt ? { paidAt: due.paidAt } : {}),
    ...(due.note ? { note: due.note } : {}),
    updatedBy: adminUid,
  };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem(
      {
        ownerUid: adminUid,
        collectionPath: 'coop_dues',
        docId: due.id,
        action: 'set',
        payload,
        label: `Iuran ${payload.month}/${payload.year}`,
      },
      adminUid
    );
    return;
  }
  try {
    await withNetworkTimeout(
      setDoc(doc(db, 'coop_dues', due.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      }),
      WRITE_TIMEOUT_MS,
      `simpan iuran ${payload.month}/${payload.year}`
    );
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem(
        {
          ownerUid: adminUid,
          collectionPath: 'coop_dues',
          docId: due.id,
          action: 'set',
          payload,
          label: `Iuran ${payload.month}/${payload.year}`,
        },
        adminUid
      );
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, `coop_dues/${due.id}`);
  }
}

export async function saveCloudAnnouncement(
  ann: CoopAnnouncement,
  isNew: boolean,
  actorUid?: string
): Promise<void> {
  const clean = {
    title: ann.title,
    body: ann.body,
    category: ann.category,
    ...(ann.eventDate ? { eventDate: ann.eventDate } : isNew ? {} : { eventDate: deleteField() }),
    ...(ann.location ? { location: ann.location } : isNew ? {} : { location: deleteField() }),
    ...(ann.targetGroup ? { targetGroup: ann.targetGroup } : isNew ? {} : { targetGroup: deleteField() }),
  };
  const queueUid = actorUid || ann.authorUid;
  const outboxPayload = {
    title: ann.title,
    body: ann.body,
    category: ann.category,
    ...(ann.eventDate ? { eventDate: ann.eventDate } : isNew ? {} : { eventDate: '__BPK_DELETE_FIELD__' }),
    ...(ann.location ? { location: ann.location } : isNew ? {} : { location: '__BPK_DELETE_FIELD__' }),
    ...(ann.targetGroup ? { targetGroup: ann.targetGroup } : isNew ? {} : { targetGroup: '__BPK_DELETE_FIELD__' }),
    ...(isNew ? { authorUid: ann.authorUid } : {}),
  };
  if (typeof navigator !== 'undefined' && !navigator.onLine && queueUid) {
    enqueueOfflineItem(
      {
        ownerUid: queueUid,
        collectionPath: 'coop_announcements',
        docId: ann.id,
        action: isNew ? 'set' : 'update',
        payload: outboxPayload,
        label: `${isNew ? 'Terbitkan' : 'Perbarui'} pengumuman ${ann.title.slice(0, 40)}`,
      },
      queueUid
    );
    return;
  }
  try {
    const ref = doc(db, 'coop_announcements', ann.id);
    if (isNew) {
      await withNetworkTimeout(
        setDoc(ref, {
          ...clean,
          authorUid: ann.authorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        WRITE_TIMEOUT_MS,
        'terbitkan pengumuman'
      );
    } else {
      await withNetworkTimeout(
        updateDoc(ref, {
          ...clean,
          updatedAt: serverTimestamp(),
        }),
        WRITE_TIMEOUT_MS,
        'perbarui pengumuman'
      );
    }
  } catch (error) {
    if (isOfflineOrNetworkError(error) && queueUid) {
      enqueueOfflineItem(
        {
          ownerUid: queueUid,
          collectionPath: 'coop_announcements',
          docId: ann.id,
          action: isNew ? 'set' : 'update',
          payload: outboxPayload,
          label: `${isNew ? 'Terbitkan' : 'Perbarui'} pengumuman ${ann.title.slice(0, 40)}`,
        },
        queueUid
      );
      return;
    }
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `coop_announcements/${ann.id}`);
  }
}

export async function deleteCloudAnnouncement(id: string, actorUid?: string): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine && actorUid) {
    enqueueOfflineItem(
      {
        ownerUid: actorUid,
        collectionPath: 'coop_announcements',
        docId: id,
        action: 'delete',
        payload: {},
        label: 'Hapus pengumuman koperasi',
      },
      actorUid
    );
    return;
  }
  try {
    await withNetworkTimeout(
      deleteDoc(doc(db, 'coop_announcements', id)),
      WRITE_TIMEOUT_MS,
      'hapus pengumuman'
    );
  } catch (error) {
    if (isOfflineOrNetworkError(error) && actorUid) {
      enqueueOfflineItem(
        {
          ownerUid: actorUid,
          collectionPath: 'coop_announcements',
          docId: id,
          action: 'delete',
          payload: {},
          label: 'Hapus pengumuman koperasi',
        },
        actorUid
      );
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, `coop_announcements/${id}`);
  }
}

export async function saveCloudCoopSettings(settings: CoopSettings, actorUid: string): Promise<void> {
  const payload = {
    coopName: settings.coopName.trim().slice(0, 150),
    defaultMonthlyAmountIdr: Math.max(0, Math.min(50000000, Math.round(settings.defaultMonthlyAmountIdr))),
    dueDayOfMonth: Math.max(1, Math.min(28, Math.round(settings.dueDayOfMonth))),
    updatedBy: actorUid,
  };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem(
      {
        ownerUid: actorUid,
        collectionPath: 'coop_settings',
        docId: 'default',
        action: 'set',
        payload,
        label: 'Pengaturan koperasi & iuran',
      },
      actorUid
    );
    return;
  }
  try {
    await withNetworkTimeout(
      setDoc(doc(db, 'coop_settings', 'default'), {
        ...payload,
        updatedAt: serverTimestamp(),
      }),
      WRITE_TIMEOUT_MS,
      'pengaturan koperasi'
    );
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem(
        {
          ownerUid: actorUid,
          collectionPath: 'coop_settings',
          docId: 'default',
          action: 'set',
          payload,
          label: 'Pengaturan koperasi & iuran',
        },
        actorUid
      );
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, 'coop_settings/default');
  }
}

