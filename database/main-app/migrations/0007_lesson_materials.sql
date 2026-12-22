CREATE TABLE IF NOT EXISTS lesson_materials (
    id TEXT PRIMARY KEY,
    lesson_id TEXT NOT NULL,
    created_by TEXT,
    skill_type TEXT CHECK (
        skill_type IS NULL OR skill_type IN ('LISTENING', 'SPEAKING', 'READING', 'WRITING')
    ),
    title TEXT NOT NULL,
    description TEXT,
    file_type TEXT NOT NULL CHECK (file_type IN ('IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT')),
    file_url TEXT NOT NULL,
    file_format TEXT,
    file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes >= 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_lesson_materials_lesson_created
    ON lesson_materials(lesson_id, created_at DESC);
