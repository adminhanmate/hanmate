// Admin user routes are reachable only through index.ts after its shared-secret check.
import { hasUserExamLockColumn } from "./database-schema";

type Db = { DB: D1Database };
type Row = Record<string, unknown>;

const USER_ROLES = ["USER", "TEACHER", "ADMIN"] as const;
type UserRole = (typeof USER_ROLES)[number];

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function isValidId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

async function readBody(request: Request): Promise<Row | null> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;

  const contentLength = Number(request.headers.get("Content-Length") ?? "0");
  if (contentLength > 16_384) return null;

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 16_384) return null;
    const body: unknown = JSON.parse(raw);
    if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Row;
  } catch {
    return null;
  }
}

function decodeId(raw: string): string | null {
  try {
    const value = decodeURIComponent(raw);
    return isValidId(value) ? value : null;
  } catch {
    return null;
  }
}

async function getTargetUser(env: Db, userId: string) {
  return env.DB.prepare(`
    SELECT
      u.id,
      CASE
        WHEN EXISTS (
          SELECT 1 FROM user_roles ur
          JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.name = 'ADMIN'
        ) THEN 'ADMIN'
        WHEN EXISTS (
          SELECT 1 FROM user_roles ur
          JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.name = 'TEACHER'
        ) THEN 'TEACHER'
        ELSE 'USER'
      END AS role
    FROM users u
    WHERE u.id = ? AND u.deleted_at IS NULL
    LIMIT 1
  `).bind(userId).first<{ id: string; role: UserRole }>();
}

function sessionRevocationStatements(
  env: Db,
  userId: string,
  reason: string,
): D1PreparedStatement[] {
  return [
    env.DB.prepare(`
      UPDATE user_sessions
      SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP), revoke_reason = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `).bind(reason, userId),
    env.DB.prepare(`
      UPDATE refresh_tokens
      SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
      WHERE used_at IS NULL AND session_id IN (
        SELECT id FROM user_sessions WHERE user_id = ?
      )
    `).bind(userId),
  ];
}

export async function handleAdminRoutes(
  request: Request,
  url: URL,
  env: Db,
): Promise<Response | null> {
  if (url.pathname === "/api/v1/internal/admin/users" && request.method === "GET") {
    const role = url.searchParams.get("role") ?? "";
    const keyword = (url.searchParams.get("keyword") ?? "").trim();
    if (role && !USER_ROLES.includes(role as UserRole)) {
      return json({ success: false, message: "Invalid role filter" }, 400);
    }
    if (keyword.length > 100) {
      return json({ success: false, message: "Search term is too long" }, 400);
    }

    try {
      const examLockAvailable = await hasUserExamLockColumn(env.DB);
      const conditions = ["u.deleted_at IS NULL"];
      const bindings: unknown[] = [];
      if (role) {
        conditions.push(`EXISTS (
          SELECT 1
          FROM user_roles filter_ur
          JOIN roles filter_r ON filter_r.id = filter_ur.role_id
          WHERE filter_ur.user_id = u.id AND filter_r.name = ?
        )`);
        bindings.push(role === "USER" ? "STUDENT" : role);
      }
      if (keyword) {
        conditions.push("(lower(u.full_name) LIKE ? OR lower(u.email) LIKE ?)");
        const searchTerm = `%${keyword.toLowerCase()}%`;
        bindings.push(searchTerm, searchTerm);
      }

      const result = await env.DB.prepare(`
        SELECT
          u.id,
          u.full_name AS fullName,
          u.email,
          CASE
            WHEN u.google_id IS NOT NULL AND u.password_hash IS NOT NULL THEN 'BOTH'
            WHEN u.google_id IS NOT NULL THEN 'GOOGLE'
            ELSE 'LOCAL'
          END AS authProvider,
          CASE WHEN u.status = 'ACTIVE' THEN 1 ELSE 0 END AS enabled,
          ${examLockAvailable ? "CASE WHEN u.exam_locked = 1 THEN 1 ELSE 0 END" : "0"} AS examLocked,
          ${examLockAvailable ? "1" : "0"} AS examLockAvailable,
          CASE
            WHEN EXISTS (
              SELECT 1 FROM user_roles ur
              JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id AND r.name = 'ADMIN'
            ) THEN 'ADMIN'
            WHEN EXISTS (
              SELECT 1 FROM user_roles ur
              JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = u.id AND r.name = 'TEACHER'
            ) THEN 'TEACHER'
            ELSE 'USER'
          END AS role,
          (
            SELECT strftime('%Y-%m-%dT%H:%M:%fZ', MAX(s.created_at))
            FROM user_sessions s
            WHERE s.user_id = u.id
          ) AS lastLoginAt,
          (
            SELECT strftime('%Y-%m-%dT%H:%M:%fZ', MAX(s.last_used_at))
            FROM user_sessions s
            WHERE s.user_id = u.id
              AND s.revoked_at IS NULL
              AND julianday(s.expires_at) > julianday('now')
          ) AS lastSeenAt,
          (
            SELECT COUNT(*)
            FROM user_sessions s
            WHERE s.user_id = u.id
              AND s.revoked_at IS NULL
              AND julianday(s.expires_at) > julianday('now')
          ) AS activeSessionCount,
          CASE WHEN EXISTS (
            SELECT 1
            FROM exam_attempts ea
            WHERE ea.user_id = u.id AND ea.ended_at IS NULL
          ) THEN 1 ELSE 0 END AS examInProgress
        FROM users u
        WHERE ${conditions.join(" AND ")}
        ORDER BY u.created_at DESC
      `).bind(...bindings).all<Row>();

      return json({
        success: true,
        users: result.results.map((user) => ({
          ...user,
          enabled: user.enabled === 1,
          examLocked: user.examLocked === 1,
          examLockAvailable: user.examLockAvailable === 1,
        })),
      });
    } catch (error) {
      console.error("Unable to list admin users", error);
      return json({ success: false, message: "Unable to list users" }, 500);
    }
  }

  const roleMatch = url.pathname.match(/^\/api\/v1\/internal\/admin\/users\/([^/]+)\/role$/);
  if (roleMatch && request.method === "PUT") {
    const userId = decodeId(roleMatch[1]);
    if (!userId) return json({ success: false, message: "Invalid user ID" }, 400);

    const body = await readBody(request);
    const actorId = body?.actorId;
    const requestedRole = body?.role;
    if (!isValidId(actorId) || typeof requestedRole !== "string"
      || !USER_ROLES.includes(requestedRole as UserRole)) {
      return json({ success: false, message: "Invalid role request" }, 400);
    }
    if (actorId === userId) {
      return json({ success: false, message: "You cannot change your own role" }, 403);
    }

    try {
      const target = await getTargetUser(env, userId);
      if (!target) return json({ success: false, message: "User not found" }, 404);
      if (target.role === "ADMIN") {
        return json({ success: false, message: "Admin roles cannot be changed here" }, 403);
      }

      const roleName = requestedRole === "USER" ? "STUDENT" : requestedRole;
      const role = await env.DB.prepare(
        "SELECT id FROM roles WHERE name = ? LIMIT 1",
      ).bind(roleName).first<{ id: string }>();
      if (!role) {
        return json({ success: false, message: "Role not found" }, 500);
      }

      await env.DB.batch([
        env.DB.prepare("DELETE FROM user_roles WHERE user_id = ?").bind(userId),
        env.DB.prepare(
          "INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)",
        ).bind(userId, role.id),
      ]);
      return json({ success: true });
    } catch (error) {
      console.error("Unable to update admin user role", error);
      return json({ success: false, message: "Unable to update user role" }, 500);
    }
  }

  const statusMatch = url.pathname.match(/^\/api\/v1\/internal\/admin\/users\/([^/]+)\/status$/);
  if (statusMatch && request.method === "PATCH") {
    const userId = decodeId(statusMatch[1]);
    if (!userId) return json({ success: false, message: "Invalid user ID" }, 400);

    const body = await readBody(request);
    const actorId = body?.actorId;
    const enabled = body?.enabled;
    if (!isValidId(actorId) || typeof enabled !== "boolean") {
      return json({ success: false, message: "Invalid status request" }, 400);
    }
    if (actorId === userId) {
      return json({ success: false, message: "You cannot change your own status" }, 403);
    }

    try {
      const target = await getTargetUser(env, userId);
      if (!target) return json({ success: false, message: "User not found" }, 404);
      if (target.role === "ADMIN") {
        return json({ success: false, message: "Admin accounts cannot be changed here" }, 403);
      }

      const statements = [env.DB.prepare(`
        UPDATE users
        SET status = ?,
            locked_at = CASE WHEN ? = 1 THEN NULL ELSE CURRENT_TIMESTAMP END,
            lock_reason = CASE WHEN ? = 1 THEN NULL ELSE 'Disabled by administrator' END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND deleted_at IS NULL
      `).bind(enabled ? "ACTIVE" : "LOCKED", enabled ? 1 : 0, enabled ? 1 : 0, userId)];
      if (!enabled) {
        statements.push(...sessionRevocationStatements(env, userId, "disabled_by_admin"));
      }
      await env.DB.batch(statements);
      return json({ success: true });
    } catch (error) {
      console.error("Unable to update admin user status", error);
      return json({ success: false, message: "Unable to update user status" }, 500);
    }
  }

  const examLockMatch = url.pathname.match(/^\/api\/v1\/internal\/admin\/users\/([^/]+)\/exam-lock$/);
  if (examLockMatch && request.method === "PATCH") {
    const userId = decodeId(examLockMatch[1]);
    if (!userId) return json({ success: false, message: "Invalid user ID" }, 400);

    const body = await readBody(request);
    const actorId = body?.actorId;
    const examLocked = body?.examLocked;
    if (!isValidId(actorId) || typeof examLocked !== "boolean") {
      return json({ success: false, message: "Invalid exam lock request" }, 400);
    }
    if (actorId === userId) {
      return json({ success: false, message: "You cannot change your own exam access" }, 403);
    }

    try {
      const target = await getTargetUser(env, userId);
      if (!target) return json({ success: false, message: "User not found" }, 404);
      if (target.role !== "USER") {
        return json({ success: false, message: "Exam access can only be changed for users" }, 400);
      }
      if (!(await hasUserExamLockColumn(env.DB))) {
        return json({
          success: false,
          code: "MIGRATION_REQUIRED",
          message: "Database migration 0007_admin_exam_lock.sql is required",
        }, 503);
      }
      await env.DB.prepare(`
        UPDATE users
        SET exam_locked = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND deleted_at IS NULL
      `).bind(examLocked ? 1 : 0, userId).run();
      return json({ success: true });
    } catch (error) {
      console.error("Unable to update admin exam lock", error);
      return json({ success: false, message: "Unable to update exam access" }, 500);
    }
  }

  const deleteMatch = url.pathname.match(/^\/api\/v1\/internal\/admin\/users\/([^/]+)$/);
  if (deleteMatch && request.method === "DELETE") {
    const userId = decodeId(deleteMatch[1]);
    const actorId = url.searchParams.get("actorId");
    if (!userId || !isValidId(actorId)) {
      return json({ success: false, message: "Invalid delete request" }, 400);
    }
    if (actorId === userId) {
      return json({ success: false, message: "You cannot delete your own account" }, 403);
    }

    try {
      const target = await getTargetUser(env, userId);
      if (!target) return json({ success: false, message: "User not found" }, 404);
      if (target.role === "ADMIN") {
        return json({ success: false, message: "Admin accounts cannot be deleted here" }, 403);
      }
      await env.DB.batch([
        env.DB.prepare(`
        UPDATE users
        SET status = 'LOCKED',
            locked_at = CURRENT_TIMESTAMP,
            lock_reason = 'Removed by administrator',
            deleted_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND deleted_at IS NULL
        `).bind(userId),
        ...sessionRevocationStatements(env, userId, "deleted_by_admin"),
      ]);
      return json({ success: true });
    } catch (error) {
      console.error("Unable to remove admin user", error);
      return json({ success: false, message: "Unable to remove user" }, 500);
    }
  }

  return null;
}
