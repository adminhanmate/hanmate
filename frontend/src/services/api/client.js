import { handleResponse } from './response';
import { xhrRequestWithProgress } from './xhrRequest';
// Hàm fetch dùng chung cho các API cần accessToken (Authorization: Bearer ...).

const API_BASE = import.meta.env.VITE_API_BASE_URL;

export async function authFetch(path, accessToken, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...options.headers,
    },
    credentials: 'include',
  });
  return handleResponse(res);
}

// Dùng khi cần gửi file (multipart/form-data), vd upload tài liệu
// nghe/nói/đọc/viết của bài học. KHÔNG set header Content-Type ở đây - để
// trình duyệt tự thêm "multipart/form-data; boundary=..." tương ứng với
// FormData, nếu set tay sẽ thiếu boundary và backend không đọc được file.
export async function authFetchForm(path, accessToken, formData, options = {}) {
  const res = await xhrRequestWithProgress(`${API_BASE}${path}`, {
    ...options,
    method: options.method || 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...options.headers,
    },
    body: formData,
    credentials: 'include',
  });
  return handleResponse(res);
}
