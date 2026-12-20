import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vercelApiHandler from '../../api/index';
import { onRequest as cfOnRequest } from '../../functions/api/[[path]]';
import { parseCoffeePhotoAnalysis } from './apiHandlers';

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

test('single Vercel api/index.ts routes health, researcher, validation, and 404 JSON cleanly', async () => {
  await withTestServer(async (baseUrl) => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { ok: boolean };
    assert.equal(healthJson.ok, true);

    const statusRes = await fetch(`${baseUrl}/api/researcher/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { configured: boolean; source: string };
    assert.equal(typeof statusJson.configured, 'boolean');
    assert.ok(['env', 'claimed', 'unset'].includes(statusJson.source));

    const verifyRes = await fetch(`${baseUrl}/api/researcher/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong-password' }),
    });
    assert.ok([401, 412, 429].includes(verifyRes.status));

    const badRegRes = await fetch(`${baseUrl}/api/wilayah/regencies/abc`);
    assert.equal(badRegRes.status, 400);

    const badMapsRes = await fetch(`${baseUrl}/api/maps/resolve?url=https://evil.example.com`);
    assert.equal(badMapsRes.status, 400);

    const badPhotoRes = await fetch(`${baseUrl}/api/coffee-doctor/analyze-photo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: '', mimeType: 'image/jpeg' }),
    });
    assert.ok([400, 503].includes(badPhotoRes.status));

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

test('Cloudflare Pages adapter functions/api/[[path]].ts returns JSON for API routes and 404 JSON for unknown routes', async () => {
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
  assert.equal(statusRes.status, 200);
  const statusJson = (await statusRes.json()) as { configured: boolean; serverless: boolean };
  assert.equal(typeof statusJson.configured, 'boolean');
  assert.equal(statusJson.serverless, true);

  const badRegRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/wilayah/regencies/bad'),
    env: cfEnv,
  });
  assert.equal(badRegRes.status, 400);

  const badPhotoRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/coffee-doctor/analyze-photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: '' }),
    }),
    env: cfEnv,
  });
  assert.ok([400, 503].includes(badPhotoRes.status));
  assert.ok(badPhotoRes.headers.get('content-type')?.includes('application/json'));

  const unknownRes = await cfOnRequest({
    request: new Request('https://pakar-kopi.pages.dev/api/nonexistent'),
    env: cfEnv,
  });
  assert.equal(unknownRes.status, 404);
  const unknownJson = (await unknownRes.json()) as { error: string };
  assert.ok(unknownJson.error.includes('tidak ditemukan'));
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

