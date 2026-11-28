import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loginSessionsApi, revokeLoginSessionApi, revokeOtherLoginSessionsApi } from '../../features/auth/auth.api';
import DataLoader from '../../components/common/DataLoader';
import './LoginActivity.css';

function formatDateTime(value, language) {
  if (!value) return '—';
  const locale = language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'vi-VN';
  return new Date(value).toLocaleString(locale);
}

function deviceIcon(deviceName = '') {
  const value = deviceName.toLowerCase();
  if (value.includes('iphone') || value.includes('ipad') || value.includes('android')) return '📱';
  if (value.includes('mac')) return '💻';
  return '🖥️';
}

export default function LoginActivity({ accessToken, onCurrentSessionRevoked }) {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState(null);
  const [revokingOthers, setRevokingOthers] = useState(false);
  const [error, setError] = useState('');

  const loadSessions = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError('');
    try {
      setSessions(await loginSessionsApi(accessToken));
    } catch (err) {
      setError(err.message || t('security.loginHistoryLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [accessToken, t]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  async function handleRevoke(session) {
    const confirmed = window.confirm(
      session.current ? t('security.revokeCurrentConfirm') : t('security.revokeSessionConfirm')
    );
    if (!confirmed) return;

    setWorkingId(session.id);
    setError('');
    try {
      const result = await revokeLoginSessionApi(accessToken, session.id);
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

  return (
    <div className="login-activity">
      <div className="login-activity-toolbar">
        <div>
          <h3>{t('security.loginHistoryTitle')}</h3>
          <p>{t('security.loginHistoryDescription')}</p>
        </div>
        <button type="button" className="login-activity-revoke-all" onClick={handleRevokeOthers} disabled={loading || revokingOthers}>
          {revokingOthers ? t('security.processing') : t('security.revokeOthers')}
        </button>
      </div>

      {error && <div className="login-activity-error">{error}</div>}

      {loading ? (
        <DataLoader className="login-activity-empty" label={t('security.loading')} />
      ) : sessions.length === 0 ? (
        <div className="login-activity-empty">{t('security.noLoginHistory')}</div>
      ) : (
        <div className="login-session-list">
          {sessions.map((session) => (
            <article className={`login-session ${session.current ? 'is-current' : ''} ${session.revoked ? 'is-revoked' : ''}`} key={session.id}>
              <div className="login-session-icon">{deviceIcon(session.deviceName)}</div>
              <div className="login-session-main">
                <div className="login-session-heading">
                  <div>
                    <strong>{session.deviceName || t('security.unknownDevice')}</strong>
                    {session.current && <span className="login-session-current">{t('security.currentDevice')}</span>}
                    {session.revoked && <span className="login-session-revoked">{t('security.revoked')}</span>}
                  </div>
                  {!session.revoked && (
                    <button type="button" className="login-session-revoke" onClick={() => handleRevoke(session)} disabled={workingId === session.id}>
                      {workingId === session.id ? t('security.processing') : t('security.signOutDevice')}
                    </button>
                  )}
                </div>
                <div className="login-session-details">
                  <span>🌐 {session.browser}</span>
                  <span>⚙️ {session.operatingSystem}</span>
                  <span>📍 {session.ipAddress || '—'}</span>
                  <span>🔑 {session.loginProvider === 'GOOGLE' ? 'Google' : t('security.emailPassword')}</span>
                </div>
                <div className="login-session-times">
                  <span>{t('security.loginAt')}: {formatDateTime(session.loginAt, i18n.language)}</span>
                  <span>{t('security.lastActiveAt')}: {formatDateTime(session.lastActiveAt, i18n.language)}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
