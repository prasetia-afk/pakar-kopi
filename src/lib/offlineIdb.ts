/**
 * Minimal zero-dependency IndexedDB key-value store for offline workspace snapshots.
 * Falls back gracefully to null/false when IndexedDB is unavailable (SSR, private mode, tests).
 */

const DB_NAME = 'bpk_offline_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';

let openPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (openPromise) return openPromise;
  openPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return openPromise;
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet<T>(key: string, value: T): Promise<{ ok: boolean; storageFull?: boolean }> {
  const db = await openOfflineDb();
  if (!db) return { ok: false };
  return new Promise<{ ok: boolean; storageFull?: boolean }>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, key);
      req.onsuccess = () => resolve({ ok: true });
      req.onerror = () => {
        const name = (req.error as { name?: string } | null)?.name || '';
        resolve({ ok: false, storageFull: name === 'QuotaExceededError' });
      };
      tx.onabort = () => {
        const name = (tx.error as { name?: string } | null)?.name || '';
        resolve({ ok: false, storageFull: name === 'QuotaExceededError' });
      };
    } catch (err) {
      const name = (err as { name?: string } | null)?.name || '';
      resolve({ ok: false, storageFull: name === 'QuotaExceededError' });
    }
  });
}

export async function idbDelete(key: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
