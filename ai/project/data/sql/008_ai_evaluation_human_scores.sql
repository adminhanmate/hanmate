USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_evaluation_human_scores (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    record_id VARCHAR(64) NOT NULL,
    model VARCHAR(32) NOT NULL,
    grammar_correctness TINYINT UNSIGNED NULL,
    semantic_correctness TINYINT UNSIGNED NULL,
    context_fit TINYINT UNSIGNED NULL,
    naturalness TINYINT UNSIGNED NULL,
    usefulness TINYINT UNSIGNED NULL,
    grounding TINYINT UNSIGNED NULL,
    scored_by VARCHAR(128) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_evaluation_human_scores_record_model (record_id, model),
    KEY ix_ai_evaluation_human_scores_model (model)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
