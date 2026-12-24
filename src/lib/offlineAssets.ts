import { COFFEE_DEFICIENCIES, COFFEE_OPTS } from '../domain/coffeeDoctorEngine';
import heroPlantationImg from '../assets/images/coffee_hero_plantation_1797351340493.jpg';
import roasteryHeroImg from '../assets/images/roastery_hero_bg_1797871350321.jpg';
import atlasHeroImg from '../assets/images/atlas_hero_bg_1797871352149.jpg';
import dryingParchmentImg from '../assets/images/coffee_parchment_drying_1797351342478.jpg';
import roasteryHarvestImg from '../assets/images/roastery_harvest_clean_1797871375673.jpg';
import atlasHarvestImg from '../assets/images/atlas_harvest_clean_1797871377247.jpg';

export type OfflineSwState = 'idle' | 'ready' | 'update_available' | 'error';

export interface OfflineReadinessSnapshot {
  swState: OfflineSwState;
  mediaCachedCount: number;
  mediaTotalCount: number;
  isWarmingMedia: boolean;
  lastError: string | null;
}

const MEDIA_CACHE_NAME = 'bpk-media-cache-v1';

const DOCTOR_IMAGE_URLS = Array.from(
  new Set(
    [...COFFEE_DEFICIENCIES, ...COFFEE_OPTS]
      .map((entry) => entry.imageUrl)
      .filter((url): url is string => typeof url === 'string' && url.startsWith('/'))
  )
);

const BRAND_IMAGE_URLS = [
  '/assets/logo-kopi-light.png',
  '/assets/aistudio/Gemini_Generated_Image_51f58b50a311c037_8bd1541f.jpeg',
  '/assets/aistudio/Gemini_Generated_Image_5b15f622cdad4e6b_f878fee8.jpeg',
];

const THEME_IMAGE_URLS = [
  heroPlantationImg,
  roasteryHeroImg,
  atlasHeroImg,
  dryingParchmentImg,
  roasteryHarvestImg,
  atlasHarvestImg,
].filter((url): url is string => typeof url === 'string' && url.length > 0);

export const OFFLINE_MEDIA_URLS: string[] = Array.from(
  new Set([...BRAND_IMAGE_URLS, ...THEME_IMAGE_URLS, ...DOCTOR_IMAGE_URLS])
);

let snapshot: OfflineReadinessSnapshot = {
  swState: 'idle',
  mediaCachedCount: 0,
  mediaTotalCount: OFFLINE_MEDIA_URLS.length,
  isWarmingMedia: false,
  lastError: null,
};

let applyUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeOfflineReadiness(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getOfflineReadinessSnapshot(): OfflineReadinessSnapshot {
  return snapshot;
}

export function setOfflineSwState(
  next: OfflineSwState,
  errorMessage?: string | null
): void {
  snapshot = {
    ...snapshot,
    swState: next,
    lastError: errorMessage ?? (next === 'error' ? snapshot.lastError : null),
  };
  emit();
}

export function registerOfflineUpdateHandler(
  handler: (reloadPage?: boolean) => Promise<void>
): void {
  applyUpdateFn = handler;
}

export async function applyOfflineAppUpdate(): Promise<void> {
  if (applyUpdateFn) {
    await applyUpdateFn(true);
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

function normalizeAssetPath(url: string): string {
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    return new URL(url, base).pathname;
  } catch {
    return url;
  }
}

export async function inspectCachedOfflineMedia(): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const keys = await cache.keys();
    const cachedPaths = new Set(keys.map((req) => normalizeAssetPath(req.url)));
    const count = OFFLINE_MEDIA_URLS.filter((u) => cachedPaths.has(normalizeAssetPath(u))).length;
    snapshot = {
      ...snapshot,
      mediaCachedCount: count,
      mediaTotalCount: OFFLINE_MEDIA_URLS.length,
    };
    emit();
    return count;
  } catch {
    return 0;
  }
}

export async function warmOfflineMediaAssets(extraUrls: string[] = []): Promise<{
  cached: number;
  total: number;
  failed: number;
}> {
  const targets = Array.from(
    new Set([...OFFLINE_MEDIA_URLS, ...extraUrls.filter((u) => typeof u === 'string' && u.length > 0)])
  );

  if (typeof caches === 'undefined' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      cached: snapshot.mediaCachedCount,
      total: targets.length,
      failed: targets.length,
    };
  }

  snapshot = {
    ...snapshot,
    isWarmingMedia: true,
    mediaTotalCount: targets.length,
    lastError: null,
  };
  emit();

  let cached = 0;
  let failed = 0;

  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    for (const url of targets) {
      try {
        const existing = await cache.match(url);
        if (existing) {
          cached += 1;
          snapshot = { ...snapshot, mediaCachedCount: cached };
          emit();
          continue;
        }
        const res = await fetch(url, { credentials: 'same-origin' });
        if (res.ok) {
          await cache.put(url, res.clone());
          cached += 1;
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
      snapshot = { ...snapshot, mediaCachedCount: cached };
      emit();
    }
  } finally {
    snapshot = {
      ...snapshot,
      isWarmingMedia: false,
      mediaCachedCount: Math.min(cached, targets.length),
      mediaTotalCount: targets.length,
      lastError: failed > 0 ? `${failed} gambar belum berhasil disimpan ke cache offline.` : null,
    };
    emit();
  }

  return { cached, total: targets.length, failed };
}
