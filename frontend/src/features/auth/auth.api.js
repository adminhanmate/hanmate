import { handleResponse } from '../../services/api/response';

const BASE_URL = `${import.meta.env.VITE_API_BASE_URL}/v1/auth`;
const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'X-Requested-With': 'HanMate',
};
export const ACCESS_TOKEN_REFRESHED_EVENT = 'hanmate:access-token-refreshed';

async function post(path, body, options = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { ...JSON_HEADERS, ...(options.headers || {}) },
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handleResponse(res);
}

export async function requestRegistrationOtpApi({ fullName, email, password }) {
  return post('/register/request-otp', { fullName, email: email.trim(), password });
}

export async function verifyRegistrationOtpApi(email, otp) {
  return post('/register/verify-otp', { email: email.trim(), otp });
}

function normalizeAuthResponse(data) {
  if (!data) return data;
  const user = data.user || data;
  const roles = Array.isArray(user.roles) ? user.roles : [];
  const role = user.role || (roles.includes('ADMIN') ? 'ADMIN' : roles.includes('TEACHER') ? 'TEACHER' : 'USER');
  return { ...data, ...user, role };
}

export async function loginApi({ email, password }) {
  return normalizeAuthResponse(await post('/login', { email, password }));
}

// Backend production chạy Render free: khi "ngủ" có thể mất 30-60s để khởi động.
// Không được huỷ refresh quá sớm: nếu server vẫn xoay vòng token sau khi trình duyệt
// đã huỷ request, cookie mới sẽ bị mất và lần refresh kế tiếp bị coi là dùng lại token.
const REFRESH_TIMEOUT_MS = 60_000;
const REFRESH_LOCK_NAME = 'hanmate-auth-refresh';
let refreshInFlight = null;

async function requestRefresh() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${BASE_URL}/refresh`, {
      method: 'POST',
      headers: { 'X-Requested-With': 'HanMate' },
      credentials: 'include',
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error('Máy chủ phản hồi quá lâu khi kiểm tra phiên đăng nhập.');
      timeoutError.status = 408;
      throw timeoutError;
    }
    // Lỗi mạng (TypeError) - đánh dấu để phân biệt với "phiên không hợp lệ".
    error.status = error.status ?? 0;
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
  if (res.status === 401) return null;
  return normalizeAuthResponse(await handleResponse(res));
}

/**
 * Làm mới access token bằng refresh cookie.
 *
 * Refresh token chỉ dùng được MỘT lần (mỗi lần refresh sẽ cấp token mới); gửi cùng
 * một token hai lần bị backend coi là dùng lại và có thể thu hồi phiên. Vì vậy:
 * - Trong một tab: các lời gọi đồng thời dùng chung một request.
 * - Giữa các tab: Web Locks bảo đảm lần lượt từng tab, tab sau dùng cookie mới của tab trước.
 *
 * Trả về null khi phiên không còn hợp lệ (401). Ném lỗi (có `status`) khi lỗi tạm thời
 * (mạng, timeout, 429, 5xx) hoặc tài khoản bị khóa (403).
 */
export function refreshApi() {
  if (!refreshInFlight) {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const run = locks?.request
      ? locks.request(REFRESH_LOCK_NAME, () => requestRefresh())
      : requestRefresh();
    refreshInFlight = run.finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/** Lỗi refresh tạm thời (không có nghĩa là phiên đăng nhập đã hết) - nên thử lại. */
export function isTransientAuthError(error) {
  const status = error?.status;
  return status === undefined || status === 0 || status === 408 || status === 429 || status >= 500;
}

export async function googleLoginApi(idToken) {
  return normalizeAuthResponse(await post('/google', { idToken }));
}

export async function forgotPasswordApi(email) {
  return post('/forgot-password/request-otp', { email: email.trim() });
}

export async function verifyForgotPasswordOtpApi(email, otp) {
  return post('/forgot-password/verify-otp', { email: email.trim(), otp });
}

export async function resetPasswordApi(token, newPassword) {
  return post('/forgot-password/reset', { token, newPassword });
}

export async function heartbeatApi(accessToken) {
  const res = await fetch(`${BASE_URL}/heartbeat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'HanMate' },
    credentials: 'include',
  });
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function changeFullNameApi(accessToken, fullName) {
  const res = await fetch(`${BASE_URL}/change-full-name`, {
    method: 'POST', headers: { ...JSON_HEADERS, Authorization: `Bearer ${accessToken}` },
    credentials: 'include', body: JSON.stringify({ fullName }),
  });
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function changeAvatarApi(accessToken, avatarKey) {
  const res = await fetch(`${BASE_URL}/avatar`, {
    method: 'POST',
    headers: { ...JSON_HEADERS, Authorization: `Bearer ${accessToken}` },
    credentials: 'include',
    body: JSON.stringify({ avatarKey }),
  });
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function changePasswordApi(accessToken, currentPassword, newPassword) {
  const res = await fetch(`${BASE_URL}/change-password`, {
    method: 'POST', headers: { ...JSON_HEADERS, Authorization: `Bearer ${accessToken}` },
    credentials: 'include', body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function deleteAccountApi(accessToken, credentials) {
  const res = await fetch(`${BASE_URL}/delete-account`, {
    method: 'POST', headers: { ...JSON_HEADERS, Authorization: `Bearer ${accessToken}` },
    credentials: 'include', body: JSON.stringify(credentials),
  });
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function logoutApi() {
  const res = await fetch(`${BASE_URL}/logout`, {
    method: 'POST', headers: { 'X-Requested-With': 'HanMate' }, credentials: 'include',
  });
  if (!res.ok) {
    const error = new Error(`Đăng xuất thất bại (${res.status}).`);
    error.status = res.status;
    throw error;
  }
  return null;
}

const DEFAULT_MAX_ACTIVE_SESSIONS = 5;

/** { sessions, maxActiveSessions } - giới hạn thiết bị do backend trả về. */
function normalizeSessionList(data) {
  const max = Number(data?.maxActiveSessions);
  return {
    sessions: Array.isArray(data?.sessions) ? data.sessions : [],
    maxActiveSessions: Number.isFinite(max) && max > 0 ? max : DEFAULT_MAX_ACTIVE_SESSIONS,
  };
}

export async function loginSessionsApi(accessToken) {
  const res = await fetch(`${BASE_URL}/sessions`, {
    method: 'GET', headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'HanMate' }, credentials: 'include',
  });
  return normalizeSessionList(await handleResponse(res));
}

export async function revokeLoginSessionApi(accessToken, sessionId) {
  const res = await fetch(`${BASE_URL}/sessions/${sessionId}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'HanMate' }, credentials: 'include',
  });
  return handleResponse(res);
}

export async function revokeOtherLoginSessionsApi(accessToken) {
  const res = await fetch(`${BASE_URL}/sessions/revoke-others`, {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'HanMate' }, credentials: 'include',
  });
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function managedStudentSessionsApi(accessToken, userId, viewerRole) {
  const basePath = viewerRole === 'ADMIN' ? '/admin/users' : '/teacher/students';
  const res = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}${basePath}/${encodeURIComponent(userId)}/sessions`,
    {
      headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'HanMate' },
      credentials: 'include',
    },
  );
  return normalizeSessionList(await handleResponse(res));
}

export async function revokeManagedStudentSessionApi(accessToken, userId, sessionId, viewerRole) {
  const basePath = viewerRole === 'ADMIN' ? '/admin/users' : '/teacher/students';
  const res = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}${basePath}/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}`, 'X-Requested-With': 'HanMate' },
      credentials: 'include',
    },
  );
  if (res.status === 204) return null;
  return handleResponse(res);
}

export async function endManagedStudentExamApi(accessToken, userId, viewerRole) {
  const basePath = viewerRole === 'ADMIN' ? '/admin/users' : '/teacher/students';
  const res = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}${basePath}/${encodeURIComponent(userId)}/exam/end`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Requested-With': 'HanMate',
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify({}),
    },
  );
  return handleResponse(res);
}
