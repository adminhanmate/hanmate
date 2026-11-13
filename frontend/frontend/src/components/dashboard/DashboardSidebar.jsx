import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function DashboardSidebar({ brandSubtitle, navItems = [], onLogout, securityMode = false, onBack }) {
  const { t } = useTranslation();

  return (
    <aside className="user-sidebar">
      <div className={`user-sidebar-brand ${securityMode ? 'security-sidebar-brand' : ''}`}>
        {securityMode ? (
          <button type="button" className="security-back-button" onClick={onBack}>
            <span aria-hidden="true">←</span>
            <span>{t('security.back')}</span>
          </button>
        ) : (
          <>
            {/* <span className="user-sidebar-logo">漢</span> */}
            <div>
              <strong>{t('header.appName')}</strong>
              <p className="user-sidebar-sub">{brandSubtitle}</p>
            </div>
          </>
        )}
      </div>

      <nav className="user-nav" aria-label={t('header.menu')}>
        {navItems.map((item) => item.to ? (
          <Link key={item.key} to={item.to} className={`user-nav-item ${item.active ? 'active' : ''}`}>
            <span className="user-nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </Link>
        ) : (
          <button key={item.key} type="button" className={`user-nav-item ${item.active ? 'active' : ''}`} onClick={item.onClick}>
            <span className="user-nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>

      <div className="user-sidebar-footer">
        <button type="button" className="btn" onClick={onLogout} style={{ width: '100%' }}>
          {t('dashboard.logout')}
        </button>
      </div>
    </aside>
  );
}
