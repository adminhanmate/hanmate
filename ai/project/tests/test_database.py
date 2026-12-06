import os
import unittest
from unittest.mock import Mock, patch

from fastapi import HTTPException
import mysql.connector

from app.database import (
    DatabaseConfigurationError,
    check_mysql_connection,
    get_mysql_config,
)
from app.main import database_health


class MySQLConfigTests(unittest.TestCase):
    def test_requires_local_database_credentials(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(
                DatabaseConfigurationError, "AI_DB_PASSWORD"
            ):
                get_mysql_config()

    def test_builds_local_mysql_connection_config(self):
        values = {
            "AI_DB_HOST": "127.0.0.1",
            "AI_DB_NAME": "hanmate_ai",
            "AI_DB_USER": "hanmate_ai",
            "AI_DB_PASSWORD": "local-test-password",
            "AI_DB_PORT": "3307",
        }
        with patch.dict(os.environ, values, clear=True):
            config = get_mysql_config()

        self.assertEqual(config["host"], "127.0.0.1")
        self.assertEqual(config["port"], 3307)
        self.assertEqual(config["database"], "hanmate_ai")
        self.assertEqual(config["user"], "hanmate_ai")
        self.assertEqual(config["password"], "local-test-password")
        self.assertEqual(config["charset"], "utf8mb4")

    def test_closes_connection_after_health_query(self):
        cursor = Mock()
        cursor.fetchone.return_value = (1,)
        connection = Mock()
        connection.cursor.return_value = cursor

        with (
            patch("app.database.get_mysql_config", return_value={"host": "localhost"}),
            patch("app.database.mysql.connector.connect", return_value=connection),
        ):
            check_mysql_connection()

        cursor.execute.assert_called_once_with("SELECT 1")
        cursor.close.assert_called_once()
        connection.close.assert_called_once()


class DatabaseHealthTests(unittest.TestCase):
    def test_returns_503_when_database_configuration_is_missing(self):
        with patch(
            "app.main.check_mysql_connection",
            side_effect=DatabaseConfigurationError("missing config"),
        ):
            with self.assertRaises(HTTPException) as raised:
                database_health()

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(
            raised.exception.detail,
            "AI MySQL database is not configured",
        )

    def test_returns_503_when_mysql_is_unavailable(self):
        with self.assertLogs("app.main", level="ERROR"):
            with patch(
                "app.main.check_mysql_connection",
                side_effect=mysql.connector.Error("connection refused"),
            ):
                with self.assertRaises(HTTPException) as raised:
                    database_health()

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(
            raised.exception.detail,
            "AI MySQL database is unavailable",
        )


if __name__ == "__main__":
    unittest.main()
