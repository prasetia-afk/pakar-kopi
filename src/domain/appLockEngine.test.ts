import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PIN_COOLDOWN_MS,
  PIN_MAX_ATTEMPTS,
  base64UrlToBytes,
  bytesToBase64Url,
  clearFailedPinAttempts,
  derivePinHash,
  generateSaltHex,
  getLockoutRemainingMs,
  isValidPin,
  recordFailedPinAttempt,
  verifyPinAgainstConfig,
  type AppLockConfig,
} from './appLockEngine';
import {
  canFlushOutboxForMember,
  isOfflineOrNetworkError,
  sanitizeForLocalCache,
} from '../lib/offlineWorkspaceCache';

test('isValidPin accepts strictly 4 digits', () => {
  assert.equal(isValidPin('1234'), true);
  assert.equal(isValidPin('0009'), true);
  assert.equal(isValidPin('123'), false);
  assert.equal(isValidPin('12345'), false);
  assert.equal(isValidPin('12ab'), false);
});

test('salted SHA-256 PIN hashing verifies matching PIN and rejects mismatch', async () => {
  const salt = generateSaltHex();
  const pinHash = await derivePinHash('4829', salt);
  assert.equal(pinHash.length, 64);

  const cfg: Pick<AppLockConfig, 'pinHash' | 'pinSalt'> = { pinHash, pinSalt: salt };
  assert.equal(await verifyPinAgainstConfig('4829', cfg), true);
  assert.equal(await verifyPinAgainstConfig('4820', cfg), false);
});

test('brute-force cooldown triggers after 5 wrong attempts and resets after clear', async () => {
  const salt = generateSaltHex();
  const pinHash = await derivePinHash('1111', salt);
  let cfg: AppLockConfig = {
    enabled: true,
    pinHash,
    pinSalt: salt,
    biometricEnabled: false,
    lockOnBackground: false,
    failedAttempts: 0,
    lockedUntilMs: 0,
    updatedAtIso: new Date(1000).toISOString(),
  };

  for (let i = 1; i < PIN_MAX_ATTEMPTS; i += 1) {
    cfg = recordFailedPinAttempt(cfg, 1000 + i);
    assert.equal(getLockoutRemainingMs(cfg, 1000 + i), 0);
  }

  cfg = recordFailedPinAttempt(cfg, 2000);
  assert.equal(getLockoutRemainingMs(cfg, 2000), PIN_COOLDOWN_MS);
  assert.equal(getLockoutRemainingMs(cfg, 2000 + PIN_COOLDOWN_MS + 1), 0);

  cfg = clearFailedPinAttempts(cfg, 5000);
  assert.equal(cfg.failedAttempts, 0);
  assert.equal(cfg.lockedUntilMs, 0);
});

test('base64url helpers roundtrip WebAuthn binary IDs cleanly', () => {
  const raw = new Uint8Array([0, 255, 16, 42, 128, 7]);
  const encoded = bytesToBase64Url(raw);
  const decoded = base64UrlToBytes(encoded);
  assert.deepEqual(Array.from(decoded), Array.from(raw));
});

test('offline sync discipline gate blocks suspended members on reconnect while keeping online approved gate open', () => {
  assert.deepEqual(
    canFlushOutboxForMember({ isOnline: false, isDemoMode: false, approvalStatus: 'approved' }),
    { allowed: false, reason: 'offline' }
  );
  assert.deepEqual(
    canFlushOutboxForMember({ isOnline: true, isDemoMode: false, approvalStatus: 'suspended' }),
    { allowed: false, reason: 'suspended' }
  );
  assert.deepEqual(
    canFlushOutboxForMember({ isOnline: true, isDemoMode: false, approvalStatus: 'approved' }),
    { allowed: true }
  );
});

test('isOfflineOrNetworkError distinguishes network outages from permission-denied rejections', () => {
  assert.equal(isOfflineOrNetworkError(new Error('Failed to get document because the client is offline')), true);
  assert.equal(isOfflineOrNetworkError(new Error('7 PERMISSION_DENIED: Missing or insufficient permissions')), false);

  const sanitized = sanitizeForLocalCache({
    id: 'blk_1',
    createdAt: { toDate: () => new Date('2026-12-01T00:00:00.000Z') },
    nested: undefined,
    amount: 50000,
  });
  assert.equal(sanitized.id, 'blk_1');
  assert.equal(sanitized.createdAt, '2026-12-01T00:00:00.000Z');
  assert.equal('nested' in sanitized, false);
});
