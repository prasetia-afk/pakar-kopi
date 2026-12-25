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
  PostHarvestLog,
  UserProfile,
} from '../types/coffee';
import { sanitizeFirestorePayload } from './firestoreSanitize';
import { idbGet, idbSet } from './offlineIdb';

export interface CachedCloudWorkspace {
  uid: string;
  userProfile: UserProfile;
  coopSettings: CoopSettings;
  announcements: CoopAnnouncement[];
  dues: CoopDueRecord[];
  members: UserProfile[];
  blocks: CoffeeBlock[];
  activeBlockId: string;
  fertilizationsByBlock: Record<string, FertilizationLog[]>;
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  hotspotsByBlock: Record<string, HotspotTree[]>;
  postHarvestLogsByBlock?: Record<string, PostHarvestLog[]>;
  cachedAtIso: string;
  lastServerVerifiedAtIso: string;
}

const WORKSPACE_CACHE_PREFIX = 'bpk_cloud_workspace_cache_v1_';

export function getWorkspaceCacheKey(uid: string): string {
  const safeUid = (uid || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${WORKSPACE_CACHE_PREFIX}${safeUid}`;
}

export function getOutboxStorageKey(uid: string): string {
  const safeUid = (uid || 'anonymous').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `bpk_offline_outbox_v2_${safeUid}`;
}

export function toIsoTimestamp(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (typeof value === 'object' && value !== null) {
    const obj = value as { toDate?: () => Date; seconds?: number };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        return d instanceof Date && Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
      } catch {
        return undefined;
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return new Date(obj.seconds * 1000).toISOString();
    }
  }
  return undefined;
}

export function isServerTimestampNewer(
  serverUpdatedAt: unknown,
  baseUpdatedAtIso: string | undefined,
  toleranceMs = 1500
): boolean {
  if (!baseUpdatedAtIso) return false;
  const baseMs = Date.parse(baseUpdatedAtIso);
  const serverIso = toIsoTimestamp(serverUpdatedAt);
  if (!Number.isFinite(baseMs) || !serverIso) return false;
  const serverMs = Date.parse(serverIso);
  return Number.isFinite(serverMs) && serverMs > baseMs + toleranceMs;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const obj = err as { name?: string; code?: number; message?: string };
  if (obj.name === 'QuotaExceededError' || obj.name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  if (obj.code === 22 || obj.code === 1014) return true;
  return typeof obj.message === 'string' && /quota/i.test(obj.message);
}

export function sanitizeForLocalCache<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLocalCache(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('toDate' in obj && typeof obj.toDate === 'function') {
      try {
        return (obj.toDate() as Date).toISOString() as unknown as T;
      } catch {
        return undefined as unknown as T;
      }
    }
    const clean = sanitizeFirestorePayload(obj);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(clean)) {
      const converted = sanitizeForLocalCache(v);
      if (k === 'createdAt' || k === 'updatedAt') {
        if (typeof converted === 'string' || typeof converted === 'number') {
          out[k] = converted;
        }
        continue;
      }
      if (converted !== undefined) {
        out[k] = converted;
      }
    }
    return out as T;
  }
  return value;
}

function normalizeCachedWorkspace(parsed: Partial<CachedCloudWorkspace> | null, uid: string): CachedCloudWorkspace | null {
  if (!parsed || parsed.uid !== uid || !parsed.userProfile || !Array.isArray(parsed.blocks)) {
    return null;
  }
  return {
    uid: parsed.uid,
    userProfile: parsed.userProfile,
    coopSettings: parsed.coopSettings!,
    announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
    dues: Array.isArray(parsed.dues) ? parsed.dues : [],
    members: Array.isArray(parsed.members) ? parsed.members : [],
    blocks: parsed.blocks,
    activeBlockId: typeof parsed.activeBlockId === 'string' ? parsed.activeBlockId : parsed.blocks[0]?.id || '',
    fertilizationsByBlock: parsed.fertilizationsByBlock || {},
    harvestsByBlock: parsed.harvestsByBlock || {},
    cashbookByBlock: parsed.cashbookByBlock || {},
    fieldLogsByBlock: parsed.fieldLogsByBlock || {},
    hotspotsByBlock: parsed.hotspotsByBlock || {},
    postHarvestLogsByBlock: parsed.postHarvestLogsByBlock || {},
    cachedAtIso: typeof parsed.cachedAtIso === 'string' ? parsed.cachedAtIso : new Date().toISOString(),
    lastServerVerifiedAtIso:
      typeof parsed.lastServerVerifiedAtIso === 'string' ? parsed.lastServerVerifiedAtIso : new Date().toISOString(),
  };
}

function sanitizeWorkspace(workspace: CachedCloudWorkspace): CachedCloudWorkspace {
  return {
    ...workspace,
    userProfile: sanitizeForLocalCache(workspace.userProfile),
    coopSettings: sanitizeForLocalCache(workspace.coopSettings),
    announcements: sanitizeForLocalCache(workspace.announcements),
    dues: sanitizeForLocalCache(workspace.dues),
    members: sanitizeForLocalCache(workspace.members),
    blocks: sanitizeForLocalCache(workspace.blocks),
    fertilizationsByBlock: sanitizeForLocalCache(workspace.fertilizationsByBlock),
    harvestsByBlock: sanitizeForLocalCache(workspace.harvestsByBlock),
    cashbookByBlock: sanitizeForLocalCache(workspace.cashbookByBlock),
    fieldLogsByBlock: sanitizeForLocalCache(workspace.fieldLogsByBlock),
    hotspotsByBlock: sanitizeForLocalCache(workspace.hotspotsByBlock),
    postHarvestLogsByBlock: sanitizeForLocalCache(workspace.postHarvestLogsByBlock || {}),
  };
}

export function readCachedCloudWorkspace(uid: string): CachedCloudWorkspace | null {
  if (!uid || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getWorkspaceCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCloudWorkspace>;
    return normalizeCachedWorkspace(parsed, uid);
  } catch {
    return null;
  }
}

export async function readCachedCloudWorkspaceAsync(uid: string): Promise<CachedCloudWorkspace | null> {
  if (!uid) return null;
  const fromIdb = await idbGet<Partial<CachedCloudWorkspace>>(getWorkspaceCacheKey(uid));
  const normalizedIdb = normalizeCachedWorkspace(fromIdb, uid);
  const fromLocal = readCachedCloudWorkspace(uid);
  if (normalizedIdb && fromLocal) {
    return Date.parse(normalizedIdb.cachedAtIso) >= Date.parse(fromLocal.cachedAtIso) ? normalizedIdb : fromLocal;
  }
  return normalizedIdb || fromLocal;
}

export function saveCachedCloudWorkspace(workspace: CachedCloudWorkspace): { ok: boolean; storageFull?: boolean } {
  if (!workspace.uid) return { ok: false };
  const sanitized = sanitizeWorkspace(workspace);
  const key = getWorkspaceCacheKey(workspace.uid);

  // Persist to IndexedDB asynchronously (handles multi-MB admin/multi-year workspaces cleanly)
  void idbSet(key, sanitized);

  if (typeof localStorage === 'undefined') return { ok: true };
  try {
    localStorage.setItem(key, JSON.stringify(sanitized));
    return { ok: true };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return { ok: false, storageFull: true };
    }
    return { ok: false };
  }
}

export async function saveCachedCloudWorkspaceAsync(
  workspace: CachedCloudWorkspace
): Promise<{ ok: boolean; storageFull?: boolean; backend: 'indexeddb' | 'localstorage' | 'none' }> {
  if (!workspace.uid) return { ok: false, backend: 'none' };
  const sanitized = sanitizeWorkspace(workspace);
  const key = getWorkspaceCacheKey(workspace.uid);

  const idbRes = await idbSet(key, sanitized);
  let localOk = false;
  let localFull = false;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, JSON.stringify(sanitized));
      localOk = true;
    } catch (err) {
      localFull = isQuotaExceededError(err);
    }
  }

  if (idbRes.ok) {
    return { ok: true, backend: 'indexeddb' };
  }
  if (localOk) {
    return { ok: true, backend: 'localstorage' };
  }
  return { ok: false, storageFull: Boolean(idbRes.storageFull || localFull), backend: 'none' };
}

export function updateCachedUserProfileStatus(
  uid: string,
  profile: UserProfile,
  verifiedAtIso = new Date().toISOString()
): void {
  const existing = readCachedCloudWorkspace(uid);
  if (existing) {
    saveCachedCloudWorkspace({
      ...existing,
      userProfile: profile,
      lastServerVerifiedAtIso: verifiedAtIso,
    });
    return;
  }
  void readCachedCloudWorkspaceAsync(uid).then((asyncExisting) => {
    if (!asyncExisting) return;
    void saveCachedCloudWorkspaceAsync({
      ...asyncExisting,
      userProfile: profile,
      lastServerVerifiedAtIso: verifiedAtIso,
    });
  });
}

export function isOfflineOrNetworkError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message : String(error || '');
  const lower = raw.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return (
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('failed to fetch') ||
    lower.includes('could not reach cloud firestore') ||
    lower.includes('client is offline')
  );
}

export function canFlushOutboxForMember(params: {
  isOnline: boolean;
  isDemoMode: boolean;
  approvalStatus?: UserProfile['approvalStatus'] | null;
}): { allowed: boolean; reason?: 'offline' | 'demo' | 'suspended' | 'not_approved' } {
  if (params.isDemoMode) return { allowed: false, reason: 'demo' };
  if (!params.isOnline) return { allowed: false, reason: 'offline' };
  if (params.approvalStatus === 'suspended') return { allowed: false, reason: 'suspended' };
  if (params.approvalStatus !== 'approved') return { allowed: false, reason: 'not_approved' };
  return { allowed: true };
}
