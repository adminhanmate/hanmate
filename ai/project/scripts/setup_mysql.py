import getpass
import os
import re
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv


PROJECT_ROOT = Path(__file__).resolve().parents[1]
REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
LOCAL_ACCOUNT_HOST = "127.0.0.1"


def load_ai_database_settings() -> dict[str, str | int]:
    load_dotenv(REPOSITORY_ROOT / ".env")

    host = os.getenv("AI_DB_HOST", "127.0.0.1")
    if host != LOCAL_ACCOUNT_HOST:
        raise ValueError("AI_DB_HOST must be 127.0.0.1 for local setup")

    try:
        port = int(os.getenv("AI_DB_PORT", "3306"))
    except ValueError as exc:
        raise ValueError("AI_DB_PORT must be an integer") from exc
    if not 1 <= port <= 65535:
        raise ValueError("AI_DB_PORT must be between 1 and 65535")

    database = os.getenv("AI_DB_NAME", "hanmate_ai")
    user = os.getenv("AI_DB_USER", "hanmate_ai")
    password = os.getenv("AI_DB_PASSWORD")
    if not password or password == "SET_A_LOCAL_ONLY_PASSWORD":
        raise ValueError(
            "Set AI_DB_PASSWORD in the repository .env before setup"
        )
    if not re.fullmatch(r"[A-Za-z0-9_]+", database):
        raise ValueError("AI_DB_NAME may contain only letters, numbers, and underscores")
    if not re.fullmatch(r"[A-Za-z0-9_]+", user):
        raise ValueError("AI_DB_USER may contain only letters, numbers, and underscores")

    return {
        "host": host,
        "port": port,
        "database": database,
        "user": user,
        "password": password,
    }


def main() -> None:
    settings = load_ai_database_settings()
    while True:
        admin_host = input(
            "MySQL admin host/IP only "
            f"[{settings['host']}]; port {settings['port']} comes from .env: "
        ).strip()
        if not admin_host:
            admin_host = str(settings["host"])
            break
        if admin_host.isdigit():
            print(
                f"{admin_host} is a port, not a host. "
                "Enter 127.0.0.1 or press Enter to use the configured host."
            )
            continue
        if admin_host in {"127.0.0.1", "localhost"}:
            break
        print("For local setup, enter 127.0.0.1, localhost, or press Enter.")

    admin_user = input("MySQL admin user [root]: ").strip() or "root"
    admin_password = getpass.getpass("MySQL admin password: ")
    if not admin_password:
        raise ValueError("MySQL admin password cannot be empty")

    connection = mysql.connector.connect(
        host=admin_host,
        port=settings["port"],
        user=admin_user,
        password=admin_password,
        connection_timeout=5,
    )
    try:
        cursor = connection.cursor()
        try:
            database = str(settings["database"])
            user = str(settings["user"])
            app_password = str(settings["password"])
            account = (user, LOCAL_ACCOUNT_HOST)

            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS `{database}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
            )
            cursor.execute(
                "CREATE USER IF NOT EXISTS %s@%s IDENTIFIED BY %s",
                (*account, app_password),
            )
            cursor.execute(
                "ALTER USER %s@%s IDENTIFIED BY %s",
                (*account, app_password),
            )
            cursor.execute(
                f"GRANT SELECT, INSERT, UPDATE, DELETE ON `{database}`.* "
                "TO %s@%s",
                account,
            )

            schema_paths = sorted(
                (PROJECT_ROOT / "data" / "sql").glob("[0-9][0-9][0-9]_*.sql")
            )
            for schema_path in schema_paths:
                for statement in schema_path.read_text(
                    encoding="utf-8"
                ).split(";"):
                    statement = statement.strip()
                    if statement:
                        cursor.execute(statement)
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    print("Local AI database and schema are ready.")


if __name__ == "__main__":
    main()
