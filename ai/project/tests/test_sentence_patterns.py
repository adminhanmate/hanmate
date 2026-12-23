"""Cấu trúc câu: phân tích mẫu, tách câu, ngữ cảnh cho AI, API phân quyền và xuất dữ liệu huấn luyện."""

import base64
import hashlib
import hmac
import json
import os
import time
import unittest
from datetime import datetime
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.repositories import assistant_metadata
from app.services.sentence_patterns import (
    PatternError,
    analyze_sentence,
    chinese_line,
    parse_pattern,
    prompt_guidance,
    training_record_payload,
)

WANT = {
    "id": 1,
    "pattern": "S + 想 + V + O",
    "title": "Diễn đạt mong muốn",
    "explanation": "想 đứng trước động từ để nói điều mình muốn làm.",
    "example_zh": "我想订一间房。",
    "example_pinyin": "Wǒ xiǎng dìng yì jiān fáng.",
    "example_vi": "Tôi muốn đặt một phòng.",
}
PRICE = {
    "id": 2,
    "pattern": "N + 多少钱",
    "title": "Hỏi giá",
    "explanation": "",
    "example_zh": "",
    "example_pinyin": "",
    "example_vi": "",
}
WANT_GO = {
    "id": 3,
    "pattern": "S + 想去 + P",
    "title": "Muốn đi đâu đó",
    "explanation": "",
    "example_zh": "",
    "example_pinyin": "",
    "example_vi": "",
}


def make_token(role, sub="teacher-1"):
    key = b"a" * 32

    def encode(value):
        return base64.urlsafe_b64encode(
            json.dumps(value, separators=(",", ":")).encode()
        ).decode().rstrip("=")

    header = encode({"alg": "HS256", "typ": "JWT"})
    claims = encode({"sub": sub, "sid": "s", "roles": [role], "exp": int(time.time()) + 60})
    signature = base64.urlsafe_b64encode(
        hmac.new(key, f"{header}.{claims}".encode(), hashlib.sha256).digest()
    ).decode().rstrip("=")
    return f"{header}.{claims}.{signature}", base64.b64encode(key).decode()


def stored(pattern, **overrides):
    now = datetime(2026, 12, 22, 10, 0, 0)
    row = {
        "course_id": "c1",
        "course_title": "HSK 1",
        "lesson_id": "l1",
        "lesson_title": "Bài 1",
        "enabled": True,
        "created_by": "teacher-1",
        "created_by_role": "TEACHER",
        "training_record_id": None,
        "training_version": None,
        "created_at": now,
        "updated_at": now,
        **pattern,
    }
    row.update(overrides)
    return row


class ParsePatternTest(unittest.TestCase):
    def test_slots_and_fixed_words(self):
        parts = parse_pattern("S + 想 + V")
        self.assertEqual([(p.kind, p.text, p.label) for p in parts], [
            ("slot", "S", "Chủ ngữ"), ("fixed", "想", "想"), ("slot", "V", "Động từ"),
        ])

    def test_adjacent_slots_are_merged(self):
        parts = parse_pattern("S + 想 + V + O")
        self.assertEqual(parts[-1].text, "V + O")
        self.assertEqual(parts[-1].label, "Động từ + Tân ngữ")

    def test_full_width_plus_and_unknown_slot(self):
        parts = parse_pattern("X ＋ 是 ＋ N")
        self.assertEqual(parts[0].label, "X")

    def test_invalid_patterns(self):
        for bad in ("", "S + V", "想 + 去", "S + + V", "S + hello + V"):
            with self.subTest(bad=bad), self.assertRaises(PatternError):
                parse_pattern(bad)


class AnalyzeSentenceTest(unittest.TestCase):
    def test_splits_sentence_into_parts_with_pinyin(self):
        result = analyze_sentence("我想订一间房。", [WANT])
        self.assertEqual(result["pattern_id"], 1)
        self.assertEqual(
            [(s["text"], s["kind"], s["label"]) for s in result["segments"]],
            [("我", "slot", "Chủ ngữ"), ("想", "fixed", "Từ cố định"), ("订一间房", "slot", "Động từ + Tân ngữ")],
        )
        self.assertEqual(result["segments"][1]["pinyin"], "xiǎng")

    def test_omitted_subject_is_dropped(self):
        result = analyze_sentence("想喝咖啡", [WANT])
        self.assertEqual([s["text"] for s in result["segments"]], ["想", "喝咖啡"])

    def test_more_specific_pattern_wins(self):
        result = analyze_sentence("我想去北京", [WANT, WANT_GO])
        self.assertEqual(result["pattern_id"], 3)
        self.assertEqual(result["segments"][-1]["label"], "Địa điểm")

    def test_no_match_or_no_chinese(self):
        self.assertIsNone(analyze_sentence("你好", [WANT, PRICE]))
        self.assertIsNone(analyze_sentence("Tôi muốn đặt phòng", [WANT]))
        self.assertIsNone(analyze_sentence("想", [WANT]))  # chỉ có từ cố định

    def test_clause_after_comma_is_matched_without_the_opening(self):
        result = analyze_sentence("好的，我想订一间房。", [WANT])
        self.assertEqual([s["text"] for s in result["segments"]], ["我", "想", "订一间房"])

    def test_pattern_with_comma_matches_whole_sentence(self):
        concession = {**WANT, "id": 7, "pattern": "虽然 + S + Adj + ，但是 + V"}
        result = analyze_sentence("虽然房间很小，但是很干净", [concession])
        self.assertEqual(result["pattern_id"], 7)
        self.assertEqual(result["segments"][-1]["text"], "很干净")

    def test_invalid_stored_pattern_is_skipped(self):
        broken = {**WANT, "id": 9, "pattern": "S + V"}
        self.assertEqual(analyze_sentence("这个多少钱", [broken, PRICE])["pattern_id"], 2)

    def test_chinese_line_of_three_line_reply(self):
        reply = "好的，我想订房。\nPinyin: Hǎo de\nTiếng Việt: Vâng"
        self.assertEqual(chinese_line(reply), "好的，我想订房。")
        self.assertEqual(chinese_line("Xin chào"), "")


class PromptGuidanceTest(unittest.TestCase):
    def test_matched_pattern_listed_first(self):
        guidance = prompt_guidance("这个多少钱？", [WANT, PRICE])
        lines = guidance.splitlines()
        self.assertIn("N + 多少钱", lines[1])
        self.assertIn("我想订一间房", lines[2])

    def test_no_patterns_no_guidance(self):
        self.assertEqual(prompt_guidance("你好", []), "")


class TrainingRecordTest(unittest.TestCase):
    def test_record_uses_example_in_dataset_format(self):
        record = training_record_payload(WANT)
        self.assertEqual(record["id"], "pattern-1")
        self.assertEqual(record["category"], "grammar")
        self.assertEqual(record["assistant_zh"], "我想订一间房。")
        self.assertIn("S + 想 + V + O", record["user_text"])

    def test_missing_example_is_rejected(self):
        with self.assertRaises(PatternError):
            training_record_payload(PRICE)


class MessageMetadataTest(unittest.TestCase):
    def test_structure_saved_with_assistant_metadata(self):
        structure = {"pattern_id": 1, "segments": []}
        self.assertEqual(
            assistant_metadata("qwen", 0.5, structure),
            {"model": "qwen", "confidence": 0.5, "structure": structure},
        )


class SentencePatternApiTest(unittest.TestCase):
    def request(self, method, url, role="TEACHER", sub="teacher-1", **kwargs):
        token, secret = make_token(role, sub)
        with patch.dict(os.environ, {"JWT_SECRET": secret}):
            return TestClient(app).request(
                method, url, headers={"Authorization": f"Bearer {token}"}, **kwargs,
            )

    def test_students_cannot_manage_patterns(self):
        response = self.request("GET", "/api/v1/sentence-patterns", role="USER")
        self.assertEqual(response.status_code, 403)

    def test_teacher_creates_pattern_for_lesson(self):
        body = {**{k: v for k, v in WANT.items() if k != "id"}, "course_id": "c1", "lesson_id": "l1"}
        with patch(
            "app.routes.sentence_patterns.create_sentence_pattern",
            return_value=stored(WANT),
        ) as create:
            response = self.request("POST", "/api/v1/sentence-patterns", json=body)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(create.call_args.kwargs, {"created_by": "teacher-1", "created_by_role": "TEACHER"})
        self.assertEqual(create.call_args.args[0]["lesson_id"], "l1")

    def test_invalid_pattern_is_rejected_with_vietnamese_message(self):
        body = {**{k: v for k, v in WANT.items() if k != "id"}, "pattern": "S + V"}
        response = self.request("POST", "/api/v1/sentence-patterns", json=body)
        self.assertEqual(response.status_code, 422)
        self.assertIn("từ cố định", response.text)

    def test_teacher_cannot_edit_someone_elses_pattern(self):
        body = {k: v for k, v in WANT.items() if k != "id"}
        with (
            patch("app.routes.sentence_patterns.get_sentence_pattern", return_value=stored(WANT, created_by="teacher-2")),
            patch("app.routes.sentence_patterns.update_sentence_pattern") as update,
        ):
            response = self.request("PUT", "/api/v1/sentence-patterns/1", json=body)
        self.assertEqual(response.status_code, 403)
        update.assert_not_called()

    def test_admin_can_delete_any_pattern(self):
        with (
            patch("app.routes.sentence_patterns.get_sentence_pattern", return_value=stored(WANT, created_by="teacher-2")),
            patch("app.routes.sentence_patterns.delete_sentence_pattern", return_value=True) as delete,
        ):
            response = self.request("DELETE", "/api/v1/sentence-patterns/1", role="ADMIN", sub="admin-1")
        self.assertEqual(response.status_code, 204)
        delete.assert_called_once_with(1)

    def test_analyze_with_unsaved_pattern(self):
        response = self.request(
            "POST", "/api/v1/sentence-patterns/analyze",
            json={"text": "我想订一间房", "pattern": "S + 想 + V + O"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()["structure"]["segments"]), 3)

    def test_analyze_rejects_invalid_unsaved_pattern(self):
        response = self.request(
            "POST", "/api/v1/sentence-patterns/analyze",
            json={"text": "我想去", "pattern": "S + + V"},
        )
        self.assertEqual(response.status_code, 422)
        self.assertIn("dấu +", response.json()["detail"])

    def test_only_admin_exports_training_record(self):
        response = self.request("POST", "/api/v1/sentence-patterns/1/training-record")
        self.assertEqual(response.status_code, 403)

    def test_admin_exports_example_to_latest_dataset(self):
        with (
            patch("app.routes.sentence_patterns.get_sentence_pattern", return_value=stored(WANT)),
            patch("app.routes.sentence_patterns.list_dataset_versions", return_value=["v1", "v2"]),
            patch("app.routes.sentence_patterns.create_dataset_record", return_value={"id": "pattern-1"}) as create,
            patch(
                "app.routes.sentence_patterns.set_sentence_pattern_training_record",
                return_value=stored(WANT, training_record_id="pattern-1", training_version="v2"),
            ) as mark,
        ):
            response = self.request("POST", "/api/v1/sentence-patterns/1/training-record", role="ADMIN", sub="admin-1")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(create.call_args.args[1], "v2")
        mark.assert_called_once_with(1, "pattern-1", "v2")
        self.assertEqual(response.json()["training_version"], "v2")

    def test_reexport_updates_existing_record(self):
        with (
            patch(
                "app.routes.sentence_patterns.get_sentence_pattern",
                return_value=stored(WANT, training_record_id="pattern-1", training_version="v1"),
            ),
            patch("app.routes.sentence_patterns.list_dataset_versions", return_value=["v1", "v2"]),
            patch("app.routes.sentence_patterns.update_dataset_record", return_value={"id": "pattern-1"}) as update,
            patch("app.routes.sentence_patterns.create_dataset_record") as create,
            patch(
                "app.routes.sentence_patterns.set_sentence_pattern_training_record",
                return_value=stored(WANT, training_record_id="pattern-1", training_version="v1"),
            ),
        ):
            response = self.request("POST", "/api/v1/sentence-patterns/1/training-record", role="ADMIN", sub="admin-1")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(update.call_args.args[1:3], ("v1", "pattern-1"))
        create.assert_not_called()


class TurnSavesStructureTest(unittest.TestCase):
    def test_turn_saves_user_and_assistant_structure_and_adds_guidance(self):
        from uuid import UUID

        from app.routes.conversations import create_conversation_turn_endpoint
        from app.schemas import UserMessageCreate

        reply = "好的，我想帮你订房。\nPinyin: Hǎo de\nTiếng Việt: Vâng"
        conversation = {"id": "c", "mode": "chat", "scenario": None, "messages": []}
        with (
            patch("app.routes.conversations.get_conversation", return_value=conversation),
            patch("app.routes.conversations.get_ai_prohibited_terms", return_value=[]),
            patch("app.routes.conversations.get_ai_user_preferences", return_value={
                "display_name": "Hải", "assistant_pronoun": "mình", "user_pronoun": "bạn",
            }),
            patch("app.routes.conversations.retrieve_relevant_knowledge", return_value=[
                {"citation": {"source_name": "Giáo trình"}, "content": "订房"},
            ]),
            patch("app.routes.conversations.get_ai_runtime_instructions", return_value="RULES"),
            patch("app.routes.conversations._training_example_reply", return_value=None),
            patch("app.routes.conversations.get_enabled_sentence_patterns", return_value=[WANT]),
            patch("app.routes.conversations.generate_reply", return_value=reply) as generate,
            patch("app.routes.conversations.add_conversation_turn", return_value=None) as save_turn,
        ):
            with self.assertRaises(Exception):
                create_conversation_turn_endpoint(
                    UUID("11111111-1111-1111-1111-111111111111"),
                    UserMessageCreate(content="我想订一间房。"),
                    current_user={"sub": "student-42", "roles": ["USER"]},
                )

        instructions = generate.call_args.kwargs["admin_instructions"]
        self.assertTrue(instructions.startswith("RULES"))
        self.assertIn("S + 想 + V + O", instructions)
        kwargs = save_turn.call_args.kwargs
        self.assertEqual(kwargs["user_structure"]["segments"][0]["text"], "我")
        # Phần mở đầu "好的，" không bị tính vào chủ ngữ.
        self.assertEqual(kwargs["assistant_structure"]["segments"][0]["text"], "我")



class SentencePatternPayloadTests(unittest.TestCase):
    def test_numeric_course_and_lesson_ids_are_stored_as_text(self):
        from app.sentence_pattern_schemas import SentencePatternPayload

        payload = SentencePatternPayload(
            pattern="S + 想 + V + O", title="Mong muốn", course_id=12, lesson_id=" 7 ",
        )
        self.assertEqual(payload.course_id, "12")
        self.assertEqual(payload.lesson_id, "7")


if __name__ == "__main__":
    unittest.main()
