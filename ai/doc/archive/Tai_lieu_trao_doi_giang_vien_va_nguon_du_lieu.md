# Tài liệu trao đổi với giảng viên và tìm nguồn dữ liệu AI HanMate

Tài liệu này tổng hợp các điểm cần xin ý kiến giảng viên và gợi ý tìm dữ liệu cho đồ án AI HanMate. Nội dung được đối chiếu với đề cương đồ án và tài liệu/kế hoạch AI hiện có trong dự án.

## 1. Tóm tắt đề tài

Đồ án hướng tới hệ thống AI hỗ trợ học tiếng Trung trong lĩnh vực du lịch, tích hợp vào website HanMate hiện có. Các chức năng dự kiến gồm:

- Hỏi đáp bằng tiếng Việt hoặc tiếng Trung.
- Giải thích từ vựng, ngữ pháp; kiểm tra và đề xuất sửa câu.
- Tạo ví dụ, hội thoại và đóng vai theo tình huống du lịch.
- Hội thoại giọng nói theo lượt: nhận dạng lời nói (ASR) → tạo phản hồi → chuyển phản hồi thành giọng nói (TTS).
- Ưu tiên trả lời dựa trên kho tri thức; thông báo khi thiếu căn cứ và từ chối yêu cầu ngoài phạm vi.

Đề cương nêu hai hướng mô hình cần nghiên cứu, so sánh:

1. Transformer decoder-only quy mô nhỏ, tự thiết kế và huấn luyện từ đầu.
2. Mô hình pretrained, được lựa chọn sau khi kiểm tra hỗ trợ tiếng Trung, giấy phép và tài nguyên, rồi fine-tune bằng dữ liệu phù hợp.

Hai hướng cần được đánh giá trên cùng bộ kiểm thử và tiêu chí. Mô hình, cấu hình huấn luyện và quy mô dữ liệu cụ thể chưa được chốt trong tài liệu.

## 2. Câu hỏi nên xin ý kiến giảng viên

Có thể gửi phần này cho giảng viên để chốt phạm vi, dữ liệu và phương pháp đánh giá trước khi triển khai.

### A. Phạm vi hội thoại

1. Đồ án có nên triển khai cả hai cách: **người học chọn tình huống có sẵn** và **hội thoại tự do trong phạm vi tiếng Trung du lịch** không?
2. Với hội thoại theo tình huống, nên ưu tiên những chủ đề nào trong bản đầu: sân bay, khách sạn, nhà hàng, mua sắm, hỏi đường hay phương tiện?
3. Có cần cho hệ thống tự chọn tình huống ngẫu nhiên không, hay để người học chủ động chọn là đủ cho phạm vi đồ án?
4. Hội thoại tự do cần giới hạn thế nào để vẫn bám mục tiêu học tiếng Trung du lịch?
5. Có cần phản hồi sau mỗi lượt (sửa lỗi, giải thích từ/ngữ pháp), hay chỉ nhận xét sau khi kết thúc hội thoại?

### B. Dữ liệu và quyền sử dụng

1. Những loại dữ liệu nào là bắt buộc: từ vựng, mẫu câu, ngữ pháp, hỏi đáp, câu đúng/sai và câu sửa, hội thoại tình huống, hay dữ liệu âm thanh?
2. Giảng viên có yêu cầu số lượng tối thiểu cho toàn bộ dữ liệu hoặc từng nhóm tác vụ không? Nếu có, xin chốt con số và cách tính một mẫu.
3. Có thể dùng dữ liệu tự biên soạn, sau đó nhờ người có chuyên môn kiểm tra, làm dữ liệu hội thoại du lịch không?
4. Nguồn dữ liệu nào được chấp nhận cho đồ án? Cần lưu những bằng chứng gì về tác giả, giấy phép, ngày truy cập và phạm vi sử dụng?
5. Có được dùng dữ liệu mở để huấn luyện/fine-tune không, hay chỉ dùng làm kho tra cứu RAG?
6. Có yêu cầu công bố bộ dữ liệu, mã nguồn hoặc checkpoint khi bảo vệ không? Nếu có, cần loại trừ dữ liệu nào vì điều khoản giấy phép?

### C. Mô hình và tính khả thi

1. Đề cương yêu cầu so sánh mô hình tự huấn luyện từ đầu và mô hình pretrained fine-tune. Trong thời gian 10 tuần và tài nguyên máy hiện có, cần triển khai đầy đủ cả hai hay có thể thu hẹp quy mô/mục tiêu của hướng thứ nhất?
2. Đơn vị đánh giá mô hình là gì: dự đoán token/câu, trả lời một tác vụ cụ thể hay hoàn thành hội thoại nhiều lượt?
3. Có yêu cầu bắt buộc mô hình AI chạy hoàn toàn local và không dùng API AI bên thứ ba không?
4. RAG có được xem là một phần hệ thống hỗ trợ mô hình, tách biệt với fine-tuning trong báo cáo không?
5. ASR/TTS có cần tự huấn luyện không, hay được dùng mô hình pretrained tự vận hành và tập trung đánh giá tích hợp?

### D. Đánh giá và cách báo cáo độ chính xác

1. Với từng tác vụ, giảng viên mong đợi chỉ số nào và ngưỡng đạt nào (nếu có)?
2. Tập kiểm thử cần bao nhiêu mẫu và ai sẽ đánh giá câu trả lời sinh tự do?
3. Có thể dùng rubric chấm các tiêu chí như đúng ngữ pháp, đúng nghĩa, hợp ngữ cảnh, tự nhiên và hữu ích không? Mỗi mẫu cần bao nhiêu người chấm?
4. Có cần đo mức độ bám nguồn, tỷ lệ từ chối đúng câu hỏi ngoài phạm vi và tỷ lệ thông báo đúng khi thiếu dữ liệu không?
5. Nếu có ASR, cần báo cáo CER/WER trên bộ âm thanh có transcript chuẩn không? Có yêu cầu đo độ trễ riêng từng bước không?
6. Có cần so sánh với baseline (ví dụ mô hình chưa fine-tune hoặc cách tìm kiếm từ khóa) để chứng minh hiệu quả không?
7. Tiêu chí nào là trọng tâm của kết luận: chất lượng ngôn ngữ, kiến thức, tính hữu ích cho người học, tốc độ hay mức sử dụng tài nguyên?

## 3. AI đang học gì và tình trạng độ chính xác

Theo mục tiêu đề tài, dữ liệu có thể giúp hệ thống học/hoặc trả lời về tiếng Trung du lịch, gồm:

- Từ vựng và cụm từ theo chủ đề.
- Mẫu câu, cấu trúc ngữ pháp và ví dụ.
- Câu chưa đúng cùng phương án sửa và giải thích.
- Cặp câu hỏi–trả lời có căn cứ.
- Hội thoại nhiều lượt trong các tình huống du lịch.
- Dữ liệu âm thanh và transcript nếu triển khai/đánh giá ASR.

Cần phân biệt hai cách sử dụng dữ liệu:

- **Huấn luyện/fine-tune:** cập nhật tham số hoặc adapter của mô hình bằng tập huấn luyện.
- **RAG:** tìm đoạn tài liệu liên quan rồi cung cấp làm căn cứ khi tạo câu trả lời; bản thân việc truy xuất không đồng nghĩa mô hình đã được huấn luyện trên tài liệu đó.

**Tình trạng hiện tại:** demo local dùng Qwen2.5-0.5B-Instruct để sinh hội thoại và Whisper Base để nhận dạng tiếng nói. Phần TTS chuyển sang Kokoro ONNX local làm ứng viên; admin tải model/voice pack, đăng ký speaker có giới tính, nghe thử rồi bật giọng cho người học. Hồ sơ nam/nữ giữ tên riêng mặc định Vương Lâm: 王林 (Wáng Lín), Lý Mộ Uyển: 李慕婉 (Lǐ Mùwǎn); tên và ID giọng người học chọn lưu trong localStorage. Chưa có weights TTS mặc định; cần cung cấp nguồn/giấy phép của weights và hoàn tất benchmark tiếng Trung, độ trễ, tài nguyên theo đề cương trước khi kết luận chất lượng. Đã có RAG baseline bằng truy xuất từ khóa: tài liệu đang dùng thuộc tập Huấn luyện mới được đưa vào ngữ cảnh và câu trả lời có thể kèm nguồn; chưa có embedding/vector search. Admin có thể quản lý tài liệu tri thức và ca kiểm thử, nhưng kho tài liệu/đoạn hiện chưa có dữ liệu thực; migration mới cho TTS cũng cần áp dụng vào MySQL local. Mô hình chưa fine-tune trên dữ liệu HanMate; các tình huống viết sẵn không phải dataset huấn luyện. Chưa có tập kiểm thử chuẩn, rubric chấm được thực hiện nhất quán, phép đo CER/WER hoặc benchmark. Smoke test chỉ xác nhận luồng kỹ thuật hoạt động, **không chứng minh tỷ lệ chính xác**. Vì vậy, chưa có cơ sở để đưa ra một con số phần trăm; cần tạo dữ liệu có nguồn/quyền sử dụng, hoàn tất migration, xây tập kiểm thử độc lập, chốt tiêu chí và ghi kết quả đo trước khi báo cáo độ chính xác.

## 4. Có thể tìm dữ liệu ở đâu?

Ưu tiên dữ liệu có nguồn gốc, quyền sử dụng rõ và phù hợp mục tiêu. Những tên nguồn dưới đây là nơi để khảo sát, không có nghĩa mọi nội dung trong đó đều được phép sử dụng: cần kiểm tra giấy phép của đúng bộ dữ liệu/tài liệu và đúng phiên bản trước khi tải, xử lý hoặc phát hành.

| Nhóm dữ liệu | Nguồn có thể khảo sát | Cách dùng phù hợp |
|---|---|---|
| Câu tiếng Trung và bản dịch | [Tatoeba](https://tatoeba.org/) | Khảo sát câu song ngữ; kiểm tra giấy phép và điều kiện của từng câu/bản tải trước khi dùng. Cần lọc câu theo chủ đề vì dữ liệu không chuyên về du lịch. |
| Từ vựng, mục từ và giải nghĩa | [Wiktionary](https://www.wiktionary.org/) | Tham khảo từ vựng, cách đọc và nghĩa; lưu nguồn/phiên bản và tuân thủ giấy phép, yêu cầu ghi công/chia sẻ tương tự nếu áp dụng. |
| Bộ dữ liệu ngôn ngữ mở | [Hugging Face Datasets](https://huggingface.co/datasets) và kho [OPUS](https://opus.nlpl.eu/) | Tìm bộ dữ liệu tiếng Trung hoặc song ngữ; kiểm tra license từng dataset/subcorpus, điều khoản thương mại/phân phối, chất lượng và nguy cơ rò rỉ. |
| Nội dung du lịch có căn cứ | Cổng thông tin du lịch/cơ quan nhà nước, tài liệu giáo dục mở, tài liệu do trường/giảng viên cung cấp | Trích xuất thông tin thực tế như địa điểm, phương tiện hoặc dịch vụ; xác minh quyền tái sử dụng, tác giả, ngày cập nhật và phạm vi dữ liệu. |
| Hội thoại tình huống | Tự biên soạn theo kịch bản học tập, dựa trên mục tiêu giao tiếp đã thống nhất; nhờ giảng viên/người biết tiếng Trung rà soát | Đây có thể là nguồn phù hợp để tạo hội thoại du lịch có kiểm soát. Lưu kịch bản, người biên soạn, người duyệt, phiên bản và tiêu chí đúng/sai. |
| Âm thanh tiếng Trung (nếu làm ASR) | [Mozilla Common Voice](https://commonvoice.mozilla.org/) và bộ dữ liệu tiếng nói mở được công bố kèm giấy phép | Kiểm tra có dữ liệu tiếng Trung phù hợp ở phiên bản định dùng hay không, license, điều kiện phân phối và chất lượng transcript. Dùng riêng tập kiểm thử có transcript chuẩn. |
| Tập đánh giá | Bộ câu hỏi/tình huống do nhóm tự xây dựng và được người có chuyên môn duyệt | Giữ độc lập với dữ liệu huấn luyện; tạo đáp án/căn cứ hoặc rubric trước khi đánh giá để tránh tự chấm theo cảm tính. |

### Nguồn nên tránh nếu chưa có quyền

- Sao chép hàng loạt sách giáo khoa, sách luyện thi, trang web, truyện, phim/phụ đề hoặc khóa học trả phí.
- Thu thập hội thoại cá nhân, thông tin người dùng hoặc dữ liệu không có đồng ý/giấy phép phù hợp.
- Tải một bộ dữ liệu chỉ vì thấy nó công khai trên Internet hoặc trên kho dữ liệu mà không đọc license và điều khoản của bộ đó.
- Dùng dữ liệu kiểm thử để fine-tune, tạo biến thể huấn luyện hoặc đưa vào kho RAG dùng khi chấm.

## 5. Cấu trúc dữ liệu nên ghi nhận

Mỗi mẫu nên có định danh, tác vụ, ngôn ngữ, chủ đề, nội dung, đáp án/căn cứ kỳ vọng, nguồn, license, phiên bản và phân chia dữ liệu. Ví dụ minh họa:

```json
{
  "id": "hotel-0001",
  "task_type": "scenario_dialogue",
  "topic": "hotel",
  "language": "zh",
  "input": "Bạn là khách nhận phòng khách sạn. Hãy hỏi giờ trả phòng.",
  "target": "请问退房时间是几点？",
  "source": "self_authored",
  "license": "record the applicable terms",
  "split": "train",
  "review_status": "reviewed"
}
```

`target` chỉ thích hợp với tác vụ có đáp án tham chiếu rõ. Với hội thoại tự do, nên lưu kịch bản, mục tiêu giao tiếp, các điểm cần đạt và rubric thay vì giả định chỉ có một câu trả lời đúng.

Quy trình đề xuất:

1. Lập danh mục nguồn và xác minh quyền sử dụng trước khi nhập dữ liệu.
2. Giữ thông tin nguồn/phiên bản; chuẩn hóa Unicode, giản thể/phồn thể và dấu câu theo chính sách rõ ràng.
3. Loại dữ liệu trùng, lỗi, mâu thuẫn và thông tin cá nhân không cần thiết.
4. Chia train/validation/test trước khi tạo biến thể hoặc chunk RAG; tránh để nội dung gần trùng rơi vào nhiều tập.
5. Khóa tập test và không dùng nó trong fine-tune, prompt tuning hay kho RAG đánh giá.
6. Ghi số lượng mẫu theo tác vụ/chủ đề và lưu hướng dẫn đánh giá để người khác có thể tái lập.

## 6. Cách đo kết quả

Không nên gộp mọi chức năng vào một con số “độ chính xác” duy nhất. Chọn chỉ số theo tác vụ:

- **Hỏi đáp có đáp án rõ:** tỷ lệ câu trả lời đúng theo đáp án/rubric đã thống nhất.
- **Sửa câu, giải thích, tạo hội thoại:** chấm theo rubric, ví dụ đúng ngữ pháp, đúng nghĩa, phù hợp ngữ cảnh, tự nhiên và hữu ích; nên có hướng dẫn chấm và nhiều người chấm khi khả thi.
- **RAG:** đo truy xuất có tìm đúng tài liệu/đoạn nguồn hay không; đánh giá câu trả lời có bám nguồn và trích dẫn đúng không.
- **Kiểm soát phạm vi:** đo tỷ lệ xử lý đúng câu ngoài miền và câu thiếu căn cứ, gồm từ chối hoặc nêu rõ chưa đủ dữ liệu khi cần.
- **ASR:** dùng CER/WER khi có transcript tham chiếu. Đây là chất lượng nhận dạng lời nói, không phải điểm chấm phát âm của người học.
- **Hiệu năng:** đo độ trễ, bộ nhớ/tài nguyên và kích thước mô hình trong điều kiện ghi rõ.
- **Loss/perplexity:** có thể báo cáo cho mô hình ngôn ngữ nếu cách tính được mô tả; không nên so sánh trực tiếp perplexity giữa các tokenizer khác nhau.

Kết quả cần ghi rõ tập test, số lượng mẫu, phiên bản mô hình, cấu hình sinh, phần cứng, quy trình chấm và giới hạn. Đánh giá hai mô hình trên cùng dữ liệu và điều kiện có thể kiểm soát.

## 7. Danh sách cần chốt sau buổi trao đổi

- [ ] Phạm vi hội thoại: chọn tình huống, tự do, tạo tình huống ngẫu nhiên.
- [ ] Các chủ đề tình huống ưu tiên và mức độ phản hồi sửa lỗi.
- [ ] Các nhóm dữ liệu bắt buộc, số lượng mẫu và người kiểm duyệt.
- [ ] Nguồn dữ liệu và bằng chứng quyền sử dụng cần lưu.
- [ ] Mức triển khai cần đạt cho hai hướng mô hình trong thời gian đồ án.
- [ ] Vai trò của RAG và phạm vi huấn luyện/fine-tune.
- [ ] Có triển khai ASR/TTS hay không; tiêu chí nghiệm thu phần giọng nói.
- [ ] Tập test, rubric, chỉ số, baseline và ngưỡng đạt (nếu có).
- [ ] Yêu cầu bàn giao dữ liệu, mã nguồn, model weights/checkpoint và giấy phép.

## 8. Tài liệu dự án đã đối chiếu

- [Đề cương đồ án DTC235200239](./DTC235200239_Hoàng_Văn_Hải.docx)
- [README AI HanMate](./README.md)
- [Kế hoạch triển khai AI HanMate](./Ke_hoach_trien_khai_AI_HanMate.md)

