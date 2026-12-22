import { Link } from 'react-router-dom';
import NavIcon from '../common/NavIcon';
import './MobileTabBar.css';

/**
 * Thanh tab cố định ở đáy màn hình, chỉ hiện trên điện thoại (xem MobileTabBar.css).
 * Mỗi item: { key, label, icon, active, to?, onClick? } - có `to` thì là link, không thì là nút.
 */
export default function MobileTabBar({ items = [], label }) {
  if (items.length === 0) return null;

  return (
    <nav className="mobile-tabbar" aria-label={label}>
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
