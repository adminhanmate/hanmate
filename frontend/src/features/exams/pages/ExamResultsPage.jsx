import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronDown, FileSpreadsheet, Search, Trophy, Users, ClipboardList, BarChart3 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import DashboardShell from '../../../layouts/DashboardShell';
import { buildTeacherMobileTabs } from '../../../components/dashboard/dashboard.config';
import DataLoader from '../../../components/common/DataLoader';
import RefreshButton from '../../../components/common/RefreshButton';
import { downloadXlsx } from '../../../utils/xlsx';
import { getExamResultsApi } from '../exams.api';
import { formatScore } from '../components/MyExamsList';

/** Thời điểm từ D1 ("YYYY-MM-DD HH:MM:SS", giờ UTC) hoặc ISO -> Date. */
function parseDbTime(value) {
  if (!value) return null;
  const text = String(value);
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text.replace(' ', 'T')}Z`;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value, locale) {
  const date = parseDbTime(value);
  return date ? date.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

function durationMinutes(start, end) {
  const a = parseDbTime(start);
  const b = parseDbTime(end);
  if (!a || !b) return null;
  return Math.max(0, Math.round(((b - a) / 60000) * 10) / 10);
}

function safeFileName(text) {
  return String(text || 'ket-qua').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ket-qua';
}

/**
 * Trang kết quả một bài kiểm tra (giáo viên sở hữu bài học lớn / admin):
 * mỗi học viên đã làm, số lần làm, điểm cao nhất, lần gần nhất; xem từng lượt; xuất Excel.
 */
export default function ExamResultsPage() {
  const { t, i18n } = useTranslation();
  const { examId } = useParams();
  const location = useLocation();
  const { user, accessToken } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [sort, setSort] = useState('name');
  const [expanded, setExpanded] = useState(() => new Set());

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      setData(await getExamResultsApi(accessToken, examId));
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [accessToken, examId]);

  useEffect(() => {
    load();
  }, [load]);

  const exam = data?.exam;
  const summary = data?.summary;
  const locale = i18n.language;

  const students = useMemo(() => {
    const list = Array.isArray(data?.students) ? [...data.students] : [];
    const q = keyword.trim().toLowerCase();
    const filtered = q
      ? list.filter((s) => [s.fullName, s.email, s.classNames].some((v) => String(v || '').toLowerCase().includes(q)))
      : list;
    const score = (v) => (v == null ? -1 : Number(v));
    filtered.sort((a, b) => {
      if (sort === 'best') return score(b.bestScore) - score(a.bestScore) || String(a.fullName).localeCompare(String(b.fullName));
      if (sort === 'attempts') return Number(b.attemptCount) - Number(a.attemptCount);
      if (sort === 'recent') return (parseDbTime(b.lastSubmittedAt)?.getTime() || 0) - (parseDbTime(a.lastSubmittedAt)?.getTime() || 0);
      return String(a.fullName || '').localeCompare(String(b.fullName || ''), locale);
    });
    return filtered;
  }, [data, keyword, sort, locale]);

  const isAdmin = user.role === 'ADMIN';
  const backTo = isAdmin ? '/admin?section=courses' : '/courses/manage';
  const backState = exam ? { openCourseId: exam.courseId } : location.state;

  function toggle(userId) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function endReasonLabel(attempt) {
    if (!attempt.endedAt) return t('exams.results.inProgress');
    if (attempt.endReason === 'TIME_UP') return t('exams.results.timeUp');
    if (attempt.endReason === 'SUBMITTED') return t('exams.results.submitted');
    return t('exams.results.ended');
  }

  function exportExcel() {
    if (!exam || !data) return;
    const all = Array.isArray(data.students) ? data.students : [];
    const sorted = [...all].sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || ''), locale));
    const num = (v) => (v == null ? null : Number(v));
    downloadXlsx(`${safeFileName(exam.title)} - ${t('exams.results.fileSuffix')}`, [
      {
        name: t('exams.results.sheetSummary'),
        columns: [
          { header: t('exams.results.colIndex'), width: 6 },
          { header: t('exams.results.colName'), width: 26 },
          { header: t('exams.results.colEmail'), width: 30 },
          { header: t('exams.results.colClass'), width: 20 },
          { header: t('exams.results.colAttempts'), width: 12 },
          { header: t('exams.results.colCompleted'), width: 12 },
          { header: t('exams.results.colBest'), width: 14 },
          { header: t('exams.results.colLast'), width: 14 },
          { header: t('exams.results.colLastSubmitted'), width: 20 },
          { header: t('exams.results.colStatus'), width: 16 },
        ],
        rows: sorted.map((s, i) => [
          i + 1,
          s.fullName || '',
          s.email || '',
          s.classNames || '',
          Number(s.attemptCount) || 0,
          Number(s.completedCount) || 0,
          num(s.bestScore),
          num(s.lastScore),
          s.lastSubmittedAt ? formatTime(s.lastSubmittedAt, locale) : '',
          s.inProgress ? t('exams.results.inProgress') : t('exams.results.done'),
        ]),
      },
      {
        name: t('exams.results.sheetAttempts'),
        columns: [
          { header: t('exams.results.colName'), width: 26 },
          { header: t('exams.results.colEmail'), width: 30 },
          { header: t('exams.results.colAttemptNo'), width: 10 },
          { header: t('exams.results.colStarted'), width: 20 },
          { header: t('exams.results.colSubmitted'), width: 20 },
          { header: t('exams.results.colDuration'), width: 14 },
          { header: t('exams.results.colScore'), width: 10 },
          { header: t('exams.results.colCorrect'), width: 12 },
          { header: t('exams.results.colStatus'), width: 18 },
        ],
        rows: sorted.flatMap((s) => (s.attempts || []).map((a, i) => [
          s.fullName || '',
          s.email || '',
          i + 1,
          formatTime(a.startedAt, locale),
          a.endedAt ? formatTime(a.endedAt, locale) : '',
          durationMinutes(a.startedAt, a.endedAt),
          a.endedAt ? num(a.score) : null,
          a.endedAt && a.totalQuestions != null ? `${a.correctCount ?? 0}/${a.totalQuestions}` : '',
          endReasonLabel(a),
        ])),
      },
    ]);
  }

  const navItems = [
    isAdmin
      ? { key: 'users', label: t('common.nav.users'), icon: 'users', to: '/admin' }
      : { key: 'students', label: t('common.nav.students'), icon: 'graduation', to: '/teacher' },
    { key: 'courses', label: t('common.nav.courses'), icon: 'book', to: isAdmin ? '/admin?section=courses' : '/courses/manage', active: true },
    { key: 'materials', label: t('common.nav.materials'), icon: 'folder', to: '/courses/materials' },
    { key: 'classes', label: t('common.nav.classes'), icon: 'school', to: '/classes/manage' },
  ];

  const statCards = summary ? [
    { key: 'students', icon: Users, label: t('exams.results.statStudents'), value: summary.studentCount ?? 0 },
    { key: 'attempts', icon: ClipboardList, label: t('exams.results.statAttempts'), value: summary.attemptCount ?? 0 },
    { key: 'average', icon: BarChart3, label: t('exams.results.statAverage'), value: formatScore(summary.averageBestScore) },
    { key: 'highest', icon: Trophy, label: t('exams.results.statHighest'), value: formatScore(summary.highestScore) },
  ] : [];

  return (
    <DashboardShell
      brandSubtitle={isAdmin ? t('dashboard.admin.brandSubtitle') : t('dashboard.teacher.brandSubtitle')}
      navItems={navItems}
      mobileTabs={user.role === 'TEACHER' ? buildTeacherMobileTabs({ t, pathname: '/courses/manage' }) : []}
      mobileTabsLabel={t('header.menu')}
    >
      <div className="page-toolbar">
        <div className="sr-only"><h2>{t('exams.results.title')}</h2></div>
        <Link to={backTo} state={backState} className="btn page-back-button">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{exam ? t('exams.results.backToCourse', { course: exam.courseTitle }) : t('exams.results.back')}</span>
        </Link>
        <div className="page-toolbar-actions">
          <RefreshButton onRefresh={() => load({ silent: true })} />
          <button type="button" className="btn btn-primary" onClick={exportExcel} disabled={!data || loading}>
            <FileSpreadsheet size={16} aria-hidden="true" />
            <span>{t('exams.results.exportExcel')}</span>
          </button>
        </div>
      </div>

      {error && <p className="auth-error" role="alert">{error}</p>}

      {loading ? (
        <DataLoader label={t('exams.loading')} />
      ) : exam && (
        <>
          <section className="dashboard-card exam-results-head">
            <p className="exam-intro-course">{exam.courseTitle}</p>
            <h3>{exam.title}</h3>
            <div className="course-exam-meta">
              <span className={`course-exam-pill ${exam.published ? 'is-published' : 'is-draft'}`}>
                {exam.published ? t('exams.manage.published') : t('exams.manage.draft')}
              </span>
              <span>{exam.lessonId ? t('exams.editor.scopeLesson', { title: exam.lessonTitle }) : t('exams.editor.scopeFinal')}</span>
              <span>{t('exams.questionCount', { count: Number(exam.questionCount) || 0 })}</span>
              <span>{exam.timeLimitMinutes ? t('exams.timeLimitValue', { minutes: exam.timeLimitMinutes }) : t('exams.noTimeLimit')}</span>
              <span>{exam.maxAttempts ? t('exams.maxAttemptsValue', { count: exam.maxAttempts }) : t('exams.unlimitedAttempts')}</span>
            </div>
          </section>

          <div className="exam-results-stats">
            {statCards.map(({ key, icon: Icon, label, value }) => (
              <div key={key} className="dashboard-card exam-results-stat">
                <span className="exam-results-stat-icon"><Icon size={20} aria-hidden="true" /></span>
                <span>
                  <small>{label}</small>
                  <strong>{value}</strong>
                </span>
              </div>
            ))}
          </div>

          <section className="dashboard-card exam-results-table-card">
            <div className="exam-results-filters">
              <label className="exam-results-search">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={t('exams.results.searchPlaceholder')}
                  aria-label={t('exams.results.searchPlaceholder')}
                />
              </label>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('exams.results.sortLabel')}>
                <option value="name">{t('exams.results.sortName')}</option>
                <option value="best">{t('exams.results.sortBest')}</option>
                <option value="attempts">{t('exams.results.sortAttempts')}</option>
                <option value="recent">{t('exams.results.sortRecent')}</option>
              </select>
              <span className="visibility-picker-hint">
                {t('exams.results.showing', { count: students.length, total: summary?.studentCount ?? 0 })}
              </span>
            </div>

            {students.length === 0 ? (
              <p className="empty-state">
                {(summary?.studentCount ?? 0) === 0 ? t('exams.results.empty') : t('exams.results.noMatch')}
              </p>
            ) : (
              <div className="exam-results-table-wrap">
                <table className="data-table exam-results-table">
                  <thead>
                    <tr>
                      <th>{t('exams.results.colIndex')}</th>
                      <th>{t('exams.results.colName')}</th>
                      <th>{t('exams.results.colClass')}</th>
                      <th>{t('exams.results.colAttempts')}</th>
                      <th>{t('exams.results.colBest')}</th>
                      <th>{t('exams.results.colLast')}</th>
                      <th>{t('exams.results.colLastSubmitted')}</th>
                      <th aria-label={t('exams.results.colDetails')} />
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((s, index) => {
                      const open = expanded.has(s.userId);
                      return (
                        <Fragment key={s.userId}>
                          <tr className={open ? 'is-open' : ''}>
                            <td>{index + 1}</td>
                            <td>
                              <strong>{s.fullName}</strong>
                              <div className="data-table-sub">{s.email}</div>
                            </td>
                            <td>{s.classNames || '—'}</td>
                            <td>
                              {s.attemptCount}
                              {s.inProgress && <span className="course-exam-pill is-progress exam-results-live">{t('exams.results.inProgress')}</span>}
                            </td>
                            <td><strong className="exam-results-score">{formatScore(s.bestScore)}</strong></td>
                            <td>{formatScore(s.lastScore)}</td>
                            <td>{formatTime(s.lastSubmittedAt, locale)}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-icon"
                                onClick={() => toggle(s.userId)}
                                aria-expanded={open}
                                aria-label={t('exams.results.colDetails')}
                                title={t('exams.results.colDetails')}
                              >
                                <ChevronDown size={16} aria-hidden="true" className={open ? 'is-rotated' : ''} />
                              </button>
                            </td>
                          </tr>
                          {open && (
                            <tr className="exam-results-attempts-row">
                              <td colSpan={8}>
                                <table className="exam-results-attempts">
                                  <thead>
                                    <tr>
                                      <th>{t('exams.results.colAttemptNo')}</th>
                                      <th>{t('exams.results.colStarted')}</th>
                                      <th>{t('exams.results.colSubmitted')}</th>
                                      <th>{t('exams.results.colDuration')}</th>
                                      <th>{t('exams.results.colScore')}</th>
                                      <th>{t('exams.results.colCorrect')}</th>
                                      <th>{t('exams.results.colStatus')}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(s.attempts || []).map((a, i) => {
                                      const minutes = durationMinutes(a.startedAt, a.endedAt);
                                      return (
                                        <tr key={a.id}>
                                          <td>{i + 1}</td>
                                          <td>{formatTime(a.startedAt, locale)}</td>
                                          <td>{a.endedAt ? formatTime(a.endedAt, locale) : '—'}</td>
                                          <td>{minutes == null ? '—' : t('exams.timeLimitValue', { minutes })}</td>
                                          <td>{a.endedAt ? formatScore(a.score) : '—'}</td>
                                          <td>{a.endedAt && a.totalQuestions != null ? `${a.correctCount ?? 0}/${a.totalQuestions}` : '—'}</td>
                                          <td>{endReasonLabel(a)}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </DashboardShell>
  );
}
