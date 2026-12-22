import { getCurrentUserRole } from '../../auth/currentRole';

export const AI_UNREACHABLE_CODE = 'AI_UNREACHABLE';

// Admin cần biết chính xác phải làm gì để khắc phục.
export const AI_UNREACHABLE_ADMIN_MESSAGE =
  'Không kết nối được AI local. Hãy khởi động FastAPI tại 127.0.0.1:8000.';

// User và teacher không cần (và không nên) thấy chi tiết hạ tầng.
export const AI_UNREACHABLE_PUBLIC_MESSAGE =
  'Server chưa được khởi động, hãy liên hệ quản trị viên.';

export function getAIUnreachableMessage(role = getCurrentUserRole()) {
  return role === 'ADMIN'
    ? AI_UNREACHABLE_ADMIN_MESSAGE
    : AI_UNREACHABLE_PUBLIC_MESSAGE;
}

/** Lỗi khi không kết nối được tới AI service (fetch ném TypeError). */
export function createAIUnreachableError(cause) {
  const error = new Error(getAIUnreachableMessage(), { cause });
  error.code = AI_UNREACHABLE_CODE;
  return error;
}
