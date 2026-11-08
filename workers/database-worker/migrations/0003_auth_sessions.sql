-- Migration: 0003_auth_sessions.sql
-- HanMate: login sessions and rotating refresh tokens.
-- Apply only after 0001_initial_schema.sql and 0002_email_retention.sql.

CREATE TABLE IF NOT EXISTS user_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    device_info TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    revoke_reason TEXT,
    FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    revoked_at TEXT,
    replaced_by TEXT,
    FOREIGN KEY (session_id)
        REFERENCES user_sessions(id)
        ON DELETE CASCADE,
    FOREIGN KEY (replaced_by)
        REFERENCES refresh_tokens(id)
        ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id
    ON user_sessions(user_id);

CREATE INDEX IF NOT EXISTS idx_user_sessions_active
    ON user_sessions(user_id, expires_at)
    WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session_id
    ON refresh_tokens(session_id);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at
    ON refresh_tokens(expires_at);

-- A session can have only one unconsumed, unrevoked refresh token.
CREATE UNIQUE INDEX IF NOT EXISTS idx_refresh_tokens_one_active
    ON refresh_tokens(session_id)
    WHERE used_at IS NULL AND revoked_at IS NULL;

-- Enforce the three-device limit in D1 as the final concurrency guard.
-- julianday() safely compares ISO-8601 timestamps containing 'T'/'Z'
-- with SQLite CURRENT_TIMESTAMP.
CREATE TRIGGER IF NOT EXISTS trg_user_sessions_max_active
BEFORE INSERT ON user_sessions
WHEN (
    SELECT COUNT(*)
    FROM user_sessions
    WHERE user_id = NEW.user_id
      AND revoked_at IS NULL
      AND julianday(expires_at) > julianday('now')
) >= 3
BEGIN
    SELECT RAISE(ABORT, 'MAX_ACTIVE_SESSIONS');
END;
