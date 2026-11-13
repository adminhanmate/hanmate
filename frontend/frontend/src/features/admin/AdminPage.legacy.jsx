import './AdminPage.css';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import {
  getAllUsersApi,
  updateUserRoleApi,
  setUserStatusApi,
  setUserExamLockApi,
  deleteUserApi,
} from '../../features/admin/admin.api';
import ThemeToggle from '../../components/common/ThemeToggle';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import CourseManagementPage from '../../features/courses/pages/CourseManagementPage';
import UserPreviewPage from '../user/UserPreviewPage';

const ROLES = ['USER', 'TEACHER', 'ADMIN'];
const AUTH_PROVIDERS = { LOCAL: 'authLocal', GOOGLE: 'authGoogle' };
const ONLINE_THRESHOLD_MS = 10 * 60 * 1000;

function isUserOnline(user) {
  return Boolean(
    user.enabled &&
    user.lastSeenAt &&
    Date.now() - new Date(user.lastSeenAt).getTime() <= ONLINE_THRESHOLD_MS
  );
}

function formatDateTime(value, language) { return value ? new Date(value).toLocaleString(language || 'vi-VN') : '—'; }

function formatOfflineDuration(value, t) {
  if (!value) return '—';
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return t('dashboard.teacher.justOffline');
  if (minutes < 60) return `${minutes} ${t('dashboard.teacher.minutes')}`;
  const hours = Math.floor(minutes / 60); const mins = minutes % 60;
  if (hours < 24) return `${hours} ${t('dashboard.teacher.hours')}${mins ? ` ${mins} ${t('dashboard.teacher.minutes')}` : ''}`;
  const days = Math.floor(hours / 24); return `${days} ${t('dashboard.teacher.days')}${hours % 24 ? ` ${hours % 24} ${t('dashboard.teacher.hours')}` : ''}`;
}

export default function AdminPage() {
  const { t, i18n } = useTranslation();
  const { user, accessToken, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [activeSection, setActiveSection] = useState('overview');
  const [activeUserTab, setActiveUserTab] = useState('all');
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const mainNavItems = [
    { key: 'overview', label: t('dashboard.admin.overview'), icon: '▦' },
    { key: 'users', label: t('common.nav.users'), icon: '👥' },
    { key: 'courses', label: t('common.nav.courses'), icon: '📚' },
    { key: 'preview', label: t('dashboard.admin.previewUser'), icon: '👀' },
  ];

  const initials = user?.fullName?.trim()?.split(/\s+/).slice(-2).map((x) => x[0]).join('').toUpperCase() || 'A';

  useEffect(() => {
    if (location.pathname === '/admin') return;
    setActiveSection('overview');
  }, [location.pathname]);

  async function loadUsers(filters = {}) {
    setLoadingList(true);
    setError('');
    try {
      const data = await getAllUsersApi(accessToken, filters);
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    loadUsers({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeSection !== 'users') return;
    const timer = setTimeout(() => {
      loadUsers({ role: roleFilter, keyword });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword, roleFilter, activeSection]);

  useEffect(() => {
    const timer = setInterval(() => {
      loadUsers({ role: roleFilter, keyword });
    }, 10 * 60 * 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFilter, keyword]);

  async function refreshUsers() {
    await loadUsers({ role: roleFilter, keyword });
  }

  async function handleRoleChange(userId, newRole) {
    setError('');
    try {
      await updateUserRoleApi(accessToken, userId, newRole);
      await refreshUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleStatus(targetUser) {
    setError('');
    try {
      await setUserStatusApi(accessToken, targetUser.id, !targetUser.enabled);
      await refreshUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(targetUser) {
    setError('');
    const confirmed = window.confirm(
      t('dashboard.admin.confirmDelete', {
        name: targetUser.fullName,
        email: targetUser.email,
      })
    );
    if (!confirmed) return;

    try {
      await deleteUserApi(accessToken, targetUser.id);
      await refreshUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleToggleExamLock(targetUser) {
    setError('');
    try {
      await setUserExamLockApi(accessToken, targetUser.id, !targetUser.examLocked);
      await refreshUsers();
    } catch (err) {
      setError(err.message);
    }
  }

  function selectSection(item) {
    setActiveSection(item.key);
    if (item.key === 'users') setActiveUserTab('all');
  }

  const filteredUsers = useMemo(() => {
    if (activeSection !== 'users') return users;
    if (activeUserTab === 'online') return users.filter(isUserOnline);
    if (activeUserTab === 'offline') return users.filter((u) => !isUserOnline(u));
    if (activeUserTab === 'teacher') return users.filter((u) => u.role === 'TEACHER');
    if (activeUserTab === 'user') return users.filter((u) => u.role === 'USER');
    if (activeUserTab === 'locked') return users.filter((u) => !u.enabled);
    return users;
  }, [users, activeSection, activeUserTab]);

  const stats = useMemo(() => ({
    total: users.length,
    online: users.filter(isUserOnline).length,
    teachers: users.filter((u) => u.role === 'TEACHER').length,
    locked: users.filter((u) => !u.enabled).length,
  }), [users]);

  const userSubItems = [
    { key: 'all', label: t('dashboard.admin.all'), icon: '👥' },
    { key: 'online', label: t('dashboard.admin.online'), icon: '🟢' },
    { key: 'offline', label: t('dashboard.admin.offline'), icon: '⚪' },
    { key: 'user', label: t('dashboard.admin.user'), icon: '👤' },
    { key: 'teacher', label: t('dashboard.admin.teacher'), icon: '🎓' },
    { key: 'locked', label: t('dashboard.admin.locked'), icon: '🔒' },
  ];

  return (
    <div className={`admin-page ${activeSection !== 'overview' ? 'has-admin-sidebar' : ''}`}>
      <header className="admin-header">
        {/* ================================
      BRAND
      ================================ */}
        <button
          type="button"
          className="admin-brand"
          onClick={() => setActiveSection('overview')}
          aria-label="HanMet Admin"
        >
          <span className="admin-brand-logo">
            H
          </span>

          <span className="admin-brand-info">
            <strong>HanMet</strong>
            <small>Administration</small>
          </span>
        </button>

        {/* ================================
      MAIN NAVIGATION
      ================================ */}
        <nav
          className="admin-main-nav"
          aria-label="Admin navigation"
        >
          {mainNavItems.map((item) => {
            const isActive = activeSection === item.key;

            return (
              <button
                key={item.key}
                type="button"
                className={`admin-main-nav-item ${isActive ? 'active' : ''
                  }`}
                onClick={() => selectSection(item)}
                aria-current={isActive ? 'page' : undefined}
              >
                <span
                  className="admin-main-nav-icon"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>

                <span className="admin-main-nav-label">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* ================================
      RIGHT ACTIONS
      ================================ */}
        <div className="admin-header-actions">

          {/* Language */}
          <div className="admin-header-tool">
            <LanguageSwitcher />
          </div>

          {/* Theme */}
          <div className="admin-header-tool">
            <ThemeToggle />
          </div>

          {/* Account */}
          <button
            type="button"
            className="admin-account"
            onClick={() => navigate('/security')}
            title={t('dashboard.admin.accountTitle')}
          >
            <span className="admin-avatar">
              {initials}
            </span>

            <span className="admin-account-text">
              <strong>
                {user?.fullName || 'Admin'}
              </strong>

              <small>
                ADMIN
              </small>
            </span>

            <span
              className="admin-account-arrow"
              aria-hidden="true"
            >
              ›
            </span>
          </button>

          {/* Logout */}
          <button
            type="button"
            className="admin-logout"
            onClick={logout}
          >
            <span
              className="admin-logout-icon"
              aria-hidden="true"
            >
              ↪
            </span>

            <span>
              {t('dashboard.logout')}
            </span>
          </button>
        </div>
      </header>

      <div className="admin-body">
        {activeSection === 'users' && (
          <aside className="admin-sub-sidebar">
            <div className="admin-sub-sidebar-title">
              <span>👥</span>
              <div>
                <strong>{t('common.nav.users')}</strong>
                <small>{t('dashboard.admin.manageUsersDesc')}</small>
              </div>
            </div>
            <nav className="admin-sub-nav">
              {userSubItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`admin-sub-item ${activeUserTab === item.key ? 'active' : ''}`}
                  onClick={() => setActiveUserTab(item.key)}
                >
                  <span>{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="admin-sub-summary">
              <small>{t('dashboard.admin.systemDesc')}</small>
              <div><span>●</span> {t('dashboard.admin.apiActive')}</div>
              <div>{t('dashboard.admin.onlineThreshold')}</div>
            </div>
          </aside>
        )}

        <main className="admin-content">
          {activeSection === 'overview' && (
            <section className="admin-overview">
              <div className="admin-page-heading">
                <div>
                  <span className="admin-eyebrow">ADMIN DASHBOARD</span>
                  <h1>{t('dashboard.admin.hello', { name: user?.fullName || 'Admin' })}</h1>
                  <p>{t('dashboard.admin.systemDesc')}</p>
                </div>
                <span className="admin-role-chip">{t('common.roles.ADMIN')}</span>
              </div>

              <div className="admin-stat-grid">
                <button type="button" onClick={() => setActiveSection('users')} className="admin-stat-card">
                  <span className="admin-stat-icon">👥</span>
                  <span><small>{t('dashboard.admin.totalUsers')}</small><strong>{stats.total}</strong></span>
                  <em>→</em>
                </button>
                <button type="button" onClick={() => { setActiveSection('users'); setActiveUserTab('online'); }} className="admin-stat-card">
                  <span className="admin-stat-icon online">●</span>
                  <span><small>{t('dashboard.admin.online')}</small><strong>{stats.online}</strong></span>
                  <em>→</em>
                </button>
                <button type="button" onClick={() => { setActiveSection('users'); setActiveUserTab('teacher'); }} className="admin-stat-card">
                  <span className="admin-stat-icon">🎓</span>
                  <span><small>{t('dashboard.admin.teacher')}</small><strong>{stats.teachers}</strong></span>
                  <em>→</em>
                </button>
                <button type="button" onClick={() => { setActiveSection('users'); setActiveUserTab('locked'); }} className="admin-stat-card">
                  <span className="admin-stat-icon">🔒</span>
                  <span><small>{t('dashboard.admin.locked')}</small><strong>{stats.locked}</strong></span>
                  <em>→</em>
                </button>
              </div>

              <div className="admin-overview-grid">
                <section className="admin-panel">
                  <div className="admin-panel-heading">
                    <div><h2>{t('dashboard.admin.recentUsers')}</h2><p>{t('dashboard.admin.latestList')}</p></div>
                    <button type="button" onClick={() => setActiveSection('users')}>{t('dashboard.admin.viewAll')}</button>
                  </div>
                  <div className="admin-mini-list">
                    {users.slice(0, 6).map((u) => (
                      <div className="admin-mini-row" key={u.id}>
                        <span className={`mini-avatar ${isUserOnline(u) ? 'online' : ''}`}>{u.fullName?.charAt(0)?.toUpperCase() || '?'}</span>
                        <div><strong>{u.fullName}</strong><small>{u.email}</small></div>
                        <span className={`mini-status ${isUserOnline(u) ? 'online' : 'offline'}`}>{isUserOnline(u) ? t('dashboard.admin.onlineStatus') : t('dashboard.admin.offlineStatus')}</span>
                      </div>
                    ))}
                    {!users.length && !loadingList && <p className="empty-state">{t('dashboard.admin.noUsers')}</p>}
                    {loadingList && <p className="empty-state">{t('dashboard.admin.loadingData')}</p>}
                  </div>
                </section>

                <section className="admin-panel admin-quick-panel">
                  <div className="admin-panel-heading"><div><h2>{t('dashboard.admin.quickAccess')}</h2><p>{t('dashboard.admin.adminAreas')}</p></div></div>
                  <button type="button" onClick={() => setActiveSection('users')}><span>👥</span><div><strong>{t('dashboard.admin.manageUsers')}</strong><small>{t('dashboard.admin.manageUsersDesc')}</small></div><b>→</b></button>
                  <button type="button" onClick={() => setActiveSection('courses')}><span>📚</span><div><strong>{t('dashboard.admin.manageCourses')}</strong><small>{t('dashboard.admin.manageCoursesDesc')}</small></div><b>→</b></button>
                  <button type="button" onClick={() => navigate('/security')}><span>🔐</span><div><strong>{t('dashboard.admin.manageSecurity')}</strong><small>{t('dashboard.admin.securityDesc')}</small></div><b>→</b></button>
                </section>
              </div>
            </section>
          )}

          {activeSection === 'users' && (
            <section className="admin-users-section">
              <div className="admin-page-heading compact">
                <div>
                  <span className="admin-eyebrow">ACCOUNT MANAGEMENT</span>
                  <h1>{t('dashboard.admin.manageUsers')}</h1>
                  <p>{t('dashboard.admin.accountsInList', { count: filteredUsers.length })}</p>
                </div>
                <button type="button" className="admin-refresh" onClick={refreshUsers}>↻ {t('dashboard.admin.refresh')}</button>
              </div>

              {error && <div className="admin-error">{error}</div>}

              <div className="admin-toolbar">
                <label className="admin-search"><span>⌕</span><input type="search" placeholder={t('dashboard.admin.searchPlaceholder')} value={keyword} onChange={(e) => setKeyword(e.target.value)} /></label>
                <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
                  <option value="">{t('dashboard.admin.allRoles')}</option>
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              <div className="admin-table-card">
                {loadingList ? <p className="empty-state">{t('dashboard.admin.loading')}</p> : filteredUsers.length === 0 ? <p className="empty-state">{t('dashboard.admin.empty')}</p> : (
                  <div className="admin-table-scroll">
                    <table className="admin-users-table">
                      <thead><tr><th>{t('dashboard.admin.tableUser')}</th><th>{t('dashboard.admin.tableLogin')}</th><th>{t('dashboard.admin.tableStatus')}</th><th>{t('dashboard.admin.tableRole')}</th><th>{t('dashboard.admin.tableLastLogin')}</th><th>{t('dashboard.admin.tableOffline')}</th><th>{t('dashboard.admin.tableActions')}</th></tr></thead>
                      <tbody>
                        {filteredUsers.map((u) => {
                          const online = isUserOnline(u);
                          const isCurrentUser = u.id === user.id;
                          const isManageable = !isCurrentUser && u.role !== 'ADMIN';
                          return (
                            <tr key={u.id} className={isCurrentUser ? 'is-you' : ''}>
                              <td><div className="table-user"><span className={`table-avatar ${online ? 'online' : ''}`}>{u.fullName?.charAt(0)?.toUpperCase() || '?'}</span><div><strong>{u.fullName}{isCurrentUser && <span className="you-tag">{t('dashboard.admin.you')}</span>}</strong><small>{u.email}</small></div></div></td>
                              <td><span className="auth-provider">{u.authProvider ? t(`dashboard.admin.${AUTH_PROVIDERS[u.authProvider] || 'authLocal'}`) : u.authProvider}</span></td>
                              <td><span className={`status-pill ${online ? 'enabled' : 'disabled'}`}>{online ? `● ${t('dashboard.admin.onlineStatus')}` : `○ ${t('dashboard.admin.offlineStatus')}`}</span><span className={`account-status ${u.enabled ? 'active' : 'locked'}`}>{u.enabled ? t('dashboard.admin.activeStatus') : t('dashboard.admin.lockedStatus')}</span></td>
                              <td>{isCurrentUser ? <span className={`role-badge role-${u.role.toLowerCase()}`}>{u.role} 🔒</span> : <select className="role-select" value={u.role} onChange={(e) => handleRoleChange(u.id, e.target.value)}>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select>}</td>
                              <td>{formatDateTime(u.lastLoginAt, i18n.language)}</td>
                              <td>{online ? '—' : formatOfflineDuration(u.lastSeenAt, t)}</td>
                              <td><div className="row-actions"><button type="button" className="table-action" disabled={!isManageable} onClick={() => handleToggleStatus(u)}>{u.enabled ? t('dashboard.admin.lock') : t('dashboard.admin.unlock')}</button><button type="button" className="table-action danger" disabled={!isManageable} onClick={() => handleDelete(u)}>{t('dashboard.admin.delete')}</button>{u.role === 'USER' && <button type="button" className={`table-action ${u.examLocked ? 'primary' : 'warning'}`} onClick={() => handleToggleExamLock(u)}>{u.examLocked ? t('dashboard.admin.openExam') : t('dashboard.admin.lockExam')}</button>}</div></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {activeSection === 'courses' && (
            <section className="admin-main-module admin-course-module">
              <CourseManagementPage embedded />
            </section>
          )}

          {activeSection === 'preview' && (
            <section className="admin-main-module admin-preview-module">
              <UserPreviewPage embedded />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
