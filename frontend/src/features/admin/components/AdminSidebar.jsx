import { useTranslation } from 'react-i18next';
import { ADMIN_USER_TABS } from '../config/adminNavigation';

export default function AdminSidebar({ activeUserTab, onSelectUserTab }) {
  const { t } = useTranslation();

  return (
    <aside className="admin-sub-sidebar">
      <div className="admin-sub-sidebar-title">
        <span>👥</span>

        <div>
          <strong>{t('common.nav.users')}</strong>
          <small>{t('dashboard.admin.manageUsersDesc')}</small>
        </div>
      </div>

      <nav className="admin-sub-nav" aria-label="User filters">
        {ADMIN_USER_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`admin-sub-item ${
              activeUserTab === item.key ? 'active' : ''
            }`}
            onClick={() => onSelectUserTab(item.key)}
          >
            <span aria-hidden="true">{item.icon}</span>
            {t(item.labelKey)}
          </button>
        ))}
      </nav>

      <div className="admin-sub-summary">
        <small>{t('dashboard.admin.systemDesc')}</small>
        <div>
          <span>●</span> {t('dashboard.admin.apiActive')}
        </div>
        <div>{t('dashboard.admin.onlineThreshold')}</div>
      </div>
    </aside>
  );
}
