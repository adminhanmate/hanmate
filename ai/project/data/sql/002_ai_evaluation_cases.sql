USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_evaluation_cases (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL,
    input_text LONGTEXT NOT NULL,
    expected_answer LONGTEXT NULL,
    rubric LONGTEXT NOT NULL,
    dataset_split VARCHAR(24) NOT NULL DEFAULT 'test',
    source_name VARCHAR(255) NOT NULL,
    source_uri VARCHAR(1024) NULL,
    license VARCHAR(255) NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_ai_evaluation_cases_split_enabled (dataset_split, enabled),
    KEY ix_ai_evaluation_cases_category (category)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
