import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ThemeToggle from '../common/ThemeToggle';
import LanguageSwitcher from '../common/LanguageSwitcher';
import { useAuth } from '../../features/auth/AuthContext';
import { getHomePathForRole } from '../../app/routing/roleHome';
import './Header.css';
import MobileMenu from './MobileMenu';
import { getHeaderRoleConfig, } from './header.config';

export default function Header({ onLoginClick }) {
  const { t } = useTranslation();
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();

  const [isMenuOpen, setIsMenuOpen] = useState(false);

  async function handleLogout() {
    try {
      await logout();
    } catch (error) {
      console.warn(
        'Logout API failed, local session cleared:',
        error
      );
    } finally {
      navigate('/', {
        replace: true,
      });
    }
  }

  const roleConfig = getHeaderRoleConfig(user?.role);

  const homePath = user
    ? (roleConfig?.home || getHomePathForRole(user.role))
    : '/';

  const roleLinks = roleConfig?.links || [];

  return (
    <>
      <header className="landing-header">
        <div className="landing-header__inner">

          {/* LOGO */}

          <Link
            to={homePath}
            className="landing-brand"
            aria-label={t('header.appName')}
          >
            <img
              src="/logo.jpg"
              className="landing-brand__logo"
              alt="HanMate"
            />

            <span className="landing-brand__name">
              {t('header.appName')}
            </span>
          </Link>

          {/* DESKTOP */}

          <div className="landing-actions">
            {!loading && user && roleLinks.map((link) => (
              <Link
                key={link.key}
                to={link.to}
                className="header-role-link"
              >
                {t(link.labelKey)}
              </Link>
            ))}

            <LanguageSwitcher />

            <ThemeToggle />

            {loading ? null : user ? (
              <>
                {roleLinks.map((link) => (
                  <Link
                    key={link.key}
                    to={link.to}
                    className="btn btn-primary"
                  >
                    {t(link.labelKey)}
                  </Link>
                ))}

                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleLogout}
                >
                  {t('dashboard.logout')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onLoginClick}
              >
                {t('header.login')}
              </button>
            )}
          </div>

          {/* MOBILE BUTTON */}

          <div className="menu">
            <button
              type="button"
              className={`btn btn-secondary ${isMenuOpen ? 'menu-open' : ''
                }`}
              aria-label={
                isMenuOpen
                  ? 'Đóng menu'
                  : t('header.menu')
              }
              aria-expanded={isMenuOpen}
              onClick={() =>
                setIsMenuOpen((prev) => !prev)
              }
            >
              <span></span>
              <span></span>
              <span></span>
            </button>
          </div>

        </div>
      </header>

      {/* GIỮ NGUYÊN MOBILE MENU CŨ */}

      <MobileMenu
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        onLoginClick={onLoginClick}
        roleConfig={roleConfig}
      />
    </>
  );
}
