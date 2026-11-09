interface Env extends Cloudflare.Env {
  API_SECRET: string;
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
  const user = await env.DB.prepare(`
    SELECT
      id,
      email,
      full_name,
      avatar_key,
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
              id, email, password_hash, google_id, full_name, avatar_key, email_verified, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
          `).bind(
            userId,
            email,
            passwordHash,
            googleId || null,
            fullName,
            avatarKey || null,
            emailVerified ? 1 : 0,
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
            email_verified,
            status,
            locked_at,
            lock_reason,
            created_at,
            updated_at
          FROM users
          WHERE email = ? COLLATE NOCASE
            AND deleted_at IS NULL
          LIMIT 1
        `).bind(email).first<Record<string, unknown>>();

        if (!user) {
          return json({ success: true, user: null });
        }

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


    // Create a new login session and its first refresh token atomically.
    if (url.pathname === "/api/v1/internal/sessions" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);

      const userId = body.userId;
      const tokenHash = body.tokenHash;
      const expiresAt = body.expiresAt;
      const deviceInfo = typeof body.deviceInfo === "string" ? body.deviceInfo.trim().slice(0, 255) : null;

      if (!isValidId(userId) || !isValidTokenHash(tokenHash) || !isValidExpiry(expiresAt)) {
        return json({ success: false, message: "Invalid session data" }, 400);
      }

      try {
        const user = await getSessionUser(env, userId);
        if (!user) return json({ success: false, message: "Account is unavailable" }, 403);

        const sessionId = crypto.randomUUID();
        const refreshTokenId = crypto.randomUUID();
        await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO user_sessions (id, user_id, device_info, expires_at)
            VALUES (?, ?, ?, ?)
          `).bind(sessionId, userId, deviceInfo, expiresAt),
          env.DB.prepare(`
            INSERT INTO refresh_tokens (id, session_id, token_hash, expires_at)
            VALUES (?, ?, ?, ?)
          `).bind(refreshTokenId, sessionId, tokenHash, expiresAt),
        ]);

        return json({ success: true, sessionId, user }, 201);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (message.includes("MAX_ACTIVE_SESSIONS")) {
          return json({ success: false, code: "MAX_ACTIVE_SESSIONS", message: "Maximum 3 active devices allowed" }, 409);
        }
        if (/UNIQUE constraint failed/i.test(message)) {
          return json({ success: false, message: "Refresh token already exists" }, 409);
        }
        return json({ success: false, message: "Unable to create login session" }, 500);
      }
    }

    // Rotate a refresh token. Only its SHA-256 hash is ever sent to or stored by D1.
    if (url.pathname === "/api/v1/internal/sessions/refresh" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);

      const oldTokenHash = body.tokenHash;
      const newTokenHash = body.newTokenHash;
      const newExpiresAt = body.expiresAt;
      const newTokenId = crypto.randomUUID();

      if (!isValidTokenHash(oldTokenHash) || !isValidTokenHash(newTokenHash)
        || oldTokenHash === newTokenHash || !isValidExpiry(newExpiresAt)) {
        return json({ success: false, message: "Invalid refresh request" }, 400);
      }

      try {
        const record = await env.DB.prepare(`
          SELECT
            rt.id AS token_id,
            rt.session_id,
            rt.used_at,
            rt.revoked_at AS token_revoked_at,
            rt.expires_at AS token_expires_at,
            s.user_id,
            s.revoked_at AS session_revoked_at,
            s.expires_at AS session_expires_at,
            u.status,
            u.deleted_at
          FROM refresh_tokens rt
          INNER JOIN user_sessions s ON s.id = rt.session_id
          INNER JOIN users u ON u.id = s.user_id
          WHERE rt.token_hash = ?
          LIMIT 1
        `).bind(oldTokenHash).first<Record<string, unknown>>();

        if (!record) return json({ success: false, code: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid" }, 401);

        const sessionId = String(record.session_id);
        if (record.used_at !== null && record.used_at !== undefined) {
          await revokeSession(env, sessionId, "refresh_token_reuse");
          return json({ success: false, code: "REFRESH_TOKEN_REUSE", message: "Refresh token reuse detected" }, 401);
        }

        const isExpired = (value: unknown) => typeof value !== "string" || !Number.isFinite(new Date(value).getTime()) || new Date(value).getTime() <= Date.now();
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
          // Có thao tác không thành công hoặc phát hiện refresh đồng thời.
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
      } catch {
        return json({ success: false, message: "Unable to rotate refresh token" }, 500);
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

    // List sessions for a user. Authorization/ownership is enforced by Spring Boot.
    const sessionsMatch = url.pathname.match(/^\/api\/v1\/internal\/users\/([^/]+)\/sessions$/);
    if (sessionsMatch && request.method === "GET") {
      let userId: string;
      try { userId = decodeURIComponent(sessionsMatch[1]); }
      catch { return json({ success: false, message: "Invalid user ID" }, 400); }
      if (!isValidId(userId)) return json({ success: false, message: "Invalid user ID" }, 400);
      try {
        const result = await env.DB.prepare(`
          SELECT id, device_info, created_at, last_used_at, expires_at, revoked_at, revoke_reason
          FROM user_sessions
          WHERE user_id = ?
          ORDER BY created_at DESC
          LIMIT 50
        `).bind(userId).all<Record<string, unknown>>();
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

    return json({ success: false, message: "API endpoint not found" }, 404);
  },
};
