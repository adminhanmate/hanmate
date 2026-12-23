"""Đánh giá baseline / Mô hình B / Mô hình A trên tập test bằng rubric v1.

Ví dụ (từ thư mục ai/project):
    .\\.venv\\Scripts\\python.exe scripts\\evaluate_models.py --model baseline
    .\\.venv\\Scripts\\python.exe scripts\\evaluate_models.py --model model-b
    .\\.venv\\Scripts\\python.exe scripts\\evaluate_models.py --model model-a
    .\\.venv\\Scripts\\python.exe scripts\\evaluate_models.py --compare

Mỗi lượt chạy ghi <model>.jsonl (từng câu + điểm tự động) và <model>_summary.json
vào data/evaluation/. Lệnh --compare đọc cả ba kết quả và xuất SUMMARY.md
gồm bảng so sánh tự động + bảng chấm tay còn trống cho người chấm.
Mô hình A là LM ký tự nên không trả lời chat được: với A, script tính
perplexity trên tập test và sinh tiếp nối từ 2 ký tự đầu của đáp án kỳ vọng.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.pipeline import load_jsonl  # noqa: E402
from app.services.admin.evaluation import score_answer, summarize_scored  # noqa: E402

DEFAULT_DATA_DIR = PROJECT_ROOT / "data" / "datasets" / "built" / "v2"
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "data" / "evaluation"
MODEL_A_CHECKPOINT = PROJECT_ROOT / "models" / "model_a" / "v2" / "checkpoint.pt"
MODEL_B_ADAPTER = PROJECT_ROOT / "models" / "model_b" / "v1" / "adapter"


def _generate_like_system(model, tokenizer, device, user_text: str, seed: int) -> str:
    """Sinh như generate_reply (kèm sinh lại khi sai định dạng) nhưng bỏ qua
    các lối tắt soạn sẵn/kho tri thức để so sánh thuần mô hình."""
    import torch

    from app.services.llm.conversation_model import (
        _RESPONSE_FORMAT_RETRY,
        _fallback_reply,
        _generate_text,
        _has_required_response_format,
        _model_messages,
    )

    conversation = {"mode": "chat", "scenario": None, "messages": [], "user_preferences": {}}
    messages = _model_messages(conversation, user_text, False, [], "")
    generations = []
    for attempt in range(2):
        torch.manual_seed(seed + attempt)
        reply = _generate_text(model, tokenizer, device, messages, 128)
        generations.append(reply)
        if _has_required_response_format(reply):
            return reply
        messages = [
            *messages,
            {"role": "assistant", "content": reply},
            {"role": "user", "content": _RESPONSE_FORMAT_RETRY},
        ]
    return _fallback_reply(conversation, False)


def run_chat_model(model_name: str, records: list[dict], output_dir: Path) -> dict:
    import torch

    from app.services.llm.conversation_model import _load_model

    os.environ.pop("AI_SERVE_MODEL_B", None)
    model, tokenizer, device = _load_model()
    if model_name == "model-b":
        from peft import PeftModel

        model = PeftModel.from_pretrained(model, str(MODEL_B_ADAPTER))
        model.to(device)
        model.eval()

    started = time.perf_counter()
    scored = []
    for index, record in enumerate(records):
        answer = _generate_like_system(model, tokenizer, device, record["user_text"], seed=42 + index)
        scored.append(score_answer(record, answer))
        print(f"[{model_name}] {index + 1}/{len(records)} {record['id']}")

    summary = {
        "model": model_name,
        "base_model": "Qwen/Qwen2.5-0.5B-Instruct",
        "adapter": str(MODEL_B_ADAPTER) if model_name == "model-b" else None,
        "test_records": len(records),
        "seconds": round(time.perf_counter() - started, 1),
        **summarize_scored(scored),
    }
    _write_results(output_dir, model_name, scored, summary)
    return summary


def run_model_a(records: list[dict], output_dir: Path) -> dict:
    import torch

    from training.model_a import evaluate_loss, generate_text, load_checkpoint

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model, tokenizer = load_checkpoint(MODEL_A_CHECKPOINT, device)

    test_ids: list[int] = []
    for record in records:
        test_ids.extend(tokenizer.encode(record["assistant_zh"], add_bos=True, add_eos=True))
    test_loss, test_perplexity = evaluate_loss(model, test_ids, device)

    scored = []
    for record in records:
        prompt = record["assistant_zh"][:2]
        continuation = generate_text(model, tokenizer, prompt, max_new_tokens=24, device=device)
        # Chấm proxy trên phần sinh tiếp nối so với đáp án kỳ vọng đầy đủ.
        scored.append(
            {
                **score_answer(record, continuation),
                "continuation_prompt": prompt,
                "answer": continuation,
                "auto_scores": {
                    **score_answer(record, continuation)["auto_scores"],
                    "format_three_lines": None,
                },
            }
        )

    summary = {
        "model": "model-a",
        "checkpoint": str(MODEL_A_CHECKPOINT),
        "test_records": len(records),
        "test_loss": test_loss,
        "test_perplexity": test_perplexity,
        "vocab_size": tokenizer.vocab_size,
        "parameters": model.count_parameters(),
        "note": "Model A is a character LM: evaluated by test perplexity + continuation, not chat format.",
    }
    _write_results(output_dir, "model-a", scored, summary)
    return summary


def _write_results(output_dir: Path, name: str, scored: list[dict], summary: dict) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    with (output_dir / f"{name}.jsonl").open("w", encoding="utf-8") as handle:
        for item in scored:
            handle.write(json.dumps(item, ensure_ascii=False) + "\n")
    (output_dir / f"{name}_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def compare(output_dir: Path) -> dict:
    summaries = {}
    for name in ("baseline", "model-b", "model-a"):
        path = output_dir / f"{name}_summary.json"
        if path.exists():
            summaries[name] = json.loads(path.read_text(encoding="utf-8"))

    lines = ["# So sánh baseline / Mô hình B / Mô hình A theo rubric v1", ""]
    lines += [
        "Điểm tự động gồm: định dạng 3 dòng, độ bám nghĩa (proxy theo độ chồng lấp ký tự với đáp án kỳ vọng),",
        "xử lý thiếu căn cứ/ngoài phạm vi. Các tiêu chí còn lại để trống cho người chấm.",
        "",
        "| Model | Format rate | Semantic proxy (0-2) | Char F1 | Scope (0-2) | Ghi chú |",
        "|---|---:|---:|---:|---:|---|",
    ]
    for name in ("baseline", "model-b"):
        s = summaries.get(name)
        if s:
            lines.append(
                f"| {name} | {s.get('format_rate')} | {s.get('avg_semantic_proxy')} | {s.get('avg_semantic_char_f1')} | {s.get('avg_scope_handling')} | {s.get('seconds')}s |"
            )
    a = summaries.get("model-a")
    if a:
        lines.append(
            f"| model-a | N/A (LM ký tự) | — | — | — | test perplexity {round(a.get('test_perplexity', 0), 2)}, {a.get('vocab_size')} vocab, {a.get('parameters')} params |"
        )
    lines += [
        "",
        "## Bảng chấm tay theo rubric (điền 0-2 từng tiêu chí)",
        "",
        "Tiêu chí người: grammar_correctness, semantic_correctness, context_fit, naturalness, usefulness, grounding.",
        "Thang 0-2 mỗi tiêu chí; đạt khi tổng >= 10/14 và không tiêu chí nào bằng 0 (xem rubric_v1.json).",
        "",
    ]
    for name in ("baseline", "model-b"):
        path = output_dir / f"{name}.jsonl"
        if not path.exists():
            continue
        lines += [f"### {name}", "", "| id | category | format | semantic(proxy) | scope | grammar | semantic | context | natural | useful | grounding |", "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
        for line in path.read_text(encoding="utf-8").splitlines():
            item = json.loads(line)
            auto = item["auto_scores"]
            lines.append(
                f"| {item['id']} | {item['category']} | {auto['format_three_lines']} | {auto['semantic_correctness_proxy']} | {auto['scope_handling']} | | | | | | |"
            )
        lines.append("")

    report = "\n".join(lines) + "\n"
    (output_dir / "SUMMARY.md").write_text(report, encoding="utf-8")
    return summaries


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=["baseline", "model-b", "model-a"], default="baseline")
    parser.add_argument("--compare", action="store_true", help="Chỉ tổng hợp SUMMARY.md từ các kết quả đã chạy")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR)
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if args.compare:
        summaries = compare(args.output_dir)
        print(json.dumps(summaries, ensure_ascii=False, indent=2))
        print(f"SUMMARY.md -> {args.output_dir / 'SUMMARY.md'}")
        return

    records = load_jsonl(args.data_dir / "test.jsonl")
    if args.model == "model-a":
        summary = run_model_a(records, args.output_dir)
    else:
        summary = run_chat_model(args.model, records, args.output_dir)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
