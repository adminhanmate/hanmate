import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DashboardSecurityLink from './DashboardSecurityLink';

export default function DashboardSidebar({ brandSubtitle, navItems = [] }) {
  const { t } = useTranslation();

  return (
    <aside className="user-sidebar">
      <div className="user-sidebar-brand">
        <div>
          <strong>{t('header.appName')}</strong>
          <p className="user-sidebar-sub">{brandSubtitle}</p>
        </div>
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

      <DashboardSecurityLink className="dashboard-profile-button-mobile" />
    </aside>
  );
}
