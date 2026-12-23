// Bài kiểm tra do giáo viên/admin tạo (theo bài học nhỏ hoặc tổng kết bài học lớn) và lượt làm bài của học viên.
// Trusted-backend only (gọi sau bước kiểm tra secret trong index.ts).
//
// Quy tắc làm bài:
// - chỉ tài khoản STUDENT đang hoạt động; không bị admin khóa thi; không bị khóa thi ở lớp gắn với bài học lớn;
// - chỉ phiên đăng nhập MỚI NHẤT của tài khoản được làm bài (muốn dùng thiết bị khác thì đăng xuất các phiên mới hơn);
// - mỗi tài khoản chỉ có 1 lượt đang làm tại một thời điểm; đáp án đúng không bao giờ gửi trước khi nộp bài.

import type { Row, Scope } from "./http";
import { decodeId, isValidId, json, readBody, scopeFromBody, scopeFromQuery } from "./http";
import { COURSE_VISIBLE_SQL } from "./visibility";

type Db = { DB: D1Database };

const EXAM_BODY_LIMIT = 1024 * 1024;
const SMALL_BODY_LIMIT = 64 * 1024;
const MAX_QUESTIONS = 200;
const MAX_OPTIONS = 8;
const MAX_ACCEPTED = 10;
/** Thời gian ân hạn (phút) sau khi hết giờ để bù độ trễ mạng khi tự nộp bài. */
const GRACE_MINUTES = 2;

const QUESTION_TYPES = new Set(["SINGLE", "MULTIPLE", "SHORT"]);
const COURSE_FILE_URL = /^\/course-files\/[a-f0-9-]{36}(?:\.[a-z0-9]{1,10})?$/i;
const YOUTUBE_URL = /^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/;
const DRIVE_URL = new RegExp(
  "^https://(?:drive\\.google\\.com/file/d/[A-Za-z0-9_-]{10,200}/view"
  + "|docs\\.google\\.com/(?:document|presentation|spreadsheets)/d/[A-Za-z0-9_-]{10,200}/edit)$",
);

type Question = {
  id: string;
  type: "SINGLE" | "MULTIPLE" | "SHORT";
  prompt: string;
  audioUrl: string | null;
  audioSource: "UPLOAD" | "YOUTUBE" | "DRIVE" | null;
  options: string[] | null;
  answer: { index?: number; indexes?: number[]; accepted?: string[] };
  points: number;
  explanation: string | null;
};

type ExamFields = {
  lessonId: string | null;
  title: string;
  description: string | null;
  timeLimitMinutes: number | null;
  maxAttempts: number | null;
  showAnswers: boolean;
  published: boolean;
  questions: Question[];
};

function fail(code: string, message: string, status: number): Response {
  return json({ success: false, code, message }, status);
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > max) return undefined;
  return value.trim() || null;
}

function optionalInt(value: unknown, min: number, max: number): number | null | undefined {
  if (value == null || value === "") return null;
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max ? Number(value) : undefined;
}

/** So khớp câu trả lời ngắn: bỏ khoảng trắng, dấu câu, không phân biệt hoa thường. */
export function normalizeShortAnswer(value: string): string {
  return value.normalize("NFC").toLowerCase()
    .replace(/[\s.,!?;:'"`~()[\]{}\-_/\\。，、！？；：“”‘’（）【】《》…·]/g, "");
}

function parseQuestion(raw: unknown, index: number): Question | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const q = raw as Row;
  if (typeof q.type !== "string" || !QUESTION_TYPES.has(q.type)) return null;
  const type = q.type as Question["type"];
  const prompt = text(q.prompt, 2000);
  if (!prompt) return null;
  const explanation = optionalText(q.explanation, 2000);
  if (explanation === undefined) return null;
  const points = q.points == null ? 1 : Number(q.points);
  if (!Number.isFinite(points) || points <= 0 || points > 100) return null;

  let audioUrl: string | null = null;
  let audioSource: Question["audioSource"] = null;
  if (q.audioUrl != null && q.audioUrl !== "") {
    if (typeof q.audioUrl !== "string") return null;
    if (q.audioSource === "UPLOAD" && COURSE_FILE_URL.test(q.audioUrl)) audioSource = "UPLOAD";
    else if (q.audioSource === "YOUTUBE" && YOUTUBE_URL.test(q.audioUrl)) audioSource = "YOUTUBE";
    else if (q.audioSource === "DRIVE" && DRIVE_URL.test(q.audioUrl)) audioSource = "DRIVE";
    else return null;
    audioUrl = q.audioUrl;
  }

  const answer = (q.answer && typeof q.answer === "object" && !Array.isArray(q.answer)) ? q.answer as Row : null;
  if (!answer) return null;
  let options: string[] | null = null;
  let parsedAnswer: Question["answer"];
  if (type === "SHORT") {
    if (!Array.isArray(answer.accepted) || answer.accepted.length === 0 || answer.accepted.length > MAX_ACCEPTED) return null;
    const accepted = answer.accepted.map((item) => text(item, 200));
    if (accepted.some((item) => item === null || normalizeShortAnswer(item).length === 0)) return null;
    parsedAnswer = { accepted: [...new Set(accepted as string[])] };
  } else {
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > MAX_OPTIONS) return null;
    const parsedOptions = q.options.map((item) => text(item, 500));
    if (parsedOptions.some((item) => item === null)) return null;
    options = parsedOptions as string[];
    if (type === "SINGLE") {
      if (!Number.isInteger(answer.index) || Number(answer.index) < 0 || Number(answer.index) >= options.length) return null;
      parsedAnswer = { index: Number(answer.index) };
    } else {
      if (!Array.isArray(answer.indexes) || answer.indexes.length === 0) return null;
      const indexes = [...new Set(answer.indexes)];
      if (!indexes.every((value) => Number.isInteger(value) && Number(value) >= 0 && Number(value) < options!.length)) return null;
      parsedAnswer = { indexes: (indexes as number[]).sort((a, b) => a - b) };
    }
  }
  return {
    id: isValidId(q.id) ? q.id : `q${index + 1}-${crypto.randomUUID()}`,
    type, prompt, audioUrl, audioSource, options, answer: parsedAnswer, points, explanation,
  };
}

function parseExamFields(body: Row): ExamFields | null {
  const title = text(body.title, 150);
  const description = optionalText(body.description, 2000);
  const timeLimitMinutes = optionalInt(body.timeLimitMinutes, 1, 600);
  const maxAttempts = optionalInt(body.maxAttempts, 1, 100);
  if (!title || description === undefined || timeLimitMinutes === undefined || maxAttempts === undefined) return null;
  if (body.lessonId != null && !isValidId(body.lessonId)) return null;
  if (typeof body.showAnswers !== "boolean" || typeof body.published !== "boolean") return null;
  if (!Array.isArray(body.questions) || body.questions.length > MAX_QUESTIONS) return null;
  const questions = body.questions.map(parseQuestion);
  if (questions.some((question) => question === null)) return null;
  // Câu hỏi trùng id (vd sao chép) -> cấp id mới để khóa chính không xung đột.
  const seen = new Set<string>();
  for (const question of questions as Question[]) {
    if (seen.has(question.id)) question.id = crypto.randomUUID();
    seen.add(question.id);
  }
  // Bài đã công bố phải có ít nhất 1 câu hỏi.
  if (body.published && questions.length === 0) return null;
  return {
    lessonId: (body.lessonId as string | null) ?? null,
    title, description, timeLimitMinutes, maxAttempts,
    showAnswers: body.showAnswers, published: body.published,
    questions: questions as Question[],
  };
}

const EXAM_SUMMARY = `
  SELECT e.id, e.course_id AS courseId, c.title AS courseTitle, e.lesson_id AS lessonId, l.title AS lessonTitle,
         e.title, e.description, e.time_limit_minutes AS timeLimitMinutes, e.max_attempts AS maxAttempts,
         e.show_answers AS showAnswers, e.published, e.created_at AS createdAt, e.updated_at AS updatedAt,
         u.full_name AS createdByName,
         (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) AS questionCount,
         (SELECT COUNT(*) FROM exam_attempts a WHERE a.exam_id = e.id) AS attemptCount
  FROM exams e
  INNER JOIN courses c ON c.id = e.course_id
  LEFT JOIN lessons l ON l.id = e.lesson_id
  LEFT JOIN users u ON u.id = e.created_by`;

function toExamSummary(row: Row): Row {
  return { ...row, showAnswers: Number(row.showAnswers) === 1, published: Number(row.published) === 1 };
}

async function findCourse(env: Db, courseId: string, scope: Scope): Promise<Row | null> {
  return scope.all
    ? await env.DB.prepare("SELECT id FROM courses WHERE id = ? LIMIT 1").bind(courseId).first<Row>()
    : await env.DB.prepare("SELECT id FROM courses WHERE id = ? AND owner_id = ? LIMIT 1")
        .bind(courseId, scope.ownerId).first<Row>();
}

async function findManagedExam(env: Db, examId: string, scope: Scope): Promise<Row | null> {
  const row = scope.all
    ? await env.DB.prepare(`${EXAM_SUMMARY} WHERE e.id = ? LIMIT 1`).bind(examId).first<Row>()
    : await env.DB.prepare(`${EXAM_SUMMARY} WHERE e.id = ? AND c.owner_id = ? LIMIT 1`)
        .bind(examId, scope.ownerId).first<Row>();
  return row ? toExamSummary(row) : null;
}

async function loadQuestions(env: Db, examId: string): Promise<Question[]> {
  const result = await env.DB.prepare(`
    SELECT id, question_type AS type, prompt, audio_url AS audioUrl, audio_source AS audioSource,
           options_json AS optionsJson, answer_json AS answerJson, points, explanation
    FROM exam_questions WHERE exam_id = ? ORDER BY position, id
  `).bind(examId).all<Row>();
  return result.results.map((row) => ({
    id: String(row.id),
    type: row.type as Question["type"],
    prompt: String(row.prompt),
    audioUrl: (row.audioUrl as string | null) ?? null,
    audioSource: (row.audioSource as Question["audioSource"]) ?? null,
    options: row.optionsJson ? JSON.parse(String(row.optionsJson)) as string[] : null,
    answer: JSON.parse(String(row.answerJson)),
    points: Number(row.points),
    explanation: (row.explanation as string | null) ?? null,
  }));
}

function publicQuestion(question: Question): Row {
  return {
    id: question.id, type: question.type, prompt: question.prompt,
    audioUrl: question.audioUrl, audioSource: question.audioSource,
    options: question.options, points: question.points,
  };
}

function questionStatements(env: Db, examId: string, questions: Question[]): D1PreparedStatement[] {
  return questions.map((question, position) => env.DB.prepare(`
    INSERT INTO exam_questions
      (id, exam_id, position, question_type, prompt, audio_url, audio_source, options_json, answer_json, points, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    question.id, examId, position, question.type, question.prompt, question.audioUrl, question.audioSource,
    question.options ? JSON.stringify(question.options) : null, JSON.stringify(question.answer),
    question.points, question.explanation,
  ));
}

async function lessonBelongsToCourse(env: Db, lessonId: string | null, courseId: string): Promise<boolean> {
  if (lessonId === null) return true;
  const row = await env.DB.prepare("SELECT 1 AS ok FROM lessons WHERE id = ? AND course_id = ? LIMIT 1")
    .bind(lessonId, courseId).first<Row>();
  return Boolean(row);
}

// ---------- chấm điểm ----------

type Graded = { score: number; correctCount: number; totalQuestions: number; details: Row[] };

export function gradeAnswers(questions: Question[], rawAnswers: Row): Graded {
  let earned = 0;
  let total = 0;
  let correctCount = 0;
  const details: Row[] = [];
  for (const question of questions) {
    total += question.points;
    const raw = rawAnswers[question.id];
    let correct = false;
    let chosen: unknown = null;
    if (question.type === "SINGLE") {
      chosen = Number.isInteger(raw) ? raw : null;
      correct = chosen === question.answer.index;
    } else if (question.type === "MULTIPLE") {
      const picked = Array.isArray(raw)
        ? [...new Set(raw.filter((value) => Number.isInteger(value)) as number[])].sort((a, b) => a - b)
        : [];
      chosen = picked;
      const expected = question.answer.indexes ?? [];
      correct = picked.length === expected.length && picked.every((value, i) => value === expected[i]);
    } else {
      chosen = typeof raw === "string" ? raw.slice(0, 200) : null;
      const normalized = typeof chosen === "string" ? normalizeShortAnswer(chosen) : "";
      correct = normalized.length > 0
        && (question.answer.accepted ?? []).some((accepted) => normalizeShortAnswer(accepted) === normalized);
    }
    if (correct) {
      earned += question.points;
      correctCount += 1;
    }
    details.push({
      questionId: question.id,
      correct,
      chosen,
      points: question.points,
      earned: correct ? question.points : 0,
      correctAnswer: question.type === "SINGLE" ? question.answer.index
        : question.type === "MULTIPLE" ? question.answer.indexes : question.answer.accepted,
      explanation: question.explanation,
    });
  }
  const score = total > 0 ? Math.round((10 * earned / total) * 10) / 10 : 0;
  return { score, correctCount, totalQuestions: questions.length, details };
}

/** Chỉ giữ đáp án hợp lệ về kiểu dữ liệu, tránh lưu dữ liệu rác/quá lớn. */
function sanitizeAnswers(raw: unknown, questions: Question[]): Row {
  const answers: Row = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return answers;
  const source = raw as Row;
  for (const question of questions) {
    const value = source[question.id];
    if (question.type === "SINGLE" && Number.isInteger(value)) answers[question.id] = value;
    else if (question.type === "MULTIPLE" && Array.isArray(value)) {
      answers[question.id] = value.filter((item) => Number.isInteger(item)).slice(0, MAX_OPTIONS);
    } else if (question.type === "SHORT" && typeof value === "string") answers[question.id] = value.slice(0, 200);
  }
  return answers;
}

// ---------- điều kiện làm bài ----------

async function studentAccount(env: Db, userId: string): Promise<Row | null> {
  return await env.DB.prepare(`
    SELECT u.id, u.exam_locked AS examLocked,
           EXISTS (
             SELECT 1 FROM user_roles ur INNER JOIN roles r ON r.id = ur.role_id
             WHERE ur.user_id = u.id AND r.name = 'STUDENT'
           ) AS isStudent
    FROM users u
    WHERE u.id = ? AND u.deleted_at IS NULL AND u.status = 'ACTIVE'
    LIMIT 1
  `).bind(userId).first<Row>();
}

const LATEST_SESSION_SQL = `
  SELECT id FROM user_sessions
  WHERE user_id = ? AND revoked_at IS NULL AND julianday(expires_at) > julianday('now')
  ORDER BY created_at DESC, rowid DESC
  LIMIT 1`;

async function sessionCheck(env: Db, userId: string, sessionId: string): Promise<Response | null> {
  const valid = await env.DB.prepare(`
    SELECT id FROM user_sessions
    WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND julianday(expires_at) > julianday('now')
  `).bind(sessionId, userId).first<Row>();
  if (!valid) return fail("SESSION_INVALID", "Login session is no longer active", 401);
  const latest = await env.DB.prepare(LATEST_SESSION_SQL).bind(userId).first<Row>();
  if (latest?.id !== sessionId) {
    return fail("EXAM_DEVICE_SUPERSEDED", "Only the latest login session may access the exam", 409);
  }
  return null;
}

const CLASS_LOCK_SQL = `EXISTS (
  SELECT 1 FROM class_exam_locks lk
  INNER JOIN course_classes cc ON cc.class_id = lk.class_id
  WHERE lk.user_id = ? AND cc.course_id = e.course_id
)`;

/**
 * Kết thúc các lượt đang làm đã quá giờ (cộng thời gian ân hạn) với 0 điểm cho phần chưa nộp,
 * và các lượt của bài demo cũ (exam_id NULL) không còn làm tiếp được.
 */
async function expireStaleAttempts(env: Db, userId: string): Promise<void> {
  await env.DB.prepare(`
    UPDATE exam_attempts
    SET ended_at = CURRENT_TIMESTAMP,
        end_reason = CASE WHEN exam_id IS NULL THEN 'LEGACY_ENDED' ELSE 'TIME_UP' END,
        score = CASE WHEN exam_id IS NULL THEN score ELSE COALESCE(score, 0) END
    WHERE user_id = ? AND ended_at IS NULL
      AND (
        exam_id IS NULL
        OR EXISTS (
          SELECT 1 FROM exams e
          WHERE e.id = exam_attempts.exam_id AND e.time_limit_minutes IS NOT NULL
            AND julianday('now') > julianday(exam_attempts.started_at) + (e.time_limit_minutes + ${GRACE_MINUTES}) / 1440.0
        )
      )
  `).bind(userId).run();
}

/** Kết thúc các lượt đã quá giờ của một bài (mọi học viên) trước khi giáo viên xem kết quả. */
async function expireTimedOutAttempts(env: Db, examId: string): Promise<void> {
  await env.DB.prepare(`
    UPDATE exam_attempts
    SET ended_at = CURRENT_TIMESTAMP, end_reason = 'TIME_UP', score = COALESCE(score, 0)
    WHERE exam_id = ? AND ended_at IS NULL
      AND EXISTS (
        SELECT 1 FROM exams e
        WHERE e.id = exam_attempts.exam_id AND e.time_limit_minutes IS NOT NULL
          AND julianday('now') > julianday(exam_attempts.started_at) + (e.time_limit_minutes + ${GRACE_MINUTES}) / 1440.0
      )
  `).bind(examId).run();
}

function attemptTiming(startedAt: string, timeLimitMinutes: number | null): Row {
  const started = Date.parse(`${startedAt.replace(" ", "T")}Z`);
  return {
    startedAt: new Date(started).toISOString(),
    deadlineAt: timeLimitMinutes ? new Date(started + timeLimitMinutes * 60_000).toISOString() : null,
    serverNow: new Date().toISOString(),
  };
}

// ---------- routes ----------

export async function handleExamRoutes(request: Request, url: URL, env: Db): Promise<Response | null> {
  const path = url.pathname;
  const method = request.method;
  const courseExamsMatch = path.match(/^\/api\/v1\/internal\/courses\/([^/]+)\/exams$/);
  const examMatch = path.match(/^\/api\/v1\/internal\/exams\/([^/]+)(\/start|\/results)?$/);
  const submitMatch = path.match(/^\/api\/v1\/internal\/exam-attempts\/([^/]+)\/submit$/);
  const studentListMatch = path.match(/^\/api\/v1\/internal\/users\/([^/]+)\/exams$/);
  if (!courseExamsMatch && !examMatch && !submitMatch && !studentListMatch) return null;

  try {
    // ---------- giáo viên / admin: quản lý bài kiểm tra của bài học lớn ----------
    if (courseExamsMatch) {
      const courseId = decodeId(courseExamsMatch[1]);
      if (!courseId) return json({ success: false, message: "Invalid course ID" }, 400);

      if (method === "GET") {
        const scope = scopeFromQuery(url);
        if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
        if (!(await findCourse(env, courseId, scope))) return json({ success: false, message: "Course not found" }, 404);
        const result = await env.DB.prepare(`
          ${EXAM_SUMMARY}
          WHERE e.course_id = ?
          ORDER BY (e.lesson_id IS NULL) DESC, l.position, l.created_at, e.created_at
        `).bind(courseId).all<Row>();
        return json({ success: true, exams: result.results.map(toExamSummary) });
      }

      if (method === "POST") {
        const body = await readBody(request, EXAM_BODY_LIMIT);
        const scope = body ? scopeFromBody(body) : null;
        const fields = body ? parseExamFields(body) : null;
        if (!body || !scope || !isValidId(body.actorId)) return json({ success: false, message: "Invalid request" }, 400);
        if (!fields) return json({ success: false, code: "INVALID_EXAM", message: "Invalid exam data" }, 400);
        if (!(await findCourse(env, courseId, scope))) return json({ success: false, message: "Course not found" }, 404);
        if (!(await lessonBelongsToCourse(env, fields.lessonId, courseId))) {
          return json({ success: false, code: "INVALID_EXAM", message: "Lesson does not belong to the course" }, 400);
        }
        const examId = crypto.randomUUID();
        await env.DB.batch([
          env.DB.prepare(`
            INSERT INTO exams (id, course_id, lesson_id, title, description, time_limit_minutes, max_attempts,
                               show_answers, published, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).bind(examId, courseId, fields.lessonId, fields.title, fields.description, fields.timeLimitMinutes,
            fields.maxAttempts, fields.showAnswers ? 1 : 0, fields.published ? 1 : 0, body.actorId),
          ...questionStatements(env, examId, fields.questions),
        ]);
        const exam = await findManagedExam(env, examId, { all: true, ownerId: null, viewerId: null });
        return json({ success: true, exam: { ...exam, questions: fields.questions } }, 201);
      }
      return null;
    }

    // ---------- học viên: danh sách bài kiểm tra được làm ----------
    if (studentListMatch && method === "GET") {
      const userId = decodeId(studentListMatch[1]);
      const courseId = url.searchParams.get("courseId");
      if (!userId || (courseId && !isValidId(courseId))) return json({ success: false, message: "Invalid request" }, 400);
      const account = await studentAccount(env, userId);
      if (!account) return json({ success: false, message: "User not found" }, 404);
      await expireStaleAttempts(env, userId);
      const result = await env.DB.prepare(`
        SELECT e.id, e.course_id AS courseId, c.title AS courseTitle, e.lesson_id AS lessonId, l.title AS lessonTitle,
               e.title, e.description, e.time_limit_minutes AS timeLimitMinutes, e.max_attempts AS maxAttempts,
               (SELECT COUNT(*) FROM exam_questions q WHERE q.exam_id = e.id) AS questionCount,
               (SELECT COUNT(*) FROM exam_attempts a WHERE a.exam_id = e.id AND a.user_id = ?) AS attemptsUsed,
               (SELECT MAX(a.score) FROM exam_attempts a
                  WHERE a.exam_id = e.id AND a.user_id = ? AND a.ended_at IS NOT NULL) AS bestScore,
               (SELECT a.score FROM exam_attempts a
                  WHERE a.exam_id = e.id AND a.user_id = ? AND a.ended_at IS NOT NULL
                  ORDER BY a.ended_at DESC, a.rowid DESC LIMIT 1) AS lastScore,
               (SELECT a.id FROM exam_attempts a
                  WHERE a.exam_id = e.id AND a.user_id = ? AND a.ended_at IS NULL LIMIT 1) AS activeAttemptId,
               ${CLASS_LOCK_SQL} AS classLocked
        FROM exams e
        INNER JOIN courses c ON c.id = e.course_id
        LEFT JOIN lessons l ON l.id = e.lesson_id
        WHERE e.published = 1 AND ${COURSE_VISIBLE_SQL} ${courseId ? "AND e.course_id = ?" : ""}
        ORDER BY c.title, (e.lesson_id IS NULL), l.position, l.created_at, e.created_at
        LIMIT 1000
      `).bind(userId, userId, userId, userId, userId, userId, userId, ...(courseId ? [courseId] : [])).all<Row>();
      return json({
        success: true,
        examLocked: Number(account.examLocked ?? 0) !== 0,
        exams: result.results.map((row) => ({ ...row, classLocked: Number(row.classLocked) === 1 })),
      });
    }

    // ---------- học viên: bắt đầu / tiếp tục làm bài ----------
    if (examMatch && examMatch[2] === "/start" && method === "POST") {
      const examId = decodeId(examMatch[1]);
      const body = await readBody(request, SMALL_BODY_LIMIT);
      if (!examId || !body || !isValidId(body.userId) || !isValidId(body.sessionId) || !isValidId(body.attemptId)) {
        return json({ success: false, message: "Invalid exam start request" }, 400);
      }
      const { userId, sessionId, attemptId } = body as { userId: string; sessionId: string; attemptId: string };
      const account = await studentAccount(env, userId);
      if (!account || Number(account.isStudent) !== 1) {
        return fail("EXAM_ACCESS_DENIED", "Student exam access is required", 403);
      }
      if (Number(account.examLocked ?? 0) !== 0) return fail("EXAM_ACCESS_LOCKED", "Exam access is locked", 403);

      const exam = await env.DB.prepare(`
        SELECT e.id, e.course_id AS courseId, c.title AS courseTitle, e.lesson_id AS lessonId, l.title AS lessonTitle,
               e.title, e.description, e.time_limit_minutes AS timeLimitMinutes, e.max_attempts AS maxAttempts,
               ${CLASS_LOCK_SQL} AS classLocked
        FROM exams e
        INNER JOIN courses c ON c.id = e.course_id
        LEFT JOIN lessons l ON l.id = e.lesson_id
        WHERE e.id = ? AND e.published = 1 AND ${COURSE_VISIBLE_SQL}
        LIMIT 1
      `).bind(userId, examId, userId, userId).first<Row>();
      if (!exam) return fail("EXAM_NOT_FOUND", "Exam not found", 404);
      if (Number(exam.classLocked) === 1) return fail("EXAM_CLASS_LOCKED", "Exam access is locked for this class", 403);

      const sessionProblem = await sessionCheck(env, userId, sessionId);
      if (sessionProblem) return sessionProblem;

      await expireStaleAttempts(env, userId);
      const timeLimit = exam.timeLimitMinutes == null ? null : Number(exam.timeLimitMinutes);
      const questions = await loadQuestions(env, examId);
      const examPayload = {
        id: exam.id, title: exam.title, description: exam.description,
        courseId: exam.courseId, courseTitle: exam.courseTitle, lessonId: exam.lessonId, lessonTitle: exam.lessonTitle,
        timeLimitMinutes: timeLimit, questions: questions.map(publicQuestion),
      };

      const active = await env.DB.prepare(`
        SELECT id, session_id AS sessionId, exam_id AS examId, started_at AS startedAt, answers_json AS answersJson
        FROM exam_attempts WHERE user_id = ? AND ended_at IS NULL LIMIT 1
      `).bind(userId).first<Row>();
      if (active && active.sessionId !== sessionId) {
        // Thiết bị cũ đã đăng xuất / hết hạn: chuyển lượt đang làm sang thiết bị mới nhất (thiết bị này)
        // để học viên làm tiếp; thiết bị cũ còn đăng nhập thì phải đăng xuất nó trước.
        const moved = await env.DB.prepare(`
          UPDATE exam_attempts SET session_id = ?
          WHERE id = ? AND user_id = ? AND ended_at IS NULL AND session_id = ?
            AND NOT EXISTS (
              SELECT 1 FROM user_sessions s
              WHERE s.id = exam_attempts.session_id AND s.user_id = exam_attempts.user_id
                AND s.revoked_at IS NULL AND julianday(s.expires_at) > julianday('now')
            )
        `).bind(sessionId, active.id, userId, active.sessionId).run();
        if (Number(moved.meta?.changes ?? 0) === 1) active.sessionId = sessionId;
      }
      if (active) {
        if (active.sessionId !== sessionId) return fail("EXAM_IN_PROGRESS", "An exam is active on another device", 409);
        if (active.examId !== examId) {
          return json({ success: false, code: "EXAM_OTHER_IN_PROGRESS", message: "Another exam is in progress", examId: active.examId }, 409);
        }
        return json({
          success: true, attemptId: active.id, resumed: true, exam: examPayload,
          ...attemptTiming(String(active.startedAt), timeLimit),
        });
      }

      if (exam.maxAttempts != null) {
        const used = await env.DB.prepare("SELECT COUNT(*) AS total FROM exam_attempts WHERE exam_id = ? AND user_id = ?")
          .bind(examId, userId).first<{ total: number }>();
        if (Number(used?.total ?? 0) >= Number(exam.maxAttempts)) {
          return fail("EXAM_ATTEMPTS_EXCEEDED", "No attempts left for this exam", 409);
        }
      }

      try {
        // Chỉ tạo lượt khi phiên vẫn là phiên mới nhất (kiểm tra lại trong cùng câu lệnh để tránh tranh chấp).
        await env.DB.prepare(`
          INSERT INTO exam_attempts (id, user_id, session_id, exam_id, total_questions)
          SELECT ?, ?, ?, ?, ?
          WHERE ? = (${LATEST_SESSION_SQL})
        `).bind(attemptId, userId, sessionId, examId, questions.length, sessionId, userId).run();
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/UNIQUE constraint failed/i.test(message)) throw error;
      }
      const created = await env.DB.prepare(`
        SELECT id, session_id AS sessionId, exam_id AS examId, started_at AS startedAt
        FROM exam_attempts WHERE user_id = ? AND ended_at IS NULL LIMIT 1
      `).bind(userId).first<Row>();
      if (!created) return fail("EXAM_DEVICE_SUPERSEDED", "Only the latest login session may access the exam", 409);
      if (created.sessionId !== sessionId || created.examId !== examId) {
        return fail("EXAM_IN_PROGRESS", "An exam is active on another device", 409);
      }
      return json({
        success: true, attemptId: created.id, resumed: created.id !== attemptId, exam: examPayload,
        ...attemptTiming(String(created.startedAt), timeLimit),
      });
    }

    // ---------- học viên: nộp bài ----------
    if (submitMatch && method === "POST") {
      const attemptId = decodeId(submitMatch[1]);
      const body = await readBody(request, SMALL_BODY_LIMIT);
      if (!attemptId || !body || !isValidId(body.userId) || !isValidId(body.sessionId)) {
        return json({ success: false, message: "Invalid exam submission" }, 400);
      }
      const { userId, sessionId } = body as { userId: string; sessionId: string };
      const attempt = await env.DB.prepare(`
        SELECT a.id, a.exam_id AS examId, a.session_id AS sessionId, e.show_answers AS showAnswers,
               CASE WHEN e.time_limit_minutes IS NOT NULL
                     AND julianday('now') > julianday(a.started_at) + (e.time_limit_minutes + ${GRACE_MINUTES}) / 1440.0
                    THEN 1 ELSE 0 END AS late
        FROM exam_attempts a
        INNER JOIN exams e ON e.id = a.exam_id
        WHERE a.id = ? AND a.user_id = ? AND a.ended_at IS NULL
        LIMIT 1
      `).bind(attemptId, userId).first<Row>();
      if (!attempt || attempt.sessionId !== sessionId) {
        return fail("EXAM_ATTEMPT_INVALID", "Exam attempt is not active on this device", 409);
      }
      const sessionProblem = await sessionCheck(env, userId, sessionId);
      if (sessionProblem) return sessionProblem;

      const questions = await loadQuestions(env, String(attempt.examId));
      const late = Number(attempt.late) === 1;
      // Nộp quá hạn (đã trừ thời gian ân hạn): không chấm phần trả lời gửi muộn.
      const answers = late ? {} : sanitizeAnswers(body.answers, questions);
      const graded = gradeAnswers(questions, answers);
      const result = await env.DB.prepare(`
        UPDATE exam_attempts
        SET ended_at = CURRENT_TIMESTAMP, end_reason = ?, score = ?, answers_json = ?,
            correct_count = ?, total_questions = ?
        WHERE id = ? AND user_id = ? AND session_id = ? AND ended_at IS NULL
          AND ? = (${LATEST_SESSION_SQL})
      `).bind(late ? "TIME_UP" : "SUBMITTED", graded.score, JSON.stringify(answers), graded.correctCount,
        graded.totalQuestions, attemptId, userId, sessionId, sessionId, userId).run();
      if (Number(result.meta?.changes ?? 0) !== 1) {
        return fail("EXAM_ATTEMPT_INVALID", "Exam attempt is not active on this device", 409);
      }
      const showAnswers = Number(attempt.showAnswers) === 1;
      return json({
        success: true,
        score: graded.score,
        correctCount: graded.correctCount,
        totalQuestions: graded.totalQuestions,
        late,
        showAnswers,
        details: showAnswers ? graded.details : [],
      });
    }

    // ---------- giáo viên / admin: kết quả làm bài theo học viên ----------
    if (examMatch && examMatch[2] === "/results" && method === "GET") {
      const examId = decodeId(examMatch[1]);
      if (!examId) return json({ success: false, message: "Invalid exam ID" }, 400);
      const scope = scopeFromQuery(url);
      if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
      const exam = await findManagedExam(env, examId, scope);
      if (!exam) return json({ success: false, message: "Exam not found" }, 404);
      await expireTimedOutAttempts(env, examId);
      const rows = await env.DB.prepare(`
        SELECT a.id, a.user_id AS userId, u.full_name AS fullName, u.email,
               a.started_at AS startedAt, a.ended_at AS endedAt, a.end_reason AS endReason,
               a.score, a.correct_count AS correctCount, a.total_questions AS totalQuestions,
               (SELECT GROUP_CONCAT(cl.name, ', ')
                  FROM class_members cm
                  INNER JOIN course_classes cc ON cc.class_id = cm.class_id AND cc.course_id = ?
                  INNER JOIN classes cl ON cl.id = cm.class_id
                  WHERE cm.user_id = a.user_id AND cm.status = 'APPROVED') AS classNames
        FROM exam_attempts a
        INNER JOIN users u ON u.id = a.user_id
        WHERE a.exam_id = ?
        ORDER BY u.full_name COLLATE NOCASE, a.user_id, a.started_at, a.rowid
      `).bind(String(exam.courseId), examId).all<Row>();
      const byUser = new Map<string, Row>();
      for (const row of rows.results) {
        const key = String(row.userId);
        if (!byUser.has(key)) {
          byUser.set(key, {
            userId: row.userId, fullName: row.fullName, email: row.email, classNames: row.classNames || null,
            attemptCount: 0, completedCount: 0, bestScore: null, lastScore: null, lastSubmittedAt: null,
            inProgress: false, attempts: [] as Row[],
          });
        }
        const student = byUser.get(key)!;
        const finished = row.endedAt != null;
        const score = row.score == null ? null : Number(row.score);
        (student.attempts as Row[]).push({
          id: row.id, startedAt: row.startedAt, endedAt: row.endedAt, endReason: row.endReason,
          score, correctCount: row.correctCount, totalQuestions: row.totalQuestions,
        });
        student.attemptCount = Number(student.attemptCount) + 1;
        if (!finished) {
          student.inProgress = true;
          continue;
        }
        student.completedCount = Number(student.completedCount) + 1;
        if (score != null && (student.bestScore == null || score > Number(student.bestScore))) student.bestScore = score;
        student.lastScore = score;
        student.lastSubmittedAt = row.endedAt;
      }
      const students = [...byUser.values()];
      const scores = students.map((s) => s.bestScore).filter((v): v is number => typeof v === "number");
      return json({
        success: true,
        exam,
        summary: {
          studentCount: students.length,
          attemptCount: rows.results.length,
          averageBestScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
          highestScore: scores.length ? Math.max(...scores) : null,
        },
        students,
      });
    }

    // ---------- giáo viên / admin: xem / sửa / xóa một bài kiểm tra ----------
    if (examMatch && !examMatch[2]) {
      const examId = decodeId(examMatch[1]);
      if (!examId) return json({ success: false, message: "Invalid exam ID" }, 400);

      if (method === "GET" || method === "DELETE") {
        const scope = scopeFromQuery(url);
        if (!scope || scope.viewerId) return json({ success: false, message: "Invalid access scope" }, 400);
        const exam = await findManagedExam(env, examId, scope);
        if (!exam) return json({ success: false, message: "Exam not found" }, 404);
        if (method === "GET") return json({ success: true, exam: { ...exam, questions: await loadQuestions(env, examId) } });
        // Câu hỏi và lượt làm bài bị xóa theo ON DELETE CASCADE.
        await env.DB.prepare("DELETE FROM exams WHERE id = ?").bind(examId).run();
        return json({ success: true });
      }

      if (method === "PUT") {
        const body = await readBody(request, EXAM_BODY_LIMIT);
        const scope = body ? scopeFromBody(body) : null;
        const fields = body ? parseExamFields(body) : null;
        if (!body || !scope) return json({ success: false, message: "Invalid request" }, 400);
        if (!fields) return json({ success: false, code: "INVALID_EXAM", message: "Invalid exam data" }, 400);
        const exam = await findManagedExam(env, examId, scope);
        if (!exam) return json({ success: false, message: "Exam not found" }, 404);
        if (!(await lessonBelongsToCourse(env, fields.lessonId, String(exam.courseId)))) {
          return json({ success: false, code: "INVALID_EXAM", message: "Lesson does not belong to the course" }, 400);
        }
        const active = await env.DB.prepare(
          "SELECT 1 AS ok FROM exam_attempts WHERE exam_id = ? AND ended_at IS NULL LIMIT 1",
        ).bind(examId).first<Row>();
        if (active) {
          return fail("EXAM_HAS_ACTIVE_ATTEMPTS", "Students are taking this exam; try again after they submit", 409);
        }
        await env.DB.batch([
          env.DB.prepare(`
            UPDATE exams SET lesson_id = ?, title = ?, description = ?, time_limit_minutes = ?, max_attempts = ?,
                             show_answers = ?, published = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).bind(fields.lessonId, fields.title, fields.description, fields.timeLimitMinutes, fields.maxAttempts,
            fields.showAnswers ? 1 : 0, fields.published ? 1 : 0, examId),
          env.DB.prepare("DELETE FROM exam_questions WHERE exam_id = ?").bind(examId),
          ...questionStatements(env, examId, fields.questions),
        ]);
        const updated = await findManagedExam(env, examId, scope);
        return json({ success: true, exam: { ...updated, questions: fields.questions } });
      }
      return null;
    }
  } catch (error) {
    console.error("Exam route failed", error);
    return json({ success: false, message: "Database operation failed" }, 500);
  }
  return null;
}
