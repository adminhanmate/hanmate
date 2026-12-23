import tempfile
import unittest
from pathlib import Path

import torch

from training.model_a import (
    CharTokenizer,
    ModelAConfig,
    TinyDecoderLM,
    generate_text,
    load_checkpoint,
    save_checkpoint,
)
from training.train_model_a import train


TINY_OVERRIDES = {
    "d_model": 32,
    "n_head": 2,
    "n_layer": 1,
    "dim_feedforward": 64,
    "block_size": 32,
}


class ModelATests(unittest.TestCase):
    def test_tokenizer_roundtrip_and_unknown(self):
        tokenizer = CharTokenizer.build(["我想订房", "谢谢"])
        text = "我想订房"
        self.assertEqual(tokenizer.decode(tokenizer.encode(text)), text)
        self.assertIn(tokenizer.unk_id, tokenizer.encode("xyz"))

    def test_causal_forward_shape_and_generation(self):
        tokenizer = CharTokenizer.build(["我想订一间酒店房间。"])
        config = ModelAConfig(vocab_size=tokenizer.vocab_size, **TINY_OVERRIDES)
        model = TinyDecoderLM(config)
        input_ids = torch.tensor([tokenizer.encode("我想", add_bos=True)])
        logits = model(input_ids)
        self.assertEqual(logits.shape, (1, input_ids.shape[1], tokenizer.vocab_size))
        output = generate_text(model, tokenizer, "我", max_new_tokens=4, greedy=True)
        self.assertIsInstance(output, str)
        self.assertGreater(model.count_parameters(), 0)

    def test_checkpoint_roundtrip(self):
        tokenizer = CharTokenizer.build(["我想订房。"])
        config = ModelAConfig(vocab_size=tokenizer.vocab_size, **TINY_OVERRIDES)
        model = TinyDecoderLM(config)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "checkpoint.pt"
            save_checkpoint(path, model, tokenizer)
            loaded_model, loaded_tokenizer = load_checkpoint(path, torch.device("cpu"))
        self.assertEqual(loaded_tokenizer.vocab, tokenizer.vocab)
        self.assertEqual(loaded_model.config.vocab_size, config.vocab_size)

    def test_smoke_training_writes_result_and_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "model_a"
            result = train(
                data_dir=Path(__file__).resolve().parents[1] / "data" / "datasets" / "built" / "v1",
                output_dir=output,
                epochs=1,
                max_steps=2,
                device_name="cpu",
                config_overrides=TINY_OVERRIDES,
            )
            self.assertEqual(result["status"], "trained")
            self.assertTrue((output / "checkpoint.pt").exists())
            self.assertTrue((output / "result.json").exists())
            self.assertTrue((output / "training_log.jsonl").exists())
            self.assertGreater(result["parameters"], 0)


if __name__ == "__main__":
    unittest.main()
