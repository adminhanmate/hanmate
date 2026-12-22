type AvatarEnv = { DB: D1Database; AVATARS?: R2Bucket };

const DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

// Giới hạn kích thước ảnh lưu thẳng trong D1 (data URL). Frontend đã thu ảnh về 256px webp
// (thường 10–40KB); ảnh Google mặc định 96px.
export const MAX_INLINE_AVATAR_LENGTH = 350_000;

export function parseAvatarDataUrl(value: string): { contentType: string; bytes: Uint8Array } | null {
  const match = value.match(DATA_URL_PATTERN);
  if (!match || value.length > MAX_INLINE_AVATAR_LENGTH) return null;
  try {
    const binary = atob(match[2]);
    return {
      contentType: `image/${match[1]}`,
      bytes: Uint8Array.from(binary, (character) => character.charCodeAt(0)),
    };
  } catch {
    return null;
  }
}

export function toAvatarDataUrl(contentType: string, bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

async function shortHash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Giá trị avatar_key gửi cho backend:
 * - Ảnh lưu trong D1 (data URL) → khóa ảo "avatars/<id>/inline-<hash>" để backend dựng link
 *   /api/v1/auth/avatar/<id>?v=... (hash đổi khi đổi ảnh nên cache trình duyệt không bị cũ),
 *   và không phải gửi cả ảnh base64 trong mọi response đăng nhập.
 * - Khóa R2 khi worker không có R2 → null (ảnh không tải được; đăng nhập Google sẽ lưu lại ảnh).
 */
export async function publicAvatarKey(
  env: AvatarEnv,
  userId: string,
  avatarKey: unknown,
): Promise<unknown> {
  if (typeof avatarKey !== "string") return avatarKey;
  if (avatarKey.startsWith("data:image/")) {
    return `avatars/${userId}/inline-${await shortHash(avatarKey)}`;
  }
  if (avatarKey.startsWith("avatars/") && !env.AVATARS) return null;
  return avatarKey;
}

export async function migrateLegacyAvatar(
  env: AvatarEnv,
  userId: string,
  avatarData: string,
): Promise<string | null> {
  if (!env.AVATARS) return null;
  const match = avatarData.match(DATA_URL_PATTERN);
  if (!match || avatarData.length > MAX_INLINE_AVATAR_LENGTH) return null;
  const key = `avatars/${userId}/legacy-${crypto.randomUUID()}.${match[1]}`;
  try {
    const binary = atob(match[2]);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    await env.AVATARS.put(key, bytes, {
      httpMetadata: { contentType: `image/${match[1]}`, cacheControl: "public, max-age=31536000, immutable" },
    });
    const result = await env.DB.prepare(`
      UPDATE users SET avatar_key = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND avatar_key = ? AND deleted_at IS NULL
    `).bind(key, userId, avatarData).run();
    if (!result.meta.changes) {
      await env.AVATARS.delete(key);
      return null;
    }
    return key;
  } catch {
    await env.AVATARS.delete(key).catch(() => undefined);
    return null;
  }
}
