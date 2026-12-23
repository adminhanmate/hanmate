import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from app.core.migrations import _statements, run_pending_migrations


class MigrationsTests(unittest.TestCase):
    def test_statements_skip_use_and_comments(self):
        sql = "-- comment\nUSE hanmate_ai;\nCREATE TABLE IF NOT EXISTS t (id INT);\n\n-- other\nINSERT IGNORE INTO t VALUES (1);\n"
        statements = _statements(sql)
        self.assertEqual(len(statements), 2)
        self.assertTrue(all(not s.upper().startswith("USE") for s in statements))

    def test_run_pending_migrations_skips_000_and_executes_rest(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "000_setup.sql").write_text("CREATE TABLE skip_me (id INT);", encoding="utf-8")
            (root / "001_a.sql").write_text("CREATE TABLE IF NOT EXISTS a (id INT);", encoding="utf-8")
            (root / "007_b.sql").write_text("CREATE TABLE IF NOT EXISTS b (id INT);", encoding="utf-8")
            connection = Mock()
            cursor = connection.cursor.return_value
            with patch("app.core.migrations.get_mysql_connection", return_value=connection):
                applied = run_pending_migrations(root)
        self.assertEqual(applied, ["001_a.sql", "007_b.sql"])
        executed = [call.args[0] for call in cursor.execute.call_args_list]
        self.assertTrue(any("CREATE TABLE IF NOT EXISTS a" in s for s in executed))
        self.assertTrue(any("CREATE TABLE IF NOT EXISTS b" in s for s in executed))
        self.assertFalse(any("skip_me" in s for s in executed))


if __name__ == "__main__":
    unittest.main()
