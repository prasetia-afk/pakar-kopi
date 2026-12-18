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
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  OperationType,
  db,
  handleFirestoreError,
} from './firebase';
import { isBootstrappedAdminEmail, resolveEffectiveCloudRole } from '../domain/researcherAccess';
import { isOfflineOrNetworkError } from './offlineWorkspaceCache';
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

export { sanitizeFirestorePayload, sanitizeFirestoreValue };

const OUTBOX_STORAGE_KEY = 'bpk_offline_outbox_v1';

export function readOfflineOutbox(): OfflineOutboxItem[] {
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeOfflineOutbox(items: OfflineOutboxItem[]): void {
  try {
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function enqueueOfflineItem(item: Omit<OfflineOutboxItem, 'id' | 'createdAtIso'>): OfflineOutboxItem[] {
  const cur = readOfflineOutbox();
  const next: OfflineOutboxItem[] = [
    ...cur,
    {
      ...item,
      payload: sanitizeFirestorePayload(item.payload),
      id: `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAtIso: new Date().toISOString(),
    },
  ];
  writeOfflineOutbox(next);
  return next;
}

export async function flushOfflineOutbox(): Promise<{
  flushed: number;
  remaining: OfflineOutboxItem[];
  permissionDenied: boolean;
}> {
  const items = readOfflineOutbox();
  if (items.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { flushed: 0, remaining: items, permissionDenied: false };
  }
  const remaining: OfflineOutboxItem[] = [];
  let flushed = 0;
  let permissionDenied = false;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (permissionDenied) {
      remaining.push(item);
      continue;
    }
    try {
      const ref = doc(db, item.collectionPath, item.docId);
      const isUserProfileDoc = item.collectionPath === 'users';
      const isDueDoc = item.collectionPath === 'coop_dues';
      const needsUpdatedAt =
        item.collectionPath === 'blocks' ||
        item.collectionPath.endsWith('/hotspot_trees') ||
        isUserProfileDoc ||
        isDueDoc;
      if (item.action === 'delete') {
        await deleteDoc(ref);
      } else if (item.action === 'update') {
        const cleaned = resolveOutboxPayload(item.payload, 'update', deleteField());
        await updateDoc(ref, {
          ...cleaned,
          ...(needsUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
        });
      } else {
        const cleaned = resolveOutboxPayload(item.payload, 'set', deleteField());
        await setDoc(ref, {
          ...cleaned,
          ...(isDueDoc ? {} : { createdAt: serverTimestamp() }),
          ...(needsUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
        });
      }
      flushed += 1;
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
      if (msg.includes('permission-denied') || msg.includes('missing or insufficient permissions')) {
        permissionDenied = true;
      }
      remaining.push(item);
    }
  }

  writeOfflineOutbox(remaining);
  return { flushed, remaining, permissionDenied };
}

export async function fetchFreshCloudUserProfileFromServer(uid: string): Promise<UserProfile | null> {
  const snap = await getDocFromServer(doc(db, 'users', uid));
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
        ? await getDocFromServer(adminRef).catch(() => getDoc(adminRef))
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
      ? await getDocFromServer(userRef).catch(() => getDoc(userRef))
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
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminUpdateMemberStatus(
  targetUid: string,
  approvalStatus: UserProfile['approvalStatus'],
  rejectionReason?: string
): Promise<void> {
  const payload = {
    approvalStatus,
    ...(rejectionReason !== undefined ? { rejectionReason } : {}),
  };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem({
      collectionPath: 'users',
      docId: targetUid,
      action: 'update',
      payload,
      label: `Status anggota (${approvalStatus})`,
    });
    return;
  }
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem({
        collectionPath: 'users',
        docId: targetUid,
        action: 'update',
        payload,
        label: `Status anggota (${approvalStatus})`,
      });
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
  isAdmin: boolean
): Promise<{
  settings: CoopSettings;
  announcements: CoopAnnouncement[];
  dues: CoopDueRecord[];
  members: UserProfile[];
  blocks: CoffeeBlock[];
}> {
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
    const annSnap = await getDocs(query(collection(db, 'coop_announcements'), limit(50)));
    announcements = annSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CoopAnnouncement, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coop_announcements');
  }

  let dues: CoopDueRecord[] = [];
  try {
    const duesQuery = isAdmin
      ? query(collection(db, 'coop_dues'), limit(200))
      : query(collection(db, 'coop_dues'), where('memberUid', '==', uid), limit(50));
    const duesSnap = await getDocs(duesQuery);
    dues = duesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CoopDueRecord, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coop_dues');
  }

  let members: UserProfile[] = [];
  if (isAdmin) {
    try {
      const memSnap = await getDocs(query(collection(db, 'users'), limit(100)));
      members = memSnap.docs.map((d) => d.data() as UserProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  }

  let blocks: CoffeeBlock[] = [];
  try {
    const blocksQuery = isAdmin
      ? query(collection(db, 'blocks'), limit(100))
      : query(collection(db, 'blocks'), where('ownerUid', '==', uid), limit(50));
    const blockSnap = await getDocs(blocksQuery);
    blocks = blockSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CoffeeBlock, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'blocks');
  }

  return { settings, announcements, dues, members, blocks };
}

export async function loadCloudBlockDetails(blockId: string): Promise<{
  fertilizations: FertilizationLog[];
  harvests: HarvestLog[];
  cashbook: CashbookEntry[];
  fieldLogs: FieldLog[];
  hotspots: HotspotTree[];
}> {
  const fetchSub = async <T>(sub: string): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, `blocks/${blockId}/${sub}`), limit(500)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `blocks/${blockId}/${sub}`);
    }
  };

  const [fertilizations, harvests, cashbook, fieldLogs, hotspots] = await Promise.all([
    fetchSub<FertilizationLog>('fertilization_logs'),
    fetchSub<HarvestLog>('harvest_logs'),
    fetchSub<CashbookEntry>('cashbook_entries'),
    fetchSub<FieldLog>('field_logs'),
    fetchSub<HotspotTree>('hotspot_trees'),
  ]);

  return { fertilizations, harvests, cashbook, fieldLogs, hotspots };
}

export async function saveCloudBlock(block: CoffeeBlock, isNew: boolean): Promise<void> {
  const { id, createdAt: _c, updatedAt: _u, ...rest } = block;
  const outboxPayload = buildBlockWritePayload(rest, { isNew, forOutbox: true });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem({
      collectionPath: 'blocks',
      docId: id,
      action: isNew ? 'set' : 'update',
      payload: outboxPayload,
      label: `${isNew ? 'Daftar' : 'Perbarui'} blok ${block.blockName}`,
    });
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
      await setDoc(ref, {
        ...directPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...directPayload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem({
        collectionPath: 'blocks',
        docId: id,
        action: isNew ? 'set' : 'update',
        payload: outboxPayload,
        label: `${isNew ? 'Daftar' : 'Perbarui'} blok ${block.blockName}`,
      });
      return;
    }
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `blocks/${id}`);
  }
}

export async function saveCloudSubDoc(
  blockId: string,
  subcollection: 'fertilization_logs' | 'harvest_logs' | 'cashbook_entries' | 'field_logs' | 'hotspot_trees',
  docId: string,
  payload: Record<string, unknown>,
  label: string,
  isNew = true
): Promise<void> {
  const path = `blocks/${blockId}/${subcollection}`;
  const cleanPayload = normalizeIntegerFields(sanitizeFirestorePayload(payload));
  delete cleanPayload.id;
  delete cleanPayload.createdAt;
  delete cleanPayload.updatedAt;

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const outboxPayload = isNew
      ? cleanPayload
      : (({ ownerUid: _o, blockId: _b, rowIndex: _r, treeIndex: _t, ...updatable }) => updatable)(cleanPayload);
    enqueueOfflineItem({
      collectionPath: path,
      docId,
      action: isNew ? 'set' : 'update',
      payload: outboxPayload,
      label,
    });
    return;
  }

  try {
    const ref = doc(db, path, docId);
    if (isNew) {
      await setDoc(ref, {
        ...cleanPayload,
        createdAt: serverTimestamp(),
        ...(subcollection === 'hotspot_trees' ? { updatedAt: serverTimestamp() } : {}),
      });
    } else {
      const { ownerUid: _o, blockId: _b, rowIndex: _r, treeIndex: _t, ...updatable } = cleanPayload;
      await updateDoc(ref, {
        ...updatable,
        ...(subcollection === 'hotspot_trees' ? { updatedAt: serverTimestamp() } : {}),
      });
    }
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      const outboxPayload = isNew
        ? cleanPayload
        : (({ ownerUid: _o, blockId: _b, rowIndex: _r, treeIndex: _t, ...updatable }) => updatable)(cleanPayload);
      enqueueOfflineItem({
        collectionPath: path,
        docId,
        action: isNew ? 'set' : 'update',
        payload: outboxPayload,
        label,
      });
      return;
    }
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `${path}/${docId}`);
  }
}

export async function deleteCloudSubDoc(
  blockId: string,
  subcollection: 'fertilization_logs' | 'harvest_logs' | 'cashbook_entries' | 'field_logs' | 'hotspot_trees',
  docId: string,
  label: string
): Promise<void> {
  const path = `blocks/${blockId}/${subcollection}`;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    enqueueOfflineItem({
      collectionPath: path,
      docId,
      action: 'delete',
      payload: {},
      label,
    });
    return;
  }
  try {
    await deleteDoc(doc(db, path, docId));
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem({
        collectionPath: path,
        docId,
        action: 'delete',
        payload: {},
        label,
      });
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
    enqueueOfflineItem({
      collectionPath: 'coop_dues',
      docId: due.id,
      action: 'set',
      payload,
      label: `Iuran ${payload.month}/${payload.year}`,
    });
    return;
  }
  try {
    await setDoc(doc(db, 'coop_dues', due.id), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineOrNetworkError(error)) {
      enqueueOfflineItem({
        collectionPath: 'coop_dues',
        docId: due.id,
        action: 'set',
        payload,
        label: `Iuran ${payload.month}/${payload.year}`,
      });
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, `coop_dues/${due.id}`);
  }
}

export async function saveCloudAnnouncement(ann: CoopAnnouncement, isNew: boolean): Promise<void> {
  const clean = {
    title: ann.title,
    body: ann.body,
    category: ann.category,
    ...(ann.eventDate ? { eventDate: ann.eventDate } : isNew ? {} : { eventDate: deleteField() }),
    ...(ann.location ? { location: ann.location } : isNew ? {} : { location: deleteField() }),
    ...(ann.targetGroup ? { targetGroup: ann.targetGroup } : isNew ? {} : { targetGroup: deleteField() }),
  };
  try {
    const ref = doc(db, 'coop_announcements', ann.id);
    if (isNew) {
      await setDoc(ref, {
        ...clean,
        authorUid: ann.authorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, `coop_announcements/${ann.id}`);
  }
}

export async function deleteCloudAnnouncement(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coop_announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coop_announcements/${id}`);
  }
}
