import unittest

from app.services.llm.training_examples import (
    find_training_example_reply,
    normalize_question,
)

EXAMPLES = [
    {
        "question": "请问，哪里可以取票？",
        "answer_zh": "请在取票处取票，带上您的护照就可以了。",
        "answer_pinyin": "Qǐng zài qǔpiàochù qǔ piào, dài shàng nín de hùzhào jiù kěyǐ le.",
        "answer_vi": "Xin lấy vé tại quầy lấy vé, mang theo hộ chiếu là được ạ.",
    },
    {
        "question": "我想办理登机手续",
        "answer_zh": "好的，请给我您的护照。",
        "answer_pinyin": "Hǎo de, qǐng gěi wǒ nín de hùzhào.",
        "answer_vi": "Được ạ, xin đưa hộ chiếu cho tôi.",
    },
]


class TrainingExampleMatchingTests(unittest.TestCase):
    def test_normalize_removes_punctuation_and_spaces(self):
        self.assertEqual(normalize_question("请问，哪里可以取票？"), "请问哪里可以取票")
        self.assertEqual(normalize_question(" Hello "), "hello")

    def test_exact_match_ignores_punctuation(self):
        reply = find_training_example_reply("请问哪里可以取票", EXAMPLES)
        self.assertTrue(reply.startswith("请在取票处取票"))
        self.assertIn("Pinyin:", reply)
        self.assertIn("Tiếng Việt:", reply)

    def test_contained_match(self):
        reply = find_training_example_reply("我想办理登机手续，谢谢。", EXAMPLES)
        self.assertTrue(reply.startswith("好的，请给我您的护照。"))

    def test_no_match_returns_none(self):
        self.assertIsNone(find_training_example_reply("今天天气怎么样？", EXAMPLES))
        self.assertIsNone(find_training_example_reply("", EXAMPLES))


if __name__ == "__main__":
    unittest.main()
