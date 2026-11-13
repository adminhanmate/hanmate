import { useTranslation } from 'react-i18next';
import { isUserOnline } from '../../hooks/useAdminUsers';

export default function AdminOverview({
  user,
  users,
  stats,
  loadingList,
  onNavigate,
}) {
  const { t } = useTranslation();

  return (
    <section className="admin-overview">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">ADMIN DASHBOARD</span>
          <h1>
            {t('dashboard.admin.hello', {
              name: user?.fullName || 'Admin',
            })}
          </h1>
          <p>{t('dashboard.admin.systemDesc')}</p>
        </div>

        <span className="admin-role-chip">
          {t('common.roles.ADMIN')}
        </span>
      </div>

      <div className="admin-stat-grid">
        <button
          type="button"
          onClick={() => onNavigate('users', 'all')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon">👥</span>
          <span>
            <small>{t('dashboard.admin.totalUsers')}</small>
            <strong>{stats.total}</strong>
          </span>
          <em>→</em>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users', 'online')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon online">●</span>
          <span>
            <small>{t('dashboard.admin.online')}</small>
            <strong>{stats.online}</strong>
          </span>
          <em>→</em>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users', 'teacher')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon">🎓</span>
          <span>
            <small>{t('dashboard.admin.teacher')}</small>
            <strong>{stats.teachers}</strong>
          </span>
          <em>→</em>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users', 'locked')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon">🔒</span>
          <span>
            <small>{t('dashboard.admin.locked')}</small>
            <strong>{stats.locked}</strong>
          </span>
          <em>→</em>
        </button>
      </div>

      <div className="admin-overview-grid">
        <section className="admin-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>{t('dashboard.admin.recentUsers')}</h2>
              <p>{t('dashboard.admin.latestList')}</p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('users', 'all')}
            >
              {t('dashboard.admin.viewAll')}
            </button>
          </div>

          <div className="admin-mini-list">
            {users.slice(0, 6).map((item) => {
              const online = isUserOnline(item);

              return (
                <div className="admin-mini-row" key={item.id}>
                  <span className={`mini-avatar ${online ? 'online' : ''}`}>
                    {item.fullName?.charAt(0)?.toUpperCase() || '?'}
                  </span>

                  <div>
                    <strong>{item.fullName}</strong>
                    <small>{item.email}</small>
                  </div>

                  <span
                    className={`mini-status ${
                      online ? 'online' : 'offline'
                    }`}
                  >
                    {online
                      ? t('dashboard.admin.onlineStatus')
                      : t('dashboard.admin.offlineStatus')}
                  </span>
                </div>
              );
            })}

            {!users.length && !loadingList && (
              <p className="empty-state">
                {t('dashboard.admin.noUsers')}
              </p>
            )}

            {loadingList && (
              <p className="empty-state">
                {t('dashboard.admin.loadingData')}
              </p>
            )}
          </div>
        </section>

        <section className="admin-panel admin-quick-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>{t('dashboard.admin.quickAccess')}</h2>
              <p>{t('dashboard.admin.adminAreas')}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('users', 'all')}
          >
            <span>👥</span>
            <div>
              <strong>{t('dashboard.admin.manageUsers')}</strong>
              <small>{t('dashboard.admin.manageUsersDesc')}</small>
            </div>
            <b>→</b>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('courses')}
          >
            <span>📚</span>
            <div>
              <strong>{t('dashboard.admin.manageCourses')}</strong>
              <small>{t('dashboard.admin.manageCoursesDesc')}</small>
            </div>
            <b>→</b>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('security')}
          >
            <span>🔐</span>
            <div>
              <strong>{t('dashboard.admin.manageSecurity')}</strong>
              <small>{t('dashboard.admin.securityDesc')}</small>
            </div>
            <b>→</b>
          </button>
        </section>
      </div>
    </section>
  );
}
