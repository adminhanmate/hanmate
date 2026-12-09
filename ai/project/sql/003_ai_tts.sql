USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_tts_models (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(255) NOT NULL,
    storage_key CHAR(32) NOT NULL,
    source_uri VARCHAR(1024) NULL,
    license VARCHAR(255) NOT NULL,
    model_sha256 CHAR(64) NOT NULL,
    voices_sha256 CHAR(64) NOT NULL,
    available_voice_ids JSON NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_tts_models_storage_key (storage_key),
    KEY ix_ai_tts_models_active (active, created_at)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_tts_voices (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    model_id BIGINT UNSIGNED NOT NULL,
    voice_id VARCHAR(64) NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    gender ENUM('male', 'female') NOT NULL,
    language VARCHAR(16) NOT NULL DEFAULT 'zh',
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_tts_voices_model_voice (model_id, voice_id),
    KEY ix_ai_tts_voices_gender_active (gender, active),
    CONSTRAINT fk_ai_tts_voices_model
        FOREIGN KEY (model_id)
        REFERENCES ai_tts_models (id)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
