import assert from 'node:assert/strict';
import test from 'node:test';
import { getRefreshDelayMs, getTokenExpiryMs } from './tokenExpiry.js';

function fakeJwt(payload) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

test('reads exp claim as milliseconds', () => {
  assert.equal(getTokenExpiryMs(fakeJwt({ sub: 'u1', exp: 1_800_000_000 })), 1_800_000_000_000);
});

test('returns null for malformed tokens', () => {
  assert.equal(getTokenExpiryMs('not-a-jwt'), null);
  assert.equal(getTokenExpiryMs(null), null);
  assert.equal(getTokenExpiryMs('a.%%%.c'), null);
  assert.equal(getTokenExpiryMs(fakeJwt({ sub: 'u1' })), null);
});

test('schedules refresh one minute before expiry', () => {
  const now = Date.parse('2026-12-22T10:00:00Z');
  const token = fakeJwt({ exp: (now + 15 * 60_000) / 1000 });
  assert.equal(getRefreshDelayMs(token, now), 14 * 60_000);
});

test('refreshes soon (not immediately in a loop) when token is almost or already expired', () => {
  const now = Date.parse('2026-12-22T10:00:00Z');
  assert.equal(getRefreshDelayMs(fakeJwt({ exp: (now + 10_000) / 1000 }), now), 5_000);
  assert.equal(getRefreshDelayMs(fakeJwt({ exp: (now - 60_000) / 1000 }), now), 5_000);
});

test('falls back to 13 minutes when exp is unreadable', () => {
  assert.equal(getRefreshDelayMs('opaque-token'), 13 * 60_000);
});
