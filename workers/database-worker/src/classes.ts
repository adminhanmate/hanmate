// Private classes: teachers/admins create classes, students join with a class code
// (optionally waiting for the owner's approval). Trusted-backend only (called after the secret check).

import type { Row, Scope } from "./http";
import { SMALL_BODY_LIMIT, decodeId, isValidId, json, readBody, scopeFromBody, scopeFromQuery } from "./http";

type Db = { DB: D1Database };

// No 0/O/1/I to avoid typos when a code is read aloud or copied from a board.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

function generateJoinCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

function normalizeCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z0-9]{6,12}$/.test(code) ? code : null;
}

function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 100;
}

function validDescription(value: unknown): boolean {
  return value == null || (typeof value === "string" && value.length <= 1000);
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && /UNIQUE constraint failed/i.test(error.message);
}

const CLASS_SUMMARY = `
  SELECT cl.id, cl.owner_id AS ownerId, u.full_name AS ownerName, cl.name, cl.description,
         cl.join_code AS joinCode, cl.require_approval AS requireApproval,
         cl.created_at AS createdAt, cl.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM class_members m WHERE m.class_id = cl.id AND m.status = 'APPROVED') AS memberCount,
         (SELECT COUNT(*) FROM class_members m WHERE m.class_id = cl.id AND m.status = 'PENDING') AS pendingCount,
         (SELECT COUNT(*) FROM course_classes cc WHERE cc.class_id = cl.id) AS courseCount
  FROM classes cl
  LEFT JOIN users u ON u.id = cl.owner_id`;

function toClass(row: Row): Row {
  return { ...row, requireApproval: Number(row.requireApproval) === 1 };
}

async function findOwnedClass(env: Db, classId: string, scope: Scope): Promise<Row | null> {
  const row = scope.all
    ? await env.DB.prepare(`${CLASS_SUMMARY} WHERE cl.id = ? LIMIT 1`).bind(classId).first<Row>()
    : await env.DB.prepare(`${CLASS_SUMMARY} WHERE cl.id = ? AND cl.owner_id = ? LIMIT 1`)
        .bind(classId, scope.ownerId).first<Row>();
  return row ? toClass(row) : null;
}

async function classDetail(env: Db, cls: Row): Promise<Row> {
  const [members, courses, materials] = await Promise.all([
    env.DB.prepare(`
      SELECT m.user_id AS userId, u.full_name AS fullName, u.email, m.status,
             m.requested_at AS requestedAt, m.approved_at AS approvedAt
      FROM class_members m
      INNER JOIN users u ON u.id = m.user_id
      WHERE m.class_id = ? AND u.deleted_at IS NULL
      ORDER BY m.status DESC, u.full_name
    `).bind(cls.id).all<Row>(),
    env.DB.prepare(`
      SELECT c.id, c.title, c.visibility
      FROM course_classes cc INNER JOIN courses c ON c.id = cc.course_id
      WHERE cc.class_id = ? ORDER BY c.title
    `).bind(cls.id).all<Row>(),
    env.DB.prepare(`
      SELECT m.id, m.title, l.title AS lessonTitle, c.id AS courseId, c.title AS courseTitle
      FROM material_classes mc
      INNER JOIN lesson_materials m ON m.id = mc.material_id
      INNER JOIN lessons l ON l.id = m.lesson_id
      INNER JOIN courses c ON c.id = l.course_id
      WHERE mc.class_id = ? ORDER BY c.title, l.title, m.title
    `).bind(cls.id).all<Row>(),
  ]);
  return { ...cls, members: members.results, courses: courses.results, materials: materials.results };
}

async function insertClassWithCode(
  env: Db,
  ownerId: string,
  name: string,
  description: string | null,
  requireApproval: boolean,
): Promise<string> {
  const id = crypto.randomUUID();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await env.DB.prepare(`
        INSERT INTO classes (id, owner_id, name, description, join_code, require_approval)
        VALUES (?, ?, ?, ?, ?, ?)
      `).bind(id, ownerId, name, description, generateJoinCode(), requireApproval ? 1 : 0).run();
      return id;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error("Could not generate a unique class code");
}

async function rotateJoinCode(env: Db, classId: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await env.DB.prepare("UPDATE classes SET join_code = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(generateJoinCode(), classId).run();
      return;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error("Could not generate a unique class code");
}

export async function handleClassRoutes(request: Request, url: URL, env: Db): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  if (!path.startsWith("/api/v1/internal/classes") && !/^\/api\/v1\/internal\/users\/[^/]+\/classes/.test(path)) {
    return null;
  }

  try {
    // ---------- student side ----------
    if (path === "/api/v1/internal/classes/join" && method === "POST") {
      const body = await readBody(request, SMALL_BODY_LIMIT);
      const code = body ? normalizeCode(body.code) : null;
      if (!body || !isValidId(body.userId) || !code) {
        return json({ success: false, message: "Invalid class code" }, 400);
      }
      const user = await env.DB.prepare(
        "SELECT id FROM users WHERE id = ? AND deleted_at IS NULL AND status = 'ACTIVE' LIMIT 1",
      ).bind(body.userId).first<Row>();
      if (!user) return json({ success: false, message: "User not found" }, 404);
      const cls = await env.DB.prepare(`${CLASS_SUMMARY} WHERE cl.join_code = ? LIMIT 1`).bind(code).first<Row>();
      if (!cls) return json({ success: false, message: "Class not found" }, 404);
      if (cls.ownerId === body.userId) {
        return json({ success: false, message: "You own this class" }, 409);
      }

      const status = Number(cls.requireApproval) === 1 ? "PENDING" : "APPROVED";
      // Re-joining keeps an existing membership (no downgrade from APPROVED to PENDING).
      await env.DB.prepare(`
        INSERT INTO class_members (class_id, user_id, status, approved_at)
        VALUES (?, ?, ?, CASE WHEN ? = 'APPROVED' THEN CURRENT_TIMESTAMP END)
        ON CONFLICT (class_id, user_id) DO NOTHING
      `).bind(cls.id, body.userId, status, status).run();
      const membership = await env.DB.prepare(
        "SELECT status FROM class_members WHERE class_id = ? AND user_id = ? LIMIT 1",
      ).bind(cls.id, body.userId).first<{ status: string }>();
      return json({
        success: true,
        class: { id: cls.id, name: cls.name, description: cls.description, ownerName: cls.ownerName },
        status: membership?.status ?? status,
      });
    }

    const myClassesMatch = path.match(/^\/api\/v1\/internal\/users\/([^/]+)\/classes(?:\/([^/]+))?$/);
    if (myClassesMatch) {
      const userId = decodeId(myClassesMatch[1]);
      const classId = myClassesMatch[2] === undefined ? undefined : decodeId(myClassesMatch[2]);
      if (!userId || classId === null) return json({ success: false, message: "Invalid identifier" }, 400);

      if (classId === undefined && method === "GET") {
        const result = await env.DB.prepare(`
          SELECT cl.id, cl.name, cl.description, u.full_name AS ownerName,
                 m.status, m.requested_at AS requestedAt, m.approved_at AS approvedAt,
                 (SELECT COUNT(*) FROM course_classes cc WHERE cc.class_id = cl.id) AS courseCount
          FROM class_members m
          INNER JOIN classes cl ON cl.id = m.class_id
          LEFT JOIN users u ON u.id = cl.owner_id
          WHERE m.user_id = ?
          ORDER BY m.status, cl.name
        `).bind(userId).all<Row>();
        // Bài học của từng lớp (riêng + công khai được gắn lớp; chỉ lớp đã được duyệt) để học viên bấm thẳng vào.
        const courses = await env.DB.prepare(`
          SELECT cc.class_id AS classId, c.id, c.title, c.description, c.visibility,
                 (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessonCount
          FROM class_members m
          INNER JOIN course_classes cc ON cc.class_id = m.class_id
          INNER JOIN courses c ON c.id = cc.course_id
          WHERE m.user_id = ? AND m.status = 'APPROVED'
          ORDER BY c.title
        `).bind(userId).all<Row>();
        const byClass = new Map<string, Row[]>();
        for (const course of courses.results) {
          const { classId, ...rest } = course;
          const list = byClass.get(String(classId)) ?? [];
          list.push(rest);
          byClass.set(String(classId), list);
        }
        return json({
          success: true,
          classes: result.results.map((cls) => ({
            ...cls,
            courses: cls.status === "APPROVED" ? byClass.get(String(cls.id)) ?? [] : [],
          })),
        });
      }

      if (classId !== undefined && method === "DELETE") {
        const result = await env.DB.prepare("DELETE FROM class_members WHERE class_id = ? AND user_id = ?")
          .bind(classId, userId).run();
        if (!result.meta.changes) return json({ success: false, message: "Membership not found" }, 404);
        return json({ success: true });
      }
      return null;
    }

    // ---------- teacher / admin side ----------
    if (path === "/api/v1/internal/classes" && method === "GET") {
      const scope = scopeFromQuery(url);
      if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
      const result = scope.all
        ? await env.DB.prepare(`${CLASS_SUMMARY} ORDER BY cl.created_at DESC LIMIT 500`).all<Row>()
        : await env.DB.prepare(`${CLASS_SUMMARY} WHERE cl.owner_id = ? ORDER BY cl.created_at DESC LIMIT 500`)
            .bind(scope.ownerId).all<Row>();
      return json({ success: true, classes: result.results.map(toClass) });
    }

    if (path === "/api/v1/internal/classes" && method === "POST") {
      const body = await readBody(request, SMALL_BODY_LIMIT);
      if (!body || !isValidId(body.ownerId) || !validName(body.name) || !validDescription(body.description)
          || typeof body.requireApproval !== "boolean") {
        return json({ success: false, message: "Invalid class data" }, 400);
      }
      const owner = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1")
        .bind(body.ownerId).first();
      if (!owner) return json({ success: false, message: "Owner not found" }, 404);
      const description = typeof body.description === "string" && body.description.trim()
        ? body.description.trim() : null;
      const id = await insertClassWithCode(env, body.ownerId, body.name.trim(), description, body.requireApproval);
      const cls = await findOwnedClass(env, id, { all: true, ownerId: null, viewerId: null });
      if (!cls) throw new Error("Created class could not be loaded");
      return json({ success: true, class: await classDetail(env, cls) }, 201);
    }

    // Học viên đã được duyệt vào các lớp của giáo viên (admin: mọi lớp), kèm danh sách lớp.
    if (path === "/api/v1/internal/classes/students" && method === "GET") {
      const scope = scopeFromQuery(url);
      if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
      const keyword = (url.searchParams.get("keyword") ?? "").trim().toLowerCase().slice(0, 100);
      const conditions = ["m.status = 'APPROVED'", "u.deleted_at IS NULL"];
      const binds: unknown[] = [];
      if (!scope.all) {
        conditions.push("cl.owner_id = ?");
        binds.push(scope.ownerId);
      }
      if (keyword) {
        conditions.push("(lower(u.full_name) LIKE ? OR lower(u.email) LIKE ?)");
        binds.push(`%${keyword}%`, `%${keyword}%`);
      }
      const result = await env.DB.prepare(`
        SELECT u.id, u.full_name AS fullName, u.email,
               CASE WHEN u.status = 'ACTIVE' THEN 1 ELSE 0 END AS enabled,
               cl.id AS classId, cl.name AS className, m.approved_at AS joinedAt,
               (SELECT strftime('%Y-%m-%dT%H:%M:%fZ', MAX(s.created_at))
                  FROM user_sessions s WHERE s.user_id = u.id) AS lastLoginAt,
               (SELECT strftime('%Y-%m-%dT%H:%M:%fZ', MAX(s.last_used_at))
                  FROM user_sessions s
                  WHERE s.user_id = u.id AND s.revoked_at IS NULL
                    AND julianday(s.expires_at) > julianday('now')) AS lastSeenAt
        FROM class_members m
        INNER JOIN classes cl ON cl.id = m.class_id
        INNER JOIN users u ON u.id = m.user_id
        WHERE ${conditions.join(" AND ")}
        ORDER BY u.full_name, cl.name
        LIMIT 2000
      `).bind(...binds).all<Row>();

      // Một học viên có thể ở nhiều lớp của cùng giáo viên: gộp thành 1 dòng + danh sách lớp.
      const students = new Map<string, Row>();
      for (const row of result.results) {
        const id = String(row.id);
        const existing = students.get(id);
        const cls = { id: row.classId, name: row.className, joinedAt: row.joinedAt };
        if (existing) {
          (existing.classes as Row[]).push(cls);
        } else {
          students.set(id, {
            id: row.id,
            fullName: row.fullName,
            email: row.email,
            enabled: Number(row.enabled) === 1,
            lastLoginAt: row.lastLoginAt,
            lastSeenAt: row.lastSeenAt,
            classes: [cls],
          });
        }
      }
      return json({ success: true, students: [...students.values()] });
    }

    const studentMatch = path.match(/^\/api\/v1\/internal\/classes\/students\/([^/]+)$/);
    if (studentMatch && method === "GET") {
      const userId = decodeId(studentMatch[1]);
      const scope = scopeFromQuery(url);
      if (!userId || !scope || scope.viewerId) return json({ success: false, message: "Invalid request" }, 400);
      const row = scope.all
        ? await env.DB.prepare(
            "SELECT 1 AS ok FROM class_members WHERE user_id = ? AND status = 'APPROVED' LIMIT 1",
          ).bind(userId).first<Row>()
        : await env.DB.prepare(`
            SELECT 1 AS ok FROM class_members m INNER JOIN classes cl ON cl.id = m.class_id
            WHERE m.user_id = ? AND m.status = 'APPROVED' AND cl.owner_id = ? LIMIT 1
          `).bind(userId, scope.ownerId).first<Row>();
      return json({ success: true, member: Boolean(row) });
    }

    const memberMatch = path.match(/^\/api\/v1\/internal\/classes\/([^/]+)\/members\/([^/]+)(\/approve)?$/);
    if (memberMatch) {
      const classId = decodeId(memberMatch[1]);
      const userId = decodeId(memberMatch[2]);
      if (!classId || !userId) return json({ success: false, message: "Invalid identifier" }, 400);
      const approve = memberMatch[3] !== undefined;
      if (approve ? method !== "POST" : method !== "DELETE") return null;

      const body = approve ? await readBody(request, SMALL_BODY_LIMIT) : null;
      const scope = approve ? (body ? scopeFromBody(body) : null) : scopeFromQuery(url);
      if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
      if (!(await findOwnedClass(env, classId, scope))) {
        return json({ success: false, message: "Class not found" }, 404);
      }
      const result = approve
        ? await env.DB.prepare(`
            UPDATE class_members SET status = 'APPROVED', approved_at = CURRENT_TIMESTAMP
            WHERE class_id = ? AND user_id = ? AND status = 'PENDING'
          `).bind(classId, userId).run()
        : await env.DB.prepare("DELETE FROM class_members WHERE class_id = ? AND user_id = ?")
            .bind(classId, userId).run();
      if (!result.meta.changes) return json({ success: false, message: "Membership not found" }, 404);
      return json({ success: true });
    }

    const codeMatch = path.match(/^\/api\/v1\/internal\/classes\/([^/]+)\/code$/);
    if (codeMatch && method === "POST") {
      const classId = decodeId(codeMatch[1]);
      const body = await readBody(request, SMALL_BODY_LIMIT);
      const scope = body ? scopeFromBody(body) : null;
      if (!classId || !scope) return json({ success: false, message: "Invalid request" }, 400);
      if (!(await findOwnedClass(env, classId, scope))) {
        return json({ success: false, message: "Class not found" }, 404);
      }
      await rotateJoinCode(env, classId);
      const cls = await findOwnedClass(env, classId, scope);
      if (!cls) return json({ success: false, message: "Class not found" }, 404);
      return json({ success: true, class: await classDetail(env, cls) });
    }

    const classMatch = path.match(/^\/api\/v1\/internal\/classes\/([^/]+)$/);
    if (classMatch) {
      const classId = decodeId(classMatch[1]);
      if (!classId) return json({ success: false, message: "Invalid class ID" }, 400);

      if (method === "GET" || method === "DELETE") {
        const scope = scopeFromQuery(url);
        if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
        const cls = await findOwnedClass(env, classId, scope);
        if (!cls) return json({ success: false, message: "Class not found" }, 404);
        if (method === "GET") return json({ success: true, class: await classDetail(env, cls) });
        // Members, course links and material links are removed by ON DELETE CASCADE.
        await env.DB.prepare("DELETE FROM classes WHERE id = ?").bind(classId).run();
        return json({ success: true });
      }

      if (method === "PUT") {
        const body = await readBody(request, SMALL_BODY_LIMIT);
        const scope = body ? scopeFromBody(body) : null;
        if (!body || !scope || !validName(body.name) || !validDescription(body.description)
            || typeof body.requireApproval !== "boolean") {
          return json({ success: false, message: "Invalid class data" }, 400);
        }
        if (!(await findOwnedClass(env, classId, scope))) {
          return json({ success: false, message: "Class not found" }, 404);
        }
        const description = typeof body.description === "string" && body.description.trim()
          ? body.description.trim() : null;
        await env.DB.batch([
          env.DB.prepare(`
            UPDATE classes SET name = ?, description = ?, require_approval = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).bind(body.name.trim(), description, body.requireApproval ? 1 : 0, classId),
          // Turning approval off lets everyone who is already waiting in.
          ...(body.requireApproval ? [] : [env.DB.prepare(`
            UPDATE class_members SET status = 'APPROVED', approved_at = CURRENT_TIMESTAMP
            WHERE class_id = ? AND status = 'PENDING'
          `).bind(classId)]),
        ]);
        const cls = await findOwnedClass(env, classId, scope);
        if (!cls) return json({ success: false, message: "Class not found" }, 404);
        return json({ success: true, class: await classDetail(env, cls) });
      }
      return null;
    }
  } catch (error) {
    console.error("Class route failed", error);
    return json({ success: false, message: "Database operation failed" }, 500);
  }

  return null;
}
