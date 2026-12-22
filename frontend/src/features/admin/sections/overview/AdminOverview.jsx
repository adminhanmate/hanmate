import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ClipboardList, MonitorSmartphone, RefreshCw } from 'lucide-react';
import NavIcon from '../../../../components/common/NavIcon';
import { isUserOnline } from '../../hooks/useAdminUsers';
import DataLoader from '../../../../components/common/DataLoader';

export default function AdminOverview({
  user,
  users,
  stats,
  loadingList,
  sessionSummary,
  loadingSessionSummary,
  sessionSummaryError,
  onRefreshSessionSummary,
  error,
  onRefresh,
  onNavigate,
}) {
  const { t } = useTranslation();
  const chartMotionRef = useRef(null);
  const roleSegments = [
    { key: 'USER', label: t('common.roles.USER'), value: users.filter((item) => item.role === 'USER').length, color: 'var(--admin-chart-blue)' },
    { key: 'TEACHER', label: t('common.roles.TEACHER'), value: users.filter((item) => item.role === 'TEACHER').length, color: 'var(--admin-chart-violet)' },
    { key: 'ADMIN', label: t('common.roles.ADMIN'), value: users.filter((item) => item.role === 'ADMIN').length, color: 'var(--admin-chart-teal)' },
  ];
  const chartTotal = roleSegments.reduce((sum, item) => sum + item.value, 0);
  const circumference = 2 * Math.PI * 43;
  let roleOffset = 0;
  const statusSegments = [
    {
      key: 'online',
      label: t('dashboard.admin.online'),
      value: stats.online,
      color: 'var(--admin-chart-teal)',
    },
    {
      key: 'offline',
      label: t('dashboard.admin.offline'),
      value: Math.max(0, stats.total - stats.online),
      color: 'var(--admin-chart-muted)',
    },
  ];
  const accountSegments = [
    {
      key: 'active',
      label: t('dashboard.admin.activeStatus'),
      value: Math.max(0, stats.total - stats.locked),
      color: 'var(--admin-chart-blue)',
    },
    {
      key: 'locked',
      label: t('dashboard.admin.locked'),
      value: stats.locked,
      color: 'var(--admin-chart-amber)',
    },
  ];
  const chartAnimationKey = [
    ...roleSegments.map((segment) => segment.value),
    ...statusSegments.map((segment) => segment.value),
    ...accountSegments.map((segment) => segment.value),
  ].join(':');

  useEffect(() => {
    const chartRoot = chartMotionRef.current;
    if (!chartRoot || chartTotal === 0) return undefined;

    chartRoot.classList.remove('is-ready');
    let firstFrame;
    let readyFrame;

    firstFrame = requestAnimationFrame(() => {
      readyFrame = requestAnimationFrame(() => {
        chartRoot.classList.add('is-ready');
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      if (readyFrame) cancelAnimationFrame(readyFrame);
      chartRoot.classList.remove('is-ready');
    };
  }, [chartAnimationKey, chartTotal]);

  function renderBreakdown(segments, total) {
    return (
      <div className="admin-chart-breakdown">
        {segments.map((segment, index) => {
          const percent = total ? Math.round((segment.value / total) * 100) : 0;

          return (
            <div className="admin-chart-row" key={segment.key}>
              <div className="admin-chart-row-label">
                <span className="admin-chart-dot" style={{ '--chart-color': segment.color }} />
                <span>{segment.label}</span>
                <strong>{segment.value}</strong>
              </div>
              <div
                className="admin-chart-track"
                role="img"
                aria-label={`${segment.label}: ${segment.value} (${percent}%)`}
              >
                <span
                  className="admin-chart-fill"
                  style={{
                    '--bar-width': `${percent}%`,
                    '--chart-color': segment.color,
                    '--chart-order': index,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <section className="admin-overview">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">{t('dashboard.admin.brandSubtitle')}</span>
          <h1>
            {t('dashboard.admin.hello', {
              name: user?.fullName || 'Admin',
            })}
          </h1>
          <p>{t('dashboard.admin.systemDesc')}</p>
        </div>

        <span className="role-chip">
          {t('common.roles.ADMIN')}
        </span>
      </div>

      <div className="admin-stat-grid">
        <button
          type="button"
          onClick={() => onNavigate('users', 'all')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon" aria-hidden="true"><NavIcon icon="users" /></span>
          <span>
            <small>{t('dashboard.admin.totalUsers')}</small>
            <strong>{stats.total}</strong>
          </span>
          <em aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></em>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users', 'online')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon online" aria-hidden="true"><NavIcon icon="online" /></span>
          <span>
            <small>{t('dashboard.admin.online')}</small>
            <strong>{stats.online}</strong>
          </span>
          <em aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></em>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users', 'teacher')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon" aria-hidden="true"><NavIcon icon="graduation" /></span>
          <span>
            <small>{t('dashboard.admin.teacher')}</small>
            <strong>{stats.teachers}</strong>
          </span>
          <em aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></em>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('users', 'locked')}
          className="admin-stat-card"
        >
          <span className="admin-stat-icon" aria-hidden="true"><NavIcon icon="lock" /></span>
          <span>
            <small>{t('dashboard.admin.locked')}</small>
            <strong>{stats.locked}</strong>
          </span>
          <em aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></em>
        </button>
      </div>

      <section className="admin-panel admin-session-summary" aria-busy={loadingSessionSummary}>
        <div className="admin-panel-heading">
          <div>
            <h2>{t('dashboard.admin.sessionSummaryTitle')}</h2>
            <p>{t('dashboard.admin.sessionSummaryDescription')}</p>
          </div>
          <button
            type="button"
            onClick={onRefreshSessionSummary}
            disabled={loadingSessionSummary}
            aria-label={t('dashboard.admin.refresh')}
          >
            <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
            {t('dashboard.admin.refresh')}
          </button>
        </div>

        {sessionSummaryError ? (
          <div className="admin-session-summary-error" role="alert">
            <span>{sessionSummaryError}</span>
            <button type="button" onClick={onRefreshSessionSummary}>
              {t('dashboard.admin.tryAgain')}
            </button>
          </div>
        ) : (
          <div className="admin-session-summary-grid">
            {[
              {
                key: 'activeSessions',
                label: t('dashboard.admin.activeStudentSessions'),
                value: sessionSummary?.activeSessions,
                Icon: MonitorSmartphone,
              },
              {
                key: 'activeExams',
                label: t('dashboard.admin.activeStudentExams'),
                value: sessionSummary?.activeExams,
                Icon: ClipboardList,
              },
            ].map(({ key, label, value, Icon }) => (
              <button
                type="button"
                className="admin-session-summary-card"
                key={key}
                onClick={() => onNavigate('users', 'user')}
                aria-label={`${label}: ${loadingSessionSummary ? '—' : value ?? 0}`}
              >
                <span className="admin-session-summary-icon" aria-hidden="true">
                  <Icon size={16} strokeWidth={1.5} />
                </span>
                <span className="admin-session-summary-copy">
                  <small>{label}</small>
                  <strong>{loadingSessionSummary ? '—' : value ?? 0}</strong>
                </span>
                <b aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></b>
              </button>
            ))}
          </div>
        )}
      </section>

      <div ref={chartMotionRef} className="admin-chart-grid chart-motion" aria-busy={loadingList}>
        <section className="admin-panel admin-chart-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>{t('dashboard.admin.chartRolesTitle')}</h2>
              <p>{t('dashboard.admin.chartRolesSubtitle')}</p>
            </div>
          </div>

          {error && !users.length ? (
            <div className="admin-chart-empty admin-chart-error" role="alert">
              <span>{t('dashboard.admin.loadFailed')}</span>
              <button type="button" onClick={onRefresh}>{t('dashboard.admin.tryAgain')}</button>
            </div>
          ) : loadingList && !users.length ? (
            <DataLoader className="admin-chart-empty" label={t('dashboard.admin.loadingData')} />
          ) : chartTotal === 0 ? (
            <p className="admin-chart-empty">{t('dashboard.admin.chartEmpty')}</p>
          ) : (
            <div className="admin-role-chart-content">
              <div className="admin-donut-wrap">
                <svg className="admin-donut" viewBox="0 0 120 120" role="img" aria-label={t('dashboard.admin.chartRolesTitle')}>
                  <circle className="admin-donut-track" cx="60" cy="60" r="43" />
                  <g transform="rotate(-90 60 60)">
                    {roleSegments.map((segment, index) => {
                      if (segment.value <= 0) return null;

                      const fraction = segment.value / chartTotal;
                      const dash = fraction * circumference;
                      const offset = roleOffset;
                      roleOffset += dash;

                      return (
                        <circle
                          className="admin-donut-segment"
                          key={segment.key}
                          cx="60"
                          cy="60"
                          r="43"
                          stroke={segment.color}
                          style={{
                            '--donut-circumference': circumference,
                            '--donut-dash': dash,
                            '--donut-gap': circumference - dash,
                            '--donut-offset': -offset,
                            '--chart-order': index,
                          }}
                        />
                      );
                    })}
                  </g>
                  <text className="admin-donut-total" x="60" y="57">{chartTotal}</text>
                  <text className="admin-donut-caption" x="60" y="73">{t('dashboard.admin.totalUsers')}</text>
                </svg>
              </div>
              <ul className="admin-chart-legend">
                {roleSegments.map((segment) => (
                  <li key={segment.key}>
                    <span className="admin-chart-dot" style={{ '--chart-color': segment.color }} />
                    <span>{segment.label}</span>
                    <strong>{segment.value}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="admin-panel admin-chart-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>{t('dashboard.admin.chartStatusTitle')}</h2>
              <p>{t('dashboard.admin.chartStatusSubtitle')}</p>
            </div>
          </div>

          {error && !users.length ? (
            <div className="admin-chart-empty admin-chart-error" role="alert">
              <span>{t('dashboard.admin.loadFailed')}</span>
              <button type="button" onClick={onRefresh}>{t('dashboard.admin.tryAgain')}</button>
            </div>
          ) : loadingList && !users.length ? (
            <DataLoader className="admin-chart-empty" label={t('dashboard.admin.loadingData')} />
          ) : stats.total === 0 ? (
            <p className="admin-chart-empty">{t('dashboard.admin.chartEmpty')}</p>
          ) : (
            <div className="admin-status-charts">
              <h3>{t('dashboard.admin.chartPresence')}</h3>
              {renderBreakdown(statusSegments, stats.total)}
              <h3>{t('dashboard.admin.chartAccounts')}</h3>
              {renderBreakdown(accountSegments, stats.total)}
              <p className="admin-chart-note">{t('dashboard.admin.chartSnapshotNote')}</p>
            </div>
          )}
        </section>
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
              <DataLoader compact label={t('dashboard.admin.loadingData')} />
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
            <span aria-hidden="true"><NavIcon icon="users" /></span>
            <div>
              <strong>{t('dashboard.admin.manageUsers')}</strong>
              <small>{t('dashboard.admin.manageUsersDesc')}</small>
            </div>
            <b aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></b>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('courses')}
          >
            <span aria-hidden="true"><NavIcon icon="book" /></span>
            <div>
              <strong>{t('dashboard.admin.manageCourses')}</strong>
              <small>{t('dashboard.admin.manageCoursesDesc')}</small>
            </div>
            <b aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></b>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('security')}
          >
            <span aria-hidden="true"><NavIcon icon="lock" /></span>
            <div>
              <strong>{t('dashboard.admin.manageSecurity')}</strong>
              <small>{t('dashboard.admin.securityDesc')}</small>
            </div>
            <b aria-hidden="true"><ArrowRight size={16} strokeWidth={1.5} /></b>
          </button>
        </section>
      </div>
    </section>
  );
}
