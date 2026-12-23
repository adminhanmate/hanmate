import { handleProfileAndCourseRoutes } from "./courses";
import { handleClassRoutes } from "./classes";
import { handleAdminRoutes } from "./admin";
import { hasUserExamLockColumn } from "./database-schema";
import { migrateLegacyAvatar, parseAvatarDataUrl, publicAvatarKey } from "./avatars";

interface Env extends Cloudflare.Env {
  API_SECRET: string;
  AVATARS?: R2Bucket;
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function isAuthorized(request: Request, env: Env): Promise<boolean> {
  const expectedSecret = env.API_SECRET;
  const authorization = request.headers.get("Authorization") ?? "";

  if (!expectedSecret || !authorization.startsWith("Bearer ")) return false;

  const suppliedSecret = authorization.slice(7);
  if (!suppliedSecret || suppliedSecret.length > 1024) return false;

  // Compare fixed-length SHA-256 digests to avoid a direct string comparison.
  const encoder = new TextEncoder();
  const [expectedDigest, suppliedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expectedSecret)),
    crypto.subtle.digest("SHA-256", encoder.encode(suppliedSecret)),
  ]);

  const expected = new Uint8Array(expectedDigest);
  const supplied = new Uint8Array(suppliedDigest);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected[index] ^ supplied[index];
  }
  return difference === 0;
}

function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;

  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  if (contentLength > 16_384) return null;

  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > 16_384) return null;
    const body: unknown = JSON.parse(rawBody);
    if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function getPublicUser(env: Env, userId: string): Promise<Record<string, unknown> | null> {
  const examLockAvailable = await hasUserExamLockColumn(env.DB);
  const user = await env.DB.prepare(`
    SELECT
      id,
      email,
      full_name,
      avatar_key,
      password_change_required AS passwordChangeRequired,
      ${examLockAvailable ? "exam_locked" : "0"} AS examLocked,
      CASE
        WHEN google_id IS NOT NULL AND password_hash IS NOT NULL THEN 'BOTH'
        WHEN google_id IS NOT NULL THEN 'GOOGLE'
        ELSE 'LOCAL'
      END AS authProvider,
      email_verified,
      status,
      locked_at,
      lock_reason,
      created_at,
      updated_at,
      deleted_at
    FROM users
    WHERE id = ?
    LIMIT 1
  `).bind(userId).first<Record<string, unknown>>();

  if (!user) return null;

  if (typeof user.avatar_key === "string" && user.avatar_key.startsWith("data:image/")) {
    const migratedKey = await migrateLegacyAvatar(env, userId, user.avatar_key);
    if (migratedKey) user.avatar_key = migratedKey;
  }
  user.avatar_key = await publicAvatarKey(env, userId, user.avatar_key);

  const roles = await env.DB.prepare(`
    SELECT r.name
    FROM roles r
    INNER JOIN user_roles ur ON ur.role_id = r.id
    WHERE ur.user_id = ?
    ORDER BY r.name
  `).bind(userId).all<{ name: string }>();

  return {
    ...user,
    roles: roles.results.map((role) => role.name),
  };
}

function isValidId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

function isValidDeviceId(value: unknown): value is string {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isValidTokenHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function isValidExpiry(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.getTime() > Date.now()
    && date.getTime() <= Date.now() + 7 * 24 * 60 * 60 * 1000 + 60_000;
}

async function revokeSession(env: Env, sessionId: string, reason: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`
      UPDATE user_sessions
      SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
          revoke_reason = COALESCE(revoke_reason, ?)
      WHERE id = ?
    `).bind(reason, sessionId),
    env.DB.prepare(`
      UPDATE refresh_tokens
      SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
      WHERE session_id = ? AND used_at IS NULL
    `).bind(sessionId),
  ]);
}

/**
 * Khoảng ân hạn cho refresh token vừa được dùng hợp lệ.
 *
 * Một refresh token hợp lệ có thể bị gửi lại trong vài giây mà không phải do bị đánh cắp:
 * hai tab cùng refresh, React StrictMode chạy effect hai lần, hoặc trình duyệt huỷ request
 * (timeout khi Render đang khởi động) sau khi server đã xoay vòng token nên không nhận được
 * cookie mới. Trước đây mọi trường hợp như vậy đều thu hồi cả phiên -> người dùng bị đăng xuất.
 * Trong khoảng này ta cấp thêm một token mới cho CÙNG phiên thay vì thu hồi; quá khoảng này
 * vẫn coi là dùng lại token và thu hồi phiên như cũ.
 */
const REFRESH_REUSE_GRACE_SECONDS = 60;

/** Số phiên đã kết thúc (đăng xuất/hết hạn) gần nhất hiển thị trong lịch sử thiết bị. */
const SESSION_HISTORY_LIMIT = 5;

async function issueGraceRefreshToken(
  env: Env,
  sessionId: string,
  newTokenId: string,
  newTokenHash: string,
  newExpiresAt: string,
): Promise<boolean> {
  // Mỗi phiên chỉ được có MỘT refresh token còn hiệu lực (idx_refresh_tokens_one_active),
  // nên token đang hiệu lực (vd: token mà request trước đã nhận nhưng trình duyệt có thể
  // không lưu được) được đánh dấu "đã dùng" và nối sang token mới. Nếu nó bị gửi lại
  // trong khoảng ân hạn thì vẫn đi theo nhánh này; quá khoảng ân hạn thì bị thu hồi.
  const [, inserted] = await env.DB.batch([
    env.DB.prepare(`
      UPDATE refresh_tokens
      SET used_at = CURRENT_TIMESTAMP
      WHERE session_id = ?
        AND used_at IS NULL
        AND revoked_at IS NULL
        AND EXISTS (
          SELECT 1 FROM user_sessions s
          WHERE s.id = refresh_tokens.session_id
            AND s.revoked_at IS NULL
            AND julianday(s.expires_at) > julianday('now')
        )
    `).bind(sessionId),
    env.DB.prepare(`
      INSERT INTO refresh_tokens (id, session_id, token_hash, expires_at)
      SELECT ?, s.id, ?, ?
      FROM user_sessions s
      WHERE s.id = ?
        AND s.revoked_at IS NULL
        AND julianday(s.expires_at) > julianday('now')
    `).bind(newTokenId, newTokenHash, newExpiresAt, sessionId),
    env.DB.prepare(`
      UPDATE refresh_tokens
      SET replaced_by = ?
      WHERE session_id = ?
        AND id <> ?
        AND used_at IS NOT NULL
        AND replaced_by IS NULL
        AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM refresh_tokens t WHERE t.id = ?)
    `).bind(newTokenId, sessionId, newTokenId, newTokenId),
    env.DB.prepare(`
      UPDATE user_sessions
      SET last_used_at = CURRENT_TIMESTAMP,
          expires_at = ?
      WHERE id = ?
        AND revoked_at IS NULL
        AND EXISTS (SELECT 1 FROM refresh_tokens WHERE id = ? AND session_id = user_sessions.id)
    `).bind(newExpiresAt, sessionId, newTokenId),
  ]);
  return Number(inserted.meta?.changes ?? 0) === 1;
}

async function getSessionUser(env: Env, userId: string): Promise<Record<string, unknown> | null> {
  const user = await getPublicUser(env, userId);
  if (!user || user.deleted_at !== null || user.status !== "ACTIVE") return null;
  return user;
}

async function revokeUserSessions(env: Env, userId: string, reason: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(`
      UPDATE user_sessions
      SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
          revoke_reason = COALESCE(revoke_reason, ?)
      WHERE user_id = ? AND revoked_at IS NULL
    `).bind(reason, userId),
    env.DB.prepare(`
      UPDATE refresh_tokens
      SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
      WHERE used_at IS NULL AND session_id IN (
        SELECT id FROM user_sessions WHERE user_id = ?
      )
    `).bind(userId),
  ]);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Public health check: verifies that the Worker can query D1.
    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS status").first<{ status: number }>();
        return json({
          success: true,
          message: "Database connection successful",
          database: result,
        });
      } catch {
        return json(
          { success: false, message: "Database connection failed" },
          500,
        );
      }
    }

    const avatarMatch = url.pathname.match(/^\/api\/v1\/avatars\/([A-Za-z0-9_-]{1,128})$/);
    if (avatarMatch && request.method === "GET") {
      const userId = avatarMatch[1];
      try {
        const user = await env.DB.prepare(`
          SELECT avatar_key FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1
        `).bind(userId).first<{ avatar_key: string | null }>();
        if (typeof user?.avatar_key === "string" && user.avatar_key.startsWith("data:image/")) {
          const migratedKey = await migrateLegacyAvatar(env, userId, user.avatar_key);
          if (migratedKey) user.avatar_key = migratedKey;
        }
        // Ảnh lưu thẳng trong D1 (tài khoản chưa bật R2).
        const inline = typeof user?.avatar_key === "string" && user.avatar_key.startsWith("data:image/")
          ? parseAvatarDataUrl(user.avatar_key)
          : null;
        if (inline) {
          return new Response(inline.bytes, {
            headers: {
              "Content-Type": inline.contentType,
              "Cache-Control": "public, max-age=31536000, immutable",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        if (!user?.avatar_key?.startsWith(`avatars/${userId}/`)) {
          return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
        }
        if (!env.AVATARS) {
          return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
        }
        const object = await env.AVATARS.get(user.avatar_key);
        if (!object) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
        const headers = new Headers();
        object.writeHttpMetadata(headers);
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(object.body, { headers });
      } catch {
        return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      }
    }

    // All backend data APIs require the shared service secret.
    if (!(await isAuthorized(request, env))) {
      return json({ success: false, message: "Unauthorized" }, 401);
    }

    // Authenticated health check for Spring Boot -> Worker -> D1.
    if (url.pathname === "/api/v1/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS status").first<{ status: number }>();
        return json({
          success: true,
          message: "Authenticated database connection successful",
          database: result,
        });
      } catch {
        return json(
          { success: false, message: "Database connection failed" },
          500,
        );
      }
    }

    // Create an account. This endpoint is for the trusted Spring Boot backend only.
    if (url.pathname === "/api/v1/users" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) {
        return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      }

      // These fields are controlled by dedicated backend workflows, not this endpoint.
      const protectedFields = ["status", "deleted_at", "locked_at", "lock_reason", "created_at", "updated_at"];
      if (protectedFields.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
        return json({ success: false, message: "Protected fields are not accepted" }, 400);
      }

      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
      const passwordHash = typeof body.password_hash === "string" ? body.password_hash : null;
      const googleId = typeof body.google_id === "string" ? body.google_id.trim() : null;
      const avatarKey = typeof body.avatar_key === "string" ? body.avatar_key.trim() : null;
      const emailVerified = body.email_verified === undefined ? false : body.email_verified;
      const passwordChangeRequired = body.password_change_required === undefined
        ? false
        : body.password_change_required;
      const userId = typeof body.id === "string" && body.id.trim()
        ? body.id.trim()
        : crypto.randomUUID();

      if (!isValidEmail(email)) {
        return json({ success: false, message: "Invalid email" }, 400);
      }
      if (!fullName || fullName.length > 150) {
        return json({ success: false, message: "Full name is required and must not exceed 150 characters" }, 400);
      }
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
        return json({ success: false, message: "Invalid user ID" }, 400);
      }
      if (passwordHash !== null && !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(passwordHash)) {
        return json({ success: false, message: "Password must be a BCrypt hash" }, 400);
      }
      if (googleId !== null && (!googleId || googleId.length > 255)) {
        return json({ success: false, message: "Invalid Google ID" }, 400);
      }
      if (passwordHash === null && !googleId) {
        return json({ success: false, message: "A password hash or Google ID is required" }, 400);
      }
      if (avatarKey !== null && avatarKey.length > 512) {
        return json({ success: false, message: "Avatar key is too long" }, 400);
      }
      if (typeof emailVerified !== "boolean") {
        return json({ success: false, message: "email_verified must be a boolean" }, 400);
      }
      if (typeof passwordChangeRequired !== "boolean"
        || (passwordChangeRequired && (!googleId || passwordHash === null || !emailVerified))) {
        return json({ success: false, message: "Invalid initial password settings" }, 400);
      }

      const roles = body.roles === undefined ? ["STUDENT"] : body.roles;
      const allowedRoles = new Set(["ADMIN", "TEACHER", "STUDENT"]);
      if (
        !Array.isArray(roles) ||
        roles.length < 1 ||
        roles.length > 3 ||
        roles.some((role) => typeof role !== "string" || !allowedRoles.has(role)) ||
        new Set(roles).size !== roles.length
      ) {
        return json({ success: false, message: "Invalid roles" }, 400);
      }

      try {
        const existingUser = await env.DB.prepare(`
          SELECT id FROM users WHERE email = ? COLLATE NOCASE LIMIT 1
        `).bind(email).first<{ id: string }>();

        if (existingUser) {
          return json({ success: false, message: "Email is already in use" }, 409);
        }

        const rolePlaceholders = roles.map(() => "?").join(", ");
        const roleResult = await env.DB.prepare(`
          SELECT id, name FROM roles WHERE name IN (${rolePlaceholders})
        `).bind(...roles).all<{ id: string; name: string }>();

        if (roleResult.results.length !== roles.length) {
          return json({ success: false, message: "Role configuration is unavailable" }, 500);
        }

        const statements = [
          env.DB.prepare(`
            INSERT INTO users (
              id, email, password_hash, google_id, full_name, avatar_key, email_verified,
              password_change_required, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
          `).bind(
            userId,
            email,
            passwordHash,
            googleId || null,
            fullName,
            avatarKey || null,
            emailVerified ? 1 : 0,
            passwordChangeRequired ? 1 : 0,
          ),
          ...roleResult.results.map((role) => env.DB.prepare(`
            INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)
          `).bind(userId, role.id)),
        ];

        await env.DB.batch(statements);
        const user = await getPublicUser(env, userId);
        return json({ success: true, user }, 201);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/UNIQUE constraint failed/i.test(message) || /PRIMARY KEY constraint failed/i.test(message)) {
          return json({ success: false, message: "Email or user ID is already in use" }, 409);
        }
        return json({ success: false, message: "Unable to create account" }, 500);
      }
    }

    // Get account by ID, including soft-deleted accounts for trusted recovery workflows.
    const userByIdMatch = url.pathname.match(/^\/api\/v1\/users\/([^/]+)$/);
    if (userByIdMatch && request.method === "GET") {
      let userId: string;
      try {
        userId = decodeURIComponent(userByIdMatch[1]);
      } catch {
        return json({ success: false, message: "Invalid user ID" }, 400);
      }

      if (!/^[A-Za-z0-9_-]{1,128}$/.test(userId)) {
        return json({ success: false, message: "Invalid user ID" }, 400);
      }

      try {
        const user = await getPublicUser(env, userId);
        if (!user) return json({ success: false, message: "User not found" }, 404);
        return json({ success: true, user });
      } catch {
        return json({ success: false, message: "Unable to retrieve account" }, 500);
      }
    }

    // Internal lookup needed by the email/password and Google login flows.
    // The password hash is returned only to the authenticated backend.
    if (url.pathname === "/api/v1/users/lookup-by-email" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) {
        return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      }

      if (typeof body.email !== "string" || !body.email.trim()) {
        return json({ success: false, message: "Email is required" }, 400);
      }

      const email = body.email.trim().toLowerCase();
      if (!isValidEmail(email)) {
        return json({ success: false, message: "Invalid email" }, 400);
      }

      try {
        const user = await env.DB.prepare(`
          SELECT
            id,
            email,
            password_hash,
            google_id,
            full_name,
            avatar_key,
            password_change_required,
            email_verified,
            status,
            locked_at,
            lock_reason,
            created_at,
            updated_at,
            deleted_at
          FROM users
          WHERE email = ? COLLATE NOCASE
          LIMIT 1
        `).bind(email).first<Record<string, unknown>>();

        if (!user) {
          return json({ success: true, user: null });
        }

        if (typeof user.avatar_key === "string" && user.avatar_key.startsWith("data:image/")) {
          const migratedKey = await migrateLegacyAvatar(env, String(user.id), user.avatar_key);
          if (migratedKey) user.avatar_key = migratedKey;
        }
        user.avatar_key = await publicAvatarKey(env, String(user.id), user.avatar_key);

        const userId = String(user.id);
        const roles = await env.DB.prepare(`
          SELECT r.name
          FROM roles r
          INNER JOIN user_roles ur ON ur.role_id = r.id
          WHERE ur.user_id = ?
          ORDER BY r.name
        `).bind(userId).all<{ name: string }>();

        return json({
          success: true,
          user: {
            ...user,
            roles: roles.results.map((role) => role.name),
          },
        });
      } catch {
        return json(
          { success: false, message: "Database query failed" },
          500,
        );
      }
    }

    if (url.pathname === "/api/v1/internal/auth/account/reactivate-google" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      const userId = body.userId;
      const googleId = body.googleId;
      if (!isValidId(userId) || typeof googleId !== "string" || !googleId.trim() || googleId.length > 255) {
        return json({ success: false, message: "Invalid account reactivation request" }, 400);
      }

      try {
        const result = await env.DB.prepare(`
          UPDATE users
          SET status = 'ACTIVE',
              locked_at = NULL,
              lock_reason = NULL,
              deleted_at = NULL,
              google_id = COALESCE(google_id, ?),
              email_verified = 1,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
            AND (deleted_at IS NOT NULL OR (deleted_at IS NULL AND status = 'ACTIVE'))
            AND (google_id IS NULL OR google_id = ?)
        `).bind(googleId, userId, googleId).run();
        if (Number(result.meta?.changes ?? 0) !== 1) {
          return json({ success: false, message: "Account cannot be restored or Google identity does not match" }, 409);
        }

        const user = await getPublicUser(env, userId);
        if (!user) return json({ success: false, message: "Account not found" }, 404);
        return json({ success: true, user });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/UNIQUE constraint failed/i.test(message)) {
          return json({ success: false, message: "Google account is already linked to another account" }, 409);
        }
        console.error("Unable to reactivate Google account", error);
        return json({ success: false, message: "Unable to reactivate account" }, 500);
      }
    }


    // Request an email OTP. Only the trusted Spring Boot backend can call this route.
    if (url.pathname === "/api/v1/internal/auth/otp/request" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);

      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const purpose = body.purpose;
      const codeHash = body.codeHash;
      const expiresAt = body.expiresAt;
      if (!isValidEmail(email) || (purpose !== "REGISTER" && purpose !== "PASSWORD_RESET")
        || !isValidTokenHash(codeHash) || !isValidExpiry(expiresAt)) {
        return json({ success: false, message: "Invalid OTP request" }, 400);
      }

      const fullName = purpose === "REGISTER" && typeof body.fullName === "string"
        ? body.fullName.trim() : null;
      const passwordHash = purpose === "REGISTER" && typeof body.passwordHash === "string"
        ? body.passwordHash : null;
      if (purpose === "REGISTER" && (!fullName || fullName.length > 150
        || !passwordHash || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(passwordHash))) {
        return json({ success: false, message: "Invalid registration data" }, 400);
      }

      try {
        if (purpose === "REGISTER") {
          const existing = await env.DB.prepare(`
            SELECT id FROM users
            WHERE email = ? COLLATE NOCASE AND deleted_at IS NULL LIMIT 1
          `).bind(email).first<{ id: string }>();
          if (existing) return json({ success: false, message: "Email is already in use" }, 409);
        } else {
          const user = await env.DB.prepare(`
            SELECT id FROM users WHERE email = ? COLLATE NOCASE
              AND status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1
          `).bind(email).first<{ id: string }>();
          if (!user) return json({ success: true });
        }

        const recent = await env.DB.prepare(`
          SELECT created_at FROM auth_otps
          WHERE email = ? AND purpose = ?
            AND created_at > datetime('now', '-60 seconds')
          LIMIT 1
        `).bind(email, purpose).first<{ created_at: string }>();
        if (recent) return json({ success: false, message: "Please wait before requesting another OTP" }, 429);

        await env.DB.prepare(`
          INSERT INTO auth_otps (email, purpose, code_hash, full_name, password_hash, expires_at, attempts)
          VALUES (?, ?, ?, ?, ?, ?, 0)
          ON CONFLICT(email, purpose) DO UPDATE SET
            code_hash = excluded.code_hash,
            full_name = excluded.full_name,
            password_hash = excluded.password_hash,
            expires_at = excluded.expires_at,
            attempts = 0,
            created_at = CURRENT_TIMESTAMP
        `).bind(email, purpose, codeHash, fullName, passwordHash, expiresAt).run();
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to create OTP request" }, 500);
      }
    }

    // Verify OTP. Registration creates the STUDENT account only after successful verification.
    if (url.pathname === "/api/v1/internal/auth/otp/verify" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const purpose = body.purpose;
      const codeHash = body.codeHash;
      if (!isValidEmail(email) || (purpose !== "REGISTER" && purpose !== "PASSWORD_RESET")
        || !isValidTokenHash(codeHash)) {
        return json({ success: false, message: "Invalid OTP verification request" }, 400);
      }

      try {
        const otp = await env.DB.prepare(`
          SELECT email, purpose, code_hash, full_name, password_hash, expires_at, attempts
          FROM auth_otps WHERE email = ? AND purpose = ? LIMIT 1
        `).bind(email, purpose).first<Record<string, unknown>>();
        if (!otp || typeof otp.expires_at !== "string"
          || new Date(otp.expires_at).getTime() <= Date.now()) {
          await env.DB.prepare(`DELETE FROM auth_otps WHERE email = ? AND purpose = ?`)
            .bind(email, purpose).run();
          return json({ success: false, message: "OTP is invalid or expired" }, 400);
        }

        const supplied = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeHash)));
        const stored = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(otp.code_hash))));
        let difference = 0;
        for (let i = 0; i < supplied.length; i += 1) difference |= supplied[i] ^ stored[i];
        if (difference !== 0) {
          const attempts = Number(otp.attempts ?? 0);
          if (attempts >= 4) {
            await env.DB.prepare(`DELETE FROM auth_otps WHERE email = ? AND purpose = ?`)
              .bind(email, purpose).run();
          } else {
            await env.DB.prepare(`UPDATE auth_otps SET attempts = attempts + 1 WHERE email = ? AND purpose = ?`)
              .bind(email, purpose).run();
          }
          return json({ success: false, message: "OTP is invalid or expired" }, 400);
        }

        if (purpose === "REGISTER") {
          const fullName = typeof otp.full_name === "string" ? otp.full_name : "";
          const passwordHash = typeof otp.password_hash === "string" ? otp.password_hash : "";
          if (!fullName || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(passwordHash)) {
            return json({ success: false, message: "Registration data is unavailable" }, 400);
          }
          const existingUser = await env.DB.prepare(`
            SELECT id, deleted_at FROM users
            WHERE email = ? COLLATE NOCASE LIMIT 1
          `).bind(email).first<{ id: string; deleted_at: string | null }>();
          if (existingUser && existingUser.deleted_at === null) {
            return json({ success: false, message: "Email is already in use" }, 409);
          }
          if (existingUser) {
            const results = await env.DB.batch([
              env.DB.prepare(`
                UPDATE users
                SET password_hash = ?,
                    full_name = ?,
                    email_verified = 1,
                    password_change_required = 0,
                    status = 'ACTIVE',
                    locked_at = NULL,
                    lock_reason = NULL,
                    deleted_at = NULL,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND deleted_at IS NOT NULL
                  AND EXISTS (
                    SELECT 1 FROM auth_otps WHERE email = ? AND purpose = 'REGISTER'
                      AND code_hash = ? AND attempts < 5 AND julianday(expires_at) > julianday('now')
                  )
              `).bind(passwordHash, fullName, existingUser.id, email, codeHash),
              env.DB.prepare(`
                DELETE FROM auth_otps
                WHERE email = ? AND purpose = 'REGISTER' AND code_hash = ?
                  AND EXISTS (
                    SELECT 1 FROM users WHERE id = ? AND status = 'ACTIVE' AND deleted_at IS NULL
                  )
              `).bind(email, codeHash, existingUser.id),
            ]);
            if (Number(results[0].meta?.changes ?? 0) !== 1) {
              return json({ success: false, message: "OTP is invalid, already used, or account is unavailable" }, 400);
            }
            return json({ success: true, message: "Email verified and account restored" }, 200);
          }

          const studentRole = await env.DB.prepare(`SELECT id FROM roles WHERE name = 'STUDENT' LIMIT 1`)
            .first<{ id: string }>();
          if (!studentRole) return json({ success: false, message: "Student role is not configured" }, 500);
          const userId = crypto.randomUUID();
          const results = await env.DB.batch([
            env.DB.prepare(`
              INSERT INTO users (id, email, password_hash, full_name, email_verified, status)
              SELECT ?, ?, ?, ?, 1, 'ACTIVE'
              WHERE EXISTS (
                SELECT 1 FROM auth_otps WHERE email = ? AND purpose = 'REGISTER'
                  AND code_hash = ? AND attempts < 5 AND julianday(expires_at) > julianday('now')
              )
                AND NOT EXISTS (
                  SELECT 1 FROM users WHERE email = ? COLLATE NOCASE
                )
            `).bind(userId, email, passwordHash, fullName, email, codeHash, email),
            env.DB.prepare(`
              INSERT INTO user_roles (user_id, role_id)
              SELECT ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)
            `).bind(userId, studentRole.id, userId),
            env.DB.prepare(`DELETE FROM auth_otps WHERE email = ? AND purpose = 'REGISTER' AND code_hash = ?`)
              .bind(email, codeHash),
          ]);
          if (Number(results[0].meta?.changes ?? 0) !== 1) {
            const conflictingUser = await env.DB.prepare(`
              SELECT id FROM users WHERE email = ? COLLATE NOCASE LIMIT 1
            `).bind(email).first();
            if (conflictingUser) {
              return json({ success: false, message: "Email is already in use" }, 409);
            }
            return json({ success: false, message: "OTP is invalid or already used" }, 400);
          }
          return json({ success: true, message: "Email verified and account created" }, 201);
        }

        const resetTokenHash = body.resetTokenHash;
        const resetExpiresAt = body.resetExpiresAt;
        if (!isValidTokenHash(resetTokenHash) || !isValidExpiry(resetExpiresAt)) {
          return json({ success: false, message: "Invalid password reset token data" }, 400);
        }
        const resetResults = await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
            SELECT ?, id, ? FROM users
            WHERE email = ? COLLATE NOCASE AND status = 'ACTIVE' AND deleted_at IS NULL
              AND EXISTS (SELECT 1 FROM auth_otps WHERE email = ? AND purpose = 'PASSWORD_RESET'
                AND code_hash = ? AND attempts < 5 AND julianday(expires_at) > julianday('now'))
          `).bind(resetTokenHash, resetExpiresAt, email, email, codeHash),
          env.DB.prepare(`DELETE FROM auth_otps WHERE email = ? AND purpose = 'PASSWORD_RESET' AND code_hash = ?`)
            .bind(email, codeHash),
        ]);
        if (Number(resetResults[0].meta?.changes ?? 0) !== 1) {
          return json({ success: false, message: "OTP is invalid or account is unavailable" }, 400);
        }
        return json({ success: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/UNIQUE constraint failed/i.test(message)) {
          return json({ success: false, message: "Account or reset token already exists" }, 409);
        }
        return json({ success: false, message: "Unable to verify OTP" }, 500);
      }
    }

    // Complete password reset with a short-lived, one-time token hash.
    if (url.pathname === "/api/v1/internal/auth/password/reset" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidTokenHash(body.tokenHash)
        || typeof body.passwordHash !== "string"
        || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(body.passwordHash)) {
        return json({ success: false, message: "Invalid password reset request" }, 400);
      }
      try {
        const results = await env.DB.batch([
          env.DB.prepare(`
            UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP
            WHERE token_hash = ? AND used_at IS NULL AND julianday(expires_at) > julianday('now')
          `).bind(body.tokenHash),
          env.DB.prepare(`
            UPDATE users
            SET password_hash = ?, password_change_required = 0, updated_at = CURRENT_TIMESTAMP
            WHERE id = (SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NOT NULL)
              AND changes() = 1 AND status = 'ACTIVE' AND deleted_at IS NULL
          `).bind(body.passwordHash, body.tokenHash),
        ]);
        if (Number(results[0].meta?.changes ?? 0) !== 1 || Number(results[1].meta?.changes ?? 0) !== 1) {
          return json({ success: false, message: "Reset token is invalid, expired, or already used" }, 400);
        }
        const resetUser = await env.DB.prepare(`
          SELECT user_id FROM password_reset_tokens WHERE token_hash = ? LIMIT 1
        `).bind(body.tokenHash).first<{ user_id: string }>();
        if (resetUser) await revokeUserSessions(env, resetUser.user_id, "password_reset");
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to reset password" }, 500);
      }
    }

    if (url.pathname === "/api/v1/internal/auth/password/setup-token" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidId(body.userId) || !isValidTokenHash(body.tokenHash)
        || !isValidExpiry(body.expiresAt)) {
        return json({ success: false, message: "Invalid password setup token request" }, 400);
      }
      try {
        const results = await env.DB.batch([
          env.DB.prepare(`
            DELETE FROM password_reset_tokens
            WHERE user_id = ? AND used_at IS NULL
          `).bind(body.userId),
          env.DB.prepare(`
            INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
            SELECT ?, id, ? FROM users
            WHERE id = ? AND status = 'ACTIVE' AND deleted_at IS NULL
              AND google_id IS NOT NULL AND password_change_required = 1
          `).bind(body.tokenHash, body.expiresAt, body.userId),
        ]);
        if (Number(results[1].meta?.changes ?? 0) !== 1) {
          return json({ success: false, message: "Temporary password is no longer active" }, 409);
        }
        return json({ success: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/UNIQUE constraint failed/i.test(message)) {
          return json({ success: false, message: "Password setup token already exists" }, 409);
        }
        return json({ success: false, message: "Unable to create password setup token" }, 500);
      }
    }

    // Create a new login session and its first refresh token atomically.
    if (url.pathname === "/api/v1/internal/sessions" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);

      const userId = body.userId;
      const deviceId = body.deviceId;
      const tokenHash = body.tokenHash;
      const expiresAt = body.expiresAt;
      const deviceInfo = typeof body.deviceInfo === "string" ? body.deviceInfo.trim().slice(0, 255) : null;
      const ipAddress = typeof body.ipAddress === "string" && /^[0-9a-fA-F:.]{1,45}$/.test(body.ipAddress)
        ? body.ipAddress
        : null;
      const loginProvider = body.loginProvider === "GOOGLE" || body.loginProvider === "LOCAL"
        ? body.loginProvider
        : null;

      if (!isValidId(userId) || !isValidDeviceId(deviceId)
        || !isValidTokenHash(tokenHash) || !isValidExpiry(expiresAt) || !loginProvider) {
        return json({ success: false, message: "Invalid session data" }, 400);
      }

      try {
        const user = await getSessionUser(env, userId);
        if (!user) return json({ success: false, message: "Account is unavailable" }, 403);

        const sessionId = crypto.randomUUID();
        const refreshTokenId = crypto.randomUUID();
        const createdAt = new Date().toISOString();
        await env.DB.batch([
          env.DB.prepare(`
            UPDATE refresh_tokens
            SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
            WHERE used_at IS NULL AND session_id IN (
              SELECT id FROM user_sessions
              WHERE device_id = ? AND revoked_at IS NULL
            )
          `).bind(deviceId),
          env.DB.prepare(`
            UPDATE user_sessions
            SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
                revoke_reason = COALESCE(revoke_reason, 'device_replaced')
            WHERE device_id = ? AND revoked_at IS NULL
          `).bind(deviceId),
          env.DB.prepare(`
            INSERT INTO user_sessions (
              id, user_id, device_id, device_info, ip_address, login_provider, created_at, expires_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(sessionId, userId, deviceId, deviceInfo, ipAddress, loginProvider, createdAt, expiresAt),
          env.DB.prepare(`
            INSERT INTO refresh_tokens (id, session_id, token_hash, expires_at)
            VALUES (?, ?, ?, ?)
          `).bind(refreshTokenId, sessionId, tokenHash, expiresAt),
        ]);

        return json({ success: true, sessionId, user }, 201);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (message.includes("MAX_ACTIVE_SESSIONS")) {
          return json({ success: false, code: "MAX_ACTIVE_SESSIONS", message: "Maximum 5 active devices allowed" }, 409);
        }
        if (message.includes("EXAM_IN_PROGRESS")) {
          return json({ success: false, code: "EXAM_IN_PROGRESS", message: "Login is blocked while an exam attempt is active" }, 409);
        }
        if (/UNIQUE constraint failed/i.test(message)) {
          return json({ success: false, message: "Refresh token already exists" }, 409);
        }
        return json({ success: false, message: "Unable to create login session" }, 500);
      }
    }

    if (url.pathname === "/api/v1/internal/sessions/heartbeat" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidId(body.userId) || !isValidId(body.sessionId)) {
        return json({ success: false, message: "Invalid session heartbeat request" }, 400);
      }

      try {
        const result = await env.DB.prepare(`
          UPDATE user_sessions
          SET last_used_at = CURRENT_TIMESTAMP
          WHERE id = ?
            AND user_id = ?
            AND revoked_at IS NULL
            AND julianday(expires_at) > julianday('now')
            AND EXISTS (
              SELECT 1 FROM users
              WHERE users.id = user_sessions.user_id
                AND users.status = 'ACTIVE'
                AND users.deleted_at IS NULL
            )
        `).bind(body.sessionId, body.userId).run();

        return json({
          success: true,
          updated: Number(result.meta?.changes ?? 0) === 1,
        });
      } catch (error) {
        console.error("Unable to record session activity", error);
        return json({ success: false, message: "Unable to record session activity" }, 500);
      }
    }

    // Rotate a refresh token. Only its SHA-256 hash is ever sent to or stored by D1.
    if (url.pathname === "/api/v1/internal/sessions/refresh" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);

      const oldTokenHash = body.tokenHash;
      const newTokenHash = body.newTokenHash;
      const deviceId = body.deviceId;
      const newExpiresAt = body.expiresAt;
      const newTokenId = crypto.randomUUID();

      if (!isValidTokenHash(oldTokenHash) || !isValidTokenHash(newTokenHash)
        || oldTokenHash === newTokenHash || !isValidDeviceId(deviceId) || !isValidExpiry(newExpiresAt)) {
        return json({ success: false, message: "Invalid refresh request" }, 400);
      }

      try {
        const record = await env.DB.prepare(`
          SELECT
            rt.id AS token_id,
            rt.session_id,
            rt.used_at,
            rt.replaced_by,
            CASE
              WHEN rt.used_at IS NOT NULL
                AND (julianday('now') - julianday(rt.used_at)) * 86400 <= ?
              THEN 1 ELSE 0
            END AS within_reuse_grace,
            rt.revoked_at AS token_revoked_at,
            rt.expires_at AS token_expires_at,
            s.user_id,
            s.device_id,
            s.revoked_at AS session_revoked_at,
            s.expires_at AS session_expires_at,
            u.status,
            u.deleted_at
          FROM refresh_tokens rt
          INNER JOIN user_sessions s ON s.id = rt.session_id
          INNER JOIN users u ON u.id = s.user_id
          WHERE rt.token_hash = ?
          LIMIT 1
        `).bind(REFRESH_REUSE_GRACE_SECONDS, oldTokenHash).first<Record<string, unknown>>();

        if (!record) return json({ success: false, code: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid" }, 401);

        const sessionId = String(record.session_id);
        if (record.device_id !== deviceId) {
          return json({ success: false, code: "SESSION_DEVICE_MISMATCH", message: "Refresh token belongs to another device" }, 401);
        }

        const isExpired = (value: unknown) => typeof value !== "string" || !Number.isFinite(new Date(value).getTime()) || new Date(value).getTime() <= Date.now();
        const accountActive = record.status === "ACTIVE" && record.deleted_at === null;

        // Cấp token mới cho cùng phiên khi token vừa được dùng hợp lệ trong khoảng ân hạn.
        const respondWithGraceToken = async () => {
          const issued = await issueGraceRefreshToken(env, sessionId, newTokenId, newTokenHash, newExpiresAt);
          if (!issued) {
            return json({ success: false, code: "SESSION_EXPIRED", message: "Session is expired or revoked" }, 401);
          }
          const graceUser = await getSessionUser(env, String(record.user_id));
          if (!graceUser) {
            await revokeUserSessions(env, String(record.user_id), "account_unavailable");
            return json({ success: false, code: "ACCOUNT_UNAVAILABLE", message: "Account is unavailable" }, 403);
          }
          return json({ success: true, sessionId, user: graceUser });
        };

        if (record.used_at !== null && record.used_at !== undefined) {
          const benignReuse = Number(record.within_reuse_grace) === 1
            && record.replaced_by !== null && record.replaced_by !== undefined
            && !record.session_revoked_at && !isExpired(record.session_expires_at)
            && accountActive;
          if (benignReuse) return respondWithGraceToken();

          await revokeSession(env, sessionId, "refresh_token_reuse");
          return json({ success: false, code: "REFRESH_TOKEN_REUSE", message: "Refresh token reuse detected" }, 401);
        }

        if (record.token_revoked_at || record.session_revoked_at || isExpired(record.token_expires_at)
          || isExpired(record.session_expires_at)) {
          return json({ success: false, code: "SESSION_EXPIRED", message: "Session is expired or revoked" }, 401);
        }
        if (record.status !== "ACTIVE" || record.deleted_at !== null) {
          await revokeUserSessions(env, String(record.user_id), "account_unavailable");
          return json({ success: false, code: "ACCOUNT_UNAVAILABLE", message: "Account is locked or unavailable" }, 403);
        }

        const batchResults = await env.DB.batch([
          // Bước 1: Đánh dấu token cũ đã sử dụng.
          // Chưa gán replaced_by vì token mới chưa tồn tại.
          env.DB.prepare(`
            UPDATE refresh_tokens
            SET used_at = CURRENT_TIMESTAMP
            WHERE id = ?
              AND used_at IS NULL
              AND revoked_at IS NULL
              AND julianday(expires_at) > julianday('now')
          `).bind(record.token_id),

          // Bước 2: Tạo token mới.
          // Chỉ tạo nếu token cũ đã được sử dụng và chưa có token thay thế.
          env.DB.prepare(`
            INSERT INTO refresh_tokens (id, session_id, token_hash, expires_at)
            SELECT ?, session_id, ?, ?
            FROM refresh_tokens
            WHERE id = ?
              AND used_at IS NOT NULL
              AND replaced_by IS NULL
              AND revoked_at IS NULL
          `).bind(
            newTokenId,
            newTokenHash,
            newExpiresAt,
            record.token_id
          ),

          // Bước 3: Liên kết token cũ với token mới.
          env.DB.prepare(`
            UPDATE refresh_tokens
            SET replaced_by = ?
            WHERE id = ?
              AND used_at IS NOT NULL
              AND replaced_by IS NULL
              AND revoked_at IS NULL
              AND EXISTS (
                SELECT 1
                FROM refresh_tokens
                WHERE id = ?
                  AND session_id = refresh_tokens.session_id
              )
          `).bind(
            newTokenId,
            record.token_id,
            newTokenId
          ),

          // Bước 4: Cập nhật thời hạn phiên đăng nhập.
          env.DB.prepare(`
            UPDATE user_sessions
            SET last_used_at = CURRENT_TIMESTAMP,
                expires_at = ?
            WHERE id = ?
              AND revoked_at IS NULL
              AND EXISTS (
                SELECT 1
                FROM refresh_tokens old_token
                INNER JOIN refresh_tokens new_token
                  ON new_token.id = old_token.replaced_by
                WHERE old_token.id = ?
                  AND new_token.id = ?
                  AND old_token.session_id = user_sessions.id
                  AND new_token.session_id = user_sessions.id
              )
          `).bind(
            newExpiresAt,
            sessionId,
            record.token_id,
            newTokenId
          ),
        ]);

        const changed = (result: D1Result) =>
          Number(result.meta?.changes ?? 0);

        if (
          changed(batchResults[0]) !== 1 ||
          changed(batchResults[1]) !== 1 ||
          changed(batchResults[2]) !== 1 ||
          changed(batchResults[3]) !== 1
        ) {
          // Bước 1 không đổi dòng nào = một request khác (tab khác / request gửi lại) vừa
          // dùng token này trước ta một chút -> refresh đồng thời hợp lệ, không thu hồi phiên.
          // Batch D1 chạy như một transaction nên khi đó các bước sau cũng không ghi gì.
          if (changed(batchResults[0]) === 0) {
            return respondWithGraceToken();
          }
          // Các trường hợp bất thường khác: thu hồi phiên cho an toàn.
          await revokeSession(env, sessionId, "refresh_token_reuse");

          return json({
            success: false,
            code: "REFRESH_TOKEN_REUSE",
            message: "Refresh token was already used"
          }, 401);
        }

        // const changed = (result: D1Result) => Number(result.meta?.changes ?? 0);
        // if (changed(batchResults[0]) !== 1 || changed(batchResults[1]) !== 1) {
        //   // A concurrent request may have consumed this token first. Revoke the session
        //   // rather than allowing two refresh-token branches to remain valid.
        //   await revokeSession(env, sessionId, "refresh_token_reuse");
        //   return json({ success: false, code: "REFRESH_TOKEN_REUSE", message: "Refresh token was already used" }, 401);
        // }

        const user = await getSessionUser(env, String(record.user_id));
        if (!user) {
          await revokeUserSessions(env, String(record.user_id), "account_unavailable");
          return json({ success: false, code: "ACCOUNT_UNAVAILABLE", message: "Account is unavailable" }, 403);
        }

        return json({ success: true, sessionId, user });
      } catch (error) {
        console.error("Unable to rotate refresh token", error);
        return json({ success: false, message: "Unable to rotate refresh token" }, 500);
      }
    }

    if (url.pathname === "/api/v1/internal/sessions/validate" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidId(body.userId) || !isValidId(body.sessionId)
        || !isValidDeviceId(body.deviceId)) {
        return json({ success: false, message: "Invalid session validation request" }, 400);
      }

      try {
        const session = await env.DB.prepare(`
          SELECT s.id
          FROM user_sessions s
          INNER JOIN users u ON u.id = s.user_id
          WHERE s.id = ?
            AND s.user_id = ?
            AND s.device_id = ?
            AND s.revoked_at IS NULL
            AND julianday(s.expires_at) > julianday('now')
            AND u.status = 'ACTIVE'
            AND u.deleted_at IS NULL
          LIMIT 1
        `).bind(body.sessionId, body.userId, body.deviceId).first<{ id: string }>();
        return json({ success: true, valid: Boolean(session) });
      } catch (error) {
        console.error("Unable to validate login session", error);
        return json({ success: false, message: "Unable to validate login session" }, 500);
      }
    }

    // Revoke the session identified by the presented refresh-token hash (logout).
    if (url.pathname === "/api/v1/internal/sessions/revoke" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidTokenHash(body.tokenHash)) {
        return json({ success: false, message: "Invalid refresh token hash" }, 400);
      }
      try {
        const row = await env.DB.prepare(`
          SELECT session_id FROM refresh_tokens WHERE token_hash = ? LIMIT 1
        `).bind(body.tokenHash).first<{ session_id: string }>();
        if (row) await revokeSession(env, row.session_id, "logout");
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to revoke session" }, 500);
      }
    }

    // Revoke every session belonging to one account.
    if (url.pathname === "/api/v1/internal/sessions/revoke-all" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidId(body.userId)) {
        return json({ success: false, message: "Invalid user ID" }, 400);
      }
      try {
        await env.DB.batch([
          env.DB.prepare(`
            UPDATE user_sessions SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
              revoke_reason = COALESCE(revoke_reason, 'logout_all')
            WHERE user_id = ? AND revoked_at IS NULL
          `).bind(body.userId),
          env.DB.prepare(`
            UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
            WHERE used_at IS NULL AND session_id IN (
              SELECT id FROM user_sessions WHERE user_id = ?
            )
          `).bind(body.userId),
        ]);
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to revoke sessions" }, 500);
      }
    }

    if (url.pathname === "/api/v1/internal/sessions/revoke-others" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidId(body.userId) || !isValidId(body.currentSessionId)) {
        return json({ success: false, message: "Invalid session revocation request" }, 400);
      }
      try {
        await env.DB.batch([
          env.DB.prepare(`
            UPDATE refresh_tokens
            SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
            WHERE used_at IS NULL AND session_id IN (
              SELECT id FROM user_sessions
              WHERE user_id = ? AND id != ? AND revoked_at IS NULL
                AND julianday(expires_at) > julianday('now')
            )
          `).bind(body.userId, body.currentSessionId),
          env.DB.prepare(`
            UPDATE user_sessions
            SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
                revoke_reason = COALESCE(revoke_reason, 'logout_others')
            WHERE user_id = ? AND id != ? AND revoked_at IS NULL
              AND julianday(expires_at) > julianday('now')
          `).bind(body.userId, body.currentSessionId),
        ]);
        return json({ success: true });
      } catch (error) {
        console.error("Unable to revoke other sessions", error);
        return json({ success: false, message: "Unable to revoke other sessions" }, 500);
      }
    }

    if (url.pathname === "/api/v1/internal/exams/start" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidId(body.userId) || !isValidId(body.sessionId) || !isValidId(body.attemptId)) {
        return json({ success: false, message: "Invalid exam start request" }, 400);
      }

      try {
        const user = await getSessionUser(env, body.userId);
        if (!user || !Array.isArray(user.roles) || !user.roles.includes("STUDENT")) {
          return json({ success: false, code: "EXAM_ACCESS_DENIED", message: "Student exam access is required" }, 403);
        }
        if (Number(user.examLocked ?? 0) !== 0) {
          return json({ success: false, code: "EXAM_ACCESS_LOCKED", message: "Exam access is locked" }, 403);
        }

        const validSession = await env.DB.prepare(`
          SELECT id
          FROM user_sessions
          WHERE id = ? AND user_id = ? AND revoked_at IS NULL
            AND julianday(expires_at) > julianday('now')
        `).bind(body.sessionId, body.userId).first<{ id: string }>();
        if (!validSession) {
          return json({ success: false, code: "SESSION_INVALID", message: "Login session is no longer active" }, 401);
        }

        const latestSession = await env.DB.prepare(`
          SELECT id
          FROM user_sessions
          WHERE user_id = ? AND revoked_at IS NULL
            AND julianday(expires_at) > julianday('now')
          ORDER BY created_at DESC, rowid DESC
          LIMIT 1
        `).bind(body.userId).first<{ id: string }>();
        if (latestSession?.id !== body.sessionId) {
          return json({ success: false, code: "EXAM_DEVICE_SUPERSEDED", message: "Only the latest login session may access the exam" }, 409);
        }

        const activeAttempt = await env.DB.prepare(`
          SELECT id, session_id, started_at
          FROM exam_attempts
          WHERE user_id = ? AND ended_at IS NULL
          LIMIT 1
        `).bind(body.userId).first<{ id: string; session_id: string; started_at: string }>();
        if (activeAttempt) {
          if (activeAttempt.session_id !== body.sessionId) {
            return json({ success: false, code: "EXAM_IN_PROGRESS", message: "An exam is active on another device" }, 409);
          }
          return json({ success: true, attemptId: activeAttempt.id, startedAt: activeAttempt.started_at, resumed: true });
        }

        try {
          await env.DB.batch([
            env.DB.prepare(`
              INSERT INTO exam_attempts (id, user_id, session_id)
              SELECT ?, ?, ?
              WHERE EXISTS (
                SELECT 1 FROM user_sessions
                WHERE id = ? AND user_id = ? AND revoked_at IS NULL
                  AND julianday(expires_at) > julianday('now')
              )
              AND ? = (
                SELECT id FROM user_sessions
                WHERE user_id = ? AND revoked_at IS NULL
                  AND julianday(expires_at) > julianday('now')
                ORDER BY created_at DESC, rowid DESC
                LIMIT 1
              )
              ON CONFLICT DO NOTHING
            `).bind(
              body.attemptId,
              body.userId,
              body.sessionId,
              body.sessionId,
              body.userId,
              body.sessionId,
              body.userId),
          ]);
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (!/UNIQUE constraint failed/i.test(message)) throw error;
        }

        const createdAttempt = await env.DB.prepare(`
          SELECT id, session_id, started_at
          FROM exam_attempts
          WHERE user_id = ? AND ended_at IS NULL
          LIMIT 1
        `).bind(body.userId).first<{ id: string; session_id: string; started_at: string }>();
        if (!createdAttempt) {
          return json({ success: false, code: "EXAM_DEVICE_SUPERSEDED", message: "Only the latest login session may access the exam" }, 409);
        }
        if (createdAttempt.session_id !== body.sessionId) {
          return json({ success: false, code: "EXAM_IN_PROGRESS", message: "An exam is active on another device" }, 409);
        }
        return json({
          success: true,
          attemptId: createdAttempt.id,
          startedAt: createdAttempt.started_at,
          resumed: createdAttempt.id !== body.attemptId,
        });
      } catch (error) {
        console.error("Unable to start exam attempt", error);
        return json({ success: false, message: "Unable to start exam attempt" }, 500);
      }
    }

    const examSubmitMatch = url.pathname.match(/^\/api\/v1\/internal\/exams\/([^/]+)\/submit$/);
    if (examSubmitMatch && request.method === "POST") {
      let attemptId: string;
      try { attemptId = decodeURIComponent(examSubmitMatch[1]); }
      catch { return json({ success: false, message: "Invalid attempt ID" }, 400); }
      const body = await readJsonObject(request);
      if (!body || !isValidId(attemptId) || !isValidId(body.userId) || !isValidId(body.sessionId)
        || typeof body.score !== "number" || !Number.isFinite(body.score) || body.score < 0 || body.score > 10) {
        return json({ success: false, message: "Invalid exam submission" }, 400);
      }
      try {
        const result = await env.DB.prepare(`
          UPDATE exam_attempts
          SET ended_at = CURRENT_TIMESTAMP, end_reason = 'SUBMITTED', score = ?
          WHERE id = ? AND user_id = ? AND session_id = ? AND ended_at IS NULL
            AND EXISTS (
              SELECT 1
              FROM user_sessions s
              INNER JOIN users u ON u.id = s.user_id
              WHERE s.id = exam_attempts.session_id
                AND s.user_id = exam_attempts.user_id
                AND s.revoked_at IS NULL
                AND julianday(s.expires_at) > julianday('now')
                AND u.status = 'ACTIVE'
                AND u.deleted_at IS NULL
            )
            AND ? = (
              SELECT id FROM user_sessions
              WHERE user_id = ? AND revoked_at IS NULL
                AND julianday(expires_at) > julianday('now')
              ORDER BY created_at DESC, rowid DESC
              LIMIT 1
            )
        `).bind(body.score, attemptId, body.userId, body.sessionId, body.sessionId, body.userId).run();
        if (Number(result.meta?.changes ?? 0) !== 1) {
          return json({ success: false, code: "EXAM_ATTEMPT_INVALID", message: "Exam attempt is not active on this device" }, 409);
        }
        return json({ success: true });
      } catch (error) {
        console.error("Unable to submit exam attempt", error);
        return json({ success: false, message: "Unable to submit exam attempt" }, 500);
      }
    }

    const examEndMatch = url.pathname.match(/^\/api\/v1\/internal\/users\/([^/]+)\/exam\/end$/);
    if (examEndMatch && request.method === "POST") {
      let userId: string;
      try { userId = decodeURIComponent(examEndMatch[1]); }
      catch { return json({ success: false, message: "Invalid user ID" }, 400); }
      const body = await readJsonObject(request);
      if (!isValidId(userId) || !body || !isValidId(body.endedBy)) {
        return json({ success: false, message: "Invalid exam end request" }, 400);
      }
      try {
        const user = await getPublicUser(env, userId);
        if (!user || !Array.isArray(user.roles) || !user.roles.includes("STUDENT")) {
          return json({ success: false, message: "Student account was not found" }, 404);
        }
        const result = await env.DB.prepare(`
          UPDATE exam_attempts
          SET ended_at = CURRENT_TIMESTAMP, ended_by = ?, end_reason = 'TEACHER_ENDED'
          WHERE user_id = ? AND ended_at IS NULL
        `).bind(body.endedBy, userId).run();
        return json({ success: true, ended: Number(result.meta?.changes ?? 0) === 1 });
      } catch (error) {
        console.error("Unable to end exam attempt", error);
        return json({ success: false, message: "Unable to end exam attempt" }, 500);
      }
    }

    if (url.pathname === "/api/v1/internal/admin/session-summary" && request.method === "GET") {
      try {
        const summary = await env.DB.prepare(`
          SELECT
            (
              SELECT COUNT(*)
              FROM user_sessions s
              INNER JOIN users u ON u.id = s.user_id
              INNER JOIN user_roles ur ON ur.user_id = u.id
              INNER JOIN roles r ON r.id = ur.role_id
              WHERE r.name = 'STUDENT'
                AND u.status = 'ACTIVE'
                AND u.deleted_at IS NULL
                AND s.revoked_at IS NULL
                AND julianday(s.expires_at) > julianday('now')
            ) AS activeSessions,
            (
              SELECT COUNT(*)
              FROM exam_attempts ea
              INNER JOIN users u ON u.id = ea.user_id
              INNER JOIN user_roles ur ON ur.user_id = u.id
              INNER JOIN roles r ON r.id = ur.role_id
              WHERE r.name = 'STUDENT'
                AND u.status = 'ACTIVE'
                AND u.deleted_at IS NULL
                AND ea.ended_at IS NULL
            ) AS activeExams
        `).first<{ activeSessions: number; activeExams: number }>();
        if (!summary) throw new Error("Session summary query returned no result");
        return json({ success: true, ...summary });
      } catch (error) {
        console.error("Unable to load admin session summary", error);
        return json({ success: false, message: "Unable to load session summary" }, 500);
      }
    }

    // List sessions for a user. Authorization/ownership is enforced by Spring Boot.
    const sessionsMatch = url.pathname.match(/^\/api\/v1\/internal\/users\/([^/]+)\/sessions$/);
    if (sessionsMatch && request.method === "GET") {
      let userId: string;
      try { userId = decodeURIComponent(sessionsMatch[1]); }
      catch { return json({ success: false, message: "Invalid user ID" }, 400); }
      if (!isValidId(userId)) return json({ success: false, message: "Invalid user ID" }, 400);
      try {
        if (url.searchParams.get("studentOnly") === "true") {
          const user = await getPublicUser(env, userId);
          if (!user || !Array.isArray(user.roles) || !user.roles.includes("STUDENT")) {
            return json({ success: false, message: "Student account was not found" }, 404);
          }
        }
        // Trả về MỌI thiết bị đang đăng nhập (tối đa 5, để còn quản lý được) cộng với
        // SESSION_HISTORY_LIMIT phiên đã kết thúc (đăng xuất/hết hạn) gần nhất.
        // Chỉ giới hạn khi đọc, không xóa: exam_attempts tham chiếu user_sessions với
        // ON DELETE CASCADE, xóa phiên cũ sẽ xóa luôn lượt thi và điểm của học viên.
        const result = await env.DB.prepare(`
          WITH ranked AS (
            SELECT s.id, s.device_info, s.ip_address, s.login_provider,
              s.created_at, s.last_used_at, s.expires_at, s.revoked_at, s.revoke_reason,
              CASE WHEN s.revoked_at IS NULL
                AND julianday(s.expires_at) > julianday('now') THEN 1 ELSE 0 END AS active,
              CASE WHEN EXISTS (
                SELECT 1 FROM exam_attempts ea
                WHERE ea.user_id = s.user_id AND ea.session_id = s.id AND ea.ended_at IS NULL
              ) THEN 1 ELSE 0 END AS exam_in_progress
            FROM user_sessions s
            WHERE s.user_id = ?
          ),
          numbered AS (
            SELECT ranked.*,
              ROW_NUMBER() OVER (PARTITION BY active ORDER BY created_at DESC) AS position
            FROM ranked
          )
          SELECT id, device_info, ip_address, login_provider, created_at, last_used_at,
            expires_at, revoked_at, revoke_reason, active, exam_in_progress
          FROM numbered
          WHERE active = 1 OR position <= ?
          ORDER BY active DESC, created_at DESC
        `).bind(userId, SESSION_HISTORY_LIMIT).all<Record<string, unknown>>();
        return json({ success: true, sessions: result.results });
      } catch {
        return json({ success: false, message: "Unable to list sessions" }, 500);
      }
    }

    // Revoke one session belonging to the supplied user.
    const revokeOneMatch = url.pathname.match(/^\/api\/v1\/internal\/users\/([^/]+)\/sessions\/([^/]+)\/revoke$/);
    if (revokeOneMatch && request.method === "POST") {
      let userId: string;
      let sessionId: string;
      try {
        userId = decodeURIComponent(revokeOneMatch[1]);
        sessionId = decodeURIComponent(revokeOneMatch[2]);
      } catch {
        return json({ success: false, message: "Invalid identifier" }, 400);
      }
      if (!isValidId(userId) || !isValidId(sessionId)) {
        return json({ success: false, message: "Invalid identifier" }, 400);
      }
      try {
        if (url.searchParams.get("studentOnly") === "true") {
          const user = await getPublicUser(env, userId);
          if (!user || !Array.isArray(user.roles) || !user.roles.includes("STUDENT")) {
            return json({ success: false, message: "Student account was not found" }, 404);
          }
        }
        const row = await env.DB.prepare(`
          SELECT id FROM user_sessions WHERE id = ? AND user_id = ? LIMIT 1
        `).bind(sessionId, userId).first<{ id: string }>();
        if (!row) return json({ success: false, message: "Session not found" }, 404);
        await revokeSession(env, sessionId, "revoked_by_user");
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to revoke session" }, 500);
      }
    }

    // Private classes (create, join by code, approve members).
    const classResponse = await handleClassRoutes(request, url, env);
    if (classResponse) return classResponse;

    // Profile, credential, course and lesson routes.
    const extraResponse = await handleProfileAndCourseRoutes(request, url, env);
    if (extraResponse) return extraResponse;

    const adminResponse = await handleAdminRoutes(request, url, env);
    if (adminResponse) return adminResponse;

    return json({ success: false, message: "API endpoint not found" }, 404);
  },
};
