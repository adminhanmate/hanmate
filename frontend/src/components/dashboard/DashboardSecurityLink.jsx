import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';

export default function DashboardSecurityLink({ className = '' }) {
  const { t } = useTranslation();
  const { user } = useAuth();

  const initials = useMemo(() => (
    user?.fullName?.trim()?.split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase() || 'U'
  ), [user?.fullName]);

  return (
    <Link
      to="/security"
      className={`dashboard-profile-button ${className}`.trim()}
      title={t('profile.security')}
      aria-label={t('profile.security')}
    >
      <span className="dashboard-profile-avatar">
        {initials}
        {user?.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
      </span>
      <span className="dashboard-profile-label">{t('profile.security')}</span>
    </Link>
  );
}
