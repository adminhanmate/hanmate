import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  ChevronRight,
  Database,
  Eye,
  LayoutDashboard,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { ADMIN_MAIN_NAV } from '../config/adminNavigation';

const NAV_ICONS = {
  overview: LayoutDashboard,
  users: UsersRound,
  courses: BookOpen,
  preview: Eye,
  'ai-data': Database,
};

export default function AdminHeader({ activeSection, onSelectSection }) {
  const { t } = useTranslation();
  const { user } = useAuth();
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
          <span className="admin-avatar">
            {initials}
            {user?.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
          </span>

          <span className="admin-account-text">
            <strong>{user?.fullName || 'Admin'}</strong>
            <small>ADMIN</small>
          </span>

          <span className="admin-account-arrow" aria-hidden="true">
            <ChevronRight size={17} strokeWidth={2.2} />
          </span>
        </button>

        <nav className="admin-main-nav" aria-label="Admin navigation">
          {ADMIN_MAIN_NAV.map((item) => {
            const isActive = activeSection === item.key;
            const Icon = NAV_ICONS[item.key];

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
                  {Icon ? <Icon size={18} strokeWidth={2.2} /> : null}
                </span>

                <span className="admin-main-nav-label">
                  {t(item.labelKey)}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
