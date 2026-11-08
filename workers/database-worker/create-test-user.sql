INSERT OR IGNORE INTO users
(id, email, password_hash, full_name, email_verified, status, created_at, updated_at)
VALUES
(
    'hanmate-test-001',
    'hanmate-test@example.com',
    '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    'HanMate Test',
    1,
    'ACTIVE',
    datetime('now'),
    datetime('now')
);

INSERT OR IGNORE INTO user_roles (user_id, role_id)
SELECT 'hanmate-test-001', id
FROM roles
WHERE name = 'STUDENT';
