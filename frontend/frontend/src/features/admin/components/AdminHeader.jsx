import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ThemeToggle from '../../../components/common/ThemeToggle';
import LanguageSwitcher from '../../../components/common/LanguageSwitcher';
import { useAuth } from '../../auth/AuthContext';
import { ADMIN_MAIN_NAV } from '../config/adminNavigation';

export default function AdminHeader({ activeSection, onSelectSection }) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = useMemo(() => {
    return (
      user?.fullName
        ?.trim()
        ?.split(/\s+/)
        .slice(-2)
        .map((part) => part[0])
        .join('')
        .toUpperCase() || 'A'
    );
  }, [user?.fullName]);

  return (
    <header className="admin-header">
      <div className="box-admin">

        <button
          type="button"
          className="admin-account"
          onClick={() => navigate('/security')}
          title={t('dashboard.admin.accountTitle')}
        >
          <span className="admin-avatar">{initials}</span>

          <span className="admin-account-text">
            <strong>{user?.fullName || 'Admin'}</strong>
            <small>ADMIN</small>
          </span>

          <span className="admin-account-arrow" aria-hidden="true">
            ›
          </span>
        </button>

        <nav className="admin-main-nav" aria-label="Admin navigation">
          {ADMIN_MAIN_NAV.map((item) => {
            const isActive = activeSection === item.key;

            return (
              <button
                key={item.key}
                type="button"
                className={`admin-main-nav-item ${isActive ? 'active' : ''
                  }`}
                onClick={() => onSelectSection(item.key)}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="admin-main-nav-icon" aria-hidden="true">
                  {item.icon}
                </span>

                <span className="admin-main-nav-label">
                  {t(item.labelKey)}
                </span>
              </button>
            );
          })}
        </nav>


        <div className="admin-header-actions">
          <div className="admin-header-tool">
            <LanguageSwitcher />
          </div>

          <div className="admin-header-tool">
            <ThemeToggle />
          </div>
        </div>
      </div>
    </header>
  );
}
