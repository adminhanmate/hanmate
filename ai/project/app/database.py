import os
from pathlib import Path
from typing import Any

import mysql.connector
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[3] / ".env")


class DatabaseConfigurationError(ValueError):
    pass


def get_mysql_config() -> dict[str, Any]:
    required = {
        "host": os.getenv("AI_DB_HOST"),
        "database": os.getenv("AI_DB_NAME"),
        "user": os.getenv("AI_DB_USER"),
        "password": os.getenv("AI_DB_PASSWORD"),
    }
    setting_names = {
        "host": "AI_DB_HOST",
        "database": "AI_DB_NAME",
        "user": "AI_DB_USER",
        "password": "AI_DB_PASSWORD",
    }
    missing = [
        setting_names[key] for key, value in required.items() if not value
    ]
    if missing:
        raise DatabaseConfigurationError(
            "Missing required AI database settings: "
            + ", ".join(missing)
        )

    try:
        port = int(os.getenv("AI_DB_PORT", "3306"))
    except ValueError as exc:
        raise DatabaseConfigurationError(
            "AI_DB_PORT must be an integer"
        ) from exc
    if not 1 <= port <= 65535:
        raise DatabaseConfigurationError(
            "AI_DB_PORT must be between 1 and 65535"
        )

    return {
        **required,
        "port": port,
        "connection_timeout": 3,
        "charset": "utf8mb4",
    }


def get_mysql_connection() -> mysql.connector.MySQLConnection:
    return mysql.connector.connect(**get_mysql_config())


def check_mysql_connection() -> None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute("SELECT 1")
            result = cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()

    if result != (1,):
        raise RuntimeError("MySQL health query returned an unexpected result")
