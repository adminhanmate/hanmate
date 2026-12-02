ALTER TABLE user_sessions ADD COLUMN ip_address TEXT;
ALTER TABLE user_sessions ADD COLUMN login_provider TEXT;

CREATE TABLE IF NOT EXISTS exam_attempts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TEXT,
    ended_by TEXT,
    end_reason TEXT,
    score REAL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (session_id) REFERENCES user_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (ended_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_attempts_one_active_per_user
    ON exam_attempts(user_id)
    WHERE ended_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_exam_attempts_session_id
    ON exam_attempts(session_id);

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_exam_lock
BEFORE INSERT ON user_sessions
WHEN EXISTS (
    SELECT 1
    FROM exam_attempts
    WHERE user_id = NEW.user_id
      AND ended_at IS NULL
)
BEGIN
    SELECT RAISE(ABORT, 'EXAM_IN_PROGRESS');
END;
