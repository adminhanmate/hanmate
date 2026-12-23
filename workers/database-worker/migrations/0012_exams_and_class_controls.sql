-- HanMate: bài kiểm tra do giáo viên/admin tạo + quyền quản lý học viên theo lớp.
-- Chỉ THÊM bảng/cột mới, không đổi hay xóa dữ liệu cũ.

-- Chặn học viên khỏi lớp: học viên bị đưa ra khỏi lớp (xóa khỏi class_members)
-- và không thể dùng mã lớp để vào lại cho tới khi giáo viên mở chặn.
CREATE TABLE IF NOT EXISTS class_blocks (
    class_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    blocked_by TEXT,
    blocked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (class_id, user_id),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Khóa làm bài kiểm tra theo lớp: học viên không làm được các bài kiểm tra thuộc
-- bài học lớn gắn với lớp này (bài kiểm tra công khai/lớp khác không bị ảnh hưởng).
CREATE TABLE IF NOT EXISTS class_exam_locks (
    class_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    locked_by TEXT,
    locked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (class_id, user_id),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (locked_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_class_exam_locks_user ON class_exam_locks(user_id);

-- Bài kiểm tra: lesson_id có giá trị = kiểm tra theo bài học nhỏ;
-- lesson_id NULL = bài kiểm tra tổng kết của bài học lớn (tên tùy ý, vd "HSK 1").
-- Ai xem được bài học lớn thì xem được bài kiểm tra đã công bố của nó.
CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    lesson_id TEXT,
    title TEXT NOT NULL,
    description TEXT,
    time_limit_minutes INTEGER CHECK (time_limit_minutes IS NULL OR time_limit_minutes BETWEEN 1 AND 600),
    max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts BETWEEN 1 AND 100),
    show_answers INTEGER NOT NULL DEFAULT 1 CHECK (show_answers IN (0, 1)),
    published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_exams_course ON exams(course_id, lesson_id);

-- Câu hỏi: SINGLE (1 đáp án), MULTIPLE (nhiều đáp án), SHORT (điền đáp án ngắn).
-- audio_url (tùy chọn) biến câu hỏi thành câu nghe: file đã tải lên (/course-files/...)
-- hoặc link YouTube/Google Drive đã chuẩn hóa.
-- options_json: mảng lựa chọn (SINGLE/MULTIPLE); answer_json: đáp án đúng, không bao giờ gửi cho học viên trước khi nộp.
CREATE TABLE IF NOT EXISTS exam_questions (
    id TEXT PRIMARY KEY,
    exam_id TEXT NOT NULL,
    position INTEGER NOT NULL,
    question_type TEXT NOT NULL CHECK (question_type IN ('SINGLE', 'MULTIPLE', 'SHORT')),
    prompt TEXT NOT NULL,
    audio_url TEXT,
    audio_source TEXT CHECK (audio_source IS NULL OR audio_source IN ('UPLOAD', 'YOUTUBE', 'DRIVE')),
    options_json TEXT,
    answer_json TEXT NOT NULL,
    points REAL NOT NULL DEFAULT 1 CHECK (points > 0 AND points <= 100),
    explanation TEXT,
    FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_exam_questions_exam ON exam_questions(exam_id, position);

-- Lượt làm bài gắn với bài kiểm tra cụ thể (lượt cũ của bài demo giữ exam_id NULL).
ALTER TABLE exam_attempts ADD COLUMN exam_id TEXT REFERENCES exams(id) ON DELETE CASCADE;
ALTER TABLE exam_attempts ADD COLUMN answers_json TEXT;
ALTER TABLE exam_attempts ADD COLUMN correct_count INTEGER;
ALTER TABLE exam_attempts ADD COLUMN total_questions INTEGER;

CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam_user ON exam_attempts(exam_id, user_id);

-- Khóa đăng nhập khi đang làm bài: chỉ chặn khi thiết bị đang làm bài còn đăng nhập và bài chưa hết giờ.
-- Trigger cũ (0008/0009) chặn cả khi phiên làm bài đã đăng xuất/hết hạn -> tài khoản bị khóa đăng nhập
-- vĩnh viễn với bài không giới hạn thời gian. Thiết bị cũ đã đăng xuất thì lượt làm bài được chuyển
-- sang thiết bị đăng nhập mới nhất khi bắt đầu lại.
DROP TRIGGER IF EXISTS trg_user_sessions_exam_lock;
DROP TRIGGER IF EXISTS trg_user_sessions_device_exam_lock;

CREATE TRIGGER trg_user_sessions_exam_lock
BEFORE INSERT ON user_sessions
WHEN EXISTS (
    SELECT 1
    FROM exam_attempts ea
    INNER JOIN user_sessions s ON s.id = ea.session_id
    INNER JOIN exams e ON e.id = ea.exam_id
    WHERE ea.user_id = NEW.user_id
      AND ea.ended_at IS NULL
      AND s.revoked_at IS NULL
      AND julianday(s.expires_at) > julianday('now')
      AND (
          e.time_limit_minutes IS NULL
          OR julianday('now') <= julianday(ea.started_at) + (e.time_limit_minutes + 2) / 1440.0
      )
)
BEGIN
    SELECT RAISE(ABORT, 'EXAM_IN_PROGRESS');
END;
