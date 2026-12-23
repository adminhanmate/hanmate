import unittest

from app.services.llm.moderation import (
    contains_prohibited_term,
    normalize_moderation_text,
)


class ModerationTests(unittest.TestCase):
    def test_phrase_matching_is_case_insensitive_and_whole_word(self):
        self.assertTrue(contains_prohibited_term("That BAD phrase", ["bad"]))
        self.assertFalse(contains_prohibited_term("badge", ["bad"]))

    def test_chinese_term_matches_inside_unsegmented_text(self):
        self.assertTrue(contains_prohibited_term("这句话包含限制词语。", ["限制词"]))

    def test_normalization_composes_unicode_and_whitespace(self):
        self.assertEqual(normalize_moderation_text("  A\u0301\tB  "), "á b")


if __name__ == "__main__":
    unittest.main()
