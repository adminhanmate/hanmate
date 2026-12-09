-- Existing sessions cannot be reliably mapped to a browser; users must sign in again.
-- Active attempts are ended because their revoked sessions cannot safely resume them.
ALTER TABLE user_sessions ADD COLUMN device_id TEXT;

UPDATE exam_attempts
SET ended_at = COALESCE(ended_at, CURRENT_TIMESTAMP),
    end_reason = COALESCE(end_reason, 'SESSION_REVOKED')
WHERE ended_at IS NULL;

UPDATE refresh_tokens
SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
WHERE used_at IS NULL;

UPDATE user_sessions
SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP),
    revoke_reason = COALESCE(revoke_reason, 'device_binding_required')
WHERE revoked_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_sessions_one_active_per_device
    ON user_sessions(device_id)
    WHERE device_id IS NOT NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_sessions_latest
    ON user_sessions(user_id, created_at DESC)
    WHERE revoked_at IS NULL;

CREATE TRIGGER IF NOT EXISTS trg_user_sessions_device_exam_lock
BEFORE INSERT ON user_sessions
WHEN NEW.device_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM exam_attempts ea
    INNER JOIN user_sessions existing_session ON existing_session.id = ea.session_id
    WHERE existing_session.device_id = NEW.device_id
      AND ea.ended_at IS NULL
)
BEGIN
    SELECT RAISE(ABORT, 'EXAM_IN_PROGRESS');
END;
