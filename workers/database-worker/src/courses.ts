// Profile, credential, course and lesson routes used by the Spring Boot backend.
// Called from index.ts after the shared-secret check, so every route here is trusted-backend only.

import { migrateLegacyAvatar } from "./avatars";

type Db = { DB: D1Database; AVATARS: R2Bucket };
type Row = Record<string, unknown>;

const SMALL_BODY_LIMIT = 16_384;
const LARGE_BODY_LIMIT = 512 * 1024; // lesson content may be up to 100,000 characters

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

function isValidId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

async function readBody(request: Request, maxBytes: number): Promise<Row | null> {
  const contentType = request.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;
  if (Number(request.headers.get("Content-Length") ?? "0") > maxBytes) return null;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > maxBytes) return null;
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

// `all` = caller may see every course (admin / student catalogue); otherwise ownerId is required.
type Scope = { all: boolean; ownerId: string | null };

function scopeFromQuery(url: URL): Scope | null {
  const all = url.searchParams.get("all") === "true";
  const owner = url.searchParams.get("ownerId") || null;
  if (owner !== null && !isValidId(owner)) return null;
  if (!all && owner === null) return null;
  return { all, ownerId: owner };
}

function scopeFromBody(body: Row): Scope | null {
  const all = body.all === true;
  const owner = typeof body.ownerId === "string" && body.ownerId ? body.ownerId : null;
  if (owner !== null && !isValidId(owner)) return null;
  if (!all && owner === null) return null;
  return { all, ownerId: owner };
}

function validTitle(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 150;
}

async function findCourse(env: Db, courseId: string, scope: Scope): Promise<Row | null> {
  const sql = scope.all
    ? "SELECT * FROM courses WHERE id = ? LIMIT 1"
    : "SELECT * FROM courses WHERE id = ? AND owner_id = ? LIMIT 1";
  const stmt = env.DB.prepare(sql);
  return await (scope.all ? stmt.bind(courseId) : stmt.bind(courseId, scope.ownerId)).first<Row>();
}

export async function handleProfileAndCourseRoutes(
  request: Request,
  url: URL,
  env: Db,
): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;

  try {
    // ---------- profile / credentials ----------
    const userMatch = path.match(/^\/api\/v1\/internal\/users\/([^/]+)\/(profile(?:\/avatar)?|credentials|password|google-id|delete)$/);
    if (userMatch) {
      const userId = decodeId(userMatch[1]);
      if (!userId) return json({ success: false, message: "Invalid user ID" }, 400);
      const kind = userMatch[2];

      if (kind === "profile/avatar" && method === "POST") {
        const body = await readBody(request, LARGE_BODY_LIMIT);
        if (!body) return json({ success: false, message: "Invalid avatar body" }, 400);
        const avatarKey = typeof body.avatarKey === "string" ? body.avatarKey : "";
        const imageMatch = avatarKey.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
        const isGoogleImage = avatarKey.length <= 2048
          && /^https:\/\/[^/]+\.googleusercontent\.com\//i.test(avatarKey);
        if ((!imageMatch || avatarKey.length > 350_000) && !isGoogleImage) {
          return json({ success: false, message: "Invalid avatar image" }, 400);
        }

        let imageBytes: Uint8Array;
        let contentType: string;
        if (imageMatch) {
          const binary = atob(imageMatch[2]);
          imageBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
          contentType = `image/${imageMatch[1]}`;
        } else {
          const response = await fetch(avatarKey);
          contentType = response.headers.get("Content-Type")?.split(";")[0].toLowerCase() ?? "";
          if (!response.ok || !["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
            return json({ success: false, message: "Google avatar could not be downloaded" }, 400);
          }
          const declaredSize = Number(response.headers.get("Content-Length") ?? "0");
          if (declaredSize > 5 * 1024 * 1024) return json({ success: false, message: "Avatar is too large" }, 413);
          imageBytes = new Uint8Array(await response.arrayBuffer());
          if (imageBytes.byteLength > 5 * 1024 * 1024) return json({ success: false, message: "Avatar is too large" }, 413);
        }

        const extension = contentType === "image/jpeg" ? "jpg" : contentType.slice(6);
        const newKey = `avatars/${userId}/${crypto.randomUUID()}.${extension}`;
        const existing = await env.DB.prepare(`
          SELECT avatar_key FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1
        `).bind(userId).first<{ avatar_key: string | null }>();
        if (!existing) return json({ success: false, message: "User not found" }, 404);

        await env.AVATARS.put(newKey, imageBytes, {
          httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" },
        });
        const result = await env.DB.prepare(`
          UPDATE users SET avatar_key = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND deleted_at IS NULL
        `).bind(newKey, userId).run();
        if (!result.meta.changes) {
          await env.AVATARS.delete(newKey);
          return json({ success: false, message: "User not found" }, 404);
        }
        if (existing.avatar_key?.startsWith(`avatars/${userId}/`)) {
          await env.AVATARS.delete(existing.avatar_key).catch(() => undefined);
        }
        return json({ success: true, avatarKey: newKey });
      }

      if (kind === "profile" && method === "GET") {
        const user = await env.DB.prepare(`
          SELECT id, email, full_name, avatar_key, email_verified, status, created_at, updated_at
          FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1
        `).bind(userId).first<Row>();
        if (!user) return json({ success: false, message: "User not found" }, 404);
        const roles = await env.DB.prepare(`
          SELECT r.name FROM roles r
          INNER JOIN user_roles ur ON ur.role_id = r.id
          WHERE ur.user_id = ? ORDER BY r.name
        `).bind(userId).all<{ name: string }>();
        return json({
          success: true,
          profile: { ...user, fullName: user.full_name, roles: roles.results.map((r) => r.name) },
        });
      }

      if (kind === "profile" && method === "POST") {
        const body = await readBody(request, SMALL_BODY_LIMIT);
        if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
        const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
        if (fullName.length < 2 || fullName.length > 100) {
          return json({ success: false, message: "Invalid full name" }, 400);
        }
        const result = await env.DB.prepare(`
          UPDATE users SET full_name = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND deleted_at IS NULL
        `).bind(fullName, userId).run();
        if (!result.meta.changes) return json({ success: false, message: "User not found" }, 404);
        return json({ success: true });
      }

      if (kind === "credentials" && method === "GET") {
        const row = await env.DB.prepare(`
          SELECT password_hash, google_id FROM users
          WHERE id = ? AND deleted_at IS NULL AND status = 'ACTIVE' LIMIT 1
        `).bind(userId).first<{ password_hash: string | null; google_id: string | null }>();
        if (!row) return json({ success: false, message: "User not found" }, 404);
        return json({
          success: true,
          passwordHash: row.password_hash ?? null,
          googleId: row.google_id ?? null,
        });
      }

      if (kind === "delete" && method === "POST") {
        try {
          const results = await env.DB.batch([
            env.DB.prepare(`
              UPDATE users
              SET status = 'LOCKED',
                  locked_at = CURRENT_TIMESTAMP,
                  lock_reason = 'Deleted by user',
                  deleted_at = CURRENT_TIMESTAMP,
                  updated_at = CURRENT_TIMESTAMP
              WHERE id = ? AND status = 'ACTIVE' AND deleted_at IS NULL
            `).bind(userId),
            env.DB.prepare(`
              UPDATE user_sessions
              SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
                  revoke_reason = COALESCE(revoke_reason, 'account_deleted')
              WHERE user_id = ? AND revoked_at IS NULL
            `).bind(userId),
            env.DB.prepare(`
              UPDATE refresh_tokens
              SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
              WHERE used_at IS NULL AND session_id IN (
                SELECT id FROM user_sessions WHERE user_id = ?
              )
            `).bind(userId),
          ]);
          if (Number(results[0].meta?.changes ?? 0) !== 1) {
            return json({ success: false, message: "User not found or already deleted" }, 404);
          }
          return json({ success: true });
        } catch (error) {
          console.error("Unable to delete user account", error);
          return json({ success: false, message: "Unable to delete user account" }, 500);
        }
      }

      if (kind === "password" && method === "POST") {
        const body = await readBody(request, SMALL_BODY_LIMIT);
        if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
        const hash = body.passwordHash;
        const passwordChangeRequired = body.passwordChangeRequired === undefined
          ? false
          : body.passwordChangeRequired;
        if (typeof passwordChangeRequired !== "boolean" || (hash === null && passwordChangeRequired)) {
          return json({ success: false, message: "Invalid password settings" }, 400);
        }
        if (hash !== null && (typeof hash !== "string" || hash.length < 20 || hash.length > 100 || !hash.startsWith("$2"))) {
          return json({ success: false, message: "Invalid password hash" }, 400);
        }
        if (hash === null) {
          const result = await env.DB.prepare(`
            UPDATE users SET password_hash = NULL, password_change_required = 0, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL AND status = 'ACTIVE' AND google_id IS NOT NULL
          `).bind(userId).run();
          if (!result.meta.changes) return json({ success: false, message: "Google user not found" }, 404);
          return json({ success: true });
        }
        const result = await env.DB.prepare(`
          UPDATE users
          SET password_hash = ?, password_change_required = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND deleted_at IS NULL AND status = 'ACTIVE'
            AND (? = 0 OR google_id IS NOT NULL)
        `).bind(hash, passwordChangeRequired ? 1 : 0, userId, passwordChangeRequired ? 1 : 0).run();
        if (!result.meta.changes) return json({ success: false, message: "User not found or ineligible" }, 404);
        return json({ success: true });
      }

      if (kind === "google-id" && method === "POST") {
        const body = await readBody(request, SMALL_BODY_LIMIT);
        if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
        const googleId = typeof body.googleId === "string" ? body.googleId.trim() : "";
        if (!googleId || googleId.length > 255) {
          return json({ success: false, message: "Invalid Google ID" }, 400);
        }
        try {
          const result = await env.DB.prepare(`
            UPDATE users SET google_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL AND status = 'ACTIVE'
              AND (google_id IS NULL OR google_id = ?)
          `).bind(googleId, userId, googleId).run();
          if (!result.meta.changes) {
            return json({ success: false, message: "Google ID is already linked to another account" }, 409);
          }
          return json({ success: true });
        } catch (error) {
          if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
            return json({ success: false, message: "Google ID is already linked to another account" }, 409);
          }
          throw error;
        }
      }

      return null;
    }

    // ---------- courses ----------
    if (path === "/api/v1/internal/materials" && method === "GET") {
      const scope = scopeFromQuery(url);
      if (!scope) return json({ success: false, message: "Invalid access scope" }, 400);

      const base = `
        SELECT m.id, l.course_id AS courseId, m.lesson_id AS lessonId,
               m.skill_type AS skillType, m.title, m.description,
               m.file_type AS fileType, m.file_url AS fileUrl,
               m.file_format AS fileFormat, m.file_size_bytes AS fileSizeBytes,
               strftime('%Y-%m-%dT%H:%M:%fZ', m.created_at) AS createdAt,
               c.title AS courseTitle, l.title AS lessonTitle,
               u.full_name AS createdByName
        FROM lesson_materials m
        INNER JOIN lessons l ON l.id = m.lesson_id
        INNER JOIN courses c ON c.id = l.course_id
        LEFT JOIN users u ON u.id = m.created_by`;
      const stmt = scope.all
        ? env.DB.prepare(`${base} ORDER BY m.created_at DESC, m.id LIMIT 1000`)
        : env.DB.prepare(`${base} WHERE c.owner_id = ? ORDER BY m.created_at DESC, m.id LIMIT 1000`)
            .bind(scope.ownerId);
      const result = await stmt.all<Row>();
      return json({ success: true, materials: result.results });
    }

    if (path === "/api/v1/internal/courses" && method === "GET") {
      const scope = scopeFromQuery(url);
      if (!scope) return json({ success: false, message: "Invalid access scope" }, 400);
      const base = `
        SELECT c.id, c.owner_id, c.title, c.description, c.created_at, c.updated_at,
               (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lesson_count
        FROM courses c`;
      const stmt = scope.all
        ? env.DB.prepare(`${base} ORDER BY c.created_at DESC LIMIT 500`)
        : env.DB.prepare(`${base} WHERE c.owner_id = ? ORDER BY c.created_at DESC LIMIT 500`).bind(scope.ownerId);
      const result = await stmt.all<Row>();
      return json({ success: true, courses: result.results });
    }

    if (path === "/api/v1/internal/courses" && method === "POST") {
      const body = await readBody(request, LARGE_BODY_LIMIT);
      if (!body) return json({ success: false, message: "Invalid JSON body or content type" }, 400);
      if (!isValidId(body.ownerId) || !validTitle(body.title)
          || (body.description != null && (typeof body.description !== "string" || body.description.length > 5000))) {
        return json({ success: false, message: "Invalid course data" }, 400);
      }
      const owner = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1")
        .bind(body.ownerId).first();
      if (!owner) return json({ success: false, message: "Owner not found" }, 404);
      const id = crypto.randomUUID();
      await env.DB.prepare(`
        INSERT INTO courses (id, owner_id, title, description) VALUES (?, ?, ?, ?)
      `).bind(id, body.ownerId, body.title.trim(), body.description ?? null).run();
      const course = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(id).first<Row>();
      return json({ success: true, course: { ...course, lessons: [] } }, 201);
    }

    // ---------- lesson materials ----------
    const materialsMatch = path.match(
      /^\/api\/v1\/internal\/courses\/([^/]+)\/lessons\/([^/]+)\/materials$/,
    );
    if (materialsMatch && method === "GET") {
      const courseId = decodeId(materialsMatch[1]);
      const lessonId = decodeId(materialsMatch[2]);
      const scope = scopeFromQuery(url);
      if (!courseId || !lessonId) return json({ success: false, message: "Invalid identifier" }, 400);
      if (!scope) return json({ success: false, message: "Invalid access scope" }, 400);
      if (!(await findCourse(env, courseId, scope))) {
        return json({ success: false, message: "Course not found" }, 404);
      }
      const lesson = await env.DB.prepare(
        "SELECT id FROM lessons WHERE id = ? AND course_id = ? LIMIT 1",
      ).bind(lessonId, courseId).first<Row>();
      if (!lesson) return json({ success: false, message: "Lesson not found" }, 404);

      const result = await env.DB.prepare(`
        SELECT id, lesson_id AS lessonId, skill_type AS skillType, title, description,
               file_type AS fileType, file_url AS fileUrl, file_format AS fileFormat,
               file_size_bytes AS fileSizeBytes, created_at AS createdAt
        FROM lesson_materials
        WHERE lesson_id = ?
        ORDER BY created_at DESC, id
      `).bind(lessonId).all<Row>();
      return json({ success: true, materials: result.results });
    }

    // ---------- lessons ----------
    const lessonsMatch = path.match(/^\/api\/v1\/internal\/courses\/([^/]+)\/lessons(?:\/([^/]+))?$/);
    if (lessonsMatch) {
      const courseId = decodeId(lessonsMatch[1]);
      const lessonId = lessonsMatch[2] === undefined ? undefined : decodeId(lessonsMatch[2]);
      if (!courseId || lessonId === null) return json({ success: false, message: "Invalid identifier" }, 400);

      if (lessonId === undefined && method === "POST") {
        const body = await readBody(request, LARGE_BODY_LIMIT);
        const scope = body ? scopeFromBody(body) : null;
        if (!body || !scope) return json({ success: false, message: "Invalid request" }, 400);
        if (!validTitle(body.title) || typeof body.content !== "string" || body.content.length > 100_000) {
          return json({ success: false, message: "Invalid lesson data" }, 400);
        }
        if (!(await findCourse(env, courseId, scope))) {
          return json({ success: false, message: "Course not found" }, 404);
        }
        const id = crypto.randomUUID();
        await env.DB.prepare(`
          INSERT INTO lessons (id, course_id, title, content, position)
          VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM lessons WHERE course_id = ?))
        `).bind(id, courseId, body.title.trim(), body.content, courseId).run();
        const lesson = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(id).first<Row>();
        return json({ success: true, lesson }, 201);
      }

      if (lessonId !== undefined) {
        if (method === "GET" || method === "DELETE") {
          const scope = scopeFromQuery(url);
          if (!scope) return json({ success: false, message: "Invalid access scope" }, 400);
          if (!(await findCourse(env, courseId, scope))) {
            return json({ success: false, message: "Course not found" }, 404);
          }
          const lesson = await env.DB.prepare("SELECT * FROM lessons WHERE id = ? AND course_id = ?")
            .bind(lessonId, courseId).first<Row>();
          if (!lesson) return json({ success: false, message: "Lesson not found" }, 404);
          if (method === "GET") return json({ success: true, lesson });
          await env.DB.prepare("DELETE FROM lessons WHERE id = ? AND course_id = ?").bind(lessonId, courseId).run();
          return json({ success: true });
        }

        if (method === "PUT") {
          const body = await readBody(request, LARGE_BODY_LIMIT);
          const scope = body ? scopeFromBody(body) : null;
          if (!body || !scope) return json({ success: false, message: "Invalid request" }, 400);
          if (!validTitle(body.title) || typeof body.content !== "string" || body.content.length > 100_000) {
            return json({ success: false, message: "Invalid lesson data" }, 400);
          }
          if (!(await findCourse(env, courseId, scope))) {
            return json({ success: false, message: "Course not found" }, 404);
          }
          const result = await env.DB.prepare(`
            UPDATE lessons SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND course_id = ?
          `).bind(body.title.trim(), body.content, lessonId, courseId).run();
          if (!result.meta.changes) return json({ success: false, message: "Lesson not found" }, 404);
          const lesson = await env.DB.prepare("SELECT * FROM lessons WHERE id = ?").bind(lessonId).first<Row>();
          return json({ success: true, lesson });
        }
      }
      return null;
    }

    // ---------- single course ----------
    const courseMatch = path.match(/^\/api\/v1\/internal\/courses\/([^/]+)$/);
    if (courseMatch) {
      const courseId = decodeId(courseMatch[1]);
      if (!courseId) return json({ success: false, message: "Invalid course ID" }, 400);

      if (method === "GET" || method === "DELETE") {
        const scope = scopeFromQuery(url);
        if (!scope) return json({ success: false, message: "Invalid access scope" }, 400);
        const course = await findCourse(env, courseId, scope);
        if (!course) return json({ success: false, message: "Course not found" }, 404);
        if (method === "GET") {
          const lessons = await env.DB.prepare(`
            SELECT id, course_id, title, position, created_at, updated_at
            FROM lessons WHERE course_id = ? ORDER BY position, created_at
          `).bind(courseId).all<Row>();
          return json({ success: true, course: { ...course, lessons: lessons.results } });
        }
        await env.DB.batch([
          env.DB.prepare("DELETE FROM lessons WHERE course_id = ?").bind(courseId),
          env.DB.prepare("DELETE FROM courses WHERE id = ?").bind(courseId),
        ]);
        return json({ success: true });
      }

      if (method === "PUT") {
        const body = await readBody(request, LARGE_BODY_LIMIT);
        const scope = body ? scopeFromBody(body) : null;
        if (!body || !scope) return json({ success: false, message: "Invalid request" }, 400);
        if (!validTitle(body.title)
            || (body.description != null && (typeof body.description !== "string" || body.description.length > 5000))) {
          return json({ success: false, message: "Invalid course data" }, 400);
        }
        if (!(await findCourse(env, courseId, scope))) {
          return json({ success: false, message: "Course not found" }, 404);
        }
        await env.DB.prepare(`
          UPDATE courses SET title = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
        `).bind(body.title.trim(), body.description ?? null, courseId).run();
        const course = await env.DB.prepare("SELECT * FROM courses WHERE id = ?").bind(courseId).first<Row>();
        return json({ success: true, course });
      }
      return null;
    }
  } catch {
    return json({ success: false, message: "Database operation failed" }, 500);
  }

  return null;
}
