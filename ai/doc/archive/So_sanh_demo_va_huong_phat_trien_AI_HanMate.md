# So sánh bản demo và hướng phát triển AI HanMate

## 1. Mục đích và kết luận

Tài liệu này đối chiếu bản demo AI hiện tại với hướng phát triển đề xuất và đề cương đồ án. Đây là đánh giá phạm vi và trạng thái theo tài liệu/mã nguồn hiện có, không phải kết quả kiểm thử chất lượng mô hình.

**Kết luận:** Bản demo đã có nền tảng giao diện và luồng kỹ thuật phù hợp với đề tài: hội thoại tiếng Trung du lịch theo tình huống hoặc ngẫu nhiên, chat văn bản, voice-turn và trích dẫn nguồn khi có dữ liệu hỗ trợ. Hướng tiếp theo nên gom các luồng này thành một **gia sư luyện tiếng Trung du lịch**, đồng thời ưu tiên hoàn thành dữ liệu, hai hướng thí nghiệm mô hình và đánh giá. Chưa nên mở rộng thành chatbot tổng quát, tuyên bố AI tự học từ người dùng, hoặc tuyên bố chấm điểm phát âm.

## 2. Bản demo hiện tại

| Thành phần | Hiện có trong demo | Trạng thái / giới hạn |
|---|---|---|
| Chọn cách luyện | Chọn tình huống có sẵn hoặc hội thoại ngẫu nhiên trong chủ đề du lịch. | Phù hợp với phạm vi du lịch. Random là lựa chọn bổ sung, không phải lý do để mở hội thoại ra ngoài miền. |
| Tình huống | Sân bay, khách sạn, nhà hàng, mua sắm, hỏi đường và phương tiện; có mô tả vai trò. | Đã có khung scenario. Cần bổ sung mục tiêu giao tiếp, câu gợi ý và tiêu chí hoàn thành cho từng tình huống. |
| Chat văn bản | Hội thoại nhiều lượt, ví dụ gợi ý, lịch sử và tuỳ chỉnh cách xưng hô. | Luồng sản phẩm đã có; các tác vụ học tập có cấu trúc như giải thích ngữ pháp/sửa câu cần được chuẩn hoá và đánh giá riêng. |
| Luyện từ bằng giọng nói | Voice-turn hiện nhận đoạn âm thanh rồi lấy toàn bộ transcript. | Còn thiếu `target_text`, pinyin/nghĩa và kết quả so transcript với mục tiêu. Dữ liệu huấn luyện ASR phải là âm thanh kèm transcript/nhãn, không phải chỉ text. |
| Voice-turn | Có luồng nhận âm thanh, nhận dạng lời nói, tạo phản hồi và phát giọng tổng hợp; có lựa chọn/thiết lập giọng. | Whisper Base và API voice-turn đang dùng cho demo local. TTS phụ thuộc model/voice pack được admin cung cấp; chưa có benchmark tiếng Trung, CER/WER và độ trễ đầy đủ. ASR không đồng nghĩa với chấm phát âm. |
| Kho tri thức / RAG | Có baseline truy xuất từ kho tài liệu và hiển thị citations khi có nguồn phù hợp. | Đang dùng truy xuất từ khóa; kho dữ liệu thực chưa được nạp/duyệt đầy đủ, chưa có embedding/vector search và đánh giá grounding hoàn chỉnh. |
| Mô hình | Demo local dùng Qwen2.5-0.5B-Instruct để sinh phản hồi. | Chưa fine-tune trên bộ dữ liệu HanMate. Hội thoại mẫu/tình huống viết sẵn không phải bằng chứng mô hình đã được huấn luyện. |
| Quản trị dữ liệu AI | Có luồng quản lý tài liệu tri thức, ca kiểm thử và cấu hình giọng TTS ở phía admin. | Chưa có bộ dữ liệu được kiểm duyệt và đánh giá nhất quán; cần hoàn tất migration/schema liên quan trước khi dùng thực tế. |
| Vận hành | AI service và MySQL AI chạy local, tách khỏi backend website/D1. | Là môi trường demo/phát triển; chưa phải tích hợp AI production. API hội thoại còn thiếu một số cơ chế xác thực/ownership theo kế hoạch. |
| Học từ người dùng | Không có cơ chế đã xác nhận để tự cập nhật mô hình từ nội dung người dùng. | Nếu cần, chỉ nên đưa góp ý vào hàng chờ duyệt thủ công; không đưa thẳng nội dung vào huấn luyện hoặc RAG. |

### Đánh giá ngắn

- **Đã có:** khung trải nghiệm, các tình huống du lịch, hội thoại text/voice theo lượt, lịch sử và baseline truy xuất nguồn.
- **Đang có nhưng chưa được chứng minh về chất lượng:** sinh hội thoại, ASR/TTS, câu trả lời có căn cứ.
- **Còn thiếu cho kết luận nghiên cứu:** dữ liệu có nguồn/quyền sử dụng và được rà soát; tập train/validation/test độc lập; huấn luyện/fine-tune; so sánh mô hình; rubric, benchmark và báo cáo kết quả.

Vì vậy, có thể mô tả đây là **demo chức năng ban đầu**, chưa nên gọi là hệ thống đã đạt độ chính xác hoặc đã học được từ dữ liệu HanMate.

## 3. Hướng phát triển đề xuất

### Sản phẩm: một gia sư, hai cách luyện

#### A. Luyện đóng vai theo tình huống — luồng chính

1. Người học chọn một trong các tình huống du lịch đã duyệt.
2. Giao diện nêu bối cảnh, vai của AI, mục tiêu giao tiếp và một số câu gợi ý.
3. AI hội thoại nhiều lượt, phản hồi theo nội dung người học thay vì chỉ phát lại một kịch bản cố định.
4. Sau mỗi lượt hoặc khi người học yêu cầu, hiển thị transcript, câu gợi ý/sửa và giải thích ngắn; người học có thể tiếp tục hội thoại.
5. Hỗ trợ văn bản trước; thêm giọng nói theo lượt khi ASR/TTS và cách đo đã sẵn sàng.

Kịch bản mẫu vẫn hữu ích để hướng dẫn người mới, nhưng không nên biến sản phẩm thành bài đọc thuộc lòng.

Với mục từ/cụm từ được gán trước, luồng giọng nói nên trả ba thông tin: transcript nhận dạng, nội dung mục tiêu, trạng thái khớp hay không khớp. Chưa nên gọi đây là điểm phát âm đúng/sai: để chấm thanh điệu hay phát âm chi tiết, phải có dữ liệu âm thanh chuẩn/sai được gắn nhãn và phương pháp đánh giá riêng.

#### B. Hỏi gia sư / luyện câu — công cụ hỗ trợ

Cho phép người học hỏi về từ vựng, ngữ pháp, cách diễn đạt; yêu cầu sửa câu hoặc tạo ví dụ/hội thoại. Khi sửa câu nên trình bày rõ:

- câu gốc;
- câu đề xuất;
- giải thích ngắn bằng ngôn ngữ người học chọn;
- lưu ý khi có nhiều cách nói phù hợp.

Các yêu cầu này vẫn phải nằm trong phạm vi học tiếng Trung du lịch. Đây là một chế độ trong cùng trải nghiệm gia sư, không phải chatbot tổng quát tách biệt.

#### C. Hội thoại ngẫu nhiên — chức năng phụ (chưa phát triển)

Có thể giữ nút chọn ngẫu nhiên, nhưng chỉ chọn từ danh sách tình huống du lịch đã biên soạn/duyệt. Người học vẫn cần biết bối cảnh trước khi bắt đầu. Không mở rộng thành “nói chuyện bất kỳ chủ đề nào”.

#### D. Phản hồi người dùng — không tự huấn luyện trực tiếp

Nếu muốn thu nhận câu sửa/góp ý từ người dùng, hãy xem đó là **đề xuất cần kiểm duyệt**, không phải cơ chế AI tự học:

1. lưu riêng đề xuất và nguồn;
2. admin/người có chuyên môn kiểm tra ngôn ngữ, ngữ cảnh và quyền sử dụng;
3. chỉ nội dung được duyệt mới có thể đưa vào phiên bản dữ liệu tiếp theo;
4. ghi version dữ liệu/mô hình và đánh giá lại trước khi phát hành.

Phần này nên hỏi giảng viên trước khi cam kết là chức năng chính của đồ án.

## 4. Đối chiếu với đề cương

| Nội dung trong đề cương | Hướng đề xuất đáp ứng như thế nào | Việc cần làm / lưu ý |
|---|---|---|
| AI hỗ trợ học tiếng Trung trong lĩnh vực du lịch và tích hợp vào website hiện có | Gia sư tập trung vào giao tiếp du lịch, dùng các scenario và công cụ học câu. | Giữ AI là feature bổ sung; không xây lại website hay chuyển thành chatbot mọi lĩnh vực. |
| Chatbot hỏi đáp bằng tiếng Việt/Trung; giải thích từ vựng/ngữ pháp; phân tích/sửa câu; tạo ví dụ/hội thoại | Chế độ “Hỏi gia sư / luyện câu” bao phủ các tác vụ này. | Chuẩn hoá từng tác vụ và dữ liệu/tiêu chí đánh giá; không chỉ dựa vào prompt hoặc demo UI. |
| Hội thoại tự nhiên và đóng vai theo tình huống du lịch | Luồng chính là role-play nhiều lượt; chat tự do chỉ mở trong miền tiếng Trung du lịch. | Random scenario là tùy chọn. “Tự do” không có nghĩa là không giới hạn chủ đề. |
| Hội thoại giọng nói theo lượt ASR → mô hình ngôn ngữ → TTS | Thêm voice vào cùng luồng hội thoại sau khi text flow ổn định. | Đánh giá ASR bằng CER/WER khi có transcript chuẩn; đo độ trễ từng bước. Không gọi đây là chấm điểm phát âm. |
| Dữ liệu tiếng Trung du lịch có nguồn, được làm sạch và chia tập | Xây dataset theo tác vụ/chủ đề, kèm manifest nguồn, license, người duyệt và version. | Tạo train/validation/test độc lập; không dùng test trong huấn luyện, prompt tuning hoặc kho RAG đánh giá. |
| So sánh Transformer decoder-only nhỏ tự huấn luyện với mô hình pretrained fine-tune | Đây là phần nghiên cứu cốt lõi, chạy hai hướng trong mức tài nguyên khả thi. | Dùng cùng bộ test, rubric và điều kiện sinh; lưu tokenizer, cấu hình, log/checkpoint và giới hạn. Không mặc định mô hình demo hiện tại đã được fine-tune. |
| RAG, trả lời có căn cứ, xử lý thiếu dữ liệu và từ chối ngoài phạm vi | Dùng kho tri thức đã duyệt, citations, ngưỡng thiếu căn cứ và chính sách phạm vi. | Benchmark truy xuất và độ bám nguồn; nạp dữ liệu thật, hoàn thiện ingestion/vector search nếu cần. |
| Đánh giá bằng thực nghiệm có tiêu chí | Đánh giá riêng ngữ pháp, ngữ nghĩa, phù hợp tình huống, tự nhiên/hữu ích, grounding, từ chối, latency/tài nguyên và CER/WER nếu có voice. | Công bố tập test, rubric, cách chấm, cấu hình và kết quả đo. Không đưa phần trăm chính xác khi chưa có phép đo. |

### Mức độ bám đề cương hiện nay

- **Bám về định hướng chức năng:** Có. Scenario du lịch, chat và voice-turn nằm trong miền đề tài.
- **Bám về bằng chứng nghiên cứu:** Chưa đủ. Demo kỹ thuật không thay thế dữ liệu, huấn luyện, tập kiểm thử và so sánh thực nghiệm mà đề cương yêu cầu.
- **Hai điểm dễ lệch đề:** (1) tuyên bố chấm phát âm chỉ từ ASR; (2) tuyên bố AI tự học trực tiếp từ người dùng hoặc hỗ trợ chủ đề bất kỳ.
- **Điểm cần xin giảng viên xác nhận:** mức ưu tiên voice, có cần chấm phát âm không, cách xử lý góp ý người dùng, và quy mô khả thi cho hai hướng mô hình trong thời gian/tài nguyên hiện có.

## 5. Thứ tự triển khai khuyến nghị

1. **Chốt phạm vi và tiêu chí với giảng viên:** tác vụ, chủ đề, phản hồi sửa lỗi, voice và giới hạn hội thoại.
2. **Làm dữ liệu và phép đánh giá trước:** nguồn/license, người rà soát, schema, chia tập độc lập và rubric.
3. **Hoàn thành chatbot văn bản trong miền du lịch:** scenario + hỏi đáp/giải thích/sửa câu; trả nguồn hoặc thông báo thiếu căn cứ.
4. **Thực nghiệm hai hướng mô hình:** huấn luyện mô hình nhỏ từ đầu và fine-tune mô hình pretrained; đánh giá công bằng trên cùng test set.
5. **Cải thiện RAG và kiểm soát phạm vi:** nạp dữ liệu đã duyệt, đo chất lượng truy xuất/citations, kiểm thử câu ngoài miền.
6. **Hoàn thiện voice-turn:** xác minh license/weights TTS, kiểm thử tiếng Trung, đo CER/WER và latency, có fallback sang text.
7. **Bàn giao kết quả trung thực:** mã nguồn, manifest dữ liệu, cấu hình/checkpoint, rubric, test report và giới hạn đã biết.

Nếu phải ưu tiên do thời gian/tài nguyên, giữ text + dữ liệu + đánh giá làm trọng tâm trước; không bỏ tập test độc lập và phần so sánh hai hướng mô hình. Voice là phần tích hợp quan trọng nhưng không nên làm thay cho thực nghiệm mô hình.

## 6. Gợi ý bố cục giao diện

- **Màn hình vào AI:** chọn “Luyện tình huống” hoặc “Hỏi gia sư”.
- **Chọn tình huống:** danh sách chủ đề đã duyệt và nút chọn ngẫu nhiên trong danh sách đó.
- **Màn hình luyện:** hiển thị bối cảnh/vai/mục tiêu, hội thoại, câu gợi ý và phản hồi sửa câu; voice là lựa chọn nhập/xuất bổ sung.
- **Lịch sử:** mở lại buổi học, xem nội dung và nguồn được trích dẫn.
- **Không cần tạo mục “AI tự học”:** nếu được giảng viên chấp thuận, đặt riêng trong khu vực quản trị dưới dạng hàng chờ kiểm duyệt.

## 7. Tài liệu tham chiếu

- [Đề cương đồ án](./DTC235200239_Hoàng_Văn_Hải.docx)
- [Tài liệu trao đổi với giảng viên và nguồn dữ liệu](./Tai_lieu_trao_doi_giang_vien_va_nguon_du_lieu.md)
- [Kế hoạch triển khai AI HanMate](./Ke_hoach_trien_khai_AI_HanMate.md)
- [Màn hình AIExperience](../../frontend/src/features/ai/components/AIExperience.jsx)
- [Cấu hình tình huống AI](../../frontend/src/features/ai/ai.config.js)

