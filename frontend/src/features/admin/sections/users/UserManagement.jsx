import { useTranslation } from 'react-i18next';
import {
  formatDateTime,
  formatOfflineDuration,
  isUserOnline,
} from '../../hooks/useAdminUsers';

const AUTH_PROVIDERS = {
  LOCAL: 'authLocal',
  GOOGLE: 'authGoogle',
};

const ROLES = ['USER', 'TEACHER', 'ADMIN'];

export default function UserManagement({
  user,
  filteredUsers,
  loadingList,
  error,
  keyword,
  setKeyword,
  roleFilter,
  setRoleFilter,
  refreshUsers,
  handleRoleChange,
  handleToggleStatus,
  handleDelete,
  handleToggleExamLock,
}) {
  const { t, i18n } = useTranslation();

  return (
    <section className="admin-users-section">
      <div className="admin-page-heading compact">
        <div>
          <span className="admin-eyebrow">ACCOUNT MANAGEMENT</span>
          <h1>{t('dashboard.admin.manageUsers')}</h1>
          <p>
            {t('dashboard.admin.accountsInList', {
              count: filteredUsers.length,
            })}
          </p>
        </div>

        <button
          type="button"
          className="admin-refresh"
          onClick={refreshUsers}
        >
          ↻ {t('dashboard.admin.refresh')}
        </button>
      </div>

      {error && <div className="admin-error">{error}</div>}

      <div className="admin-toolbar">
        <label className="admin-search">
          <span>⌕</span>

          <input
            type="search"
            placeholder={t('dashboard.admin.searchPlaceholder')}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
        </label>

        <select
          value={roleFilter}
          onChange={(event) => setRoleFilter(event.target.value)}
          aria-label={t('dashboard.admin.allRoles')}
        >
          <option value="">
            {t('dashboard.admin.allRoles')}
          </option>

          {ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </div>

      <div className="admin-table-card">
        {loadingList ? (
          <p className="empty-state">
            {t('dashboard.admin.loading')}
          </p>
        ) : filteredUsers.length === 0 ? (
          <p className="empty-state">
            {t('dashboard.admin.empty')}
          </p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-users-table">
              <thead>
                <tr>
                  <th>{t('dashboard.admin.tableUser')}</th>
                  <th>{t('dashboard.admin.tableLogin')}</th>
                  <th>{t('dashboard.admin.tableStatus')}</th>
                  <th>{t('dashboard.admin.tableRole')}</th>
                  <th>{t('dashboard.admin.tableLastLogin')}</th>
                  <th>{t('dashboard.admin.tableOffline')}</th>
                  <th>{t('dashboard.admin.tableActions')}</th>
                </tr>
              </thead>

              <tbody>
                {filteredUsers.map((item) => {
                  const online = isUserOnline(item);
                  const isCurrentUser = item.id === user?.id;
                  const isManageable =
                    !isCurrentUser && item.role !== 'ADMIN';

                  return (
                    <tr
                      key={item.id}
                      className={isCurrentUser ? 'is-you' : ''}
                    >
                      <td>
                        <div className="table-user">
                          <span
                            className={`table-avatar ${
                              online ? 'online' : ''
                            }`}
                          >
                            {item.fullName
                              ?.charAt(0)
                              ?.toUpperCase() || '?'}
                          </span>

                          <div>
                            <strong>
                              {item.fullName}

                              {isCurrentUser && (
                                <span className="you-tag">
                                  {t('dashboard.admin.you')}
                                </span>
                              )}
                            </strong>

                            <small>{item.email}</small>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="auth-provider">
                          {item.authProvider
                            ? t(
                                `dashboard.admin.${
                                  AUTH_PROVIDERS[item.authProvider] ||
                                  'authLocal'
                                }`
                              )
                            : item.authProvider}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`status-pill ${
                            online ? 'enabled' : 'disabled'
                          }`}
                        >
                          {online
                            ? `● ${t(
                                'dashboard.admin.onlineStatus'
                              )}`
                            : `○ ${t(
                                'dashboard.admin.offlineStatus'
                              )}`}
                        </span>

                        <span
                          className={`account-status ${
                            item.enabled ? 'active' : 'locked'
                          }`}
                        >
                          {item.enabled
                            ? t('dashboard.admin.activeStatus')
                            : t('dashboard.admin.lockedStatus')}
                        </span>
                      </td>

                      <td>
                        {isCurrentUser ? (
                          <span
                            className={`role-badge role-${item.role.toLowerCase()}`}
                          >
                            {item.role} 🔒
                          </span>
                        ) : (
                          <select
                            className="role-select"
                            value={item.role}
                            onChange={(event) =>
                              handleRoleChange(
                                item.id,
                                event.target.value
                              )
                            }
                          >
                            {ROLES.map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>

                      <td>
                        {formatDateTime(
                          item.lastLoginAt,
                          i18n.language
                        )}
                      </td>

                      <td>
                        {online
                          ? '—'
                          : formatOfflineDuration(
                              item.lastSeenAt,
                              t
                            )}
                      </td>

                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="table-action"
                            disabled={!isManageable}
                            onClick={() =>
                              handleToggleStatus(item)
                            }
                          >
                            {item.enabled
                              ? t('dashboard.admin.lock')
                              : t('dashboard.admin.unlock')}
                          </button>

                          <button
                            type="button"
                            className="table-action danger"
                            disabled={!isManageable}
                            onClick={() => handleDelete(item)}
                          >
                            {t('dashboard.admin.delete')}
                          </button>

                          {item.role === 'USER' && (
                            <button
                              type="button"
                              className={`table-action ${
                                item.examLocked
                                  ? 'primary'
                                  : 'warning'
                              }`}
                              onClick={() =>
                                handleToggleExamLock(item)
                              }
                            >
                              {item.examLocked
                                ? t('dashboard.admin.openExam')
                                : t('dashboard.admin.lockExam')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
