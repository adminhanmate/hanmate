-- Nâng giới hạn thiết bị đăng nhập đồng thời của mỗi tài khoản từ 3 lên 5.
-- SQLite không sửa được trigger tại chỗ nên xóa rồi tạo lại với cùng tên.
-- Giữ đồng bộ với MAX_ACTIVE_SESSIONS trong backend (DatabaseWorkerClient).
DROP TRIGGER IF EXISTS trg_user_sessions_max_active;

CREATE TRIGGER trg_user_sessions_max_active
BEFORE INSERT ON user_sessions
WHEN (
    SELECT COUNT(*)
    FROM user_sessions
    WHERE user_id = NEW.user_id
      AND revoked_at IS NULL
      AND julianday(expires_at) > julianday('now')
) >= 5
BEGIN
    SELECT RAISE(ABORT, 'MAX_ACTIVE_SESSIONS');
END;
