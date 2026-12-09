-- SQL Workbench does not read values from .env.
-- Prefer `python scripts/setup_mysql.py` to load AI_DB_PASSWORD from .env.
-- For manual execution only, replace the placeholder with the local password.
CREATE DATABASE IF NOT EXISTS hanmate_ai
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'hanmate_ai'@'127.0.0.1'
    IDENTIFIED BY 'REPLACE_WITH_A_LOCAL_ONLY_PASSWORD';

GRANT SELECT, INSERT, UPDATE, DELETE
    ON hanmate_ai.*
    TO 'hanmate_ai'@'127.0.0.1';
