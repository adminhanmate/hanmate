export const ONLINE_THRESHOLD_MS = 10 * 60 * 1000;

export function parsePresenceTimestamp(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;

  // D1 CURRENT_TIMESTAMP is UTC but has no timezone suffix.
  const sqliteTimestamp = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(value);
  const normalized = sqliteTimestamp ? `${sqliteTimestamp[1]}T${sqliteTimestamp[2]}Z` : value;
  const timestamp = Date.parse(normalized);

  return Number.isFinite(timestamp) ? timestamp : null;
}

export function isRecentlyOnline(lastSeenAt, now = Date.now()) {
  const timestamp = parsePresenceTimestamp(lastSeenAt);
  if (timestamp === null) return false;

  const elapsed = now - timestamp;
  return elapsed >= 0 && elapsed <= ONLINE_THRESHOLD_MS;
}
