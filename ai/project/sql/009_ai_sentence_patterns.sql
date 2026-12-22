USE hanmate_ai;

-- Cấu trúc câu do admin/giáo viên thêm, gắn với khóa học (lớp HSK) và bài học của website.
-- AI dùng để: (1) tách câu thành các thành phần khi hiển thị, (2) đưa vào ngữ cảnh khi trả lời,
-- (3) xuất câu ví dụ sang bộ dữ liệu fine-tune Mô hình B.
CREATE TABLE IF NOT EXISTS ai_sentence_patterns (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    pattern VARCHAR(255) NOT NULL,
    title VARCHAR(255) NOT NULL,
    explanation VARCHAR(1000) NOT NULL DEFAULT '',
    example_zh VARCHAR(500) NOT NULL DEFAULT '',
    example_pinyin VARCHAR(500) NOT NULL DEFAULT '',
    example_vi VARCHAR(1000) NOT NULL DEFAULT '',
    course_id VARCHAR(64) NULL,
    course_title VARCHAR(255) NULL,
    lesson_id VARCHAR(64) NULL,
    lesson_title VARCHAR(255) NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_by VARCHAR(128) NOT NULL,
    created_by_role VARCHAR(16) NOT NULL,
    training_record_id VARCHAR(64) NULL,
    training_version VARCHAR(16) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_ai_sentence_patterns_course_lesson (course_id, lesson_id),
    KEY ix_ai_sentence_patterns_enabled (enabled, id)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
