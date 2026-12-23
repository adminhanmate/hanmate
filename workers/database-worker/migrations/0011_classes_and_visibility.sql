-- HanMate: lớp học riêng + quyền xem khóa học/tài liệu + tài liệu dạng link (YouTube/Google Drive).
-- Chỉ THÊM bảng/cột mới, không đổi dữ liệu cũ: khóa học và tài liệu hiện có mặc định PUBLIC/UPLOAD.

-- Lớp học do giáo viên/admin tạo; học viên vào bằng mã lớp.
CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    join_code TEXT NOT NULL UNIQUE,
    -- 1 = học viên nhập mã xong phải chờ chủ lớp duyệt; 0 = vào thẳng.
    require_approval INTEGER NOT NULL DEFAULT 1 CHECK (require_approval IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_classes_owner_id ON classes(owner_id);

CREATE TABLE IF NOT EXISTS class_members (
    class_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED')),
    requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    approved_at TEXT,
    PRIMARY KEY (class_id, user_id),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_class_members_user ON class_members(user_id, status);

-- Khóa học: PUBLIC = mọi người; CLASS = chỉ thành viên (đã duyệt) của các lớp trong course_classes.
ALTER TABLE courses ADD COLUMN visibility TEXT NOT NULL DEFAULT 'PUBLIC'
    CHECK (visibility IN ('PUBLIC', 'CLASS'));

CREATE TABLE IF NOT EXISTS course_classes (
    course_id TEXT NOT NULL,
    class_id TEXT NOT NULL,
    PRIMARY KEY (course_id, class_id),
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_course_classes_class ON course_classes(class_id);

-- Tài liệu: PUBLIC = ai xem được khóa học thì xem được; CLASS = chỉ thành viên các lớp trong material_classes.
ALTER TABLE lesson_materials ADD COLUMN visibility TEXT NOT NULL DEFAULT 'PUBLIC'
    CHECK (visibility IN ('PUBLIC', 'CLASS'));

-- UPLOAD = file tải lên (/course-files/...); YOUTUBE / DRIVE = file_url là link đã chuẩn hóa.
ALTER TABLE lesson_materials ADD COLUMN source_type TEXT NOT NULL DEFAULT 'UPLOAD'
    CHECK (source_type IN ('UPLOAD', 'YOUTUBE', 'DRIVE'));

CREATE TABLE IF NOT EXISTS material_classes (
    material_id TEXT NOT NULL,
    class_id TEXT NOT NULL,
    PRIMARY KEY (material_id, class_id),
    FOREIGN KEY (material_id) REFERENCES lesson_materials(id) ON DELETE CASCADE,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_material_classes_class ON material_classes(class_id);
