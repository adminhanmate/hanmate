var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.ts
function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
__name(json, "json");
async function isAuthorized(request, env) {
  const expectedSecret = env.API_SECRET;
  const authorization = request.headers.get("Authorization") ?? "";
  if (!expectedSecret || !authorization.startsWith("Bearer ")) return false;
  const suppliedSecret = authorization.slice(7);
  if (!suppliedSecret || suppliedSecret.length > 1024) return false;
  const encoder = new TextEncoder();
  const [expectedDigest, suppliedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expectedSecret)),
    crypto.subtle.digest("SHA-256", encoder.encode(suppliedSecret))
  ]);
  const expected = new Uint8Array(expectedDigest);
  const supplied = new Uint8Array(suppliedDigest);
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= expected[index] ^ supplied[index];
  }
  return difference === 0;
}
__name(isAuthorized, "isAuthorized");
function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
__name(isValidEmail, "isValidEmail");
async function readJsonObject(request) {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;
  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  if (contentLength > 16384) return null;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > 16384) return null;
    const body = JSON.parse(rawBody);
    if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
    return body;
  } catch {
    return null;
  }
}
__name(readJsonObject, "readJsonObject");
async function getPublicUser(env, userId) {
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
  `).bind(userId).first();
  if (!user) return null;
  const roles = await env.DB.prepare(`
    SELECT r.name
    FROM roles r
    INNER JOIN user_roles ur ON ur.role_id = r.id
    WHERE ur.user_id = ?
    ORDER BY r.name
  `).bind(userId).all();
  return {
    ...user,
    roles: roles.results.map((role) => role.name)
  };
}
__name(getPublicUser, "getPublicUser");
function isValidId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
__name(isValidId, "isValidId");
function isValidTokenHash(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
__name(isValidTokenHash, "isValidTokenHash");
function isValidExpiry(value) {
  if (typeof value !== "string" || value.length > 40) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.getTime() > Date.now() && date.getTime() <= Date.now() + 7 * 24 * 60 * 60 * 1e3 + 6e4;
}
__name(isValidExpiry, "isValidExpiry");
async function revokeSession(env, sessionId, reason) {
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
    `).bind(sessionId)
  ]);
}
__name(revokeSession, "revokeSession");
async function getSessionUser(env, userId) {
  const user = await getPublicUser(env, userId);
  if (!user || user.deleted_at !== null || user.status !== "ACTIVE") return null;
  return user;
}
__name(getSessionUser, "getSessionUser");
async function revokeUserSessions(env, userId, reason) {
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
    `).bind(userId)
  ]);
}
__name(revokeUserSessions, "revokeUserSessions");
var src_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS status").first();
        return json({
          success: true,
          message: "Database connection successful",
          database: result
        });
      } catch {
        return json(
          { success: false, message: "Database connection failed" },
          500
        );
      }
    }
    if (!await isAuthorized(request, env)) {
      return json({ success: false, message: "Unauthorized" }, 401);
    }
    if (url.pathname === "/api/v1/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS status").first();
        return json({
          success: true,
          message: "Authenticated database connection successful",
          database: result
        });
      } catch {
        return json(
          { success: false, message: "Database connection failed" },
          500
        );
      }
    }
    if (url.pathname === "/api/v1/users" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) {
        return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      }
      const protectedFields = ["status", "deleted_at", "locked_at", "lock_reason", "created_at", "updated_at"];
      if (protectedFields.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
        return json({ success: false, message: "Protected fields are not accepted" }, 400);
      }
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
      const passwordHash = typeof body.password_hash === "string" ? body.password_hash : null;
      const googleId = typeof body.google_id === "string" ? body.google_id.trim() : null;
      const avatarKey = typeof body.avatar_key === "string" ? body.avatar_key.trim() : null;
      const emailVerified = body.email_verified === void 0 ? false : body.email_verified;
      const userId = typeof body.id === "string" && body.id.trim() ? body.id.trim() : crypto.randomUUID();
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
      const roles = body.roles === void 0 ? ["STUDENT"] : body.roles;
      const allowedRoles = /* @__PURE__ */ new Set(["ADMIN", "TEACHER", "STUDENT"]);
      if (!Array.isArray(roles) || roles.length < 1 || roles.length > 3 || roles.some((role) => typeof role !== "string" || !allowedRoles.has(role)) || new Set(roles).size !== roles.length) {
        return json({ success: false, message: "Invalid roles" }, 400);
      }
      try {
        const existingUser = await env.DB.prepare(`
          SELECT id FROM users WHERE email = ? COLLATE NOCASE LIMIT 1
        `).bind(email).first();
        if (existingUser) {
          return json({ success: false, message: "Email is already in use" }, 409);
        }
        const rolePlaceholders = roles.map(() => "?").join(", ");
        const roleResult = await env.DB.prepare(`
          SELECT id, name FROM roles WHERE name IN (${rolePlaceholders})
        `).bind(...roles).all();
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
            emailVerified ? 1 : 0
          ),
          ...roleResult.results.map((role) => env.DB.prepare(`
            INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)
          `).bind(userId, role.id))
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
    const userByIdMatch = url.pathname.match(/^\/api\/v1\/users\/([^/]+)$/);
    if (userByIdMatch && request.method === "GET") {
      let userId;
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
        `).bind(email).first();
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
        `).bind(userId).all();
        return json({
          success: true,
          user: {
            ...user,
            roles: roles.results.map((role) => role.name)
          }
        });
      } catch {
        return json(
          { success: false, message: "Database query failed" },
          500
        );
      }
    }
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
          `).bind(refreshTokenId, sessionId, tokenHash, expiresAt)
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
    if (url.pathname === "/api/v1/internal/sessions/refresh" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      const oldTokenHash = body.tokenHash;
      const newTokenHash = body.newTokenHash;
      const newExpiresAt = body.expiresAt;
      const newTokenId = crypto.randomUUID();
      if (!isValidTokenHash(oldTokenHash) || !isValidTokenHash(newTokenHash) || oldTokenHash === newTokenHash || !isValidExpiry(newExpiresAt)) {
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
        `).bind(oldTokenHash).first();
        if (!record) return json({ success: false, code: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid" }, 401);
        const sessionId = String(record.session_id);
        if (record.used_at !== null && record.used_at !== void 0) {
          await revokeSession(env, sessionId, "refresh_token_reuse");
          return json({ success: false, code: "REFRESH_TOKEN_REUSE", message: "Refresh token reuse detected" }, 401);
        }
        const isExpired = /* @__PURE__ */ __name((value) => typeof value !== "string" || !Number.isFinite(new Date(value).getTime()) || new Date(value).getTime() <= Date.now(), "isExpired");
        if (record.token_revoked_at || record.session_revoked_at || isExpired(record.token_expires_at) || isExpired(record.session_expires_at)) {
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
          )
        ]);
        const changed = /* @__PURE__ */ __name((result) => Number(result.meta?.changes ?? 0), "changed");
        if (changed(batchResults[0]) !== 1 || changed(batchResults[1]) !== 1 || changed(batchResults[2]) !== 1 || changed(batchResults[3]) !== 1) {
          await revokeSession(env, sessionId, "refresh_token_reuse");
          return json({
            success: false,
            code: "REFRESH_TOKEN_REUSE",
            message: "Refresh token was already used"
          }, 401);
        }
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
    if (url.pathname === "/api/v1/internal/sessions/revoke" && request.method === "POST") {
      const body = await readJsonObject(request);
      if (!body || !isValidTokenHash(body.tokenHash)) {
        return json({ success: false, message: "Invalid refresh token hash" }, 400);
      }
      try {
        const row = await env.DB.prepare(`
          SELECT session_id FROM refresh_tokens WHERE token_hash = ? LIMIT 1
        `).bind(body.tokenHash).first();
        if (row) await revokeSession(env, row.session_id, "logout");
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to revoke session" }, 500);
      }
    }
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
          `).bind(body.userId)
        ]);
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to revoke sessions" }, 500);
      }
    }
    const sessionsMatch = url.pathname.match(/^\/api\/v1\/internal\/users\/([^/]+)\/sessions$/);
    if (sessionsMatch && request.method === "GET") {
      let userId;
      try {
        userId = decodeURIComponent(sessionsMatch[1]);
      } catch {
        return json({ success: false, message: "Invalid user ID" }, 400);
      }
      if (!isValidId(userId)) return json({ success: false, message: "Invalid user ID" }, 400);
      try {
        const result = await env.DB.prepare(`
          SELECT id, device_info, created_at, last_used_at, expires_at, revoked_at, revoke_reason
          FROM user_sessions
          WHERE user_id = ?
          ORDER BY created_at DESC
          LIMIT 50
        `).bind(userId).all();
        return json({ success: true, sessions: result.results });
      } catch {
        return json({ success: false, message: "Unable to list sessions" }, 500);
      }
    }
    const revokeOneMatch = url.pathname.match(/^\/api\/v1\/internal\/users\/([^/]+)\/sessions\/([^/]+)\/revoke$/);
    if (revokeOneMatch && request.method === "POST") {
      let userId;
      let sessionId;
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
        `).bind(sessionId, userId).first();
        if (!row) return json({ success: false, message: "Session not found" }, 404);
        await revokeSession(env, sessionId, "revoked_by_user");
        return json({ success: true });
      } catch {
        return json({ success: false, message: "Unable to revoke session" }, 500);
      }
    }
    return json({ success: false, message: "API endpoint not found" }, 404);
  }
};

// C:/Users/Admin/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// C:/Users/Admin/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-4BmxJD/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// C:/Users/Admin/AppData/Roaming/npm/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-4BmxJD/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
