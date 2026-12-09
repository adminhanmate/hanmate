USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_runtime_instructions (
    id TINYINT UNSIGNED NOT NULL,
    instruction_text TEXT NOT NULL,
    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    CONSTRAINT chk_ai_runtime_instructions_singleton CHECK (id = 1)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO ai_runtime_instructions (id, instruction_text)
VALUES (1, '');
