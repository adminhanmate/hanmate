USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_prohibited_terms (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    term VARCHAR(128) NOT NULL,
    normalized_term VARCHAR(128)
        CHARACTER SET utf8mb4
        COLLATE utf8mb4_0900_as_cs
        NOT NULL,
    sort_order INT UNSIGNED NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_prohibited_terms_normalized (normalized_term),
    UNIQUE KEY uq_ai_prohibited_terms_sort_order (sort_order)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
