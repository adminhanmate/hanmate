import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { isRecentlyOnline, parsePresenceTimestamp } from '../../auth/presence';
import { getStudentsApi } from '../../teaching/students/students.api';
import DataLoader from '../../../components/common/DataLoader';
import RefreshButton from '../../../components/common/RefreshButton';
import StudentSessionsDialog from '../../../pages/security/StudentSessionsDialog';

function isStudentOnline(student) {
  return Boolean(student.enabled && isRecentlyOnline(student.lastSeenAt));
}

function formatDateTime(value, language) {
  return value ? new Date(value).toLocaleString(language || 'vi-VN') : '—';
}

function formatOfflineDuration(value, t) {
  const timestamp = parsePresenceTimestamp(value);
  if (timestamp === null) return '—';
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return t('dashboard.teacher.justOffline');
  if (minutes < 60) return `${minutes} ${t('dashboard.teacher.minutes')}`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24) {
    return `${hours} ${t('dashboard.teacher.hours')}${mins ? ` ${mins} ${t('dashboard.teacher.minutes')}` : ''}`;
  }
  const days = Math.floor(hours / 24);
  return `${days} ${t('dashboard.teacher.days')}${hours % 24 ? ` ${hours % 24} ${t('dashboard.teacher.hours')}` : ''}`;
}

/**
 * Teacher dashboard content.
 * API endpoints and existing UI classes are preserved.
 */
export default function TeacherDashboardContent() {
  const { t, i18n } = useTranslation();
  const { user, accessToken } = useAuth();
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const previousKeyword = useRef(keyword);

  const loadStudents = useCallback(async (searchKeyword, { silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoadingList(true);
    setError('');
    try {
      const data = await getStudentsApi(accessToken, searchKeyword);
      setStudents(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoadingList(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    loadStudents(keyword);
  }, [accessToken, loadStudents]);

  useEffect(() => {
    const changed = previousKeyword.current !== keyword;
    previousKeyword.current = keyword;
    if (!accessToken || !changed) return undefined;
    const timer = setTimeout(() => loadStudents(keyword), 300);
    return () => clearTimeout(timer);
  }, [accessToken, keyword, loadStudents]);

  useEffect(() => {
    if (!accessToken) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadStudents(keyword, { silent: true });
      }
    }, 10 * 60 * 1000);
    return () => clearInterval(timer);
  }, [accessToken, keyword, loadStudents]);

  return (
    <>
      <div className="dashboard-header">
        <div>
          <h2>{t('dashboard.teacher.title')}</h2>
          <p className="dashboard-subtitle">
            {t('dashboard.teacher.greeting', { name: user.fullName })}
          </p>
        </div>
        <div className="dashboard-header-actions">
          <RefreshButton onRefresh={() => loadStudents(keyword, { silent: true })} />
          <span className="role-chip">{t(`common.roles.${user.role}`)}</span>
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      <div className="dashboard-toolbar">
        <input
          type="search"
          placeholder={t('dashboard.teacher.searchPlaceholder')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>

      <div className="dashboard-card">
        {loadingList ? (
          <DataLoader label={t('dashboard.teacher.loading')} />
        ) : students.length === 0 ? (
          <p className="empty-state">{t('dashboard.teacher.empty')}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('dashboard.teacher.colName')}</th>
                <th>{t('dashboard.teacher.colEmail')}</th>
                <th>{t('dashboard.teacher.online')}</th>
                <th>{t('dashboard.teacher.lastLogin')}</th>
                <th>{t('dashboard.teacher.offlineFor')}</th>
                <th>{t('dashboard.teacher.colStatus')}</th>
                <th>{t('dashboard.teacher.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.id}>
                  <td>{student.fullName}</td>
                  <td>{student.email}</td>
                  <td>
                    <span className={`status-pill ${isStudentOnline(student) ? 'enabled' : 'disabled'}`}>
                      {isStudentOnline(student)
                        ? `● ${t('dashboard.teacher.online')}`
                        : `○ ${t('dashboard.teacher.offline')}`}
                    </span>
                  </td>
                  <td>{formatDateTime(student.lastLoginAt, i18n.language)}</td>
                  <td>{isStudentOnline(student) ? '—' : formatOfflineDuration(student.lastSeenAt, t)}</td>
                  <td>
                    <span className={`status-pill ${student.enabled ? 'enabled' : 'disabled'}`}>
                      {student.enabled
                        ? t('dashboard.teacher.statusActive')
                        : t('dashboard.teacher.statusLocked')}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setSelectedStudent(student)}
                    >
                      {t('security.viewDevices')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <StudentSessionsDialog
        student={selectedStudent}
        accessToken={accessToken}
        viewerRole={user.role}
        onClose={() => setSelectedStudent(null)}
      />
    </>
  );
}
