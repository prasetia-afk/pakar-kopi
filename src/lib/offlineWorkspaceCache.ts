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
  UserProfile,
} from '../types/coffee';
import { sanitizeFirestorePayload } from './firestoreSanitize';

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
  cachedAtIso: string;
  lastServerVerifiedAtIso: string;
}

const WORKSPACE_CACHE_PREFIX = 'bpk_cloud_workspace_cache_v1_';

export function getWorkspaceCacheKey(uid: string): string {
  const safeUid = (uid || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${WORKSPACE_CACHE_PREFIX}${safeUid}`;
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

export function readCachedCloudWorkspace(uid: string): CachedCloudWorkspace | null {
  if (!uid || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getWorkspaceCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCloudWorkspace>;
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
      cachedAtIso: typeof parsed.cachedAtIso === 'string' ? parsed.cachedAtIso : new Date().toISOString(),
      lastServerVerifiedAtIso:
        typeof parsed.lastServerVerifiedAtIso === 'string' ? parsed.lastServerVerifiedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCachedCloudWorkspace(workspace: CachedCloudWorkspace): void {
  if (!workspace.uid || typeof localStorage === 'undefined') return;
  try {
    const sanitized: CachedCloudWorkspace = {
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
    };
    localStorage.setItem(getWorkspaceCacheKey(workspace.uid), JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
}

export function updateCachedUserProfileStatus(
  uid: string,
  profile: UserProfile,
  verifiedAtIso = new Date().toISOString()
): void {
  const existing = readCachedCloudWorkspace(uid);
  if (!existing) return;
  saveCachedCloudWorkspace({
    ...existing,
    userProfile: profile,
    lastServerVerifiedAtIso: verifiedAtIso,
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
