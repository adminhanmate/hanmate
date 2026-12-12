import { useTranslation } from 'react-i18next';
import { Circle, CircleDot, GraduationCap, LockKeyhole, UserRound, UsersRound } from 'lucide-react';
import { ADMIN_USER_TABS } from '../config/adminNavigation';

const TAB_ICONS = {
  all: UsersRound,
  online: CircleDot,
  offline: Circle,
  user: UserRound,
  teacher: GraduationCap,
  locked: LockKeyhole,
};

export default function AdminSidebar({ activeUserTab, onSelectUserTab }) {
  const { t } = useTranslation();

  return (
    <aside className="admin-sub-sidebar">
      <div className="admin-sub-sidebar-title">
        <span className="admin-sub-sidebar-title-icon" aria-hidden="true"><UsersRound size={16} strokeWidth={1.5} /></span>

        <div>
          <strong>{t('common.nav.users')}</strong>
          <small>{t('dashboard.admin.manageUsersDesc')}</small>
        </div>
      </div>

      <nav className="admin-sub-nav" aria-label="User filters">
        {ADMIN_USER_TABS.map((item) => {
          const Icon = TAB_ICONS[item.key];

          return (
            <button
              key={item.key}
              type="button"
              className={`admin-sub-item ${
                activeUserTab === item.key ? 'active' : ''
              }`}
              onClick={() => onSelectUserTab(item.key)}
            >
              <span className="admin-sub-item-icon" aria-hidden="true">
                {Icon ? <Icon size={16} strokeWidth={1.5} /> : null}
              </span>
              {t(item.labelKey)}
            </button>
          );
        })}
      </nav>

      <div className="admin-sub-summary">
        <small>{t('dashboard.admin.systemDesc')}</small>
        <div>
          <span className="admin-api-status-dot" aria-hidden="true" /> {t('dashboard.admin.apiActive')}
        </div>
        <div>{t('dashboard.admin.onlineThreshold')}</div>
      </div>
    </aside>
  );
}
