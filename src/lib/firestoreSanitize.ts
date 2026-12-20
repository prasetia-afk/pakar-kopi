export const DELETE_FIELD_SENTINEL = '__BPK_DELETE_FIELD__';

export function sanitizeFirestoreValue(val: unknown): unknown {
  if (val === undefined) return undefined;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : undefined;
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeFirestoreValue).filter((v) => v !== undefined);
  }
  if (val !== null && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const cleaned = sanitizeFirestoreValue(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return val;
}

export function sanitizeFirestorePayload<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  return (sanitizeFirestoreValue(obj) as Record<string, unknown>) || {};
}

const INTEGER_FIELDS = [
  'treeCount',
  'plantYear',
  'hotspotRows',
  'hotspotCols',
  'affectedTreesCount',
  'rowIndex',
  'treeIndex',
  'year',
  'month',
  'storageDays',
] as const;

export function normalizeIntegerFields(payload: Record<string, unknown>): Record<string, unknown> {
  const out = { ...payload };
  for (const key of INTEGER_FIELDS) {
    if (typeof out[key] === 'number' && Number.isFinite(out[key] as number)) {
      out[key] = Math.round(out[key] as number);
    }
  }
  return out;
}

export function buildBlockWritePayload(
  rawRest: Record<string, unknown>,
  options: { isNew: boolean; forOutbox: boolean; deleteFieldValue?: unknown }
): Record<string, unknown> {
  const cleaned = normalizeIntegerFields(sanitizeFirestorePayload(rawRest));

  if (cleaned.bmkgAdm4Code === '') {
    delete cleaned.bmkgAdm4Code;
  }
  if (cleaned.bmkgAdm4Label === '') {
    delete cleaned.bmkgAdm4Label;
  }
  if (Array.isArray(cleaned.managerEmails)) {
    cleaned.managerEmails = Array.from(
      new Set(
        cleaned.managerEmails
          .filter((x): x is string => typeof x === 'string')
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e.length >= 5 && e.length <= 200)
      )
    ).slice(0, 10);
  }

  if (options.isNew) {
    return cleaned;
  }

  delete cleaned.ownerUid;
  const delVal = options.forOutbox ? DELETE_FIELD_SENTINEL : options.deleteFieldValue;
  if (delVal !== undefined) {
    if ('bmkgAdm4Code' in rawRest && !rawRest.bmkgAdm4Code) {
      cleaned.bmkgAdm4Code = delVal;
    }
    if ('bmkgAdm4Label' in rawRest && !rawRest.bmkgAdm4Label) {
      cleaned.bmkgAdm4Label = delVal;
    }
  }
  return cleaned;
}

export function resolveOutboxPayload(
  payload: Record<string, unknown>,
  action: 'set' | 'update',
  deleteFieldValue: unknown
): Record<string, unknown> {
  const cleaned = normalizeIntegerFields(sanitizeFirestorePayload(payload));
  delete cleaned.createdAt;
  delete cleaned.updatedAt;

  if (action === 'update') {
    delete cleaned.ownerUid;
    delete cleaned.blockId;
    delete cleaned.rowIndex;
    delete cleaned.treeIndex;
  }

  if (cleaned.bmkgAdm4Code === '') {
    cleaned.bmkgAdm4Code = DELETE_FIELD_SENTINEL;
  }
  if (cleaned.bmkgAdm4Label === '') {
    cleaned.bmkgAdm4Label = DELETE_FIELD_SENTINEL;
  }

  for (const [k, v] of Object.entries(cleaned)) {
    if (v === DELETE_FIELD_SENTINEL) {
      if (action === 'update') {
        cleaned[k] = deleteFieldValue;
      } else {
        delete cleaned[k];
      }
    }
  }
  return cleaned;
}

