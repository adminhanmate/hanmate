import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

from app.services.llm import conversation_model
from app.services.llm.conversation_model import (
    AIInputTooLongError,
    AIModelError,
    LocalPracticeModel,
    model_status,
    reply_confidence,
)
from app.services.llm.llm_backend import LlamaCppBackend, LLMBackendError
from app.services.llm.roleplay import vi_to_zh_messages


class FakeLlamaServer:
    """llama-server giả: trả lần lượt các câu trong `replies`, ghi lại request đã nhận."""

    def __init__(self, replies, *, healthy=True, tokens_per_message=10):
        self.replies = list(replies)
        self.requests = []
        self.healthy = healthy
        self.tokens_per_message = tokens_per_message
        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def _send(self, status, body, content_type="application/json"):
                data = body if isinstance(body, bytes) else json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_GET(self):
                if self.path == "/health":
                    if server.healthy:
                        self._send(200, {"status": "ok"})
                    else:
                        self._send(503, {"error": {"message": "Loading model"}})

            def do_POST(self):
                payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.path == "/apply-template":
                    self._send(200, {"prompt": "\n".join(m["content"] for m in payload["messages"])})
                    return
                if self.path == "/tokenize":
                    lines = payload["content"].count("\n") + 1
                    self._send(200, {"tokens": list(range(lines * server.tokens_per_message))})
                    return
                server.requests.append(payload)
                text = server.replies.pop(0)
                logprobs = [{"token": ch, "logprob": -0.1} for ch in text]
                if not payload.get("stream"):
                    self._send(200, {"choices": [{"message": {"role": "assistant", "content": text},
                                                  "logprobs": {"content": logprobs}}]})
                    return
                chunks = [
                    {"choices": [{"delta": {"content": ch}, "logprobs": {"content": [lp]}}]}
                    for ch, lp in zip(text, logprobs)
                ]
                body = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
                self._send(200, body.encode(), "text/event-stream")

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class LlamaCppBackendTests(unittest.TestCase):
    def setUp(self):
        self.server = None

    def tearDown(self):
        if self.server:
            self.server.close()

    def test_generate_returns_text_and_confidence(self):
        self.server = FakeLlamaServer(["我想退房。"])
        text, confidence = LlamaCppBackend(self.server.url).generate(
            [{"role": "user", "content": "Tôi muốn trả phòng."}], 32, max_input_tokens=1000,
            deterministic=True,
        )
        self.assertEqual(text, "我想退房。")
        self.assertAlmostEqual(confidence, 0.9048, places=3)
        self.assertEqual(self.server.requests[0]["temperature"], 0.0)
        self.assertTrue(self.server.requests[0]["logprobs"])

    def test_stream_calls_on_delta(self):
        self.server = FakeLlamaServer(["你好"])
        deltas = []
        text, confidence = LlamaCppBackend(self.server.url).generate(
            [{"role": "user", "content": "xin chào"}], 16, max_input_tokens=1000, on_delta=deltas.append,
        )
        self.assertEqual(deltas, ["你", "好"])
        self.assertEqual(text, "你好")
        self.assertIsNotNone(confidence)
        self.assertEqual(self.server.requests[0]["temperature"], 0.4)

    def test_old_history_is_dropped_when_prompt_is_too_long(self):
        self.server = FakeLlamaServer(["好的。"], tokens_per_message=10)
        messages = [{"role": "system", "content": "s"}] + [
            {"role": "user", "content": f"m{i}"} for i in range(5)
        ]
        LlamaCppBackend(self.server.url).generate(messages, 16, max_input_tokens=30)
        sent = self.server.requests[0]["messages"]
        self.assertEqual([m["content"] for m in sent], ["s", "m3", "m4"])

    def test_unreachable_server_raises_backend_error(self):
        backend = LlamaCppBackend("http://127.0.0.1:9", timeout=1)
        self.assertFalse(backend.health())
        with self.assertRaises(LLMBackendError):
            backend.generate([{"role": "user", "content": "a"}], 4, max_input_tokens=100)


class ConversationModelLlamaCppTests(unittest.TestCase):
    def setUp(self):
        self.server = None
        self.env = patch.dict(os.environ, {"AI_TEXT_BACKEND": "llamacpp"})
        self.env.start()
        self.state = patch.multiple(
            conversation_model, _model=None, _tokenizer=None, _device=None,
            _llamacpp_ready=False, _served_model_b_adapter=None,
        )
        self.state.start()

    def tearDown(self):
        self.state.stop()
        self.env.stop()
        if self.server:
            self.server.close()

    def use_server(self, replies, **kwargs):
        self.server = FakeLlamaServer(replies, **kwargs)
        return patch.object(conversation_model, "LLAMACPP_URL", self.server.url)

    def test_load_model_uses_llamacpp_backend(self):
        with self.use_server([]):
            model, tokenizer, device = conversation_model._load_model()
        self.assertIsInstance(model, LlamaCppBackend)
        self.assertIsNone(tokenizer)
        self.assertEqual(device, "llamacpp")
        status = model_status()
        self.assertEqual(status["text_backend"], "llamacpp")
        self.assertTrue(status["text_model_loaded"])

    def test_server_not_ready_raises_model_error(self):
        with self.use_server([], healthy=False), self.assertRaises(AIModelError):
            conversation_model._load_model()

    def test_generate_text_keeps_confidence(self):
        with self.use_server(["我想退房。"]):
            model, tokenizer, device = conversation_model._load_model()
            reply = conversation_model._generate_text(
                model, tokenizer, device, [{"role": "user", "content": "x"}], 16,
            )
        self.assertEqual(reply, "我想退房。")
        self.assertIsNotNone(reply_confidence(reply))

    def test_too_long_prompt_maps_to_input_error(self):
        with self.use_server([], tokens_per_message=5000):
            model, tokenizer, device = conversation_model._load_model()
            with self.assertRaises(AIInputTooLongError):
                conversation_model._generate_text(
                    model, tokenizer, device,
                    [{"role": "system", "content": "s"}, {"role": "user", "content": "u"}], 16,
                )

    def test_practice_suggest_uses_translation_prompt_and_retries_latin(self):
        with self.use_server(["他 will pick you up.", "他会开车送你去机场。"]):
            raw = LocalPracticeModel().suggest("Anh ta sẽ chở bạn ra sân bay.")
        self.assertEqual(raw, "他会开车送你去机场。")
        first, second = self.server.requests
        self.assertEqual(first["messages"], vi_to_zh_messages("Anh ta sẽ chở bạn ra sân bay."))
        self.assertEqual(first["temperature"], 0.0)
        self.assertEqual(second["temperature"], 0.4)

    def test_practice_correct_is_deterministic(self):
        with self.use_server(["我要两张票。"]):
            raw = LocalPracticeModel().correct("我要两个张票。")
        self.assertEqual(raw, "我要两张票。")
        self.assertEqual(self.server.requests[0]["temperature"], 0.0)


if __name__ == "__main__":
    unittest.main()
