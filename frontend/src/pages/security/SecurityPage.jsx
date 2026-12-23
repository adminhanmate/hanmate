import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import { isRecentlyOnline, parsePresenceTimestamp } from '../../features/auth/presence';
import { changePasswordApi, changeFullNameApi, changeAvatarApi, deleteAccountApi, loginSessionsApi } from '../../features/auth/auth.api';
import LoginActivity from './LoginActivity';
import { buildTeacherMobileTabs, buildUserMobileTabs } from '../../components/dashboard/dashboard.config';
import { getHomePathForRole } from '../../app/routing/roleHome';
import DashboardShell from '../../layouts/DashboardShell';
import './SecurityPage.css';
import PasswordInput from '../../components/common/PasswordInput';
import LanguageSwitcher from '../../components/common/LanguageSwitcher';
import ThemeToggle from '../../components/common/ThemeToggle';
import GoogleLoginButton from '../../features/auth/components/GoogleLoginButton';
import { Check } from 'lucide-react';
import NavIcon from '../../components/common/NavIcon';

// Kênh liên hệ quản trị viên (Facebook).
const ADMIN_CONTACT_URL = 'https://www.facebook.com/hvhai0810';

function formatDateTime(value, language) {
  const timestamp = parsePresenceTimestamp(value);
  if (timestamp === null) return '—';
  const locale = language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'vi-VN';
  return new Date(timestamp).toLocaleString(locale);
}

function getOnlineState(lastSeenAt, labels, now) {
  if (parsePresenceTimestamp(lastSeenAt) === null) {
    return { online: false, label: labels.unknown };
  }
  const online = isRecentlyOnline(lastSeenAt, now);
  return { online, label: online ? labels.online : labels.offline };
}

function formatOfflineDuration(value, t) {
  const timestamp = parsePresenceTimestamp(value);
  if (timestamp === null) return '—';
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return t('security.justOffline');
  if (minutes < 60) return t('security.minutes', { count: minutes });
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24) return mins ? t('security.hoursMinutes', { hours, minutes: mins }) : t('security.hours', { count: hours });
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours ? t('security.daysHours', { days, hours: remainingHours }) : t('security.days', { count: days });
}

export default function SecurityPage() {
  const { t, i18n } = useTranslation();
  const { user, accessToken, logout, clearLocalSession, updateUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Cho phép mở thẳng một mục qua link, ví dụ /security?section=devices.
  const [activeSection, setActiveSection] = useState(() => (
    ['activity', 'devices'].includes(searchParams.get('section')) ? searchParams.get('section') : 'account'
  ));
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [fullNameSubmitting, setFullNameSubmitting] = useState(false);
  const [fullNameError, setFullNameError] = useState('');
  const [fullNameSuccess, setFullNameSuccess] = useState('');
  const [avatarSubmitting, setAvatarSubmitting] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarSuccess, setAvatarSuccess] = useState('');
  const avatarInputRef = useRef(null);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [clock, setClock] = useState(Date.now());
  // Backend không trả lastLoginAt trong hồ sơ: lấy thời điểm đăng nhập mới nhất từ danh sách phiên.
  const [latestLoginAt, setLatestLoginAt] = useState(null);

  useEffect(() => setFullName(user?.fullName || ''), [user?.fullName]);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (activeSection !== 'activity' || !accessToken) return undefined;
    let cancelled = false;
    loginSessionsApi(accessToken)
      .then(({ sessions }) => {
        if (cancelled) return;
        const latest = sessions
          .map((session) => ({ value: session.loginAt, time: parsePresenceTimestamp(session.loginAt) }))
          .filter((item) => item.time !== null)
          .sort((a, b) => b.time - a.time)[0];
        setLatestLoginAt(latest?.value ?? null);
      })
      .catch(() => { /* giữ "—" nếu không tải được danh sách phiên */ });
    return () => { cancelled = true; };
  }, [activeSection, accessToken]);

  const status = useMemo(() => getOnlineState(user?.lastSeenAt, {
    online: t('security.online'), offline: t('security.offline'), unknown: t('security.unknown')
  }, clock), [user?.lastSeenAt, clock, t]);

  if (!user) return null;

  const homePath = getHomePathForRole(user.role);
  const roleKey = user.role === 'ADMIN' ? 'admin' : user.role === 'TEACHER' ? 'teacher' : 'user';
  const hasGoogle = user.authProvider === 'GOOGLE' || user.authProvider === 'BOTH';
  const hasPassword = user.authProvider === 'LOCAL' || user.authProvider === 'BOTH';
  const navItems = [
    { key: 'account', label: t('security.accountSettings'), icon: 'settings', onClick: () => setActiveSection('account'), active: activeSection === 'account' },
    { key: 'devices', label: t('security.devicesTitle'), icon: 'devices', onClick: () => setActiveSection('devices'), active: activeSection === 'devices' },
    { key: 'activity', label: t('security.activityTitle'), icon: 'clock', onClick: () => setActiveSection('activity'), active: activeSection === 'activity' },
  ];

  async function handleLogout() {
    try { await logout(); } finally { navigate('/', { replace: true }); }
  }

  function handleBack() {
    navigate(homePath);
  }

  async function handleChangeFullName(event) {
    event.preventDefault();
    setFullNameError(''); setFullNameSuccess('');
    const value = fullName.trim().replace(/\s+/g, ' ');
    if (value.length < 2 || value.length > 100) {
      setFullNameError(t('security.fullNameInvalid')); return;
    }
    setFullNameSubmitting(true);
    try {
      await changeFullNameApi(accessToken, value);
      updateUser({ fullName: value });
      setFullName(value);
      setFullNameSuccess(t('security.fullNameChanged'));
    } catch (error) {
      setFullNameError(error.message || t('security.fullNameChangeFailed'));
    } finally { setFullNameSubmitting(false); }
  }

  async function handleAvatarChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setAvatarError('');
    setAvatarSuccess('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError(t('security.avatarInvalid'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setAvatarError(t('security.avatarTooLarge'));
      return;
    }

    setAvatarSubmitting(true);
    try {
      const bitmap = await createImageBitmap(file);
      const side = Math.min(bitmap.width, bitmap.height);
      const sourceX = (bitmap.width - side) / 2;
      const sourceY = (bitmap.height - side) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext('2d');
      if (!context) throw new Error(t('security.avatarSaveFailed'));
      context.drawImage(bitmap, sourceX, sourceY, side, side, 0, 0, 256, 256);
      bitmap.close();
      const avatarKey = canvas.toDataURL('image/webp', 0.82);
      if (avatarKey.length > 350_000) throw new Error(t('security.avatarSaveFailed'));
      await changeAvatarApi(accessToken, avatarKey);
      updateUser({ avatarUrl: `/api/v1/auth/avatar/${encodeURIComponent(user.id)}?v=${Date.now()}` });
      setAvatarSuccess(t('security.avatarSaved'));
    } catch (error) {
      setAvatarError(error.message || t('security.avatarSaveFailed'));
    } finally {
      setAvatarSubmitting(false);
    }
  }

  async function handleDeleteAccount(event) {
    event.preventDefault();
    setDeleteError('');

    if (!hasPassword || !deletePassword) {
      setDeleteError(t('security.deletePasswordRequired'));
      return;
    }

    await completeAccountDeletion({ currentPassword: deletePassword });
  }

  async function handleGoogleAccountDelete(idToken) {
    setDeleteError('');
    await completeAccountDeletion({ googleIdToken: idToken });
  }

  async function completeAccountDeletion(credentials) {
    if (deleteSubmitting || !window.confirm(t('security.deleteConfirm'))) return;
    setDeleteSubmitting(true);
    try {
      await deleteAccountApi(accessToken, credentials);
      clearLocalSession();
      navigate('/', { replace: true });
    } catch (error) {
      setDeleteError(error.message || t('security.deleteFailed'));
    } finally {
      setDeleteSubmitting(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setPwError(''); setPwSuccess('');
    if (pwForm.newPassword.length < 8) return setPwError(t('security.passwordMin'));
    if (pwForm.newPassword !== pwForm.confirmPassword) return setPwError(t('security.passwordMismatch'));
    if (pwForm.currentPassword === pwForm.newPassword) return setPwError(t('security.passwordSame'));
    setPwSubmitting(true);
    try {
      await changePasswordApi(accessToken, pwForm.currentPassword, pwForm.newPassword);
      setPwSuccess(t('security.passwordChanged'));
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      updateUser({ passwordChangeRequired: false });
    } catch (error) {
      setPwError(error.message || t('security.passwordChangeFailed'));
    } finally { setPwSubmitting(false); }
  }

  return (
    <div className="security-page">
{/* 
      <header className='security-header'>
        qsdwsfgb
      </header> */}

      <DashboardShell
        securityMode
        onBack={handleBack}
        brandSubtitle={t(`dashboard.${roleKey}.brandSubtitle`)}
        navItems={navItems}
        mobileTabs={user.role === 'USER'
          ? buildUserMobileTabs({ t, role: user.role, activeKey: 'profile' })
          : user.role === 'TEACHER'
            ? buildTeacherMobileTabs({ t, pathname: '/security' })
            : []}
        mobileTabsLabel={t('header.menu')}
      >
        <div className="security-header-card">
          <div className="security-icon" aria-hidden="true"><NavIcon icon="lock" /></div>
          <div className="security-header-info">
            <div className="security-status-line">
              <span className={`security-dot ${status.online ? 'online' : 'offline'}`} />
              <strong>{status.label}</strong>
            </div>
            <h1>{t('security.title')}</h1>
            <p>{user.email}</p>
          </div>
          <span className={`security-role role-${user.role.toLowerCase()}`}>{t(`common.roles.${user.role}`)}</span>
        </div>

        {activeSection === 'account' ? (
          <>
            <section className="security-card security-settings-card">
              <div className="security-card-title">
                <span aria-hidden="true"><NavIcon icon="settings" /></span>
                <div>
                  <h2>{t('security.accountSettings')}</h2>
                  <p>{t('security.accountSettingsDescription')}</p>
                </div>
              </div>

              <section className="security-preferences" aria-labelledby="security-preferences-title">
                <h3 id="security-preferences-title">{t('security.preferencesTitle')}</h3>
                <div className="security-preference-row security-avatar-row">
                  <div className="security-preference-copy">
                    <strong>{t('security.avatarTitle')}</strong>
                    <small>{t('security.avatarDescription')}</small>
                  </div>
                  <div className="security-avatar-control">
                    <span className="security-avatar-preview">
                      <span>{user.fullName?.trim()?.split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase() || 'U'}</span>
                      {user.avatarUrl && <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
                    </span>
                    <input ref={avatarInputRef} className="security-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarChange} />
                    <button type="button" className="btn security-avatar-button" onClick={() => avatarInputRef.current?.click()} disabled={avatarSubmitting}>
                      {avatarSubmitting ? t('security.saving') : t('security.avatarChange')}
                    </button>
                  </div>
                </div>
                {avatarError && <p className="security-error" role="alert">{avatarError}</p>}
                {avatarSuccess && <p className="security-success" role="status">{avatarSuccess}</p>}
                <div className="security-preference-row">
                  <div className="security-preference-copy">
                    <strong>{t('security.languageTitle')}</strong>
                    <small>{t('security.languageDescription')}</small>
                  </div>
                  <LanguageSwitcher className="security-preference-control" />
                </div>
                <div className="security-preference-row">
                  <div className="security-preference-copy">
                    <strong>{t('security.themeTitle')}</strong>
                    <small>{t('security.themeDescription')}</small>
                  </div>
                  <ThemeToggle className="security-preference-control" />
                </div>
              </section>

              <div className="security-option-list">
                <button type="button" className="security-option" onClick={() => setActiveSection('fullName')}>
                  <span className="security-option-icon" aria-hidden="true"><NavIcon icon="user" /></span>
                  <span><strong>{t('security.fullNameTitle')}</strong><small>{t('security.fullNameDescription')}</small></span>
                  <b>›</b>
                </button>
                <button type="button" className="security-option" onClick={() => setActiveSection('password')}>
                  <span className="security-option-icon" aria-hidden="true"><NavIcon icon="key" /></span>
                  <span><strong>{t('security.passwordTitle')}</strong><small>{t('security.passwordDescription')}</small></span>
                  <b>›</b>
                </button>
                <button type="button" className="security-option" onClick={() => setActiveSection('devices')}>
                  <span className="security-option-icon" aria-hidden="true"><NavIcon icon="devices" /></span>
                  <span><strong>{t('security.devicesTitle')}</strong><small>{t('security.devicesShortcut')}</small></span>
                  <b>›</b>
                </button>
                <button type="button" className="security-option" onClick={() => setActiveSection('activity')}>
                  <span className="security-option-icon" aria-hidden="true"><NavIcon icon="clock" /></span>
                  <span><strong>{t('security.activityTitle')}</strong><small>{t('security.activityShortcut')}</small></span>
                  <b>›</b>
                </button>
                <a
                  className="security-option security-option-contact"
                  href={ADMIN_CONTACT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="security-option-icon" aria-hidden="true"><NavIcon icon="messages" /></span>
                  <span><strong>{t('security.contactAdminTitle')}</strong><small>{t('security.contactAdminDescription')}</small></span>
                  <b aria-hidden="true">↗</b>
                </a>
                <button type="button" className="security-option security-option-danger" onClick={() => setActiveSection('delete')}>
                  <span className="security-option-icon" aria-hidden="true"><NavIcon icon="trash" /></span>
                  <span><strong>{t('security.deleteTitle')}</strong><small>{t('security.deleteDescription')}</small></span>
                  <b>›</b>
                </button>

                <button type="button" className="btn security-logout-button" onClick={handleLogout}>
                  {t('dashboard.logout')}
                </button>
              </div>
            </section>
          </>
        ) : activeSection === 'fullName' ? (
          <section className="security-card security-detail-card">
            <button type="button" className="security-section-back" onClick={() => setActiveSection('account')}>← {t('security.backToSettings')}</button>
            <div className="security-card-title"><span aria-hidden="true"><NavIcon icon="user" /></span><div><h2>{t('security.fullNameTitle')}</h2><p>{t('security.fullNameDescription')}</p></div></div>
            <form onSubmit={handleChangeFullName} className="security-form">
              <label>{t('security.fullNameLabel')}<input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} minLength={2} maxLength={100} autoComplete="name" placeholder={t('security.fullNamePlaceholder')} required /></label>
              {fullNameError && <p className="security-error">{fullNameError}</p>}
              {fullNameSuccess && <p className="security-success"><Check size={16} strokeWidth={1.5} aria-hidden="true" /> {fullNameSuccess}</p>}
              <button type="submit" className="btn btn-primary" disabled={fullNameSubmitting}>{fullNameSubmitting ? t('security.saving') : t('security.changeFullName')}</button>
            </form>
          </section>
        ) : activeSection === 'password' ? (
          <section className="security-card security-detail-card">
            <button type="button" className="security-section-back" onClick={() => setActiveSection('account')}>← {t('security.backToSettings')}</button>
            <div className="security-card-title"><span aria-hidden="true"><NavIcon icon="key" /></span><div><h2>{t('security.passwordTitle')}</h2><p>{t('security.passwordDescription')}</p></div></div>
            {user.authProvider === 'GOOGLE' ? <div className="security-google-note">{t('security.googleNote')}</div> : (
              <form onSubmit={handleChangePassword} className="security-form">
                <label>{t('security.currentPassword')}<PasswordInput autoComplete="current-password" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} minLength={6} required /></label>
                <label>{t('security.newPassword')}<PasswordInput autoComplete="new-password" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} minLength={8} required /></label>
                <label>{t('security.confirmPassword')}<PasswordInput autoComplete="new-password" value={pwForm.confirmPassword} onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })} minLength={8} required /></label>
                {pwError && <p className="security-error">{pwError}</p>}
                {pwSuccess && <p className="security-success"><Check size={16} strokeWidth={1.5} aria-hidden="true" /> {pwSuccess}</p>}
                <button type="submit" className="btn btn-primary" disabled={pwSubmitting}>{pwSubmitting ? t('security.saving') : t('security.changePassword')}</button>
              </form>
            )}
          </section>
        ) : activeSection === 'delete' ? (
          <section className="security-card security-detail-card security-delete-card">
            <button type="button" className="security-section-back" onClick={() => setActiveSection('account')}>← {t('security.backToSettings')}</button>
            <div className="security-card-title"><span aria-hidden="true"><NavIcon icon="trash" /></span><div><h2>{t('security.deleteTitle')}</h2><p>{t('security.deleteDescription')}</p></div></div>
            <div className="security-danger-box">
              <strong>{t('security.deleteWarningTitle')}</strong>
              <p>{t('security.deleteWarning')}</p>
              {hasGoogle && (
                <div className="security-form">
                  <p className="security-google-note">{t('security.googleDeleteReauthHint')}</p>
                  <GoogleLoginButton onSuccess={handleGoogleAccountDelete} onError={setDeleteError} />
                  {deleteError && <p className="security-error">{deleteError}</p>}
                </div>
              )}
              {hasPassword && (
                <form onSubmit={handleDeleteAccount} className="security-form">
                  <label>
                    {t('security.deletePasswordLabel')}
                    <PasswordInput
                      autoComplete="current-password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder={t('security.deletePasswordPlaceholder')}
                      required
                    />
                  </label>
                  {deleteError && <p className="security-error">{deleteError}</p>}
                  <button type="submit" className="btn security-delete-button" disabled={deleteSubmitting}>
                    {deleteSubmitting ? t('security.deleting') : t('security.deleteAccount')}
                  </button>
                  <small>{t('security.deletePasswordHint')}</small>
                </form>
              )}
              {deleteSubmitting && <p className="security-google-note">{t('security.deleting')}</p>}
            </div>
          </section>
        ) : activeSection === 'devices' ? (
          <section className="security-card security-activity-card security-devices-card">
            <button type="button" className="security-section-back" onClick={() => setActiveSection('account')}>← {t('security.backToSettings')}</button>
            <div className="security-card-title"><span aria-hidden="true"><NavIcon icon="devices" /></span><div><h2>{t('security.devicesTitle')}</h2><p>{t('security.devicesDescription')}</p></div></div>
            <LoginActivity accessToken={accessToken} onCurrentSessionRevoked={handleLogout} />
          </section>
        ) : (
          <section className="security-card security-activity-card">
            <button type="button" className="security-section-back" onClick={() => setActiveSection('account')}>← {t('security.backToSettings')}</button>
            <div className="security-card-title"><span aria-hidden="true"><NavIcon icon="clock" /></span><div><h2>{t('security.activityTitle')}</h2><p>{t('security.activityDescription')}</p></div></div>
            <div className="security-info-grid">
              <div><span>{t('security.lastLogin')}</span><strong>{formatDateTime(user.lastLoginAt || latestLoginAt, i18n.language)}</strong></div>
              <div><span>{t('security.lastSeen')}</span><strong>{formatDateTime(user.lastSeenAt, i18n.language)}</strong></div>
              <div><span>{t('security.status')}</span><strong className={status.online ? 'text-online' : 'text-offline'}>{status.online ? `● ${t('security.online')}` : `○ ${t('security.offline')}`}</strong></div>
              <div><span>{t('security.offlineFor')}</span><strong>{status.online ? '—' : formatOfflineDuration(user.lastSeenAt, t)}</strong></div>
            </div>
            <div className="security-option-list">
              <button type="button" className="security-option" onClick={() => setActiveSection('devices')}>
                <span className="security-option-icon" aria-hidden="true"><NavIcon icon="devices" /></span>
                <span><strong>{t('security.devicesTitle')}</strong><small>{t('security.devicesShortcut')}</small></span>
                <b>›</b>
              </button>
            </div>
          </section>
        )}
      </DashboardShell>
    </div>
  );
}
