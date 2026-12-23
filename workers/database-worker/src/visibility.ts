// Course/material visibility (PUBLIC or private to classes) shared by courses.ts and classes.ts.

import type { Row, Scope } from "./http";
import { isValidId } from "./http";

type Db = { DB: D1Database };

export const VISIBILITIES = new Set(["PUBLIC", "CLASS"]);
export const MAX_CLASSES_PER_ITEM = 50;

/** `c` = courses alias. Binds: viewerId, viewerId. */
export const COURSE_VISIBLE_SQL = `(
  c.visibility = 'PUBLIC'
  OR c.owner_id = ?
  OR EXISTS (
    SELECT 1 FROM course_classes cc
    INNER JOIN class_members cm ON cm.class_id = cc.class_id
    WHERE cc.course_id = c.id AND cm.user_id = ? AND cm.status = 'APPROVED'
  )
)`;

/** `m` = lesson_materials alias, `c` = courses alias. Binds: viewerId, viewerId. */
export const MATERIAL_VISIBLE_SQL = `(
  m.visibility = 'PUBLIC'
  OR c.owner_id = ?
  OR EXISTS (
    SELECT 1 FROM material_classes mc
    INNER JOIN class_members cm ON cm.class_id = mc.class_id
    WHERE mc.material_id = m.id AND cm.user_id = ? AND cm.status = 'APPROVED'
  )
)`;

export function validVisibility(value: unknown): value is "PUBLIC" | "CLASS" {
  return typeof value === "string" && VISIBILITIES.has(value);
}

/**
 * Validates visibility + classIds from a request body.
 * Returns the cleaned class list or null when invalid:
 * CLASS needs 1..50 existing classes the caller may use (own classes, or any class for admins).
 * PUBLIC returns [] unless allowPublicClasses: then 0..50 optional classes (a public course
 * that is also listed on those classes' pages).
 */
export async function resolveClassIds(
  env: Db,
  visibility: "PUBLIC" | "CLASS",
  rawClassIds: unknown,
  scope: Scope,
  allowPublicClasses = false,
): Promise<string[] | null> {
  if (visibility === "PUBLIC") {
    if (!allowPublicClasses || rawClassIds == null) return [];
    if (!Array.isArray(rawClassIds)) return null;
    if (rawClassIds.length === 0) return [];
  }
  if (!Array.isArray(rawClassIds)) return null;
  const ids = [...new Set(rawClassIds)];
  if (ids.length === 0 || ids.length > MAX_CLASSES_PER_ITEM || !ids.every(isValidId)) return null;
  const placeholders = ids.map(() => "?").join(", ");
  const sql = scope.all
    ? `SELECT COUNT(*) AS total FROM classes WHERE id IN (${placeholders})`
    : `SELECT COUNT(*) AS total FROM classes WHERE id IN (${placeholders}) AND owner_id = ?`;
  const binds: unknown[] = scope.all ? ids : [...ids, scope.ownerId];
  const row = await env.DB.prepare(sql).bind(...binds).first<{ total: number }>();
  return Number(row?.total ?? 0) === ids.length ? (ids as string[]) : null;
}

/** Groups link rows ({ itemId, id, name }) into a map itemId -> [{ id, name }]. */
export function groupClasses(rows: Row[]): Map<string, { id: string; name: string }[]> {
  const grouped = new Map<string, { id: string; name: string }[]>();
  for (const row of rows) {
    const key = String(row.itemId);
    const list = grouped.get(key) ?? [];
    list.push({ id: String(row.id), name: String(row.name) });
    grouped.set(key, list);
  }
  return grouped;
}

// ---------- link materials (YouTube / Google Drive) ----------

export const SOURCE_TYPES = new Set(["UPLOAD", "YOUTUBE", "DRIVE"]);

// The backend canonicalises links before sending them; the worker only accepts canonical forms.
const YOUTUBE_URL = /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/;
const DRIVE_URL = new RegExp(
  "^https://(?:drive\\.google\\.com/file/d/[A-Za-z0-9_-]{10,200}/view"
  + "|docs\\.google\\.com/(?:document|presentation|spreadsheets)/d/[A-Za-z0-9_-]{10,200}/edit)$",
);

export function validLinkMaterial(body: Row): boolean {
  if (body.sourceType === "YOUTUBE") {
    return body.fileType === "VIDEO" && typeof body.fileUrl === "string" && YOUTUBE_URL.test(body.fileUrl)
      && body.fileSizeBytes === 0 && body.fileFormat == null;
  }
  if (body.sourceType === "DRIVE") {
    return (body.fileType === "VIDEO" || body.fileType === "DOCUMENT")
      && typeof body.fileUrl === "string" && DRIVE_URL.test(body.fileUrl)
      && body.fileSizeBytes === 0 && body.fileFormat == null;
  }
  return false;
}
