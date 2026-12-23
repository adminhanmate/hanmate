// Shared request/response helpers for the trusted-backend routes (courses.ts, classes.ts).

export type Row = Record<string, unknown>;

export const SMALL_BODY_LIMIT = 16_384;

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export function isValidId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export async function readBody(request: Request, maxBytes: number): Promise<Row | null> {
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

export function decodeId(raw: string): string | null {
  try {
    const value = decodeURIComponent(raw);
    return isValidId(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Access scope sent by the backend.
 * - all: caller is an admin (or the student catalogue) and may address every row;
 * - ownerId: teacher scope, only rows the teacher owns;
 * - viewerId: student scope, rows are filtered by course/material visibility
 *   (PUBLIC, owned by the viewer, or shared with a class the viewer is an approved member of).
 */
export type Scope = { all: boolean; ownerId: string | null; viewerId: string | null };

function buildScope(all: boolean, owner: unknown, viewer: unknown): Scope | null {
  const ownerId = typeof owner === "string" && owner ? owner : null;
  const viewerId = typeof viewer === "string" && viewer ? viewer : null;
  if (ownerId !== null && !isValidId(ownerId)) return null;
  if (viewerId !== null && !isValidId(viewerId)) return null;
  if (!all && ownerId === null) return null;
  return { all, ownerId, viewerId };
}

export function scopeFromQuery(url: URL): Scope | null {
  return buildScope(
    url.searchParams.get("all") === "true",
    url.searchParams.get("ownerId"),
    url.searchParams.get("viewerId"),
  );
}

export function scopeFromBody(body: Row): Scope | null {
  return buildScope(body.all === true, body.ownerId, null);
}
