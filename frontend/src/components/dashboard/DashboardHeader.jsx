import { useTranslation } from 'react-i18next';
import DashboardSecurityLink from './DashboardSecurityLink';

export default function DashboardHeader({
  securityMode = false,
  onBack,
  brandSubtitle,
}) {
  const { t } = useTranslation();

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

      {!securityMode && (
        <div className="dashboard-topbar-actions">
          <DashboardSecurityLink className="dashboard-profile-button-desktop" />
        </div>
      )}
    </header>
  );
}
