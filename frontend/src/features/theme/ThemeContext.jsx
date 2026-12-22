import { createContext, useContext, useEffect, useState } from 'react';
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

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);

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
   * Trình duyệt không hỗ trợ View Transitions hoặc người dùng bật "giảm chuyển động"
   * thì đổi ngay như cũ.
   */
  function toggleTheme(origin) {
    const root = document.documentElement;
    const nextTheme = theme === 'dark' ? 'light' : 'dark';

    const applyTheme = () => {
      flushSync(() => setTheme(nextTheme));
      // Gán ngay (không chờ useEffect) để ảnh chụp "sau" của View Transition đã đúng màu.
      root.setAttribute('data-theme', nextTheme);
    };

    if (typeof document.startViewTransition !== 'function' || prefersReducedMotion()) {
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
