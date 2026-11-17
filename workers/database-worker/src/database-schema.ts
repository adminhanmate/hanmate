export async function hasUserExamLockColumn(db: D1Database): Promise<boolean> {
  const column = await db.prepare(`
    SELECT 1 AS available
    FROM pragma_table_info('users')
    WHERE name = ?
    LIMIT 1
  `).bind("exam_locked").first<{ available: number }>();
  return column !== null;
}
