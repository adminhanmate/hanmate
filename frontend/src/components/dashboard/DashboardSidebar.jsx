import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import NavIcon from '../common/NavIcon';

export default function DashboardSidebar({ navItems = [] }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const displayName = user?.username
    || user?.loginName
    || user?.fullName
    || user?.email?.split('@')[0]
    || t('header.appName');
  const avatarUrl = user?.avatarUrl || user?.photoURL || user?.picture || user?.avatar;
  const initials = displayName.trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase();

  return (
    <div className="user-sidebar">
      <Link
        to="/security"
        className="user-sidebar-brand user-account-brand"
        title={t('profile.security')}
        aria-label={`${displayName} — ${t('profile.security')}`}
      >
        <span className="user-account-avatar" aria-hidden="true">
          <span>{initials || 'U'}</span>
          {avatarUrl && <img src={avatarUrl} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
        </span>
        <div>
          <strong title={displayName}>{displayName}</strong>
          <p className="user-sidebar-sub">{t('profile.security')}</p>
        </div>
      </Link>

      <nav className="user-nav" aria-label={t('header.menu')}>
        {navItems.map((item) => item.to ? (
          <Link key={item.key} to={item.to} className={`user-nav-item ${item.active ? 'active' : ''}`}>
            <span className="user-nav-icon" aria-hidden="true"><NavIcon icon={item.icon} /></span>
            {item.label}
          </Link>
        ) : (
          <button key={item.key} type="button" className={`user-nav-item ${item.active ? 'active' : ''}`} onClick={item.onClick}>
            <span className="user-nav-icon" aria-hidden="true"><NavIcon icon={item.icon} /></span>
            {item.label}
            {item.status && <span className="user-nav-status">{item.status}</span>}
          </button>
        ))}
      </nav>

      {/* Vai trò hiện ở góc phải header (thay cho nhãn trên từng trang). */}
      {user?.role && (
        <span className={`header-role-chip header-role-${String(user.role).toLowerCase()}`}>
          {t(`common.roles.${user.role}`)}
        </span>
      )}
    </div>
  );
}
