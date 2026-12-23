# Danh mục nguồn dữ liệu (`data/NGUON_DU_LIEU.md`)

File này ghi lại **mọi nguồn dữ liệu** đã dùng, đang cân nhắc hoặc đã loại cho bộ dữ liệu tiếng Trung du lịch của HanMate.
Mỗi khi lấy dữ liệu từ một nguồn mới, thêm nguồn đó vào đây trước, rồi ghi đúng tên nguồn và giấy phép vào CSV.

- Tìm nhanh: tìm theo mã nguồn (`SRC-01`…), tên nguồn, chủ đề (`Khách sạn`) hoặc nhóm (`Hội thoại`).
- Cập nhật lần cuối: 23/12/2026.

## 1. Bảng tổng hợp

Trạng thái: **Đang dùng** (đã có trong `travel_zh_v4.jsonl` hoặc CSV chờ nạp) · **Dự kiến** (nên lấy, chưa làm) · **Tham khảo** (chỉ để học cách làm, không chép câu) · **Không dùng**.

| Mã | Nguồn | Trạng thái | Ngôn ngữ | Giấy phép | Chủ đề phù hợp | Nhóm phù hợp |
|---|---|---|---|---|---|---|
| SRC-01 | HanMate tự soạn (team-authored) | Đang dùng | Trung–Việt | project-original-for-thesis | Cả 6 | Cả 7 nhóm |
| SRC-02 | HanMate, AI soạn nháp (AI-drafted, cần soát) | Đang dùng | Trung–Việt | project-original-for-thesis | Cả 6 + Chung | Cả 7 nhóm |
| SRC-03 | Tatoeba | Đang dùng | Trung–Việt / Trung–Anh | CC BY 2.0 FR | Cả 6 | Sinh câu, Hỏi đáp; bộ held-out |
| SRC-04 | CrossWOZ | Dự kiến | Trung | Apache 2.0 (cần xác nhận LICENSE repo gốc) | Khách sạn, Nhà hàng, Phương tiện, Hỏi đường | Hội thoại, Hỏi đáp, Sinh câu |
| SRC-05 | RiSAWOZ | Dự kiến | Trung | CC BY 4.0 (cần xác nhận repo gốc) | Khách sạn, Nhà hàng, Phương tiện, Sân bay | Hội thoại, Hỏi đáp, Sinh câu |
| SRC-06 | Wikivoyage – Chinese phrasebook | Dự kiến | Trung–Anh (có pinyin) | CC BY-SA 3.0/4.0 | Cả 6 | Hỏi đáp, Sinh câu, Từ vựng |
| SRC-07 | complete-hsk-vocabulary | Dự kiến | Trung–Anh (có pinyin) | MIT | Cả 6 | Từ vựng (gắn cấp HSK) |
| SRC-08 | CC-CEDICT | Dự kiến | Trung–Anh (có pinyin) | CC BY-SA 4.0 | Cả 6 | Từ vựng, soát pinyin |
| SRC-09 | MuCGEC | Tham khảo | Trung | Chưa xác minh | — | Sửa câu (kiểu lỗi) |
| SRC-10 | FCGEC | Tham khảo | Trung | Chưa xác minh (phụ thuộc nguồn gốc) | — | Sửa câu (kiểu lỗi) |
| SRC-11 | Giáo trình có bản quyền, app học tiếng (Boya, Hán ngữ, HelloChinese, Duolingo…) | Không dùng | — | Có bản quyền | — | — |

Hiện trạng `travel_zh_v4.jsonl` (trước khi nạp 7 file CSV trong `csv/import/`): 66 mẫu SRC-01, 57 mẫu SRC-03.
7 file CSV trong `csv/import/` (685 mẫu) đều là SRC-02.

## 2. Chi tiết từng nguồn

### SRC-01 · HanMate tự soạn (team-authored)
- **Ghi vào CSV:** Nguồn = `HanMate project original (team-authored)` · Giấy phép = `project-original-for-thesis` · Link nguồn để trống.
- **Nội dung:** 66 mẫu đầu tiên của `travel_zh_v1.jsonl`; các mẫu kiểm tra phạm vi ban đầu.
- **Lưu ý:** Do người soạn và đã soát, nên có độ tin cậy cao nhất.

### SRC-02 · HanMate, AI soạn nháp
- **Ghi vào CSV:** Nguồn = `HanMate project original (AI-drafted, cần soát)` · Giấy phép = `project-original-for-thesis` · Link nguồn để trống.
- **Nội dung:** `csv/import/san_bay_v4.csv`, `khach_san_v4.csv`, `nha_hang_v4.csv`, `mua_sam_v4.csv`, `hoi_duong_v4.csv`, `phuong_tien_v4.csv`, `chung_ngoai_pham_vi_v4.csv`. Đã chạy thử nạp: 0 lỗi, đủ 720/720 ô và 88/88 mẫu phạm vi, không trùng với held-out.
- **Lưu ý:** **Bắt buộc người soát**, nhất là phần giải thích Ngữ pháp và Sửa câu. Pinyin để trống để hệ thống tự sinh và gắn cờ "cần soát". Sau khi soát có thể đổi tên nguồn thành team-authored.

### SRC-03 · Tatoeba
- **Link:** https://tatoeba.org · bản tải: https://tatoeba.org/en/downloads
- **Ghi vào CSV:** Nguồn = `Tatoeba (tatoeba.org)` · Giấy phép = `CC BY 2.0 FR (Tatoeba)` · Link nguồn = `https://tatoeba.org/en/sentences/show/<id>`.
- **Cách lấy:** `app/dataset/tatoeba_import.py`. File gốc đặt ở `data/external/raw/` (không commit): `cmn_sentences.tsv.bz2`, `vie_sentences.tsv.bz2`, `eng_sentences.tsv.bz2`, `links.tar.bz2`. Lọc theo từ khóa chủ đề, câu dài 4–30 ký tự, đi vòng cmn→eng→vie.
- **Hạn chế:** Rất ít câu có bản dịch tiếng Việt; nhiều câu không phải văn cảnh du lịch.
- **Có thể mở rộng:** nhận cả câu **chỉ có bản tiếng Anh**, cho AI dịch sang tiếng Việt rồi soát. Cách này cho số câu dùng được tăng nhiều lần.
- **Lưu ý:** Bộ held-out `evaluation/heldout_vi_zh_v1.jsonl` (150 câu) lấy câu tiếng Việt từ Tatoeba. **Không được** đưa các câu đó (hoặc câu gần giống) vào dữ liệu train.

### SRC-04 · CrossWOZ
- **Link:** https://github.com/thu-coai/CrossWOZ · https://huggingface.co/datasets/ConvLab/crosswoz · bài báo: https://arxiv.org/abs/2002.11893
- **Giấy phép:** Apache 2.0, theo thẻ dữ liệu GEM và ConvLab trên Hugging Face. **Cần mở file LICENSE ở repo thu-coai để xác nhận** trước khi dùng.
- **Nội dung:** Khoảng 6.000 hội thoại và 102.000 lượt nói tiếng Trung (Đại học Thanh Hoa, TACL 2020), gồm 5 lĩnh vực: khách sạn, nhà hàng, điểm tham quan, tàu điện ngầm, taxi.
- **Gán chủ đề:** hotel→Khách sạn · restaurant→Nhà hàng · metro, taxi→Phương tiện · attraction→Hỏi đường (một phần).
- **Hạn chế:** Không có Sân bay và Mua sắm; nhiều câu dài và có tên địa điểm ở Bắc Kinh. Cần lọc câu ngắn hợp HSK 1–3, rồi để AI dịch sang tiếng Việt và người soát.
- **Ghi vào CSV (dự kiến):** Nguồn = `CrossWOZ (thu-coai)` · Giấy phép = `Apache-2.0` · Link nguồn = link repo.

### SRC-05 · RiSAWOZ
- **Link:** https://github.com/terryqj0107/RiSAWOZ · https://huggingface.co/datasets/GEM/RiSAWOZ · bài báo: https://aclanthology.org/2020.emnlp-main.67/
- **Giấy phép:** CC BY 4.0, theo thẻ dữ liệu GEM. **Cần xác nhận ở repo gốc.**
- **Nội dung:** Hơn 11.000 hội thoại và hơn 150.000 lượt nói tiếng Trung, 12 lĩnh vực (EMNLP 2020).
- **Hạn chế:** Giống CrossWOZ. Phải ghi công tác giả (attribution) theo CC BY.
- **Ghi vào CSV (dự kiến):** Nguồn = `RiSAWOZ` · Giấy phép = `CC BY 4.0` · Link nguồn = link repo.

### SRC-06 · Wikivoyage – Chinese phrasebook
- **Link:** https://en.wikivoyage.org/wiki/Chinese (bản tiếng Đức: https://de.wikivoyage.org/wiki/Sprachf%C3%BChrer_Mandarin)
- **Giấy phép:** CC BY-SA (bản sao ghi 3.0; Wikivoyage hiện dùng 4.0). Xem chân trang của bài để biết phiên bản đúng.
- **Nội dung:** Mẫu câu du lịch theo tình huống: chào hỏi, khách sạn, ăn uống, mua sắm, hỏi đường, đi lại; có pinyin và nghĩa tiếng Anh.
- **Lưu ý:** Vì là **ShareAlike**, phần dữ liệu làm ra từ nguồn này phải giữ giấy phép CC BY-SA và ghi nguồn. Cần dịch sang tiếng Việt.

### SRC-07 · complete-hsk-vocabulary
- **Link:** https://github.com/drkameleon/complete-hsk-vocabulary
- **Giấy phép:** MIT. Phần nghĩa lấy từ CC-CEDICT (xem SRC-08).
- **Nội dung:** Toàn bộ từ HSK 2.0 và 3.0 dạng JSON, có pinyin, nghĩa tiếng Anh và cấp độ.
- **Cách dùng:** Chọn từ du lịch theo cấp HSK cho nhóm Từ vựng; gắn cấp HSK cho mẫu để lọc theo trình độ người học.
- **Nguồn liên quan:** https://github.com/ivankra/hsk30 (danh sách HSK 3.0 có từ loại; code MIT, dữ liệu lấy từ các repo MIT; cần xem lại LICENSE).

### SRC-08 · CC-CEDICT
- **Link:** https://www.mdbg.net/chinese/dictionary?page=cc-cedict
- **Giấy phép:** CC BY-SA 4.0.
- **Cách dùng:** Tra nghĩa và pinyin để soát cột Pinyin của từ, Nghĩa của từ (nghĩa tiếng Anh cần dịch sang tiếng Việt). Nếu chép nghĩa thì áp dụng ShareAlike.

### SRC-09 · MuCGEC
- **Link:** https://github.com/HillZhang1999/MuCGEC · bài báo: https://arxiv.org/abs/2204.10994
- **Nội dung:** 7.063 câu có lỗi ngữ pháp của người học tiếng Trung, kèm bản sửa.
- **Cách dùng:** Chỉ **tham khảo các kiểu lỗi** hay gặp (lượng từ, trật tự từ, 了, 把…) để soạn câu Sửa câu về du lịch. Không chép câu, vì giấy phép chưa xác minh và câu là văn viết dài, không về du lịch.

### SRC-10 · FCGEC
- **Link:** https://github.com/xlxwalex/FCGEC · bài báo: https://arxiv.org/abs/2210.12364
- **Nội dung:** 41.340 câu lấy từ đề thi tiếng Trung ở trường phổ thông (người bản ngữ).
- **Cách dùng:** Như SRC-09, chỉ tham khảo. Giấy phép phụ thuộc nguồn gốc từng câu.

### SRC-11 · Không dùng
- Giáo trình có bản quyền (Boya, Giáo trình Hán ngữ, Hán ngữ 301 câu…), nội dung app thương mại (HelloChinese, Duolingo, SuperChinese…), trang luyện thi trả phí.
- **Lý do:** Không được phép sao chép hoặc phân phối lại; không ghi được giấy phép hợp lệ cho đồ án.

## 3. Quy trình khi thêm nguồn mới

1. **Kiểm tra giấy phép:** đọc file LICENSE hoặc điều khoản ở trang gốc (không chỉ tin bản sao). Ghi rõ có yêu cầu ghi công (BY), chia sẻ cùng giấy phép (SA) hay cấm thương mại (NC) không.
2. **Thêm vào file này:** thêm một dòng vào bảng mục 1 với mã mới (`SRC-12`…) và một mục chi tiết ở mục 2 theo mẫu bên dưới.
3. **Tải dữ liệu gốc** vào `data/external/raw/<tên-nguồn>/`. Thư mục này không commit; ghi link tải vào đây để tải lại được.
4. **Chuyển sang CSV** đúng định dạng `csv/templates/v4/` và lưu vào `csv/import/`. Điền đủ các cột Nguồn, Link nguồn và Giấy phép.
5. **Chạy thử nạp** để bảo đảm không lỗi và không trùng hoặc gần trùng với `evaluation/heldout_vi_zh_v1.jsonl`, sau đó mới nạp qua trang admin.
6. **Cập nhật** dòng "Hiện trạng" ở mục 1.

### Mẫu mục chi tiết

```markdown
### SRC-xx · Tên nguồn
- **Link:**
- **Giấy phép:**             (đã xác nhận ở: …)
- **Nội dung:**
- **Gán chủ đề / nhóm:**
- **Hạn chế:**
- **Ghi vào CSV:** Nguồn = `…` · Giấy phép = `…` · Link nguồn = `…`
- **Trạng thái / ngày:**
```
