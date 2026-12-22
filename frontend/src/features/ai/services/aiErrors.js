import { getCurrentUserRole } from '../../auth/currentRole';

/**
 * Thông báo lỗi AI theo vai trò.
 *
 * - ADMIN: thấy nguyên văn lỗi kỹ thuật (detail từ FastAPI, HTTP status...) để khắc phục.
 * - USER / TEACHER / chưa xác định: thấy câu tiếng Việt dễ hiểu, không lộ chi tiết hạ tầng.
 *
 * Lỗi tạo ra vẫn giữ `status`, `detail`, `technicalMessage` để debug ở console nếu cần.
 */

export const AI_UNREACHABLE_CODE = 'AI_UNREACHABLE';
export const AI_RESPONSE_ERROR_CODE = 'AI_RESPONSE_ERROR';
export const AI_INVALID_RESPONSE_CODE = 'AI_INVALID_RESPONSE';

export const AI_UNREACHABLE_ADMIN_MESSAGE =
  'Không kết nối được AI local. Hãy khởi động FastAPI tại 127.0.0.1:8000.';
export const AI_UNREACHABLE_PUBLIC_MESSAGE =
  'Server chưa được khởi động, hãy liên hệ quản trị viên.';

const GENERIC_PUBLIC_MESSAGE =
  'Đã có lỗi xảy ra khi xử lý yêu cầu AI. Vui lòng thử lại.';
const INVALID_RESPONSE_PUBLIC_MESSAGE =
  'AI chưa trả về kết quả hợp lệ. Vui lòng thử lại.';

// Các detail cụ thể của backend AI -> câu dành cho user. So khớp theo tiền tố.
const KNOWN_DETAILS = [
  ['Conversation not found', 'Không tìm thấy hội thoại. Có thể hội thoại đã bị xóa, hãy tạo hội thoại mới.'],
  ['The conversation topic has already been selected', 'Chủ đề của hội thoại này đã được chọn trước đó.'],
  ['The conversation has already started', 'Hội thoại này đã được bắt đầu trước đó.'],
  ['The message is too long', 'Tin nhắn quá dài. Hãy rút gọn và gửi lại.'],
  ['The AI could not produce a response with Chinese, pinyin, and Vietnamese', 'AI chưa thể tạo câu trả lời đầy đủ. Hãy thử gửi lại câu ngắn hơn.'],
  ['Send an audio recording', 'Vui lòng gửi bản ghi âm giọng nói.'],
  ['Audio recording exceeds', 'Bản ghi âm quá lớn (tối đa 10 MB). Hãy ghi âm ngắn hơn.'],
  ['Audio recording is empty', 'Bản ghi âm trống. Hãy nói lại và thử lần nữa.'],
  ['The recording contains no', 'Không đọc được bản ghi âm. Hãy ghi âm lại và thử lần nữa.'],
  ['The recording format is invalid', 'Không đọc được bản ghi âm. Hãy ghi âm lại và thử lần nữa.'],
  ['No Chinese speech could be recognized', 'Không nhận diện được tiếng Trung trong bản ghi âm. Hãy nói rõ hơn và thử lại.'],
  ['TTS voice is not available', 'Giọng đọc này hiện không khả dụng. Hãy chọn giọng khác.'],
];

const VIETNAMESE_CHARS = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

function isAdmin(role = getCurrentUserRole()) {
  return role === 'ADMIN';
}

/** FastAPI trả detail dạng chuỗi, hoặc mảng lỗi validate của Pydantic. */
function detailToText(detail) {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === 'string') return item;
        const location = Array.isArray(item?.loc) ? item.loc.join('.') : '';
        return [location, item?.msg].filter(Boolean).join(': ');
      })
      .filter(Boolean)
      .join('; ');
  }
  if (detail && typeof detail === 'object') {
    try {
      return JSON.stringify(detail);
    } catch {
      return '';
    }
  }
  return '';
}

function publicMessageForDetail(detailText) {
  if (!detailText) return '';
  const audioLength = detailText.match(/^Audio must be (\d+) seconds or shorter/);
  if (audioLength) {
    return `Bản ghi âm quá dài (tối đa ${audioLength[1]} giây). Hãy nói ngắn hơn.`;
  }
  const known = KNOWN_DETAILS.find(([prefix]) => detailText.startsWith(prefix));
  if (known) return known[1];
  // Backend đã viết sẵn thông báo tiếng Việt cho người dùng (vd: từ ngữ bị cấm) -> giữ nguyên.
  if (VIETNAMESE_CHARS.test(detailText)) return detailText;
  return '';
}

function publicMessageForStatus(status) {
  if (status === 401) return 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 404) return 'Không tìm thấy dữ liệu được yêu cầu.';
  if (status === 413) return 'Nội dung gửi lên quá lớn. Hãy rút gọn và thử lại.';
  if (status === 429) return 'Bạn gửi yêu cầu quá nhanh. Vui lòng chờ một chút rồi thử lại.';
  if (status >= 400 && status < 500) return 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra và thử lại.';
  if (status >= 500) return 'Hệ thống AI đang gặp sự cố. Vui lòng thử lại sau hoặc liên hệ quản trị viên.';
  return GENERIC_PUBLIC_MESSAGE;
}

function buildError(message, { cause, ...extra }) {
  const error = new Error(message, cause ? { cause } : undefined);
  return Object.assign(error, extra);
}

export function getAIUnreachableMessage(role = getCurrentUserRole()) {
  return isAdmin(role) ? AI_UNREACHABLE_ADMIN_MESSAGE : AI_UNREACHABLE_PUBLIC_MESSAGE;
}

/** Không kết nối được tới AI service (fetch/XHR ném TypeError). */
export function createAIUnreachableError(cause) {
  return buildError(getAIUnreachableMessage(), {
    code: AI_UNREACHABLE_CODE,
    technicalMessage: AI_UNREACHABLE_ADMIN_MESSAGE,
    cause,
  });
}

/**
 * AI service trả lỗi: HTTP không thành công, hoặc sự kiện `error` trong luồng SSE
 * (khi đó không có status).
 */
export function createAIResponseError({ status, detail } = {}) {
  const detailText = detailToText(detail);
  const technicalMessage = detailText
    || (status ? `AI service returned HTTP ${status}` : 'AI service returned an error');

  const message = isAdmin()
    ? technicalMessage
    : publicMessageForDetail(detailText)
      || (status ? publicMessageForStatus(status) : GENERIC_PUBLIC_MESSAGE);

  return buildError(message, {
    code: AI_RESPONSE_ERROR_CODE,
    status,
    detail,
    technicalMessage,
  });
}

/** AI service trả về dữ liệu rỗng/hỏng (response rỗng, stream dở dang, file audio lỗi). */
export function createAIInvalidResponseError(technicalMessage) {
  return buildError(
    isAdmin() ? technicalMessage : INVALID_RESPONSE_PUBLIC_MESSAGE,
    { code: AI_INVALID_RESPONSE_CODE, technicalMessage },
  );
}
