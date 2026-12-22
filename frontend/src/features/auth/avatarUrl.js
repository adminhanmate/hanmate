// Backend trả avatarUrl dạng đường dẫn tương đối ("/api/v1/auth/avatar/<id>?v=...").
// Ở production frontend (Cloudflare Pages) và backend (Render) khác domain, nên phải
// gắn origin của API vào; nếu không trình duyệt sẽ tải nhầm trang HTML của Pages.

/**
 * @param {string | null | undefined} url avatarUrl backend trả về
 * @param {string | undefined} apiBase VITE_API_BASE_URL, ví dụ "https://x.onrender.com/api" hoặc "/api"
 * @returns {string} URL tuyệt đối dùng được cho <img src>, hoặc chuỗi rỗng
 */
export function resolveAvatarUrl(url, apiBase = import.meta.env?.VITE_API_BASE_URL) {
  if (!url) return '';
  const value = String(url);
  // Ảnh Google, data URL, blob... đã dùng được trực tiếp.
  if (!value.startsWith('/') || value.startsWith('//')) return value;
  if (!apiBase || !/^https?:\/\//i.test(apiBase)) return value;
  try {
    return new URL(value, apiBase).toString();
  } catch {
    return value;
  }
}
