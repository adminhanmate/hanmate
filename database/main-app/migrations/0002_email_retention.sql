DROP INDEX IF EXISTS idx_users_email_active;

CREATE UNIQUE INDEX idx_users_email_reserved
ON users(email COLLATE NOCASE);