export interface AppLockConfig {
  enabled: boolean;
  pinHash: string;
  pinSalt: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  lockOnBackground: boolean;
  failedAttempts: number;
  lockedUntilMs: number;
  updatedAtIso: string;
}

export const PIN_MAX_ATTEMPTS = 5;
export const PIN_COOLDOWN_MS = 30_000;
const APP_LOCK_STORAGE_PREFIX = 'bpk_app_lock_v1_';

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function derivePinHash(pin: string, saltHex: string): Promise<string> {
  if (!isValidPin(pin)) {
    throw new Error('PIN harus terdiri dari tepat 4 digit angka.');
  }
  if (!saltHex || saltHex.length < 8) {
    throw new Error('Salt keamanan tidak valid.');
  }
  const input = `bpk:pin:v1:${saltHex}:${pin}`;
  const subtle = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto.subtle : undefined;
  if (subtle && typeof subtle.digest === 'function') {
    const encoded = new TextEncoder().encode(input);
    const digest = await subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic FNV-1a mix only if WebCrypto subtle is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPinAgainstConfig(
  pin: string,
  config: Pick<AppLockConfig, 'pinHash' | 'pinSalt'>
): Promise<boolean> {
  if (!isValidPin(pin) || !config.pinHash || !config.pinSalt) return false;
  const candidate = await derivePinHash(pin, config.pinSalt);
  return constantTimeEqual(candidate, config.pinHash);
}

export function getLockoutRemainingMs(config: Pick<AppLockConfig, 'lockedUntilMs'>, nowMs = Date.now()): number {
  if (!config.lockedUntilMs || config.lockedUntilMs <= nowMs) return 0;
  return config.lockedUntilMs - nowMs;
}

export function recordFailedPinAttempt(
  config: AppLockConfig,
  nowMs = Date.now()
): AppLockConfig {
  const nextAttempts = (config.failedAttempts || 0) + 1;
  const shouldLock = nextAttempts >= PIN_MAX_ATTEMPTS;
  return {
    ...config,
    failedAttempts: shouldLock ? 0 : nextAttempts,
    lockedUntilMs: shouldLock ? nowMs + PIN_COOLDOWN_MS : config.lockedUntilMs,
    updatedAtIso: new Date(nowMs).toISOString(),
  };
}

export function clearFailedPinAttempts(config: AppLockConfig, nowMs = Date.now()): AppLockConfig {
  if (config.failedAttempts === 0 && config.lockedUntilMs === 0) return config;
  return {
    ...config,
    failedAttempts: 0,
    lockedUntilMs: 0,
    updatedAtIso: new Date(nowMs).toISOString(),
  };
}

export function getAppLockStorageKey(uid: string): string {
  const safeUid = (uid || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${APP_LOCK_STORAGE_PREFIX}${safeUid}`;
}

export function readAppLockConfig(uid: string): AppLockConfig | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getAppLockStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppLockConfig>;
    if (!parsed || typeof parsed.enabled !== 'boolean' || typeof parsed.pinHash !== 'string' || typeof parsed.pinSalt !== 'string') {
      return null;
    }
    return {
      enabled: parsed.enabled,
      pinHash: parsed.pinHash,
      pinSalt: parsed.pinSalt,
      biometricEnabled: Boolean(parsed.biometricEnabled),
      ...(typeof parsed.biometricCredentialId === 'string' && parsed.biometricCredentialId
        ? { biometricCredentialId: parsed.biometricCredentialId }
        : {}),
      lockOnBackground: Boolean(parsed.lockOnBackground),
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      lockedUntilMs: typeof parsed.lockedUntilMs === 'number' ? parsed.lockedUntilMs : 0,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveAppLockConfig(uid: string, config: AppLockConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(getAppLockStorageKey(uid), JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export function clearAppLockConfig(uid: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(getAppLockStorageKey(uid));
  } catch {
    // ignore
  }
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  if (typeof atob === 'function') {
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}
