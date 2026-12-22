-- Migration number: 0001 	 2026-11-07T05:13:19.681Z

-- HanMate - Initial Database Schema
-- Migration: 0001_initial_schema.sql

-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    password_hash TEXT,
    google_id TEXT,
    full_name TEXT NOT NULL,
    avatar_key TEXT,

    email_verified INTEGER NOT NULL DEFAULT 0
        CHECK (email_verified IN (0, 1)),

    status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'LOCKED')),

    locked_at TEXT,
    lock_reason TEXT,

    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TEXT
);

-- Email không phân biệt chữ hoa/thường.
-- Chỉ tài khoản chưa bị xóa mới bị ràng buộc duy nhất.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_active
ON users(email COLLATE NOCASE)
WHERE deleted_at IS NULL;

-- Google ID duy nhất giữa các tài khoản chưa bị xóa.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id_active
ON users(google_id)
WHERE google_id IS NOT NULL
AND deleted_at IS NULL;

-- 2. ROLES
CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
        CHECK (name IN ('ADMIN', 'TEACHER', 'STUDENT')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. USER_ROLES
CREATE TABLE IF NOT EXISTS user_roles (
    user_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (user_id, role_id),

    FOREIGN KEY (user_id)
        REFERENCES users(id),

    FOREIGN KEY (role_id)
        REFERENCES roles(id)
);

-- 4. INDEXES
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id
ON user_roles(role_id);

CREATE INDEX IF NOT EXISTS idx_users_status
ON users(status);

-- 5. DEFAULT ROLES
INSERT OR IGNORE INTO roles (id, name) VALUES
('role-admin', 'ADMIN'),
('role-teacher', 'TEACHER'),
('role-student', 'STUDENT');
