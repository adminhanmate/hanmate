import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const ThemeContext = createContext(null);
const STORAGE_KEY = 'hsk-theme';
const REVEAL_DURATION_MS = 650;

// Đọc theme đã lưu (localStorage) hoặc theo sở thích hệ điều hành,
// mặc định là chế độ tối nếu không xác định được.
function getInitialTheme() {
  if (typeof window === 'undefined') return 'dark';

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // localStorage có thể bị chặn (chế độ riêng tư) -> dùng sở thích hệ điều hành.
  }

  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  return prefersLight ? 'light' : 'dark';
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

// Trình duyệt cũ (chưa có View Transitions, vd. Safari iOS < 18): hiệu ứng đơn giản hơn -
// một lớp phủ màu nền của theme mới lan ra hình tròn từ nút bấm, phủ kín thì đổi theme
// bên dưới rồi lớp phủ mờ dần. Chỉ cần clip-path + CSS transition (có từ rất lâu).
const FALLBACK_EXPAND_MS = 450;
const FALLBACK_FADE_MS = 260;

function supportsClipPathCircle() {
  const css = window.CSS;
  if (!css || typeof css.supports !== 'function') return false;
  return css.supports('clip-path', 'circle(1px at 1px 1px)')
    || css.supports('-webkit-clip-path', 'circle(1px at 1px 1px)');
}

function setClipPath(element, value) {
  element.style.webkitClipPath = value;
  element.style.clipPath = value;
}

function overlayReveal({ x, y, endRadius, nextTheme, applyTheme, onDone }) {
  const root = document.documentElement;
  const overlay = document.createElement('div');
  overlay.className = 'theme-reveal-overlay';
  // Mang data-theme của theme mới nên var(--background-color) là màu nền mới.
  overlay.setAttribute('data-theme', nextTheme);
  overlay.setAttribute('aria-hidden', 'true');
  setClipPath(overlay, `circle(0px at ${x}px ${y}px)`);
  document.body.appendChild(overlay);

  // Ép trình duyệt vẽ trạng thái đầu rồi mới đặt trạng thái cuối để transition chạy.
  overlay.getBoundingClientRect();
  overlay.style.transition = `clip-path ${FALLBACK_EXPAND_MS}ms cubic-bezier(0.4, 0, 0.2, 1), -webkit-clip-path ${FALLBACK_EXPAND_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`;
  setClipPath(overlay, `circle(${endRadius}px at ${x}px ${y}px)`);

  let switched = false;
  const switchTheme = () => {
    if (switched) return;
    switched = true;
    root.classList.add('theme-switching');
    applyTheme();
    window.requestAnimationFrame(() => {
      // Đặt inline: transition inline của clip-path ở trên sẽ đè transition của class.
      overlay.style.transition = `opacity ${FALLBACK_FADE_MS}ms ease`;
      overlay.style.opacity = '0';
      window.setTimeout(() => {
        overlay.remove();
        root.classList.remove('theme-switching');
        onDone();
      }, FALLBACK_FADE_MS + 60);
    });
  };
  overlay.addEventListener('transitionend', switchTheme, { once: true });
  // Dự phòng nếu transitionend không bắn (tab bị ẩn, trình duyệt lạ...).
  window.setTimeout(switchTheme, FALLBACK_EXPAND_MS + 120);
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  // Đang chạy hiệu ứng dự phòng thì bỏ qua lần bấm tiếp (tránh chồng lớp phủ).
  const fallbackRunning = useRef(false);

  // Đồng bộ thuộc tính data-theme trên <html> mỗi khi theme đổi,
  // để toàn bộ CSS (base.css/main.css) tự động áp bảng màu tương ứng.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Không lưu được thì lần sau dùng lại sở thích hệ điều hành.
    }
  }, [theme]);

  /**
   * Đổi sáng/tối. Nếu truyền `origin` ({ x, y } theo toạ độ viewport, thường là tâm
   * nút bấm), giao diện mới sẽ lan ra theo hình tròn từ điểm đó tới hết màn hình.
   * Trình duyệt chưa có View Transitions dùng hiệu ứng lớp phủ đơn giản (overlayReveal);
   * người dùng bật "giảm chuyển động" hoặc trình duyệt quá cũ thì đổi ngay.
   */
  function toggleTheme(origin) {
    const root = document.documentElement;
    const nextTheme = theme === 'dark' ? 'light' : 'dark';

    const applyTheme = () => {
      flushSync(() => setTheme(nextTheme));
      // Gán ngay (không chờ useEffect) để ảnh chụp "sau" của View Transition đã đúng màu.
      root.setAttribute('data-theme', nextTheme);
    };

    if (fallbackRunning.current) return;
    if (prefersReducedMotion()) {
      applyTheme();
      return;
    }

    const x = origin?.x ?? window.innerWidth / 2;
    const y = origin?.y ?? window.innerHeight / 2;
    // Bán kính đủ phủ tới góc xa nhất của màn hình.
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    if (typeof document.startViewTransition !== 'function') {
      if (!supportsClipPathCircle()) {
        applyTheme();
        return;
      }
      fallbackRunning.current = true;
      overlayReveal({
        x, y, endRadius, nextTheme, applyTheme,
        onDone: () => { fallbackRunning.current = false; },
      });
      return;
    }

    // Tắt các transition màu nền/viền của từng phần tử trong lúc chuyển,
    // để vòng tròn lộ ra giao diện mới hoàn chỉnh thay vì đang mờ dần giữa chừng.
    root.classList.add('theme-switching');
    const transition = document.startViewTransition(applyTheme);

    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: REVEAL_DURATION_MS,
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => {
        // Transition bị huỷ (vd: chuyển trang giữa chừng) - theme vẫn đã được áp.
      });

    const cleanup = () => root.classList.remove('theme-switching');
    transition.finished.then(cleanup, cleanup);
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme phải được dùng bên trong <ThemeProvider>');
  }
  return ctx;
}
