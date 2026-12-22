import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import NavIcon from '../common/NavIcon';
import './MobileTabBar.css';

// Ẩn/hiện thanh tab theo hướng cuộn (giống Facebook):
// lướt xem nội dung (trang cuộn xuống) → thanh tab mờ đi; cuộn ngược lên → hiện lại.
const SCROLL_DELTA = 8; // bỏ qua rung tay nhỏ hơn mức này (px)
const ALWAYS_SHOW_NEAR_TOP = 80; // gần đầu trang luôn hiện
const ALWAYS_SHOW_NEAR_BOTTOM = 40; // cuộn tới cuối trang thì hiện lại

function useHideOnScroll() {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);
  const frame = useRef(0);

  useEffect(() => {
    lastY.current = Math.max(0, window.scrollY);

    function update() {
      frame.current = 0;
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      // Safari iOS có hiệu ứng nảy (scrollY âm hoặc vượt cuối trang) → kẹp lại.
      const y = Math.min(Math.max(0, window.scrollY), maxY);
      const delta = y - lastY.current;

      if (y <= ALWAYS_SHOW_NEAR_TOP || maxY - y <= ALWAYS_SHOW_NEAR_BOTTOM) {
        setHidden(false);
        lastY.current = y;
        return;
      }
      if (Math.abs(delta) < SCROLL_DELTA) return;
      setHidden(delta > 0);
      lastY.current = y;
    }

    function onScroll() {
      if (!frame.current) frame.current = window.requestAnimationFrame(update);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame.current) window.cancelAnimationFrame(frame.current);
    };
  }, []);

  return [hidden, setHidden];
}

/**
 * Thanh tab cố định ở đáy màn hình, chỉ hiện trên điện thoại (xem MobileTabBar.css).
 * Mỗi item: { key, label, icon, active, to?, onClick? } - có `to` thì là link, không thì là nút.
 */
export default function MobileTabBar({ items = [], label }) {
  const [hidden, setHidden] = useHideOnScroll();

  if (items.length === 0) return null;

  return (
    <nav
      className={`mobile-tabbar${hidden ? ' is-hidden' : ''}`}
      aria-label={label}
      // Dùng bàn phím (Tab) vào thanh tab đang ẩn thì hiện lại.
      onFocus={() => setHidden(false)}
    >
      <div className="mobile-tabbar-inner">
        {items.map((item) => {
          const className = `mobile-tabbar-item${item.active ? ' active' : ''}`;
          const content = (
            <>
              <span className="mobile-tabbar-icon" aria-hidden="true"><NavIcon icon={item.icon} size={24} /></span>
              <span className="mobile-tabbar-label">{item.label}</span>
            </>
          );
          return item.to ? (
            <Link key={item.key} to={item.to} className={className} aria-current={item.active ? 'page' : undefined}>
              {content}
            </Link>
          ) : (
            <button key={item.key} type="button" className={className} onClick={item.onClick} aria-current={item.active ? 'page' : undefined}>
              {content}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
