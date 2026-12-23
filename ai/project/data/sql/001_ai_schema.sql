USE hanmate_ai;

CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    source_name VARCHAR(255) NOT NULL,
    source_uri VARCHAR(1024) NULL,
    license VARCHAR(255) NOT NULL,
    topic VARCHAR(128) NULL,
    language VARCHAR(16) NOT NULL DEFAULT 'zh',
    content_hash CHAR(64) NOT NULL,
    version INT UNSIGNED NOT NULL DEFAULT 1,
    status VARCHAR(24) NOT NULL DEFAULT 'draft',
    metadata JSON NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_knowledge_documents_hash_version (content_hash, version),
    KEY ix_ai_knowledge_documents_topic_status (topic, status)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    document_id BIGINT UNSIGNED NOT NULL,
    chunk_no INT UNSIGNED NOT NULL,
    content LONGTEXT NOT NULL,
    token_count INT UNSIGNED NULL,
    metadata JSON NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_knowledge_chunks_document_chunk (document_id, chunk_no),
    CONSTRAINT fk_ai_knowledge_chunks_document
        FOREIGN KEY (document_id)
        REFERENCES ai_knowledge_documents (id)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_conversations (
    id CHAR(36) NOT NULL,
    external_user_id VARCHAR(128) NULL,
    title VARCHAR(255) NULL,
    mode VARCHAR(32) NOT NULL DEFAULT 'chat',
    scenario VARCHAR(64) NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'active',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),
    deleted_at DATETIME(6) NULL,
    PRIMARY KEY (id),
    KEY ix_ai_conversations_owner_updated (external_user_id, updated_at),
    KEY ix_ai_conversations_status_updated (status, updated_at)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS ai_messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    conversation_id CHAR(36) NOT NULL,
    sequence_no INT UNSIGNED NOT NULL,
    role ENUM('user', 'assistant', 'system') NOT NULL,
    task_type VARCHAR(32) NULL,
    content LONGTEXT NOT NULL,
    citations JSON NULL,
    metadata JSON NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_ai_messages_conversation_sequence (conversation_id, sequence_no),
    KEY ix_ai_messages_conversation_created (conversation_id, created_at),
    CONSTRAINT fk_ai_messages_conversation
        FOREIGN KEY (conversation_id)
        REFERENCES ai_conversations (id)
        ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
