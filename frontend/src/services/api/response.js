/** Số giây phải chờ từ header Retry-After (dạng số giây hoặc ngày HTTP), null nếu không có. */
export function parseRetryAfter(res) {
  const value = res.headers.get('retry-after');
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return null;
}

export async function handleResponse(res) {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    let message = (isJson && data?.message) || `Lỗi ${res.status}: ${res.statusText}`;
    const retryAfter = res.status === 429 ? parseRetryAfter(res) : null;
    if (res.status === 429) {
      // Cho người dùng biết cụ thể phải chờ bao lâu thay vì "thử lại sau" chung chung.
      message = retryAfter
        ? `Quá nhiều yêu cầu. Vui lòng thử lại sau ${retryAfter} giây.`
        : 'Quá nhiều yêu cầu. Vui lòng chờ một chút rồi thử lại.';
    }
    const error = new Error(message);
    error.status = res.status;
    if (retryAfter !== null) error.retryAfter = retryAfter;
    if (isJson) {
      error.code = data?.code;
      error.resetToken = data?.resetToken;
      error.data = data;
    }
    throw error;
  }
  return data;
}
