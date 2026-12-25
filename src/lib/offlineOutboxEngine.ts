import { DELETE_FIELD_SENTINEL, sanitizeFirestorePayload } from './firestoreSanitize';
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
} from '../types/coffee';

export function getOutboxDocKey(collectionPath: string, docId: string): string {
  return `${collectionPath}::${docId}`;
}

function mergePayloadWithSentinels(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
  stripSentinels: boolean
): Record<string, unknown> {
  const merged: Record<string, unknown> = {
    ...sanitizeFirestorePayload(base),
    ...sanitizeFirestorePayload(patch),
  };
  if (stripSentinels) {
    for (const [key, val] of Object.entries(merged)) {
      if (val === DELETE_FIELD_SENTINEL) {
        delete merged[key];
      }
    }
  }
  return merged;
}

/**
 * Compacts redundant offline outbox operations on the same (collectionPath, docId)
 * while preserving causal ordering across different documents (e.g. parent block before child logs):
 * - set + update   => single set (fields merged, delete sentinels removed)
 * - update + update => single update (fields merged)
 * - set + delete   => eliminated (never hits server or resurrects deleted doc)
 * - update + delete => single delete
 * - delete + set   => preserved as delete then set
 */
export function compactOutboxQueue(items: OfflineOutboxItem[]): OfflineOutboxItem[] {
  const out: OfflineOutboxItem[] = [];

  for (const rawItem of items) {
    const item: OfflineOutboxItem = {
      ...rawItem,
      payload: sanitizeFirestorePayload(rawItem.payload || {}),
    };

    if (item.conflictReason) {
      out.push(item);
      continue;
    }

    const key = getOutboxDocKey(item.collectionPath, item.docId);
    let existingIdx = -1;
    for (let i = out.length - 1; i >= 0; i -= 1) {
      const candidate = out[i];
      if (!candidate.conflictReason && getOutboxDocKey(candidate.collectionPath, candidate.docId) === key) {
        existingIdx = i;
        break;
      }
    }

    if (existingIdx < 0) {
      out.push(item);
      continue;
    }

    const prev = out[existingIdx];

    if (prev.action === 'set' && item.action === 'update') {
      out[existingIdx] = {
        ...prev,
        payload: mergePayloadWithSentinels(prev.payload, item.payload, true),
        label: item.label || prev.label,
      };
      continue;
    }

    if (prev.action === 'set' && item.action === 'set') {
      out[existingIdx] = {
        ...item,
        id: prev.id,
        createdAtIso: prev.createdAtIso,
        payload: mergePayloadWithSentinels(prev.payload, item.payload, true),
      };
      continue;
    }

    if (prev.action === 'update' && item.action === 'update') {
      out[existingIdx] = {
        ...prev,
        payload: mergePayloadWithSentinels(prev.payload, item.payload, false),
        label: item.label || prev.label,
        baseUpdatedAtIso: prev.baseUpdatedAtIso || item.baseUpdatedAtIso,
      };
      continue;
    }

    if (prev.action === 'set' && item.action === 'delete') {
      out.splice(existingIdx, 1);
      continue;
    }

    if (prev.action === 'update' && item.action === 'delete') {
      out.splice(existingIdx, 1);
      out.push(item);
      continue;
    }

    if (prev.action === 'delete' && item.action === 'delete') {
      continue;
    }

    // delete + set / delete + update: preserve causal order
    out.push(item);
  }

  return out;
}

export interface WorkspaceOverlayState {
  userProfile: UserProfile;
  coopSettings: CoopSettings;
  announcements: CoopAnnouncement[];
  dues: CoopDueRecord[];
  members: UserProfile[];
  blocks: CoffeeBlock[];
  fertilizationsByBlock: Record<string, FertilizationLog[]>;
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  hotspotsByBlock: Record<string, HotspotTree[]>;
  postHarvestLogsByBlock: Record<string, PostHarvestLog[]>;
}

function applyListMutation<T extends { id: string }>(
  list: T[],
  item: OfflineOutboxItem,
  prependOnSet = true
): T[] {
  if (item.action === 'delete') {
    return list.filter((entry) => entry.id !== item.docId);
  }

  const idx = list.findIndex((entry) => entry.id === item.docId);
  if (item.action === 'set') {
    const clean = mergePayloadWithSentinels({}, item.payload, true);
    const nextRecord = { ...clean, id: item.docId } as T;
    if (idx >= 0) {
      return list.map((entry, i) => (i === idx ? { ...entry, ...nextRecord } : entry));
    }
    return prependOnSet ? [nextRecord, ...list] : [...list, nextRecord];
  }

  // update
  if (idx < 0) return list;
  const updated = mergePayloadWithSentinels(
    list[idx] as unknown as Record<string, unknown>,
    item.payload,
    true
  );
  return list.map((entry, i) => (i === idx ? ({ ...updated, id: item.docId } as T) : entry));
}

/**
 * Re-applies unflushed (non-conflicting) offline outbox entries on top of a freshly fetched
 * cloud snapshot so partial syncs never wipe remaining offline entries from the UI or cache.
 */
export function overlayPendingOutboxOnWorkspace(
  state: WorkspaceOverlayState,
  outbox: OfflineOutboxItem[]
): WorkspaceOverlayState {
  const pending = outbox.filter((item) => !item.conflictReason);
  if (pending.length === 0) return state;

  let userProfile = state.userProfile;
  let coopSettings = state.coopSettings;
  let announcements = [...state.announcements];
  let dues = [...state.dues];
  let members = [...state.members];
  let blocks = [...state.blocks];
  const fertilizationsByBlock: Record<string, FertilizationLog[]> = { ...state.fertilizationsByBlock };
  const harvestsByBlock: Record<string, HarvestLog[]> = { ...state.harvestsByBlock };
  const cashbookByBlock: Record<string, CashbookEntry[]> = { ...state.cashbookByBlock };
  const fieldLogsByBlock: Record<string, FieldLog[]> = { ...state.fieldLogsByBlock };
  const hotspotsByBlock: Record<string, HotspotTree[]> = { ...state.hotspotsByBlock };
  const postHarvestLogsByBlock: Record<string, PostHarvestLog[]> = { ...state.postHarvestLogsByBlock };

  for (const item of pending) {
    const col = item.collectionPath;

    if (col === 'blocks') {
      blocks = applyListMutation(blocks, item, false);
      if (item.action === 'set') {
        fertilizationsByBlock[item.docId] = fertilizationsByBlock[item.docId] || [];
        harvestsByBlock[item.docId] = harvestsByBlock[item.docId] || [];
        cashbookByBlock[item.docId] = cashbookByBlock[item.docId] || [];
        fieldLogsByBlock[item.docId] = fieldLogsByBlock[item.docId] || [];
        hotspotsByBlock[item.docId] = hotspotsByBlock[item.docId] || [];
        postHarvestLogsByBlock[item.docId] = postHarvestLogsByBlock[item.docId] || [];
      }
      continue;
    }

    if (col === 'coop_announcements') {
      announcements = applyListMutation(announcements, item, true);
      continue;
    }

    if (col === 'coop_dues') {
      dues = applyListMutation(dues, item, false);
      continue;
    }

    if (col === 'coop_settings' && item.docId === 'default' && item.action !== 'delete') {
      coopSettings = {
        ...coopSettings,
        ...mergePayloadWithSentinels({}, item.payload, true),
        id: 'default',
      } as CoopSettings;
      continue;
    }

    if (col === 'users' && item.action === 'update') {
      const patch = mergePayloadWithSentinels({}, item.payload, true);
      if (item.docId === userProfile.uid) {
        userProfile = { ...userProfile, ...patch } as UserProfile;
      }
      members = members.map((m) => (m.uid === item.docId ? ({ ...m, ...patch } as UserProfile) : m));
      continue;
    }

    const subMatch = /^blocks\/([^/]+)\/([^/]+)$/.exec(col);
    if (!subMatch) continue;
    const [, blockId, sub] = subMatch;

    switch (sub) {
      case 'fertilization_logs':
        fertilizationsByBlock[blockId] = applyListMutation(fertilizationsByBlock[blockId] || [], item, true);
        break;
      case 'harvest_logs':
        harvestsByBlock[blockId] = applyListMutation(harvestsByBlock[blockId] || [], item, true);
        break;
      case 'cashbook_entries':
        cashbookByBlock[blockId] = applyListMutation(cashbookByBlock[blockId] || [], item, true);
        break;
      case 'field_logs':
        fieldLogsByBlock[blockId] = applyListMutation(fieldLogsByBlock[blockId] || [], item, true);
        break;
      case 'hotspot_trees':
        hotspotsByBlock[blockId] = applyListMutation(hotspotsByBlock[blockId] || [], item, false);
        break;
      case 'post_harvest_logs':
        postHarvestLogsByBlock[blockId] = applyListMutation(postHarvestLogsByBlock[blockId] || [], item, true);
        break;
      default:
        break;
    }
  }

  return {
    userProfile,
    coopSettings,
    announcements,
    dues,
    members,
    blocks,
    fertilizationsByBlock,
    harvestsByBlock,
    cashbookByBlock,
    fieldLogsByBlock,
    hotspotsByBlock,
    postHarvestLogsByBlock,
  };
}

export function extractParentBlockIdFromPath(collectionPath: string): string | null {
  const match = /^blocks\/([^/]+)\//.exec(collectionPath);
  return match ? match[1] : null;
}

export const AUTO_RETRY_BACKOFF_MS = [5000, 15000, 45000] as const;

export function getNextRetryDelayMs(attemptIndex: number): number | null {
  if (attemptIndex < 0 || attemptIndex >= AUTO_RETRY_BACKOFF_MS.length) {
    return null;
  }
  return AUTO_RETRY_BACKOFF_MS[attemptIndex];
}

export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error || '');
  return /ChunkLoadError|Loading chunk \d+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    msg
  );
}
