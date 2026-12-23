"""Tạo biểu đồ ma trận pairplot đặc trưng số của bộ dữ liệu (train/val/test).

Biến số cho mỗi mẫu: độ dài câu hỏi, độ dài câu tiếng Trung, số đơn vị
pinyin, số từ tiếng Việt. Màu theo tập dữ liệu; đường chéo là histogram.
Đầu ra mặc định: data/evaluation/dataset_pairplot.png (và bản sao cho
frontend public/charts/ để admin hiển thị).
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.dataset.pipeline import load_jsonl  # noqa: E402


def record_features(record: dict, split: str) -> dict:
    return {
        "user_len": len(record.get("user_text") or ""),
        "zh_len": len(record.get("assistant_zh") or ""),
        "pinyin_units": len((record.get("assistant_pinyin") or "").split()),
        "vi_words": len((record.get("assistant_vi") or "").split()),
        "split": split,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=PROJECT_ROOT / "data" / "datasets" / "built" / "v2")
    parser.add_argument(
        "--output",
        type=Path,
        default=PROJECT_ROOT / "data" / "evaluation" / "dataset_pairplot.png",
    )
    args = parser.parse_args()

    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import pandas as pd
    import seaborn as sns

    rows = []
    for split in ("train", "validation", "test"):
        for record in load_jsonl(args.data_dir / f"{split}.jsonl"):
            rows.append(record_features(record, split))

    grid = sns.pairplot(
        data=pd.DataFrame(rows),
        hue="split",
        vars=["user_len", "zh_len", "pinyin_units", "vi_words"],
        diag_kind="hist",
        plot_kws={"s": 18, "alpha": 0.7},
        diag_kws={"alpha": 0.6},
        height=1.7,
    )
    grid.figure.suptitle("Dataset numeric features by split", y=1.02)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    grid.savefig(args.output, bbox_inches="tight", dpi=150)
    plt.close(grid.figure)

    frontend_copy = (
        PROJECT_ROOT.parent.parent / "frontend" / "public" / "charts" / "dataset-pairplot.png"
    )
    if frontend_copy.parent.parent.exists():
        frontend_copy.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(args.output, frontend_copy)

    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(f"pairplot -> {args.output} ({len(rows)} records)")


if __name__ == "__main__":
    main()
