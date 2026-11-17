import assert from 'node:assert/strict';
import test from 'node:test';
import { isRecentlyOnline, parsePresenceTimestamp } from './presence.js';

test('parses timezone-less D1 timestamps as UTC', () => {
  const now = Date.parse('2026-11-17T16:12:22Z');

  assert.equal(isRecentlyOnline('2026-11-17 16:07:22', now), true);
  assert.equal(parsePresenceTimestamp('2026-11-17 16:07:22'), Date.parse('2026-11-17T16:07:22Z'));
});

test('rejects stale, future, and invalid activity timestamps', () => {
  const now = Date.parse('2026-11-17T16:12:22Z');

  assert.equal(isRecentlyOnline('2026-11-17 16:01:22', now), false);
  assert.equal(isRecentlyOnline('2026-11-17T16:13:22Z', now), false);
  assert.equal(isRecentlyOnline('not-a-timestamp', now), false);
});
