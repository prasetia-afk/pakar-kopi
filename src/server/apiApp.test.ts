import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import vercelApiHandler from '../../api/index';
import { onRequest as cfOnRequest } from '../../functions/api/[[path]]';
import { checkPhotoAnalyzeRateLimit, parseCoffeePhotoAnalysis } from './apiHandlers';
import { verifyFirebaseIdTokenWithJwks, type FirebaseJwk } from './firebaseTokenVerifier';

async function withTestServer(fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(vercelApiHandler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('single Vercel api/index.ts routes health, retired researcher 410, protected photo AI 401, validation, and 404 JSON cleanly', async () => {
  await withTestServer(async (baseUrl) => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    const statusRes = await fetch(`${baseUrl}/api/researcher/status`);
    assert.equal(statusRes.status, 410);
    assert.ok(statusRes.headers.get('content-type')?.includes('application/json'));

    const verifyRes = await fetch(`${baseUrl}/api/researcher/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' }),
    });
    assert.equal(verifyRes.status, 410);
    assert.ok(verifyRes.headers.get('content-type')?.includes('application/json'));

    const badRegRes = await fetch(`${baseUrl}/api/wilayah/regencies/abc`);
    assert.equal(badRegRes.status, 400);

    const badMapsRes = await fetch(`${baseUrl}/api/maps/resolve?url=https://evil.example.com`);
    assert.equal(badMapsRes.status, 400);

    const unauthPhotoRes = await fetch(`${baseUrl}/api/coffee-doctor/analyze-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: '', mimeType: 'image/jpeg' }),
    });
    assert.equal(unauthPhotoRes.status, 401);
    assert.ok(unauthPhotoRes.headers.get('content-type')?.includes('application/json'));

    const unknownRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(unknownRes.status, 404);
    const unknownJson = (await unknownRes.json()) as { error: string };
    assert.ok(unknownJson.error.includes('tidak ditemukan'));

    const malformedJsonRes = await fetch(`${baseUrl}/api/coffee-doctor/analyze-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{broken',
    });
    assert.equal(malformedJsonRes.status, 400);
    assert.ok(malformedJsonRes.headers.get('content-type')?.includes('application/json'));
    const malformedJson = (await malformedJsonRes.json()) as { error: string };
    assert.ok(malformedJson.error.length > 0);
  });
});

test('Cloudflare Pages adapter functions/api/[[path]].ts returns JSON 410 for retired researcher routes and 401 for unauthenticated photo AI', async () => {
  const cfEnv = { CF_PAGES: '1' };

  const healthRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/health'),
    env: cfEnv,
  });
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.headers.get('content-type')?.includes('application/json'));
  const healthJson = (await healthRes.json()) as { ok: boolean };
  assert.equal(healthJson.ok, true);

  const statusRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/researcher/status'),
    env: cfEnv,
  });
  assert.equal(statusRes.status, 410);
  assert.ok(statusRes.headers.get('content-type')?.includes('application/json'));

  const badRegRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/wilayah/regencies/bad'),
    env: cfEnv,
  });
  assert.equal(badRegRes.status, 400);

  const unauthPhotoRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/coffee-doctor/analyze-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: '' }),
    }),
    env: cfEnv,
  });
  assert.equal(unauthPhotoRes.status, 401);
  assert.ok(unauthPhotoRes.headers.get('content-type')?.includes('application/json'));

  const unknownRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/nonexistent'),
    env: cfEnv,
  });
  assert.equal(unknownRes.status, 404);
  const unknownJson = (await unknownRes.json()) as { error: string };
  assert.ok(unknownJson.error.includes('tidak ditemukan'));
});

test('checkPhotoAnalyzeRateLimit enforces sliding window cap and resets after window', () => {
  const key = `test-user-${Date.now()}`;
  const t0 = 1_700_000_000_000;
  const r1 = checkPhotoAnalyzeRateLimit(key, 2, t0, 60_000);
  const r2 = checkPhotoAnalyzeRateLimit(key, 2, t0 + 1_000, 60_000);
  const r3 = checkPhotoAnalyzeRateLimit(key, 2, t0 + 2_000, 60_000);
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSec > 0);

  const rAfter = checkPhotoAnalyzeRateLimit(key, 2, t0 + 61_000, 60_000);
  assert.equal(rAfter.allowed, true);
});

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  kid = 'test-kid-1'
): string {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey);
  return `${signingInput}.${signature.toString('base64url')}`;
}

test('verifyFirebaseIdTokenWithJwks accepts valid RS256 token and rejects expired, wrong audience, unverified email, or tampered signature', async () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
  const keys: FirebaseJwk[] = [
    { kty: 'RSA', alg: 'RS256', use: 'sig', kid: 'test-kid-1', n: String(jwk.n), e: String(jwk.e) },
  ];
  const projectId = 'test-coffee-proj';
  const nowSec = Math.floor(Date.now() / 1000);
  const validPayload = {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'uid-farmer-123',
    email: 'petani@example.com',
    email_verified: true,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  };

  const validToken = signTestJwt(validPayload, privateKey);
  const okRes = await verifyFirebaseIdTokenWithJwks({ token: validToken, projectId, keys, nowSec });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.user.uid, 'uid-farmer-123');
    assert.equal(okRes.user.email, 'petani@example.com');
  }

  const expiredToken = signTestJwt({ ...validPayload, exp: nowSec - 10 }, privateKey);
  const expRes = await verifyFirebaseIdTokenWithJwks({ token: expiredToken, projectId, keys, nowSec });
  assert.equal(expRes.ok, false);
  if (!expRes.ok) assert.equal(expRes.status, 401);

  const wrongAudToken = signTestJwt({ ...validPayload, aud: 'other-project' }, privateKey);
  const audRes = await verifyFirebaseIdTokenWithJwks({ token: wrongAudToken, projectId, keys, nowSec });
  assert.equal(audRes.ok, false);
  if (!audRes.ok) assert.equal(audRes.status, 401);

  const unverifiedToken = signTestJwt({ ...validPayload, email_verified: false }, privateKey);
  const unvRes = await verifyFirebaseIdTokenWithJwks({ token: unverifiedToken, projectId, keys, nowSec });
  assert.equal(unvRes.ok, false);
  if (!unvRes.ok) assert.equal(unvRes.status, 403);

  const tampered = `${validToken.slice(0, -4)}AAAA`;
  const tampRes = await verifyFirebaseIdTokenWithJwks({ token: tampered, projectId, keys, nowSec });
  assert.equal(tampRes.ok, false);
  if (!tampRes.ok) assert.equal(tampRes.status, 401);
});

test('parseCoffeePhotoAnalysis parses valid JSON, markdown fences, and normalizes unknown targetId', () => {
  const valid = parseCoffeePhotoAnalysis(
    JSON.stringify({
      suspectedCategory: 'opt',
      targetId: 'karat_daun',
      suspectedName: 'Karat Daun Kopi',
      confidenceLabel: 'Tinggi',
      visualObservations: ['Bercak serbuk oranye di permukaan bawah daun'],
      immediateFieldSteps: ['Hitung persentase daun bergejala pada 20 pohon sampel'],
    }),
  );
  assert.equal(valid.targetId, 'karat_daun');
  assert.equal(valid.suspectedCategory, 'opt');
  assert.equal(valid.confidenceLabel, 'Tinggi');
  assert.equal(valid.visualObservations.length, 1);
  assert.equal(valid.immediateFieldSteps.length, 1);

  const fenced = parseCoffeePhotoAnalysis(
    '```json\n{"suspectedCategory":"opt","targetId":"coffee_rust_01","suspectedName":"Dugaan Karat","confidenceLabel":"Sedang","visualObservations":[],"immediateFieldSteps":["  Cek balik daun  "]}\n```',
  );
  assert.equal(fenced.targetId, 'unknown');
  assert.equal(fenced.confidenceLabel, 'Sedang');
  assert.ok(fenced.visualObservations.length >= 1);
  assert.deepEqual(fenced.immediateFieldSteps, ['Cek balik daun']);

  const defFallback = parseCoffeePhotoAnalysis(
    JSON.stringify({
      suspectedCategory: '',
      targetId: 'def_mg',
      suspectedName: 'Defisiensi Magnesium',
      confidenceLabel: 'invalid',
      visualObservations: ['Klorosis antar tulang daun tua'],
      immediateFieldSteps: [],
    }),
  );
  assert.equal(defFallback.suspectedCategory, 'deficiency');
  assert.equal(defFallback.confidenceLabel, 'Rendah');
  assert.ok(defFallback.immediateFieldSteps.length >= 1);
});


