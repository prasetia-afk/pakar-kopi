import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import vercelApiHandler from '../../api/index';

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

    const unknownRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(unknownRes.status, 404);
    const unknownJson = (await unknownRes.json()) as { error: string };
    assert.ok(unknownJson.error.includes('tidak ditemukan'));
  });
});
