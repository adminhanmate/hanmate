import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ThemeToggle from '../common/ThemeToggle';
import LanguageSwitcher from '../common/LanguageSwitcher';
import './AuthLayout.css';

/**
 * Khung dùng chung cho các trang xác thực.
 *
 * Login/Register vẫn có URL riêng (/login, /register) để có thể refresh,
 * bookmark và dùng nút Back/Forward của trình duyệt. Tuy nhiên giao diện
 * được trình bày như một modal: click vào vùng tối bên ngoài card sẽ quay
 * về trang trước (hoặc trang chủ nếu không có history phù hợp).
 */
export default function AuthLayout({ children }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  function closeAuth() {
    // Nếu người dùng đi thẳng tới /login hoặc /register thì history chỉ có
    // đúng route này. Khi đó navigate(-1) có thể đưa họ ra ngoài ứng dụng.
    // Ưu tiên trang chủ trong trường hợp không có route nội bộ trước đó.
    if (window.history.length > 1) {
      navigate('/', { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  }

  // Cho phép phím Escape đóng trang xác thực.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') closeAuth();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [location.pathname]);

  return (
    <div
      className="auth-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeAuth();
      }}
      onTouchStart={(event) => {
        if (event.target === event.currentTarget) closeAuth();
      }}
    >
      <div className="auth-modal" role="dialog" aria-modal="true">
        <div className="auth-page__topbar">
          <Link to="/" className="landing-brand" aria-label={t('header.appName')}>
            <span>漢</span>
            {t('header.appName')}
          </Link>

          <div className="auth-page__actions">
            <LanguageSwitcher />
            <ThemeToggle />
            <button
              type="button"
              className="auth-close"
              aria-label={t('common.close')}
              onClick={closeAuth}
            >
              ×
            </button>
          </div>
        </div>

        <div className="auth-modal__content">{children}</div>
      </div>
    </div>
  );
}
