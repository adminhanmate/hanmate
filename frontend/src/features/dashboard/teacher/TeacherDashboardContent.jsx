import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { isRecentlyOnline, parsePresenceTimestamp } from '../../auth/presence';
import { getStudentsApi } from '../../teaching/students/students.api';
import { getClassesApi } from '../../classes/classes.api';
import DataLoader from '../../../components/common/DataLoader';
import RefreshButton from '../../../components/common/RefreshButton';
import StudentClassActionsDialog from '../../classes/StudentClassActionsDialog';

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
 * Trang "Học viên" của giáo viên: chỉ hiện học viên đã được duyệt vào các lớp
 * do giáo viên tạo (giáo viên tạo lớp trước -> học viên nhập mã lớp -> được duyệt),
 * lọc được theo từng lớp.
 */
export default function TeacherDashboardContent() {
  const { t, i18n } = useTranslation();
  const { accessToken } = useAuth();
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [classes, setClasses] = useState([]);
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [classFilter, setClassFilter] = useState('ALL');
  const previousKeyword = useRef(keyword);

  const loadClasses = useCallback(async () => {
    if (!accessToken) return;
    try {
      const data = await getClassesApi(accessToken);
      setClasses(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setClassesLoaded(true);
    }
  }, [accessToken]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  // Lớp đang lọc bị xoá (sau khi làm mới) thì quay về "Tất cả lớp".
  const activeClassFilter = classFilter === 'ALL' || classes.some((cls) => cls.id === classFilter)
    ? classFilter
    : 'ALL';
  const visibleStudents = useMemo(() => (
    activeClassFilter === 'ALL'
      ? students
      : students.filter((student) => (student.classes || []).some((cls) => cls.id === activeClassFilter))
  ), [students, activeClassFilter]);
  // Lấy từ danh sách mới nhất để hộp thoại cập nhật ngay sau mỗi thao tác (và tự đóng khi học viên không còn ở lớp nào).
  const selectedStudent = students.find((student) => student.id === selectedStudentId) || null;
  const pendingTotal = classes.reduce((total, cls) => total + (Number(cls.pendingCount) || 0), 0);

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
      {/* Một hàng: tìm kiếm + lọc lớp ở trái, Làm mới ở phải. */}
      <div className="page-toolbar">
        <h2 className="sr-only">{t('dashboard.teacher.title')}</h2>
        <input
          type="search"
          className="page-toolbar-search"
          placeholder={t('dashboard.teacher.searchPlaceholder')}
          aria-label={t('dashboard.teacher.searchPlaceholder')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        {classes.length > 0 && (
          <select
            value={activeClassFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label={t('dashboard.teacher.filterByClass')}
          >
            <option value="ALL">{t('dashboard.teacher.allClasses')}</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} ({Number(cls.memberCount) || 0})
              </option>
            ))}
          </select>
        )}
        <div className="page-toolbar-actions">
          <RefreshButton
            onRefresh={() => Promise.all([loadClasses(), loadStudents(keyword, { silent: true })])}
          />
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {classesLoaded && classes.length > 0 && pendingTotal > 0 && (
        <p className="class-notice" role="status">
          {t('dashboard.teacher.pendingHint', { count: pendingTotal })}{' '}
          <Link to="/classes/manage">{t('dashboard.teacher.goToClasses')}</Link>
        </p>
      )}

      <div className="dashboard-card">
        {loadingList || !classesLoaded ? (
          <DataLoader label={t('dashboard.teacher.loading')} />
        ) : classes.length === 0 ? (
          <div className="empty-state" style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
            <p style={{ margin: 0 }}>{t('dashboard.teacher.noClassesYet')}</p>
            <Link to="/classes/manage" className="btn btn-primary">{t('dashboard.teacher.createClassCta')}</Link>
          </div>
        ) : visibleStudents.length === 0 ? (
          <p className="empty-state">
            {keyword.trim() ? t('dashboard.teacher.empty') : t('dashboard.teacher.noClassStudents')}
          </p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('dashboard.teacher.colName')}</th>
                <th>{t('dashboard.teacher.colEmail')}</th>
                <th>{t('dashboard.teacher.colClasses')}</th>
                <th>{t('dashboard.teacher.online')}</th>
                <th>{t('dashboard.teacher.lastLogin')}</th>
                <th>{t('dashboard.teacher.offlineFor')}</th>
                <th>{t('dashboard.teacher.colStatus')}</th>
                <th>{t('dashboard.teacher.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleStudents.map((student) => (
                <tr key={student.id}>
                  <td>{student.fullName}</td>
                  <td>{student.email}</td>
                  <td>{(student.classes || []).map((cls) => cls.name).join(', ')}</td>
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
                      onClick={() => setSelectedStudentId(student.id)}
                    >
                      {t('classes.manageStudent')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {selectedStudent && (
        <StudentClassActionsDialog
          student={selectedStudent}
          accessToken={accessToken}
          onClose={() => setSelectedStudentId(null)}
          onChanged={() => Promise.all([loadClasses(), loadStudents(keyword, { silent: true })])}
        />
      )}
    </>
  );
}
