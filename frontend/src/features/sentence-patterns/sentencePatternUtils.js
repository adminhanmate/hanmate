/** `sub` (mã người dùng) trong access token — để biết cấu trúc nào do chính mình tạo. */
export function tokenSubject(accessToken) {
  try {
    const payload = accessToken?.split('.')[1];
    if (!payload) return null;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json).sub ?? null;
  } catch {
    return null;
  }
}

const USER_FACING_STATUSES = new Set([403, 409, 422]);

/**
 * Thông báo lỗi dễ hiểu cho form cấu trúc câu. Lỗi kiểm tra của dịch vụ AI (422) đã là
 * tiếng Việt ("Mẫu cần ít nhất một từ cố định…") nên hiển thị nguyên văn cho cả giáo viên.
 */
export function patternErrorMessage(error, fallback) {
  // Lỗi hệ thống (503…) giữ thông báo chung theo vai trò của aiErrors, không lộ chi tiết kỹ thuật.
  if (!USER_FACING_STATUSES.has(error?.status)) return error?.message || fallback;
  const detail = error?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const message = detail[0]?.msg;
    if (typeof message === 'string' && message.trim()) {
      return message.replace(/^Value error,\s*/i, '');
    }
  }
  return error?.message || fallback;
}
