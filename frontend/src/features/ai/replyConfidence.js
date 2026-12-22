// Độ tin cậy của câu trả lời AI (do dịch vụ AI tính từ xác suất các token mô hình sinh ra,
// lưu ở message.metadata.confidence, giá trị 0–1). Chỉ câu do mô hình sinh mới có.
// metadata.source cho biết câu do mô hình sinh ("model"), soạn sẵn ("template": câu chào
// theo kịch bản, câu dự phòng) hay là thông báo kiểm duyệt ("moderation").
//
// Đây là mức TỰ TIN của mô hình, không phải độ chính xác đã được kiểm chứng.

export const CONFIDENCE_HELP =
  'Mức tự tin của AI: xác suất trung bình mô hình gán cho các từ nó vừa sinh ra. '
  + 'Đây không phải độ chính xác đã được kiểm chứng — hãy đối chiếu khi cần.';

/** Trả về { percent, level } hoặc null nếu tin nhắn không có độ tin cậy. */
export function getReplyConfidence(message) {
  const value = message?.metadata?.confidence;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const clamped = Math.min(Math.max(value, 0), 1);
  const percent = Math.round(clamped * 100);
  const level = percent >= 80 ? 'high' : percent >= 60 ? 'medium' : 'low';
  return { percent, level };
}

export const TEMPLATE_HELP =
  'Câu mẫu soạn sẵn theo kịch bản bài học (không do AI tự sinh), '
  + 'nên không có độ tin cậy của mô hình.';

export const MODERATION_HELP =
  'Câu trả lời gốc chứa từ ngữ hạn chế nên được thay bằng thông báo của hệ thống.';

/**
 * Nhãn hiển thị dưới câu trả lời AI:
 * - câu do mô hình sinh → "Độ tin cậy X%" (mức high/medium/low)
 * - câu soạn sẵn → "Câu mẫu"; thông báo kiểm duyệt → "Đã kiểm duyệt"
 * - tin nhắn cũ (chưa lưu nguồn) hoặc bản nháp đang stream → null
 */
export function getReplyBadge(message) {
  const confidence = getReplyConfidence(message);
  if (confidence) {
    return {
      kind: confidence.level,
      label: `Độ tin cậy ${confidence.percent}%`,
      help: CONFIDENCE_HELP,
    };
  }
  const source = message?.metadata?.source;
  if (source === 'template') return { kind: 'template', label: 'Câu mẫu', help: TEMPLATE_HELP };
  if (source === 'moderation') return { kind: 'moderation', label: 'Đã kiểm duyệt', help: MODERATION_HELP };
  return null;
}
