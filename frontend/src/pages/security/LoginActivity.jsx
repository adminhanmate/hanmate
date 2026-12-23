import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, KeyRound, Laptop, MapPin, Monitor, Settings, Smartphone } from 'lucide-react';
import {
  endManagedStudentExamApi,
  loginSessionsApi,
  managedStudentSessionsApi,
  revokeLoginSessionApi,
  revokeManagedStudentSessionApi,
  revokeOtherLoginSessionsApi,
} from '../../features/auth/auth.api';
import DataLoader from '../../components/common/DataLoader';
import RefreshButton from '../../components/common/RefreshButton';
import './LoginActivity.css';

function formatDateTime(value, language) {
  if (!value) return '—';
  const locale = language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'vi-VN';
  return new Date(value).toLocaleString(locale);
}

function deviceIcon(deviceName = '') {
  const value = String(deviceName || '').toLowerCase();
  if (value.includes('iphone') || value.includes('ipad') || value.includes('android')) {
    return <Smartphone size={16} strokeWidth={1.5} aria-hidden="true" />;
  }
  if (value.includes('mac')) {
    return <Laptop size={16} strokeWidth={1.5} aria-hidden="true" />;
  }
  return <Monitor size={16} strokeWidth={1.5} aria-hidden="true" />;
}

function browserName(userAgent = '') {
  if (/Edg\//i.test(userAgent)) return 'Microsoft Edge';
  if (/OPR\//i.test(userAgent)) return 'Opera';
  if (/Firefox\//i.test(userAgent)) return 'Firefox';
  if (/Chrome\//i.test(userAgent)) return 'Chrome';
  if (/Safari\//i.test(userAgent)) return 'Safari';
  return '';
}

function operatingSystem(userAgent = '') {
  if (/Windows NT/i.test(userAgent)) return 'Windows';
  if (/Android/i.test(userAgent)) return 'Android';
  if (/(iPhone|iPad|iPod)/i.test(userAgent)) return 'iOS';
  if (/(Macintosh|Mac OS X)/i.test(userAgent)) return 'macOS';
  if (/Linux/i.test(userAgent)) return 'Linux';
  return '';
}

function deviceName(session, unknownLabel) {
  const os = operatingSystem(session.deviceInfo);
  const browser = browserName(session.deviceInfo);
  return [os, browser].filter(Boolean).join(' · ') || unknownLabel;
}

export default function LoginActivity({
  accessToken,
  activeOnly = false,
  onCurrentSessionRevoked,
  targetUser,
  viewerRole,
}) {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState([]);
  const [maxActiveSessions, setMaxActiveSessions] = useState(5);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState(null);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [error, setError] = useState('');
  const visibleSessions = activeOnly ? sessions.filter((session) => session.active) : sessions;
  // Thiết bị hiện tại luôn đứng đầu nhóm đang đăng nhập.
  const activeSessions = sessions
    .filter((session) => session.active)
    .sort((a, b) => Number(Boolean(b.current)) - Number(Boolean(a.current)));
  const endedSessions = sessions.filter((session) => !session.active);
  const activeCount = activeSessions.length;
  const hasOtherActiveSessions = sessions.some((session) => session.active && !session.current);

  const fetchSessions = useCallback(() => {
    if (!accessToken) return Promise.resolve({ sessions: [], maxActiveSessions: 5 });
    return targetUser
        ? managedStudentSessionsApi(accessToken, targetUser.id, viewerRole)
        : loginSessionsApi(accessToken);
  }, [accessToken, targetUser, viewerRole]);

  function applySessionList(list) {
    setSessions(list.sessions);
    setMaxActiveSessions(list.maxActiveSessions);
  }

  // silent = làm mới: giữ danh sách thiết bị đang hiển thị, không hiện màn hình tải.
  const loadSessions = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      applySessionList(await fetchSessions());
    } catch (err) {
      setError(err.message || t('security.loginHistoryLoadFailed'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [fetchSessions, t]);

  useEffect(() => {
    let active = true;
    async function loadInitialSessions() {
      try {
        const list = await fetchSessions();
        if (active) applySessionList(list);
      } catch (err) {
        if (active) setError(err.message || t('security.loginHistoryLoadFailed'));
      } finally {
        if (active) setLoading(false);
      }
    }
    loadInitialSessions();
    return () => { active = false; };
  }, [fetchSessions, t]);

  async function handleRevoke(session) {
    const confirmed = window.confirm(
      session.current ? t('security.revokeCurrentConfirm') : t('security.revokeSessionConfirm')
    );
    if (!confirmed) return;

    // Thiết bị đang dùng của chính mình: đăng xuất đầy đủ (xóa cookie, về trang chủ).
    if (session.current && !targetUser) {
      setWorkingId(session.id);
      await onCurrentSessionRevoked?.();
      return;
    }

    setWorkingId(session.id);
    setError('');
    try {
      const result = targetUser
        ? await revokeManagedStudentSessionApi(accessToken, targetUser.id, session.id, viewerRole)
        : await revokeLoginSessionApi(accessToken, session.id);
      if (result?.current) {
        onCurrentSessionRevoked?.();
        return;
      }
      await loadSessions();
    } catch (err) {
      setError(err.message || t('security.revokeSessionFailed'));
    } finally {
      setWorkingId(null);
    }
  }

  async function handleEndExam() {
    if (!targetUser || !window.confirm(t('security.endExamConfirm'))) return;
    setError('');
    setRevokingOthers(true);
    try {
      await endManagedStudentExamApi(accessToken, targetUser.id, viewerRole);
      await loadSessions();
    } catch (err) {
      setError(err.message || t('security.endExamFailed'));
    } finally {
      setRevokingOthers(false);
    }
  }

  async function handleRevokeOthers() {
    if (!sessions.some((session) => session.current)) return;
    if (!window.confirm(t('security.revokeOthersConfirm'))) return;

    setRevokingOthers(true);
    setError('');
    try {
      await revokeOtherLoginSessionsApi(accessToken);
      await loadSessions();
    } catch (err) {
      setError(err.message || t('security.revokeOthersFailed'));
    } finally {
      setRevokingOthers(false);
    }
  }

  function renderSession(session) {
    return (
      <article className={`login-session ${session.current ? 'is-current' : ''} ${session.revoked ? 'is-revoked' : ''}`} key={session.id}>
        <div className="login-session-icon">{deviceIcon(session.deviceInfo)}</div>
        <div className="login-session-main">
          <div className="login-session-heading">
            <div>
              <strong>{deviceName(session, t('security.unknownDevice'))}</strong>
              {session.current && <span className="login-session-current">{t('security.currentDevice')}</span>}
              {session.revoked && <span className="login-session-revoked">{t('security.revoked')}</span>}
              {!session.active && !session.revoked && <span className="login-session-revoked">{t('security.expired')}</span>}
              {session.examInProgress && <span className="login-session-exam">{t('security.examInProgress')}</span>}
            </div>
            {session.active && (
              <button type="button" className="login-session-revoke" onClick={() => handleRevoke(session)} disabled={workingId !== null}>
                {workingId === session.id
                  ? t('security.processing')
                  : session.current ? t('security.signOutCurrentDevice') : t('security.signOutDevice')}
              </button>
            )}
          </div>
          <div className="login-session-details">
            <span><Globe size={16} strokeWidth={1.5} aria-hidden="true" /> {session.browser || browserName(session.deviceInfo) || t('security.unknownDevice')}</span>
            <span><Settings size={16} strokeWidth={1.5} aria-hidden="true" /> {session.operatingSystem || operatingSystem(session.deviceInfo) || t('security.unknownDevice')}</span>
            <span><MapPin size={16} strokeWidth={1.5} aria-hidden="true" /> {session.ipAddress || '—'}</span>
            <span><KeyRound size={16} strokeWidth={1.5} aria-hidden="true" /> {session.loginProvider === 'GOOGLE'
              ? 'Google'
              : session.loginProvider === 'LOCAL'
                ? t('security.emailPassword')
                : t('security.unknownProvider')}</span>
          </div>
          <div className="login-session-times">
            <span>{t('security.loginAt')}: {formatDateTime(session.loginAt, i18n.language)}</span>
            <span>{t('security.lastActiveAt')}: {formatDateTime(session.lastActiveAt, i18n.language)}</span>
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="login-activity">
      <div className="login-activity-toolbar">
        <div>
          {/* Trang Bảo mật đã có tiêu đề "Quản lý thiết bị" ở thẻ bao ngoài. */}
          {(activeOnly || targetUser) && (
            <>
              <h3>{activeOnly
                ? t('security.activeDevicesTitle')
                : t('security.studentSessionsTitle', { name: targetUser.fullName })}</h3>
              <p>{activeOnly
                ? t('security.activeDevicesDescription')
                : t('security.studentSessionsDescription')}</p>
            </>
          )}
          {!loading && (
            <p className={`login-activity-usage ${activeCount >= maxActiveSessions ? 'is-full' : ''}`}>
              {t('security.deviceUsage', { count: activeCount, max: maxActiveSessions })}
              {activeCount >= maxActiveSessions && ` ${t('security.deviceLimitReached')}`}
            </p>
          )}
          {!activeOnly && <p className="login-activity-notice">{t('security.historyLimitNote')}</p>}
          <p className="login-activity-notice">{t('security.macAddressUnavailable')}</p>
        </div>
        <div className="dashboard-header-actions">
          <RefreshButton onRefresh={() => loadSessions({ silent: true })} disabled={loading || revokingOthers} />
          {targetUser ? (
            sessions.some((session) => session.examInProgress) && (
              <button type="button" className="login-activity-end-exam" onClick={handleEndExam} disabled={loading || revokingOthers}>
                {revokingOthers ? t('security.processing') : t('security.endExam')}
              </button>
            )
          ) : (
            <button type="button" className="login-activity-revoke-all" onClick={handleRevokeOthers} disabled={loading || revokingOthers || !hasOtherActiveSessions}>
              {revokingOthers ? t('security.processing') : t('security.revokeOthers')}
            </button>
          )}
        </div>
      </div>

      {error && <div className="login-activity-error">{error}</div>}

      {loading ? (
        <DataLoader className="login-activity-empty" label={t('security.loading')} />
      ) : activeOnly ? (
        visibleSessions.length === 0
          ? <div className="login-activity-empty">{t('security.noActiveDevices')}</div>
          : <div className="login-session-list">{visibleSessions.map(renderSession)}</div>
      ) : (
        <>
          <section className="login-session-group" aria-labelledby="login-group-active">
            <h4 id="login-group-active">
              {t('security.activeGroupTitle')} <span>{activeSessions.length}/{maxActiveSessions}</span>
            </h4>
            {activeSessions.length === 0
              ? <div className="login-activity-empty">{t('security.noActiveDevices')}</div>
              : <div className="login-session-list">{activeSessions.map(renderSession)}</div>}
          </section>
          <section className="login-session-group" aria-labelledby="login-group-history">
            <h4 id="login-group-history">{t('security.historyGroupTitle')}</h4>
            {endedSessions.length === 0
              ? <div className="login-activity-empty">{t('security.noLoginHistory')}</div>
              : <div className="login-session-list">{endedSessions.map(renderSession)}</div>}
          </section>
        </>
      )}
    </div>
  );
}
