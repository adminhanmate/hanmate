"""Huấn luyện Mô hình A (Transformer decoder-only từ đầu) trên dataset v1.

Ví dụ (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe -m training.train_model_a --epochs 30
    .\\.venv\\Scripts\\python.exe -m training.train_model_a --epochs 2 --max-steps 5 --output models/model_a/smoke

Đầu ra: checkpoint.pt, config.json, tokenizer.json (trong checkpoint),
training_log.jsonl (mỗi epoch một dòng), result.json (loss/perplexity cuối,
số tham số, thiết bị, thời gian) để frontend admin hiển thị trạng thái.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

import torch
from torch import nn

from app.dataset.pipeline import load_jsonl
from training.model_a import (
    CharTokenizer,
    ModelAConfig,
    TinyDecoderLM,
    evaluate_loss,
    generate_text,
    save_checkpoint,
    sequence_blocks,
    write_json,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def _stream_ids(records: list[dict], tokenizer: CharTokenizer) -> list[int]:
    ids: list[int] = []
    for record in records:
        ids.extend(tokenizer.encode(record["assistant_zh"], add_bos=True, add_eos=True))
    return ids


def train(
    *,
    data_dir: Path,
    output_dir: Path,
    epochs: int = 30,
    learning_rate: float = 3e-3,
    seed: int = 42,
    max_steps: int | None = None,
    device_name: str | None = None,
    config_overrides: dict | None = None,
) -> dict:
    random.seed(seed)
    torch.manual_seed(seed)

    train_records = [
        r for r in load_jsonl(data_dir / "train.jsonl") if r.get("usage", "trainable") == "trainable"
    ]
    val_records = [
        r for r in load_jsonl(data_dir / "validation.jsonl")
        if r.get("usage", "trainable") == "trainable"
    ] or train_records[:1]
    if not train_records:
        raise ValueError("No trainable records in train split")

    # Tokenizer CHỈ học từ tập train để không rò rỉ từ vựng của tập kiểm thử.
    tokenizer = CharTokenizer.build(r["assistant_zh"] for r in train_records)
    device = torch.device(
        device_name or ("cuda" if torch.cuda.is_available() else "cpu")
    )

    config = ModelAConfig(vocab_size=tokenizer.vocab_size)
    if config_overrides:
        config = ModelAConfig(**{**config.to_dict(), **config_overrides, "vocab_size": tokenizer.vocab_size})
    model = TinyDecoderLM(config).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=learning_rate)

    train_ids = _stream_ids(train_records, tokenizer)
    blocks = sequence_blocks(train_ids, config.block_size)
    if not blocks:
        raise ValueError("Training data is shorter than one block; add more records or reduce block_size")
    val_ids = _stream_ids(val_records, tokenizer)

    output_dir.mkdir(parents=True, exist_ok=True)
    log_path = output_dir / "training_log.jsonl"
    log_path.write_text("", encoding="utf-8")
    started_at = time.perf_counter()
    step = 0
    history: list[dict] = []

    for epoch in range(1, epochs + 1):
        model.train()
        random.shuffle(blocks)
        epoch_loss = 0.0
        batches = 0
        for start in range(0, len(blocks), 32):
            if max_steps is not None and step >= max_steps:
                break
            batch = blocks[start : start + 32]
            max_len = max(len(block) for block in batch)
            padded = torch.full((len(batch), max_len), 0, dtype=torch.long, device=device)
            for row, block in enumerate(batch):
                padded[row, : len(block)] = torch.tensor(block, dtype=torch.long, device=device)
            logits = model(padded[:, :-1])
            targets = padded[:, 1:]
            loss = nn.functional.cross_entropy(
                logits.reshape(-1, logits.size(-1)), targets.reshape(-1), ignore_index=0
            )
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            epoch_loss += float(loss.item())
            batches += 1
            step += 1
        val_loss, val_perplexity = evaluate_loss(model, val_ids, device)
        entry = {
            "epoch": epoch,
            "step": step,
            "train_loss": epoch_loss / max(batches, 1),
            "val_loss": val_loss,
            "val_perplexity": val_perplexity,
            "elapsed_sec": round(time.perf_counter() - started_at, 3),
        }
        history.append(entry)
        with log_path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry, ensure_ascii=False) + "\n")
        if max_steps is not None and step >= max_steps:
            break

    train_loss, train_perplexity = evaluate_loss(model, train_ids, device)
    manifest_path = data_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
    sample = generate_text(model, tokenizer, "我想", max_new_tokens=16, device=device)
    result = {
        "model": "A_transformer_decoder_only_from_scratch",
        "status": "trained",
        "seed": seed,
        "device": str(device),
        "epochs_completed": history[-1]["epoch"] if history else 0,
        "steps": step,
        "train_records": len(train_records),
        "validation_records": len(val_records),
        "vocab_size": tokenizer.vocab_size,
        "parameters": model.count_parameters(),
        "final_train_loss": train_loss,
        "final_train_perplexity": train_perplexity,
        "final_val_loss": history[-1]["val_loss"] if history else None,
        "final_val_perplexity": history[-1]["val_perplexity"] if history else None,
        "training_seconds": round(time.perf_counter() - started_at, 3),
        "dataset_version": manifest.get("dataset_version"),
        "dataset_content_sha256": manifest.get("content_sha256"),
        "config": config.to_dict(),
        "sample_generation_from_prompt": sample,
        "perplexity_note": "Chỉ so sánh perplexity trên cùng tokenizer của Mô hình A.",
    }

    save_checkpoint(
        output_dir / "checkpoint.pt",
        model,
        tokenizer,
        extra={"result": result},
    )
    write_json(output_dir / "config.json", {"config": config.to_dict(), "tokenizer_vocab_size": tokenizer.vocab_size})
    write_json(output_dir / "result.json", result)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "built" / "v1")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "models" / "model_a" / "v1")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--max-steps", type=int, default=None, help="Giới hạn số step cho smoke test")
    parser.add_argument("--learning-rate", type=float, default=3e-3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", type=str, default=None)
    parser.add_argument("--d-model", type=int, default=128)
    parser.add_argument("--n-layer", type=int, default=4)
    parser.add_argument("--n-head", type=int, default=4)
    parser.add_argument("--block-size", type=int, default=64)
    args = parser.parse_args()

    result = train(
        data_dir=args.data_dir,
        output_dir=args.output,
        epochs=args.epochs,
        learning_rate=args.learning_rate,
        seed=args.seed,
        max_steps=args.max_steps,
        device_name=args.device,
        config_overrides={
            "d_model": args.d_model,
            "n_layer": args.n_layer,
            "n_head": args.n_head,
            "block_size": args.block_size,
            "dim_feedforward": args.d_model * 4,
        },
    )
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
