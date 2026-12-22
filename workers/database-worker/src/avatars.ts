type AvatarEnv = { DB: D1Database; AVATARS?: R2Bucket };

export async function migrateLegacyAvatar(
  env: AvatarEnv,
  userId: string,
  avatarData: string,
): Promise<string | null> {
  if (!env.AVATARS) return null;
  const match = avatarData.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || avatarData.length > 350_000) return null;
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
