/**
 * Lightweight, zero-dependency Firebase ID Token verifier using Web Crypto API.
 * Works identically on Node.js 22 (AI Studio / Vercel ESM) and Cloudflare Pages Workers.
 */

export interface FirebaseJwk {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  [key: string]: unknown;
}

export interface FirebaseJwksResponse {
  keys?: FirebaseJwk[];
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export type TokenVerifyResult =
  | { ok: true; user: VerifiedFirebaseToken }
  | { ok: false; status: 401 | 403; error: string };

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_PROJECT_ID = 'flash-student-516717-f8';

let cachedJwks: { keys: FirebaseJwk[]; expiresAtMs: number } | null = null;

function base64UrlToUint8Array(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '==='.slice((normalized.length + 3) % 4);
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

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(segment);
    const text = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

export function getConfiguredFirebaseProjectId(): string {
  const fromEnv = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  return fromEnv || DEFAULT_PROJECT_ID;
}

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return 60 * 60 * 1000;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match?.[1]) return 60 * 60 * 1000;
  const sec = Number(match[1]);
  if (!Number.isFinite(sec) || sec <= 0) return 60 * 60 * 1000;
  return Math.min(sec, 6 * 3600) * 1000;
}

async function fetchGoogleFirebaseJwks(forceRefresh = false): Promise<FirebaseJwk[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAtMs > now && cachedJwks.keys.length > 0) {
    return cachedJwks.keys;
  }
  const resp = await fetch(GOOGLE_JWKS_URL, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    throw new Error(`JWKS HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as FirebaseJwksResponse;
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error('Kunci publik verifikasi Google kosong.');
  }
  cachedJwks = {
    keys,
    expiresAtMs: now + parseMaxAgeMs(resp.headers.get('cache-control')),
  };
  return keys;
}

export function extractBearerToken(authHeader?: string | null): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  if (!/^Bearer\s+/i.test(trimmed)) return null;
  const token = trimmed.replace(/^Bearer\s+/i, '').trim();
  return token.length > 20 ? token : null;
}

export async function verifyFirebaseIdTokenWithJwks(params: {
  token: string;
  projectId: string;
  keys: FirebaseJwk[];
  nowSec?: number;
}): Promise<TokenVerifyResult> {
  const { token, projectId, keys } = params;
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);

  if (!token || typeof token !== 'string') {
    return { ok: false, status: 401, error: 'Token autentikasi tidak ditemukan.' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Format token autentikasi tidak valid.' };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (!header || !payload) {
    return { ok: false, status: 401, error: 'Isi token autentikasi tidak terbaca.' };
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { ok: false, status: 401, error: 'Algoritma atau pengenal kunci token tidak didukung.' };
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    return { ok: false, status: 401, error: 'Token autentikasi bukan untuk aplikasi ini.' };
  }
  if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0 || payload.sub.length > 128) {
    return { ok: false, status: 401, error: 'Identitas pengguna pada token tidak valid.' };
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return { ok: false, status: 401, error: 'Sesi login Google sudah kedaluwarsa. Muat ulang halaman atau masuk kembali.' };
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) {
    return { ok: false, status: 401, error: 'Waktu penerbitan token tidak valid.' };
  }
  if (payload.email_verified !== true) {
    return { ok: false, status: 403, error: 'Gunakan akun Google dengan email terverifikasi.' };
  }

  const matchedJwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!matchedJwk) {
    return { ok: false, status: 401, error: 'Kunci verifikasi token tidak ditemukan.' };
  }

  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
      return { ok: false, status: 401, error: 'Runtime tidak mendukung verifikasi kriptografi token.' };
    }
    const cryptoKey = await subtle.importKey(
      'jwk',
      {
        kty: 'RSA',
        n: matchedJwk.n,
        e: matchedJwk.e,
        alg: 'RS256',
        ext: true,
      },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const sigBytes = base64UrlToUint8Array(sigB64);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;

    const valid = await subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBuffer, signingInput);
    if (!valid) {
      return { ok: false, status: 401, error: 'Tanda tangan token autentikasi tidak valid.' };
    }
  } catch {
    return { ok: false, status: 401, error: 'Gagal memverifikasi tanda tangan token autentikasi.' };
  }

  return {
    ok: true,
    user: {
      uid: payload.sub.trim(),
      email: typeof payload.email === 'string' ? payload.email.trim() : '',
      emailVerified: true,
    },
  };
}

export async function verifyFirebaseAuthHeader(
  authHeader: string | undefined | null,
  projectId = getConfiguredFirebaseProjectId()
): Promise<TokenVerifyResult> {
  const token = extractBearerToken(authHeader);
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Silakan masuk dengan akun Google terverifikasi untuk menggunakan fitur skrining foto AI.',
    };
  }

  let keys: FirebaseJwk[];
  try {
    keys = await fetchGoogleFirebaseJwks(false);
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Layanan verifikasi sesi Google sementara tidak dapat dijangkau. Coba ulangi beberapa saat lagi.',
    };
  }

  const firstAttempt = await verifyFirebaseIdTokenWithJwks({ token, projectId, keys });
  if (!firstAttempt.ok && firstAttempt.error.includes('tidak ditemukan')) {
    try {
      const refreshedKeys = await fetchGoogleFirebaseJwks(true);
      return await verifyFirebaseIdTokenWithJwks({ token, projectId, keys: refreshedKeys });
    } catch {
      return firstAttempt;
    }
  }
  return firstAttempt;
}
