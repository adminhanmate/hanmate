import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.admin.research_status import get_research_status


class ResearchStatusTests(unittest.TestCase):
    def test_missing_files_report_unavailable(self):
        with tempfile.TemporaryDirectory() as tmp:
            env = {
                "AI_DATASET_MANIFEST_PATH": str(Path(tmp) / "missing-manifest.json"),
                "AI_MODEL_A_RESULT_PATH": str(Path(tmp) / "missing-result.json"),
            }
            with patch.dict(os.environ, env, clear=False):
                status = get_research_status()
        self.assertFalse(status["dataset_available"])
        self.assertFalse(status["model_a_available"])
        self.assertIsNone(status["dataset"])
        self.assertIsNone(status["model_a"])

    def test_existing_files_are_returned(self):
        with tempfile.TemporaryDirectory() as tmp:
            manifest = Path(tmp) / "manifest.json"
            result = Path(tmp) / "result.json"
            manifest.write_text(json.dumps({"dataset_version": "v-test", "total_records": 3}), encoding="utf-8")
            result.write_text(json.dumps({"status": "trained", "final_val_perplexity": 12.5}), encoding="utf-8")
            env = {
                "AI_DATASET_MANIFEST_PATH": str(manifest),
                "AI_MODEL_A_RESULT_PATH": str(result),
            }
            with patch.dict(os.environ, env, clear=False):
                status = get_research_status()
        self.assertTrue(status["dataset_available"])
        self.assertTrue(status["model_a_available"])
        self.assertEqual(status["dataset"]["total_records"], 3)
        self.assertEqual(status["model_a"]["final_val_perplexity"], 12.5)


if __name__ == "__main__":
    unittest.main()
