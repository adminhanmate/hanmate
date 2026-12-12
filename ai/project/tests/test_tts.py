import base64
import hashlib
import hmac
import json
import os
import tempfile
import time
from datetime import datetime
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient
from onnxruntime.capi.onnxruntime_pybind11_state import InvalidProtobuf

from app.main import app
from app.services.tts import TTSModelError, _load_kokoro, available_voice_ids, synthesize_wav


def make_admin_token():
    key = b"t" * 32

    def encode(value):
        return base64.urlsafe_b64encode(
            json.dumps(value, separators=(",", ":")).encode()
        ).decode().rstrip("=")

    header = encode({"alg": "HS256", "typ": "JWT"})
    claims = encode(
        {
            "sid": "tts-admin-test",
            "roles": ["ADMIN"],
            "exp": int(time.time()) + 60,
        }
    )
    signature = base64.urlsafe_b64encode(
        hmac.new(key, f"{header}.{claims}".encode(), hashlib.sha256).digest()
    ).decode().rstrip("=")
    return f"{header}.{claims}.{signature}", base64.b64encode(key).decode()


class MandarinSynthesisRoutingTests(unittest.TestCase):
    def test_mandarin_voice_uses_pytorch_kokoro(self):
        with patch(
            "app.services.tts._synthesize_pytorch_kokoro", return_value=b"wav-bytes"
        ) as synth:
            result = synthesize_wav("a" * 32, "你好。", "zm_yunjian", "zh")
        self.assertEqual(result, b"wav-bytes")
        synth.assert_called_once_with("你好。", "zm_yunjian")

    def test_mandarin_voice_falls_back_to_onnx_on_pytorch_failure(self):
        with patch(
            "app.services.tts._synthesize_pytorch_kokoro",
            side_effect=TTSModelError("pytorch unavailable"),
        ):
            with self.assertRaises(TTSModelError):
                synthesize_wav("a" * 32, "你好。", "zm_yunjian", "zh")


class TTSRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        token, secret = make_admin_token()
        self.headers = {"Authorization": f"Bearer {token}"}
        self.jwt_secret = secret

    def test_public_voice_list_returns_only_active_catalog(self):
        voices = [
            {
                "id": 5,
                "model_id": 2,
                "model_name": "Kokoro Mandarin",
                "voice_id": "zm_yunjian",
                "display_name": "Vương Lâm",
                "gender": "male",
                "language": "zh",
                "active": 1,
                "created_at": datetime.now().isoformat(),
            }
        ]
        with patch(
            "app.routes.tts.list_tts_voices",
            return_value=voices,
        ) as list_voices:
            response = self.client.get("/api/v1/tts/voices")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"items": voices})
        list_voices.assert_called_once_with(active_only=True)

    def test_synthesis_returns_wav_for_active_voice(self):
        voice = {
            "id": 5,
            "storage_key": "a" * 32,
            "voice_id": "zm_yunjian",
            "language": "zh",
            "active": 1,
            "model_active": 1,
        }
        wav_data = b"RIFF-test-wav"
        with (
            patch("app.routes.tts.get_tts_voice", return_value=voice),
            patch(
                "app.routes.tts.synthesize_wav",
                return_value=wav_data,
            ) as synthesize,
        ):
            response = self.client.post(
                "/api/v1/tts/synthesize",
                json={"text": "你好", "voice_id": 5},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "audio/wav")
        self.assertEqual(response.content, wav_data)
        synthesize.assert_called_once_with(
            "a" * 32,
            "你好",
            "zm_yunjian",
            "zh",
        )

    def test_synthesis_rejects_unavailable_voice_and_long_input(self):
        with patch("app.routes.tts.get_tts_voice", return_value=None):
            response = self.client.post(
                "/api/v1/tts/synthesize",
                json={"text": "你好", "voice_id": 404},
            )
        self.assertEqual(response.status_code, 404)

        response = self.client.post(
            "/api/v1/tts/synthesize",
            json={"text": "x" * 2001, "voice_id": 5},
        )
        self.assertEqual(response.status_code, 422)

    def test_admin_preview_uses_the_matching_ai_character_name(self):
        model = {
            "id": 2,
            "storage_key": "b" * 32,
            "available_voice_ids": ["zm_yunjian", "zf_xiaobei"],
        }
        with (
            patch.dict(os.environ, {"JWT_SECRET": self.jwt_secret}),
            patch("app.routes.tts.get_tts_model", return_value=model),
            patch(
                "app.routes.tts.synthesize_wav",
                return_value=b"RIFF-test-wav",
            ) as synthesize,
        ):
            for voice_id, name in (
                ("zm_yunjian", "王林"),
                ("zf_xiaobei", "李慕婉"),
            ):
                response = self.client.post(
                    "/api/v1/admin/tts-models/2/preview",
                    headers=self.headers,
                    json={"voice_id": voice_id},
                )

                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["content-type"], "audio/wav")
                self.assertEqual(
                    synthesize.call_args.args,
                    (
                        "b" * 32,
                        f"你好，我是{name}。",
                        voice_id,
                        "zh",
                    ),
                )

    def test_admin_can_upload_and_validate_model_files(self):
        model = {
            "id": 9,
            "name": "Kokoro Mandarin",
            "source_uri": "https://example.test/model",
            "license": "Apache-2.0",
            "available_voice_ids": ["zf_xiaobei", "zm_yunjian"],
            "active": 1,
            "created_at": datetime.now().isoformat(),
        }
        with (
            tempfile.TemporaryDirectory() as model_root,
            patch.dict(os.environ, {"JWT_SECRET": self.jwt_secret}),
            patch("app.services.tts.MODEL_ROOT", Path(model_root)),
            patch(
                "app.routes.tts.available_voice_ids",
                return_value=["zf_xiaobei", "zm_yunjian", "af_heart"],
            ),
            patch("app.routes.tts.create_tts_model", return_value=model) as save_model,
        ):
            response = self.client.post(
                "/api/v1/admin/tts-models",
                headers=self.headers,
                data={
                    "name": "Kokoro Mandarin",
                    "license": "Apache-2.0",
                    "source_uri": "https://example.test/model",
                },
                files={
                    "model_file": (
                        "kokoro.onnx",
                        b"onnx-model",
                        "application/octet-stream",
                    ),
                    "voices_file": (
                        "voices.bin",
                        b"voice-pack",
                        "application/octet-stream",
                    ),
                },
            )

            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.json()["id"], 9)
            model_data = save_model.call_args.args[0]
            self.assertEqual(
                model_data["available_voice_ids"],
                ["zf_xiaobei", "zm_yunjian"],
            )
            model_directory = Path(model_root) / model_data["storage_key"]
            self.assertEqual(
                (model_directory / "model.onnx").read_bytes(),
                b"onnx-model",
            )
            self.assertEqual(
                (model_directory / "voices.bin").read_bytes(),
                b"voice-pack",
            )

    def test_admin_voice_registration_enforces_speaker_gender(self):
        model = {
            "id": 2,
            "available_voice_ids": ["zf_xiaobei", "zm_yunjian"],
        }
        with (
            patch.dict(os.environ, {"JWT_SECRET": self.jwt_secret}),
            patch("app.routes.tts.get_tts_model", return_value=model),
            patch(
                "app.routes.tts.create_tts_voice",
                return_value={
                    "id": 10,
                    "model_id": 2,
                    "model_name": "Kokoro Mandarin",
                    "voice_id": "zf_xiaobei",
                    "display_name": "Xiaobei",
                    "gender": "female",
                    "language": "zh",
                    "active": 0,
                    "created_at": datetime.now().isoformat(),
                },
            ) as create_voice,
        ):
            wrong_gender = self.client.post(
                "/api/v1/admin/tts-models/2/voices",
                headers=self.headers,
                json={
                    "model_id": 2,
                    "voice_id": "zf_xiaobei",
                    "display_name": "Xiaobei",
                    "gender": "male",
                    "language": "zh",
                    "active": False,
                },
            )
            self.assertEqual(wrong_gender.status_code, 422)
            create_voice.assert_not_called()

            valid_voice = self.client.post(
                "/api/v1/admin/tts-models/2/voices",
                headers=self.headers,
                json={
                    "model_id": 2,
                    "voice_id": "zf_xiaobei",
                    "display_name": "Xiaobei",
                    "gender": "female",
                    "language": "zh",
                    "active": False,
                },
            )

        self.assertEqual(valid_voice.status_code, 201)
        self.assertEqual(valid_voice.json()["gender"], "female")

    def test_tts_model_upload_requires_admin(self):
        response = self.client.post(
            "/api/v1/admin/tts-models",
            data={"name": "Kokoro", "license": "Apache-2.0"},
            files={
                "model_file": ("kokoro.onnx", b"onnx", "application/octet-stream"),
                "voices_file": ("voices.bin", b"voice", "application/octet-stream"),
            },
        )
        self.assertEqual(response.status_code, 401)

    def test_invalid_onnx_model_is_reported_as_tts_model_error(self):
        with (
            patch(
                "onnxruntime.get_available_providers",
                return_value=["CUDAExecutionProvider"],
            ),
            patch(
                "onnxruntime.InferenceSession",
                side_effect=InvalidProtobuf("invalid ONNX protobuf"),
            ),
        ):
            with self.assertRaises(TTSModelError):
                available_voice_ids(Path("invalid.onnx"), Path("voices.bin"))

    def test_tts_requires_cuda_provider_without_cpu_fallback(self):
        with patch(
            "onnxruntime.get_available_providers",
            return_value=["CPUExecutionProvider"],
        ):
            with self.assertRaisesRegex(TTSModelError, "CPU fallback is disabled"):
                _load_kokoro(Path("model.onnx"), Path("voices.bin"))

    def test_tts_loads_onnx_session_with_only_cuda_provider(self):
        session = Mock()
        session.get_providers.return_value = ["CUDAExecutionProvider"]
        model = object()

        with (
            patch(
                "onnxruntime.get_available_providers",
                return_value=["CUDAExecutionProvider", "CPUExecutionProvider"],
            ),
            patch("onnxruntime.InferenceSession", return_value=session) as create_session,
            patch("kokoro_onnx.Kokoro.from_session", return_value=model) as from_session,
        ):
            loaded = _load_kokoro(Path("model.onnx"), Path("voices.bin"))

        self.assertIs(loaded, model)
        create_session.assert_called_once_with(
            "model.onnx",
            providers=["CUDAExecutionProvider"],
        )
        from_session.assert_called_once_with(session, "voices.bin")

    def test_tts_refuses_cpu_provider_when_cuda_fails_to_activate(self):
        session = Mock()
        session.get_providers.return_value = ["CPUExecutionProvider"]

        with (
            patch(
                "onnxruntime.get_available_providers",
                return_value=["CUDAExecutionProvider", "CPUExecutionProvider"],
            ),
            patch("onnxruntime.InferenceSession", return_value=session),
        ):
            with self.assertRaisesRegex(TTSModelError, "CPU fallback is disabled"):
                _load_kokoro(Path("model.onnx"), Path("voices.bin"))


if __name__ == "__main__":
    unittest.main()
