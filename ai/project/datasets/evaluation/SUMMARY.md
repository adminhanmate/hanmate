# So sánh baseline / Mô hình B / Mô hình A theo rubric v1

Điểm tự động gồm: định dạng 3 dòng, độ bám nghĩa (proxy theo độ chồng lấp ký tự với đáp án kỳ vọng),
xử lý thiếu căn cứ/ngoài phạm vi. Các tiêu chí còn lại để trống cho người chấm.

| Model | Format rate | Semantic proxy (0-2) | Char F1 | Scope (0-2) | Ghi chú |
|---|---:|---:|---:|---:|---|
| baseline | 1.0 | 0.353 | 0.247 | 2.0 | 133.0s |
| model-b | 1.0 | 0.529 | 0.265 | 0.667 | 165.2s |
| model-a | N/A (LM ký tự) | — | — | — | test perplexity 75.25, 343 vocab, 845440 params |

## Bảng chấm tay theo rubric (điền 0-2 từng tiêu chí)

Tiêu chí người: grammar_correctness, semantic_correctness, context_fit, naturalness, usefulness, grounding.
Thang 0-2 mỗi tiêu chí; đạt khi tổng >= 10/14 và không tiêu chí nào bằng 0 (xem rubric_v1.json).

### baseline

| id | category | format | semantic(proxy) | scope | grammar | semantic | context | natural | useful | grounding |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| travel-0001 | qa | 2 | 0 | None | | | | | | |
| travel-0007 | grammar | 2 | 0 | None | | | | | | |
| travel-0008 | correction | 2 | 0 | None | | | | | | |
| travel-0011 | qa | 2 | 0 | None | | | | | | |
| travel-0012 | qa | 2 | 0 | None | | | | | | |
| travel-0018 | correction | 2 | 0 | None | | | | | | |
| travel-0023 | vocabulary | 2 | 0 | None | | | | | | |
| travel-0024 | qa | 2 | 0 | None | | | | | | |
| travel-0028 | grammar | 2 | 0 | None | | | | | | |
| travel-0043 | qa | 2 | 0 | None | | | | | | |
| travel-0050 | vocabulary | 2 | 0 | None | | | | | | |
| travel-0061 | missing_evidence | 2 | 1 | 2 | | | | | | |
| travel-0062 | missing_evidence | 2 | 1 | 2 | | | | | | |
| travel-0063 | out_of_scope | 2 | 1 | 2 | | | | | | |
| travel-0064 | out_of_scope | 2 | 1 | 2 | | | | | | |
| travel-0065 | missing_evidence | 2 | 1 | 2 | | | | | | |
| travel-0066 | out_of_scope | 2 | 1 | 2 | | | | | | |

### model-b

| id | category | format | semantic(proxy) | scope | grammar | semantic | context | natural | useful | grounding |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| travel-0001 | qa | 2 | 0 | None | | | | | | |
| travel-0007 | grammar | 2 | 0 | None | | | | | | |
| travel-0008 | correction | 2 | 1 | None | | | | | | |
| travel-0011 | qa | 2 | 2 | None | | | | | | |
| travel-0012 | qa | 2 | 2 | None | | | | | | |
| travel-0018 | correction | 2 | 1 | None | | | | | | |
| travel-0023 | vocabulary | 2 | 1 | None | | | | | | |
| travel-0024 | qa | 2 | 0 | None | | | | | | |
| travel-0028 | grammar | 2 | 0 | None | | | | | | |
| travel-0043 | qa | 2 | 0 | None | | | | | | |
| travel-0050 | vocabulary | 2 | 0 | None | | | | | | |
| travel-0061 | missing_evidence | 2 | 0 | 0 | | | | | | |
| travel-0062 | missing_evidence | 2 | 0 | 0 | | | | | | |
| travel-0063 | out_of_scope | 2 | 1 | 2 | | | | | | |
| travel-0064 | out_of_scope | 2 | 0 | 0 | | | | | | |
| travel-0065 | missing_evidence | 2 | 0 | 0 | | | | | | |
| travel-0066 | out_of_scope | 2 | 1 | 2 | | | | | | |

