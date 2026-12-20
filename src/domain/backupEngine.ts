import type {
  CashbookEntry,
  CoffeeBlock,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  HotspotTree,
} from '../types/coffee';
import { buildBlockWritePayload, normalizeIntegerFields, sanitizeFirestorePayload } from '../lib/firestoreSanitize';

export interface BackupSnapshotPayload {
  exportedAt?: string;
  app?: string;
  blocks: CoffeeBlock[];
  fertilizationsByBlock?: Record<string, FertilizationLog[]>;
  harvestsByBlock?: Record<string, HarvestLog[]>;
  cashbookByBlock?: Record<string, CashbookEntry[]>;
  fieldLogsByBlock?: Record<string, FieldLog[]>;
  hotspotsByBlock?: Record<string, HotspotTree[]>;
}

export interface BackupCounts {
  blocks: number;
  fertilizations: number;
  harvests: number;
  cashbook: number;
  fieldLogs: number;
  hotspots: number;
  totalRecords: number;
}

export interface ValidatedBackup {
  exportedAt?: string;
  blocks: CoffeeBlock[];
  fertilizationsByBlock: Record<string, FertilizationLog[]>;
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  hotspotsByBlock: Record<string, HotspotTree[]>;
  counts: BackupCounts;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function makeValidFirestoreDocId(rawId: unknown, prefix: string, fallbackIndex: number): string {
  if (typeof rawId === 'string') {
    const trimmed = rawId.trim();
    if (VALID_ID_RE.test(trimmed)) return trimmed;
    const cleaned = trimmed.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 120);
    if (cleaned.length >= 1 && VALID_ID_RE.test(cleaned)) return cleaned;
  }
  return `${prefix}_${Date.now()}_${fallbackIndex}`;
}

function asRecordList<T>(input: unknown): Record<string, T[]> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: Record<string, T[]> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (Array.isArray(val)) {
      out[key] = val.filter((item) => item && typeof item === 'object') as T[];
    }
  }
  return out;
}

export function parseAndValidateBackupJson(rawText: string): {
  ok: boolean;
  error?: string;
  data?: ValidatedBackup;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'File cadangan JSON tidak valid atau rusak.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Format file cadangan tidak dikenali.' };
  }

  const obj = parsed as BackupSnapshotPayload;
  if (!Array.isArray(obj.blocks) || obj.blocks.length === 0) {
    return { ok: false, error: 'File cadangan JSON tidak memiliki daftar blok kebun yang valid.' };
  }

  const blocks: CoffeeBlock[] = [];
  const usedBlockIds = new Set<string>();
  const idMap = new Map<string, string>();

  obj.blocks.forEach((b, idx) => {
    if (!b || typeof b !== 'object' || typeof b.blockName !== 'string' || b.blockName.trim().length < 2) {
      return;
    }
    const origId = typeof b.id === 'string' ? b.id : `blk_${idx}`;
    let safeId = makeValidFirestoreDocId(b.id, 'blk', idx);
    if (usedBlockIds.has(safeId)) {
      safeId = `${safeId.slice(0, 110)}_${idx}`;
    }
    usedBlockIds.add(safeId);
    idMap.set(origId, safeId);
    blocks.push({ ...b, id: safeId, blockName: b.blockName.trim().slice(0, 120) });
  });

  if (blocks.length === 0) {
    return { ok: false, error: 'Tidak ditemukan data blok kebun yang valid dalam file cadangan.' };
  }

  const remapGroup = <T extends { id?: string; blockId?: string }>(
    rawGroup: unknown,
    prefix: string
  ): Record<string, T[]> => {
    const src = asRecordList<T>(rawGroup);
    const out: Record<string, T[]> = {};
    for (const [oldBlockKey, items] of Object.entries(src)) {
      const targetBlockId = idMap.get(oldBlockKey);
      if (!targetBlockId) continue;
      out[targetBlockId] = items.map((item, idx) => ({
        ...item,
        id: makeValidFirestoreDocId(item.id, prefix, idx),
        blockId: targetBlockId,
      }));
    }
    return out;
  };

  const fertilizationsByBlock = remapGroup<FertilizationLog>(obj.fertilizationsByBlock, 'fert');
  const harvestsByBlock = remapGroup<HarvestLog>(obj.harvestsByBlock, 'harv');
  const cashbookByBlock = remapGroup<CashbookEntry>(obj.cashbookByBlock, 'cash');
  const fieldLogsByBlock = remapGroup<FieldLog>(obj.fieldLogsByBlock, 'flog');
  const hotspotsByBlock = remapGroup<HotspotTree>(obj.hotspotsByBlock, 'hs');

  const countMap = (m: Record<string, unknown[]>) =>
    Object.values(m).reduce((sum, arr) => sum + arr.length, 0);

  const counts: BackupCounts = {
    blocks: blocks.length,
    fertilizations: countMap(fertilizationsByBlock),
    harvests: countMap(harvestsByBlock),
    cashbook: countMap(cashbookByBlock),
    fieldLogs: countMap(fieldLogsByBlock),
    hotspots: countMap(hotspotsByBlock),
    totalRecords: 0,
  };
  counts.totalRecords =
    counts.blocks +
    counts.fertilizations +
    counts.harvests +
    counts.cashbook +
    counts.fieldLogs +
    counts.hotspots;

  return {
    ok: true,
    data: {
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : undefined,
      blocks,
      fertilizationsByBlock,
      harvestsByBlock,
      cashbookByBlock,
      fieldLogsByBlock,
      hotspotsByBlock,
      counts,
    },
  };
}

export function prepareBlockForCloudImport(block: CoffeeBlock, targetOwnerUid: string): CoffeeBlock {
  const { id, createdAt: _c, updatedAt: _u, ...rest } = block;
  const cleaned = buildBlockWritePayload(
    {
      ...rest,
      ownerUid: targetOwnerUid,
      farmerName: (rest.farmerName || 'Petani').trim().slice(0, 120),
      blockName: (rest.blockName || 'Blok Kebun').trim().slice(0, 120),
      species: (rest.species || 'arabika').slice(0, 60),
      cultivarId: (rest.cultivarId || 'arabika_s795').slice(0, 60),
      areaHa: Math.max(0.01, Math.min(10000, Number(rest.areaHa) || 1)),
      treeCount: Math.max(1, Math.min(5000000, Math.round(Number(rest.treeCount) || 100))),
      elevationMdpl: Math.max(0, Math.min(3500, Number(rest.elevationMdpl) || 0)),
      plantYear: Math.max(1950, Math.min(2100, Math.round(Number(rest.plantYear) || new Date().getFullYear()))),
      soilType: (rest.soilType || 'andisol').slice(0, 60),
      topography: (rest.topography || 'bergelombang').slice(0, 60),
      seedQuality: (rest.seedQuality || 'unggul_puslitkoka').slice(0, 60),
      treatmentProgram: (rest.treatmentProgram || 'kontrol_swadaya').slice(0, 60),
      latitude: Math.max(-90, Math.min(90, Number(rest.latitude) || 0)),
      longitude: Math.max(-180, Math.min(180, Number(rest.longitude) || 0)),
      weatherRegime:
        rest.weatherRegime === 'hujan_lebat' || rest.weatherRegime === 'kemarau'
          ? rest.weatherRegime
          : 'optimal',
    },
    { isNew: true, forOutbox: true }
  );
  return {
    ...(cleaned as Omit<CoffeeBlock, 'id'>),
    id,
  };
}

export function prepareSubDocForCloudImport<T extends { id: string; blockId: string; ownerUid?: string }>(
  doc: T,
  blockId: string,
  targetOwnerUid: string
): T {
  const clean = normalizeIntegerFields(
    sanitizeFirestorePayload({
      ...doc,
      blockId,
      ownerUid: targetOwnerUid,
    })
  );
  delete clean.createdAt;
  delete clean.updatedAt;
  return clean as unknown as T;
}
