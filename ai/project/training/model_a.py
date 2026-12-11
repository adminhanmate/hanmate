"""Mô hình A: Transformer decoder-only nhỏ huấn luyện từ đầu (đồ án).

Kiến trúc GPT-style tối giản bằng PyTorch:
- Tokenizer mức ký tự xây dựng **chỉ từ tập train** để tránh rò rỉ từ vựng của
  tập validation/test vào quá trình huấn luyện.
- Causal language modeling: dự đoán token tiếp theo, mặt nạ nhân quả (causal
  mask) ngăn mô hình nhìn trước tương lai.
- Perplexity chỉ có ý nghĩa khi so sánh trên cùng tokenizer; tài liệu đồ án
  không so perplexity tuyệt đối với Mô hình B (Qwen) dùng tokenizer khác.
"""

from __future__ import annotations

import json
import math
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable

import torch
from torch import nn

SPECIAL_TOKENS = ["<pad>", "<unk>", "<bos>", "<eos>"]


@dataclass
class ModelAConfig:
    vocab_size: int = 0
    block_size: int = 64
    d_model: int = 128
    n_head: int = 4
    n_layer: int = 4
    dim_feedforward: int = 512
    dropout: float = 0.1

    def to_dict(self) -> dict:
        return asdict(self)


class CharTokenizer:
    """Tokenizer mức ký tự với các token đặc biệt cố định ở đầu từ vựng."""

    def __init__(self, vocab: list[str] | None = None) -> None:
        self.vocab: list[str] = vocab or list(SPECIAL_TOKENS)
        self.token_to_id = {token: index for index, token in enumerate(self.vocab)}
        self.pad_id = self.token_to_id["<pad>"]
        self.unk_id = self.token_to_id["<unk>"]
        self.bos_id = self.token_to_id["<bos>"]
        self.eos_id = self.token_to_id["<eos>"]

    @classmethod
    def build(cls, texts: Iterable[str]) -> "CharTokenizer":
        chars: set[str] = set()
        for text in texts:
            chars.update(text)
        return cls([*SPECIAL_TOKENS, *sorted(chars)])

    @property
    def vocab_size(self) -> int:
        return len(self.vocab)

    def encode(self, text: str, *, add_bos: bool = False, add_eos: bool = False) -> list[int]:
        ids = [self.token_to_id.get(char, self.unk_id) for char in text]
        if add_bos:
            ids = [self.bos_id, *ids]
        if add_eos:
            ids = [*ids, self.eos_id]
        return ids

    def decode(self, ids: Iterable[int]) -> str:
        chars: list[str] = []
        for token_id in ids:
            token_id = int(token_id)
            if token_id == self.eos_id:
                break
            if token_id in (self.pad_id, self.bos_id):
                continue
            if 0 <= token_id < len(self.vocab):
                chars.append(self.vocab[token_id])
        return "".join(chars)

    def to_dict(self) -> dict:
        return {"vocab": self.vocab}

    @classmethod
    def from_dict(cls, data: dict) -> "CharTokenizer":
        return cls(list(data["vocab"]))


class TinyDecoderLM(nn.Module):
    """Decoder-only Transformer nhỏ (GPT-style) cho causal language modeling."""

    def __init__(self, config: ModelAConfig) -> None:
        super().__init__()
        if config.vocab_size <= 0:
            raise ValueError("vocab_size must be set from the tokenizer before building the model")
        if config.d_model % config.n_head != 0:
            raise ValueError("d_model must be divisible by n_head")
        self.config = config
        self.token_embedding = nn.Embedding(config.vocab_size, config.d_model, padding_idx=0)
        self.position_embedding = nn.Embedding(config.block_size, config.d_model)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=config.d_model,
            nhead=config.n_head,
            dim_feedforward=config.dim_feedforward,
            dropout=config.dropout,
            batch_first=True,
            activation="gelu",
        )
        self.blocks = nn.TransformerEncoder(encoder_layer, num_layers=config.n_layer)
        self.final_norm = nn.LayerNorm(config.d_model)
        # Chia sẻ trọng số embedding <-> lm_head để giảm tham số cho mô hình nhỏ.
        self.lm_head = nn.Linear(config.d_model, config.vocab_size, bias=False)
        self.lm_head.weight = self.token_embedding.weight
        self.apply(self._init_weights)

    @staticmethod
    def _init_weights(module: nn.Module) -> None:
        if isinstance(module, nn.Embedding):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)
            with torch.no_grad():
                module.weight[0].zero_()  # <pad> giữ bằng 0 (padding_idx=0)
        elif isinstance(module, nn.Linear):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)
            if module.bias is not None:
                nn.init.zeros_(module.bias)

    def forward(self, input_ids: torch.Tensor) -> torch.Tensor:
        _, length = input_ids.shape
        if length > self.config.block_size:
            raise ValueError(f"sequence length {length} exceeds block_size {self.config.block_size}")
        positions = torch.arange(length, device=input_ids.device).unsqueeze(0)
        hidden = self.token_embedding(input_ids) + self.position_embedding(positions)
        causal_mask = torch.full(
            (length, length), float("-inf"), device=input_ids.device, dtype=hidden.dtype
        ).triu(diagonal=1)
        hidden = self.blocks(hidden, mask=causal_mask)
        return self.lm_head(self.final_norm(hidden))

    def count_parameters(self) -> int:
        return sum(parameter.numel() for parameter in self.parameters())


def sequence_blocks(token_ids: list[int], block_size: int) -> list[list[int]]:
    """Cắt dòng token thành các khối liên tục độ dài ``block_size + 1``."""
    blocks: list[list[int]] = []
    for start in range(0, max(len(token_ids) - block_size, 1), block_size):
        chunk = token_ids[start : start + block_size + 1]
        if len(chunk) > 1:
            blocks.append(chunk)
    return blocks


@torch.no_grad()
def evaluate_loss(
    model: TinyDecoderLM, token_ids: list[int], device: torch.device, batch_size: int = 32
) -> tuple[float, float]:
    """Trả về (loss trung bình, perplexity) trên một dòng token."""
    model.eval()
    blocks = sequence_blocks(token_ids, model.config.block_size)
    if not blocks:
        return float("nan"), float("nan")
    criterion = nn.CrossEntropyLoss(reduction="sum")
    total_loss = 0.0
    total_tokens = 0
    for start in range(0, len(blocks), batch_size):
        batch = blocks[start : start + batch_size]
        max_len = max(len(block) for block in batch)
        padded = torch.full(
            (len(batch), max_len), 0, dtype=torch.long, device=device
        )
        for row, block in enumerate(batch):
            padded[row, : len(block)] = torch.tensor(block, dtype=torch.long, device=device)
        # Bỏ token <pad> khỏi loss bằng cách chỉ tính vị trí thật trong từng khối.
        logits = model(padded[:, :-1])
        targets = padded[:, 1:]
        losses = nn.functional.cross_entropy(
            logits.reshape(-1, logits.size(-1)), targets.reshape(-1), reduction="none"
        ).reshape(targets.shape)
        mask = targets != 0
        total_loss += float((losses * mask).sum().item())
        total_tokens += int(mask.sum().item())
    mean_loss = total_loss / max(total_tokens, 1)
    return mean_loss, math.exp(mean_loss) if mean_loss < 700 else float("inf")


@torch.no_grad()
def generate_text(
    model: TinyDecoderLM,
    tokenizer: CharTokenizer,
    prompt: str,
    *,
    max_new_tokens: int = 32,
    device: torch.device | None = None,
    greedy: bool = True,
) -> str:
    """Sinh tiếp văn bản từ prompt cho trước (greedy mặc định để tái lập)."""
    device = device or next(model.parameters()).device
    model.eval()
    ids = tokenizer.encode(prompt, add_bos=True)[-model.config.block_size :]
    generated = list(ids)
    for _ in range(max_new_tokens):
        window = generated[-model.config.block_size :]
        input_ids = torch.tensor([window], dtype=torch.long, device=device)
        logits = model(input_ids)[0, -1]
        if greedy:
            next_id = int(torch.argmax(logits).item())
        else:
            probs = torch.softmax(logits, dim=-1)
            next_id = int(torch.multinomial(probs, 1).item())
        if next_id == tokenizer.eos_id:
            break
        generated.append(next_id)
    return tokenizer.decode(generated)


def save_checkpoint(
    path: Path,
    model: TinyDecoderLM,
    tokenizer: CharTokenizer,
    *,
    extra: dict | None = None,
) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "config": model.config.to_dict(),
        "tokenizer": tokenizer.to_dict(),
        "model_state": model.state_dict(),
        "extra": extra or {},
    }
    torch.save(payload, path)
    return path


def load_checkpoint(path: Path, device: torch.device) -> tuple[TinyDecoderLM, CharTokenizer]:
    payload = torch.load(path, map_location=device, weights_only=True)
    config = ModelAConfig(**payload["config"])
    tokenizer = CharTokenizer.from_dict(payload["tokenizer"])
    model = TinyDecoderLM(config)
    model.load_state_dict(payload["model_state"])
    model.to(device)
    return model, tokenizer


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
