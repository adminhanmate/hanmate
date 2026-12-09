USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_user_preferences (
    external_user_id VARCHAR(128) NOT NULL,
    display_name VARCHAR(100) NULL,
    assistant_pronoun VARCHAR(32) NOT NULL DEFAULT 'mình',
    user_pronoun VARCHAR(32) NOT NULL DEFAULT 'bạn',
    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (external_user_id)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
