// Đọc thời điểm hết hạn của access token (JWT) để làm mới TRƯỚC khi hết hạn,
// thay vì đợi API trả 401. Chỉ đọc payload (không xác thực chữ ký - việc đó do backend làm).

const DEFAULT_LEAD_MS = 60_000; // làm mới sớm 1 phút trước khi hết hạn
const MIN_DELAY_MS = 5_000;
const FALLBACK_DELAY_MS = 13 * 60_000; // backend cấp token 15 phút

function decodeBase64Url(segment) {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Thời điểm hết hạn (ms since epoch) theo claim `exp`, hoặc null nếu không đọc được. */
export function getTokenExpiryMs(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(decodeBase64Url(parts[1]));
    return Number.isFinite(payload?.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Sau bao lâu (ms) nên làm mới token này. */
export function getRefreshDelayMs(token, now = Date.now(), leadMs = DEFAULT_LEAD_MS) {
  const expiresAt = getTokenExpiryMs(token);
  if (expiresAt === null) return FALLBACK_DELAY_MS;
  return Math.max(MIN_DELAY_MS, expiresAt - now - leadMs);
}
