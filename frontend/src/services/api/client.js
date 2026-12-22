import { handleResponse } from './response';
import { xhrRequestWithProgress } from './xhrRequest';
import {
  ACCESS_TOKEN_REFRESHED_EVENT,
  refreshApi,
} from '../../features/auth/auth.api';
// Hàm fetch dùng chung cho các API cần accessToken (Authorization: Bearer ...).

const API_BASE = import.meta.env.VITE_API_BASE_URL;

/**
 * Gửi request; nếu backend trả 401 (access token vừa hết hạn) thì làm mới token
 * một lần, báo cho AuthContext token mới, rồi gửi lại. Không refresh được thì
 * trả về response 401 ban đầu để nơi gọi xử lý như cũ.
 */
async function sendWithTokenRefresh(send, accessToken) {
  const response = await send(accessToken);
  if (response.status !== 401) return response;

  let session;
  try {
    session = await refreshApi();
  } catch {
    return response;
  }
  if (!session?.accessToken) return response;

  window.dispatchEvent(
    new CustomEvent(ACCESS_TOKEN_REFRESHED_EVENT, {
      detail: { accessToken: session.accessToken },
    }),
  );
  return send(session.accessToken);
}

export async function authFetch(path, accessToken, options = {}) {
  const res = await sendWithTokenRefresh(
    (token) => fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
      credentials: 'include',
    }),
    accessToken,
  );
  return handleResponse(res);
}

// Dùng khi cần gửi file (multipart/form-data), vd upload tài liệu
// nghe/nói/đọc/viết của bài học. KHÔNG set header Content-Type ở đây - để
// trình duyệt tự thêm "multipart/form-data; boundary=..." tương ứng với
// FormData, nếu set tay sẽ thiếu boundary và backend không đọc được file.
export async function authFetchForm(path, accessToken, formData, options = {}) {
  const res = await sendWithTokenRefresh(
    (token) => xhrRequestWithProgress(`${API_BASE}${path}`, {
      ...options,
      method: options.method || 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
      body: formData,
      credentials: 'include',
    }),
    accessToken,
  );
  return handleResponse(res);
}
