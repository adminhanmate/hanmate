"""Mô hình B: Qwen2.5-0.5B-Instruct + LoRA trên dataset đồ án (tuần 7).

Baseline hội thoại hiện tại của HanMate dùng đúng base model này (inference
zero-shot). Bản fine-tune bằng LoRA học định dạng trả lời 3 dòng
(Hán / Pinyin / Tiếng Việt) từ tập train của dataset v2, giữ nguyên tập
validation/test để đánh giá sau này.

Chạy trên GTX 1050 Ti 4GB: base đóng băng fp16 + gradient checkpointing +
LoRA r=8. Full fine-tune 0.5B không vừa 4GB (trạng thái Adam quá lớn).

Ví dụ:
    .\\.venv\\Scripts\\python.exe -m training.model_b --epochs 3 --eval-test
    .\\.venv\\Scripts\\python.exe -m training.model_b --max-records 16 --epochs 1 --output models/model_b/smoke
"""

from __future__ import annotations

import argparse
import json
import random
import re
import time
from pathlib import Path

import torch
from torch.utils.data import DataLoader, Dataset

from app.dataset.pipeline import load_jsonl

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BASE_MODEL = "Qwen/Qwen2.5-0.5B-Instruct"


def build_messages(record: dict) -> list[dict[str, str]]:
    answer = (
        f"{record['assistant_zh']}\n"
        f"Pinyin: {record['assistant_pinyin']}\n"
        f"Tiếng Việt: {record['assistant_vi']}"
    )
    return [
        {"role": "user", "content": record["user_text"]},
        {"role": "assistant", "content": answer},
    ]


def has_three_line_format(text: str) -> bool:
    lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
    if len(lines) < 3:
        return False
    has_han = any("一" <= char <= "鿿" for char in lines[0])
    has_pinyin = any(line.lower().startswith("pinyin:") for line in lines)
    has_viet = any(line.lower().startswith("tiếng việt:") for line in lines)
    return has_han and has_pinyin and has_viet


class InstructionDataset(Dataset):
    def __init__(self, records: list[dict], tokenizer, max_len: int = 256) -> None:
        self.examples: list[dict[str, list[int]]] = []
        for record in records:
            messages = build_messages(record)
            prompt_text = tokenizer.apply_chat_template(
                messages[:-1], tokenize=False, add_generation_prompt=True
            )
            full_text = tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=False
            )
            prompt_ids = tokenizer(prompt_text, add_special_tokens=False)["input_ids"]
            full_ids = tokenizer(full_text, add_special_tokens=False)["input_ids"][:max_len]
            labels = [-100] * min(len(prompt_ids), len(full_ids)) + full_ids[len(prompt_ids):]
            self.examples.append({"input_ids": full_ids, "labels": labels})

    def __len__(self) -> int:
        return len(self.examples)

    def __getitem__(self, index: int) -> dict[str, list[int]]:
        return self.examples[index]


def collate(batch: list[dict], pad_id: int) -> dict[str, torch.Tensor]:
    max_len = max(len(item["input_ids"]) for item in batch)
    input_ids, labels, attention = [], [], []
    for item in batch:
        ids = item["input_ids"]
        item_labels = item["labels"]
        pad_len = max_len - len(ids)
        input_ids.append([*ids, *([pad_id] * pad_len)])
        labels.append([*item_labels, *([-100] * pad_len)])
        attention.append([1] * len(ids) + [0] * pad_len)
    return {
        "input_ids": torch.tensor(input_ids, dtype=torch.long),
        "labels": torch.tensor(labels, dtype=torch.long),
        "attention_mask": torch.tensor(attention, dtype=torch.long),
    }


@torch.no_grad()
def generate_for_prompt(model, tokenizer, user_text: str, device, max_new_tokens: int = 96) -> str:
    messages = [{"role": "user", "content": user_text}]
    prompt = tokenizer.apply_chat_template(
        messages, tokenize=False, add_generation_prompt=True
    )
    inputs = tokenizer(prompt, return_tensors="pt", add_special_tokens=False).to(device)
    output = model.generate(
        **inputs,
        max_new_tokens=max_new_tokens,
        do_sample=False,
        pad_token_id=tokenizer.pad_token_id,
        eos_token_id=tokenizer.eos_token_id,
    )
    completion = output[0][inputs["input_ids"].shape[1] :]
    return tokenizer.decode(completion, skip_special_tokens=True).strip()


def train(args: argparse.Namespace) -> dict:
    # Windows không có triton cho hub kernels của transformers mới — tắt để
    # dùng fused attention mặc định của PyTorch SDPA.
    import os

    os.environ.setdefault("USE_HUB_KERNELS", "NO")
    from peft import LoraConfig, get_peft_model
    from transformers import AutoModelForCausalLM, AutoTokenizer

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    train_records = [
        r for r in load_jsonl(args.data_dir / "train.jsonl")
        if r.get("usage", "trainable") == "trainable"
    ]
    if args.max_records:
        train_records = train_records[: args.max_records]
    if not train_records:
        raise ValueError("No trainable records in train split")

    tokenizer = AutoTokenizer.from_pretrained(args.base_model)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    model = AutoModelForCausalLM.from_pretrained(
        args.base_model, torch_dtype=torch.float16
    ).to(device)
    model.config.use_cache = False
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})

    lora_config = LoraConfig(
        r=args.lora_r,
        lora_alpha=args.lora_r * 2,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    )
    model = get_peft_model(model, lora_config)
    model.print_trainable_parameters()

    dataset = InstructionDataset(train_records, tokenizer, max_len=args.max_len)
    loader = DataLoader(
        dataset,
        batch_size=args.batch_size,
        shuffle=True,
        collate_fn=lambda batch: collate(batch, tokenizer.pad_token_id),
    )
    optimizer = torch.optim.AdamW(
        [p for p in model.parameters() if p.requires_grad], lr=args.learning_rate
    )

    started_at = time.perf_counter()
    model.train()
    step = 0
    total_loss = 0.0
    loss_batches = 0
    for epoch in range(1, args.epochs + 1):
        optimizer.zero_grad()
        for batch_index, batch in enumerate(loader, start=1):
            batch = {k: v.to(device) for k, v in batch.items()}
            outputs = model(**batch)
            (outputs.loss / args.grad_accum).backward()
            total_loss += float(outputs.loss.item())
            loss_batches += 1
            if batch_index % args.grad_accum == 0 or batch_index == len(loader):
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
                optimizer.zero_grad()
                step += 1
        print(f"epoch {epoch}: avg_loss={total_loss / max(loss_batches, 1):.4f}")

    model.config.use_cache = True
    samples: dict[str, str] = {}
    for prompt in ["Tôi muốn đặt một phòng khách sạn.", "Xin chào, sân bay ở đâu?"]:
        samples[prompt] = generate_for_prompt(model, tokenizer, prompt, device)

    test_format_rate = None
    if args.eval_test:
        test_records = load_jsonl(args.data_dir / "test.jsonl")
        model.eval()
        passed = 0
        for record in test_records:
            answer = generate_for_prompt(model, tokenizer, record["user_text"], device)
            if has_three_line_format(answer):
                passed += 1
        test_format_rate = passed / max(len(test_records), 1)

    result = {
        "model": "B_pretrained_lora",
        "base_model": args.base_model,
        "status": "trained",
        "seed": args.seed,
        "device": str(device),
        "train_records": len(train_records),
        "epochs": args.epochs,
        "optimizer_steps": step,
        "avg_train_loss": total_loss / max(loss_batches, 1),
        "training_seconds": round(time.perf_counter() - started_at, 3),
        "peak_gpu_memory_mb": (
            round(torch.cuda.max_memory_allocated() / 1024**2, 1)
            if torch.cuda.is_available()
            else None
        ),
        "lora": {"r": args.lora_r, "alpha": args.lora_r * 2},
        "learning_rate": args.learning_rate,
        "test_format_rate": test_format_rate,
        "sample_generations": samples,
        "license_note": "Kiểm tra model card của base model trước khi phân phối adapter.",
    }

    args.output.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(args.output / "adapter")
    tokenizer.save_pretrained(args.output / "adapter")
    (args.output / "result.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-model", default=DEFAULT_BASE_MODEL)
    parser.add_argument("--data-dir", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "built" / "v2")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "models" / "model_b" / "v1")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--learning-rate", type=float, default=1e-4)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--grad-accum", type=int, default=4)
    parser.add_argument("--max-len", type=int, default=256)
    parser.add_argument("--lora-r", type=int, default=8)
    parser.add_argument("--max-records", type=int, default=None)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--eval-test", action="store_true")
    args = parser.parse_args()

    import sys

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    result = train(args)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
