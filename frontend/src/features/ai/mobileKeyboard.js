import { useEffect } from 'react';

// Xử lý bàn phím ảo trên điện thoại cho khung chat AI.
//
// Lỗi gặp phải: gửi tin nhắn xong ô nhập bị disabled (đang chờ AI) nên bàn phím tự đóng,
// nhưng Safari iOS (và vài trình duyệt Android) vẫn giữ vị trí cuộn lúc bàn phím mở,
// để lại một khoảng trống đúng bằng bàn phím. Sau khi bàn phím đóng, ta cuộn lại trang
// để khung chat lấp đầy màn hình (header dính ở trên, ô nhập sát đáy).

const COMPOSER_SELECTOR = '.ai-composer-input';
// Bàn phím đóng mất ~250-400ms; chỉnh lại vài lần để chắc ăn trên máy chậm.
const RESTORE_DELAYS_MS = [80, 380, 750];

function isTextInputFocused() {
  const active = document.activeElement;
  return Boolean(active?.matches?.('input:not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]'));
}

function fitPageToScreen() {
  // Bàn phím đã mở lại (người dùng gõ tiếp) thì để trình duyệt tự xử lý.
  if (isTextInputFocused()) return;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  // Cuộn tới đáy trang: header AI là sticky nên vẫn ở trên, ô nhập nằm sát đáy màn hình.
  // Trang vừa một màn hình thì maxScroll = 0 → về đầu trang.
  window.scrollTo(0, maxScroll);
}

export function restoreViewportAfterKeyboard() {
  RESTORE_DELAYS_MS.forEach((delay) => window.setTimeout(fitPageToScreen, delay));
}

/** Gọi khi gửi tin nhắn: đóng bàn phím chủ động rồi trả giao diện về vừa màn hình. */
export function dismissComposerKeyboard() {
  const active = document.activeElement;
  if (active?.matches?.(COMPOSER_SELECTOR)) active.blur();
  restoreViewportAfterKeyboard();
}

/**
 * Theo dõi bàn phím đóng theo cách khác (người dùng bấm "Xong", chạm ra ngoài...):
 * ô nhập chat mất focus, hoặc visualViewport cao trở lại sau khi bị bàn phím thu nhỏ.
 */
export function useComposerKeyboardFix() {
  useEffect(() => {
    let composerWasFocused = false;
    const viewport = window.visualViewport;
    let lastHeight = viewport?.height ?? window.innerHeight;

    function onFocusIn(event) {
      if (event.target?.matches?.(COMPOSER_SELECTOR)) composerWasFocused = true;
    }

    function onFocusOut(event) {
      if (event.target?.matches?.(COMPOSER_SELECTOR)) restoreViewportAfterKeyboard();
    }

    function onViewportResize() {
      const height = viewport.height;
      const grewBack = height - lastHeight > 120; // bàn phím vừa đóng
      lastHeight = height;
      if (grewBack && composerWasFocused && !isTextInputFocused()) {
        composerWasFocused = false;
        restoreViewportAfterKeyboard();
      }
    }

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    viewport?.addEventListener('resize', onViewportResize);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      viewport?.removeEventListener('resize', onViewportResize);
    };
  }, []);
}
