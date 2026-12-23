import base64
import hashlib
import hmac
import json
import os
import time
import unittest
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from app.admin_repositories import (
    _insert_chunks,
    create_knowledge_document,
)
from app.admin_schemas import KnowledgeDocumentPayload
from app.main import app
from app.services.conversation_model import _system_prompt
from app.services.knowledge_base import (
    retrieve_relevant_knowledge,
    split_document_content,
)


def make_token(role):
    key = b"a" * 32

    def encode(value):
        return base64.urlsafe_b64encode(
            json.dumps(value, separators=(",", ":")).encode()
        ).decode().rstrip("=")

    header = encode({"alg": "HS256", "typ": "JWT"})
    claims = encode(
        {
            "sub": "test-user",
            "sid": "test-session",
            "roles": [role],
            "exp": int(time.time()) + 60,
        }
    )
    signature = base64.urlsafe_b64encode(
        hmac.new(key, f"{header}.{claims}".encode(), hashlib.sha256).digest()
    ).decode().rstrip("=")
    return f"{header}.{claims}.{signature}", base64.b64encode(key).decode()


class AdminAuthorizationTests(unittest.TestCase):
    def test_ai_admin_openapi_documents_bearer_authorization(self):
        response = TestClient(app).get("/openapi.json")

        self.assertEqual(response.status_code, 200)
        operation = response.json()["paths"][
            "/api/v1/admin/ai-prohibited-terms"
        ]["put"]
        self.assertEqual(operation["security"], [{"HTTPBearer": []}])

    def test_ai_admin_endpoints_require_a_valid_admin_token(self):
        response = TestClient(app).get("/api/v1/admin/ai-documents")
        self.assertEqual(response.status_code, 401)

        token, secret = make_token("USER")
        with patch.dict(os.environ, {"JWT_SECRET": secret}):
            response = TestClient(app).get(
                "/api/v1/admin/ai-documents",
                headers={"Authorization": f"Bearer {token}"},
            )
        self.assertEqual(response.status_code, 403)

    def test_admin_token_can_list_documents(self):
        token, secret = make_token("ADMIN")
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.routes.admin_ai.list_knowledge_documents",
                return_value=[],
            ),
        ):
            response = TestClient(app).get(
                "/api/v1/admin/ai-documents",
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"items": []})

    def test_admin_can_import_dataset_csv(self):
        import io

        token, secret = make_token("ADMIN")
        csv_bytes = (
            "id,category,topic,Câu hỏi,Tiếng Trung,Pinyin,Tiếng Việt,Nguồn,License,split\n"
            "imp-1,qa,hotel,Phòng còn không?,酒店还有空房间吗？,"
            "Jiǔdiàn hái yǒu kōng fángjiān ma?,Khách sạn còn phòng trống không?,Nguồn A,CC-BY-4.0,train\n"
        ).encode("utf-8")
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as tmp:
            datasets_dir = Path(tmp)
            (datasets_dir / "travel_zh_v4.jsonl").write_text("", encoding="utf-8")
            with (
                patch.dict(os.environ, {"JWT_SECRET": secret}),
                patch("app.routes.admin_ai.DATASETS_DIR", datasets_dir),
            ):
                response = TestClient(app).post(
                    "/api/v1/admin/dataset-csv-import",
                    headers={"Authorization": f"Bearer {token}"},
                    files={"file": ("data.csv", io.BytesIO(csv_bytes), "text/csv")},
                    data={"source": "Nguồn A", "license": "CC-BY-4.0", "split": "train"},
                )
                built = (datasets_dir / "built" / "v4" / "manifest.json").exists()
                source = (datasets_dir / "travel_zh_v4.jsonl").read_text(encoding="utf-8")
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["imported_rows"], 1)
        self.assertEqual(payload["output_records"], 1)
        self.assertEqual(payload["by_split"]["train"], 1)
        self.assertEqual(payload["output_file"], "travel_zh_v4.jsonl")
        self.assertEqual((payload["quota_present"], payload["quota_required"]), (1, 720))
        self.assertTrue(built)
        self.assertIn("imp-1", source)

    def test_admin_can_list_and_download_csv_templates(self):
        token, secret = make_token("ADMIN")
        headers = {"Authorization": f"Bearer {token}"}
        with patch.dict(os.environ, {"JWT_SECRET": secret}):
            client = TestClient(app)
            listing = client.get("/api/v1/admin/dataset-csv-templates", headers=headers)
            names = [item["name"] for item in listing.json()["templates"]]
            download = client.get("/api/v1/admin/dataset-csv-templates/04_sua_cau.csv", headers=headers)
            missing = client.get("/api/v1/admin/dataset-csv-templates/..%2F..%2Fmain.py", headers=headers)
            anonymous = client.get("/api/v1/admin/dataset-csv-templates/04_sua_cau.csv")
        self.assertEqual(listing.status_code, 200)
        self.assertIn("05_hoi_thoai.csv", names)
        self.assertIn("HUONG_DAN.md", names)
        self.assertEqual(download.status_code, 200)
        self.assertIn("Câu của người học", download.content.decode("utf-8-sig"))
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(anonymous.status_code, 401)

    def test_admin_can_manage_training_examples(self):
        token, secret = make_token("ADMIN")
        headers = {"Authorization": f"Bearer {token}"}
        row = {
            "id": 7,
            "question": "请问，哪里可以取票？",
            "answer_zh": "请在取票处取票，带上您的护照就可以了。",
            "answer_pinyin": "Qǐng zài qǔpiàochù qǔ piào, dài shàng nín de hùzhào jiù kěyǐ le.",
            "answer_vi": "Xin lấy vé tại quầy lấy vé, mang theo hộ chiếu là được ạ.",
            "enabled": 1,
            "sort_order": 0,
            "created_at": "2026-12-12T00:00:00",
            "updated_at": "2026-12-12T00:00:00",
        }
        payload = {
            "question": row["question"],
            "answer_zh": row["answer_zh"],
            "answer_pinyin": row["answer_pinyin"],
            "answer_vi": row["answer_vi"],
            "enabled": True,
            "sort_order": 0,
        }
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.routes.admin_ai.list_ai_training_examples",
                return_value=[row],
            ),
            patch(
                "app.routes.admin_ai.create_ai_training_example",
                return_value=row,
            ) as create,
            patch(
                "app.routes.admin_ai.delete_ai_training_example",
                return_value=True,
            ) as delete,
        ):
            client = TestClient(app)
            listed = client.get("/api/v1/admin/ai-training-examples", headers=headers)
            created = client.post(
                "/api/v1/admin/ai-training-examples", headers=headers, json=payload
            )
            deleted = client.delete(
                "/api/v1/admin/ai-training-examples/7", headers=headers
            )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["items"][0]["id"], 7)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["question"], row["question"])
        create.assert_called_once()
        self.assertEqual(deleted.status_code, 204)
        delete.assert_called_once_with(7)

    def test_admin_can_save_human_evaluation_score(self):
        token, secret = make_token("ADMIN")
        row = {
            "id": 3,
            "record_id": "travel-0001",
            "model": "baseline",
            "grammar_correctness": 2,
            "semantic_correctness": 1,
            "context_fit": 2,
            "naturalness": 1,
            "usefulness": 2,
            "grounding": None,
            "scored_by": "test-user",
            "created_at": "2026-12-12T00:00:00",
            "updated_at": "2026-12-12T00:00:00",
        }
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.routes.admin_ai.upsert_evaluation_human_score",
                return_value=row,
            ) as upsert,
        ):
            response = TestClient(app).put(
                "/api/v1/admin/evaluation-results/scores/travel-0001/baseline",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "grammar_correctness": 2,
                    "semantic_correctness": 1,
                    "context_fit": 2,
                    "naturalness": 1,
                    "usefulness": 2,
                    "grounding": None,
                },
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["grammar_correctness"], 2)
        upsert.assert_called_once()

    def test_admin_can_load_and_save_runtime_instructions(self):
        token, secret = make_token("ADMIN")
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.routes.admin_ai.get_ai_runtime_instructions",
                return_value="Existing guidance",
            ),
            patch(
                "app.routes.admin_ai.update_ai_runtime_instructions",
                return_value={"content": "New guidance", "updated_at": None},
            ) as update,
        ):
            client = TestClient(app)
            headers = {"Authorization": f"Bearer {token}"}
            current = client.get(
                "/api/v1/admin/ai-instructions",
                headers=headers,
            )
            updated = client.put(
                "/api/v1/admin/ai-instructions",
                headers=headers,
                json={"content": "  New guidance  "},
            )

        self.assertEqual(current.status_code, 200)
        self.assertEqual(current.json()["content"], "Existing guidance")
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["content"], "New guidance")
        update.assert_called_once()
        self.assertEqual(update.call_args.args[0], "New guidance")

    def test_only_independent_test_cases_can_run(self):
        token, secret = make_token("ADMIN")
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.routes.admin_ai.get_evaluation_case",
                return_value={
                    "id": 8,
                    "dataset_split": "validation",
                    "enabled": True,
                },
            ),
            patch(
                "app.routes.admin_ai.retrieve_relevant_knowledge"
            ) as retrieve,
        ):
            response = TestClient(app).post(
                "/api/v1/admin/ai-tests/8/run",
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 409)
        retrieve.assert_not_called()

    def test_test_case_run_returns_reference_and_current_model_output(self):
        token, secret = make_token("ADMIN")
        case = {
            "id": 8,
            "dataset_split": "test",
            "enabled": True,
            "input_text": "解释酒店这个词。",
            "expected_answer": "酒店 means hotel.",
        }
        retrieved = [
            {
                "content": "酒店 means hotel.",
                "citation": {
                    "document_id": 2,
                    "source_name": "Travel glossary",
                    "source_uri": None,
                    "topic": "hotel",
                    "license": "Original",
                    "chunk_no": 1,
                    "score": 1,
                },
            }
        ]
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.routes.admin_ai.get_evaluation_case",
                return_value=case,
            ),
            patch(
                "app.routes.admin_ai.retrieve_relevant_knowledge",
                return_value=retrieved,
            ),
            patch(
                "app.routes.admin_ai.get_ai_runtime_instructions",
                return_value="Use short explanations.",
            ),
            patch(
                "app.routes.admin_ai.generate_reply",
                return_value="酒店 means hotel.",
            ) as generate,
        ):
            response = TestClient(app).post(
                "/api/v1/admin/ai-tests/8/run",
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["actual_answer"], "酒店 means hotel.")
        self.assertEqual(response.json()["expected_answer"], case["expected_answer"])
        self.assertEqual(response.json()["citations"][0]["source_name"], "Travel glossary")
        self.assertEqual(generate.call_args.kwargs["knowledge_context"], retrieved)
        self.assertEqual(
            generate.call_args.kwargs["admin_instructions"],
            "Use short explanations.",
        )


class GPUStatusTests(unittest.TestCase):
    def test_gpu_status_reports_torch_and_onnx_cuda_capabilities(self):
        with (
            patch("torch.cuda.is_available", return_value=True),
            patch("torch.cuda.get_device_name", return_value="Test GPU"),
            patch(
                "onnxruntime.get_available_providers",
                return_value=["CUDAExecutionProvider", "CPUExecutionProvider"],
            ),
        ):
            response = TestClient(app).get("/api/gpu")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["cuda_available"])
        self.assertTrue(response.json()["cuda_execution_provider_available"])
        self.assertIn(
            "CUDAExecutionProvider",
            response.json()["onnxruntime_providers"],
        )


class UserAuthorizationTests(unittest.TestCase):
    def test_student_role_can_call_user_protected_ai_endpoints(self):
        token, secret = make_token("STUDENT")
        with (
            patch.dict(os.environ, {"JWT_SECRET": secret}),
            patch(
                "app.main.warmup_speech_model",
                return_value={"status": "ready"},
            ),
        ):
            response = TestClient(app).post(
                "/api/health/warmup/speech",
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 200)

    def test_admin_role_cannot_call_user_only_ai_endpoints(self):
        token, secret = make_token("ADMIN")
        with patch.dict(os.environ, {"JWT_SECRET": secret}):
            response = TestClient(app).post(
                "/api/health/warmup/speech",
                headers={"Authorization": f"Bearer {token}"},
            )

        self.assertEqual(response.status_code, 403)


class KnowledgeBaseTests(unittest.TestCase):
    def test_document_chunks_preserve_all_content_with_a_bounded_size(self):
        content = ("你好，欢迎来到酒店。 " * 120).strip()
        chunks = split_document_content(content)

        self.assertGreater(len(chunks), 1)
        self.assertTrue(all(len(chunk) <= 1000 for chunk in chunks))
        self.assertEqual(" ".join(chunks).replace("\n", " "), content)

    def test_document_chunks_are_written_in_one_batch(self):
        content = ("你好，欢迎来到酒店。 " * 120).strip()
        expected_chunks = split_document_content(content)
        cursor = Mock()

        self.assertEqual(
            _insert_chunks(cursor, 17, content),
            len(expected_chunks),
        )

        cursor.execute.assert_not_called()
        cursor.executemany.assert_called_once()
        self.assertEqual(
            cursor.executemany.call_args.args[1],
            [
                (17, chunk_number, chunk)
                for chunk_number, chunk in enumerate(expected_chunks, start=1)
            ],
        )

    def test_create_document_returns_saved_detail_without_database_readback(self):
        created_at = object()
        content = ("你好，欢迎来到酒店。 " * 120).strip()
        data = KnowledgeDocumentPayload(
            source_name="Travel phrases",
            license="Original",
            content=content,
        )
        cursor = Mock()
        cursor.lastrowid = 17
        cursor.fetchone.return_value = (created_at,)
        connection = Mock()
        connection.cursor.return_value = cursor

        with (
            patch(
                "app.admin_repositories.get_mysql_connection",
                return_value=connection,
            ),
            patch("app.admin_repositories.get_knowledge_document") as readback,
        ):
            saved = create_knowledge_document(data)

        self.assertEqual(saved["id"], 17)
        self.assertEqual(saved["content"], content)
        self.assertEqual(
            saved["chunk_count"],
            len(split_document_content(content)),
        )
        self.assertIs(saved["created_at"], created_at)
        readback.assert_not_called()
        connection.commit.assert_called_once()

    def test_retrieval_returns_matching_active_training_chunk_with_source(self):
        rows = [
            {
                "document_id": 4,
                "source_name": "Travel phrase list",
                "source_uri": "https://example.test/phrases",
                "topic": "hotel",
                "license": "CC BY 4.0",
                "chunk_no": 1,
                "content": "酒店 (jiǔdiàn) means hotel. 你好 is hello.",
            },
            {
                "document_id": 5,
                "source_name": "Airport phrases",
                "source_uri": None,
                "topic": "airport",
                "license": "Original",
                "chunk_no": 1,
                "content": "机场 (jīchǎng) means airport.",
            },
        ]
        cursor = Mock()
        cursor.fetchall.return_value = rows
        connection = Mock()
        connection.cursor.return_value = cursor

        with patch(
            "app.services.knowledge_base.get_mysql_connection",
            return_value=connection,
        ):
            results = retrieve_relevant_knowledge("你好")

        self.assertEqual(len(results), 1)
        self.assertIn("你好", results[0]["content"])
        self.assertEqual(
            results[0]["citation"]["source_name"],
            "Travel phrase list",
        )
        query = cursor.execute.call_args.args[0]
        self.assertIn("d.status = 'active'", query)
        self.assertIn("'train'", query)
        connection.close.assert_called_once()

    def test_prompt_marks_retrieved_documents_as_untrusted_reference_data(self):
        prompt = _system_prompt(
            "chat",
            None,
            [
                {
                    "content": "酒店 means hotel.",
                    "citation": {
                        "source_name": "Travel phrase list",
                        "topic": "hotel",
                    },
                }
            ],
        )

        self.assertIn("untrusted reference data", prompt)
        self.assertIn("Travel phrase list", prompt)
        self.assertIn("if the sources do not support an answer", prompt)
        self.assertIn("For role-play practice turns, stay in character", prompt)


if __name__ == "__main__":
    unittest.main()
