import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import ThemeToggle from '../common/ThemeToggle';
import LanguageSwitcher from '../common/LanguageSwitcher';

export default function DashboardHeader({
  navItems = [],
  securityMode = false,
  onBack,
  onLogout,
  brandSubtitle,
}) {
  const { t } = useTranslation();
  const { user } = useAuth();

  const initials = useMemo(() => (
    user?.fullName?.trim()?.split(/\s+/).slice(-2).map((x) => x[0]).join('').toUpperCase() || 'U'
  ), [user?.fullName]);

  return (
    <header className={`dashboard-topbar ${securityMode ? 'security-topbar' : ''}`}>
      {securityMode && (
        <div className="security-topbar-left">
          <button type="button" className="security-header-back" onClick={onBack}>
            <span aria-hidden="true">←</span>
            <span>{t('security.back')}</span>
          </button>

          <div className="security-topbar-brand">
            <strong>{t('header.appName')}</strong>
            {brandSubtitle && <span>{brandSubtitle}</span>}
          </div>
        </div>
      )}

      <div className="dashboard-topbar-actions">
        <LanguageSwitcher />
        <ThemeToggle />

        {!securityMode && (
          <Link
            to="/security"
            className="dashboard-profile-button"
            title={t('profile.security')}
            aria-label={t('profile.security')}
          >
            <span className="dashboard-profile-avatar">{initials}</span>
            <span className="dashboard-profile-label">{t('profile.security')}</span>
          </Link>
        )}

      </div>
    </header>
  );
}
