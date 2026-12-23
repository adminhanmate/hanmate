import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, BookOpen, ClipboardCheck, Layers } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getCoursesApi } from '../../courses/courses.api';
import DataLoader from '../../../components/common/DataLoader';
import MyClassesPanel from '../../classes/MyClassesPanel';
import RefreshButton from '../../../components/common/RefreshButton';

/**
 * User dashboard content.
 * Route/layout concerns stay in pages/user/UserPage.jsx.
 * API endpoints are intentionally unchanged.
 */
export default function UserDashboardContent({ activeTab = 'lessons' }) {
  const { t, i18n } = useTranslation();
  const { user, accessToken } = useAuth();
  const [courses, setCourses] = useState([]);
  const [courseSort, setCourseSort] = useState('ascending');
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [error, setError] = useState('');

  const classesPanelRef = useRef(null);

  // silent = làm mới: giữ danh sách đang hiển thị, không hiện màn hình tải.
  const loadCourses = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoadingCourses(true);
    setError('');
    try {
      const data = await getCoursesApi(accessToken);
      setCourses(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoadingCourses(false);
    }
  }, [accessToken]);

  function refreshActiveTab() {
    if (activeTab === 'classes') {
      return Promise.all([classesPanelRef.current?.refresh(), loadCourses({ silent: true })]);
    }
    return loadCourses({ silent: true });
  }

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const activeLabelKey = activeTab === 'ai'
    ? 'dashboard.user.navAI'
    : activeTab === 'exam'
      ? 'dashboard.user.navExam'
      : activeTab === 'classes'
        ? 'dashboard.user.navClasses'
        : 'dashboard.user.navLessons';
  const activeLabel = t(activeLabelKey);
  const totalLessons = courses.reduce(
    (total, course) => total + (Number(course.lessonCount) || 0),
    0
  );
  const sortedCourses = useMemo(() => {
    if (courseSort === 'current') return [...courses];

    return [...courses].sort((first, second) => {
      const firstHsk = String(first.title || '').match(/\bHSK\s*(\d+)/i);
      const secondHsk = String(second.title || '').match(/\bHSK\s*(\d+)/i);
      const firstLevel = firstHsk ? Number(firstHsk[1]) : null;
      const secondLevel = secondHsk ? Number(secondHsk[1]) : null;
      const comparison = firstLevel !== null && secondLevel !== null && firstLevel !== secondLevel
        ? firstLevel - secondLevel
        : (first.title || '').localeCompare(
          second.title || '',
          i18n.language,
          { numeric: true, sensitivity: 'base' }
        );

      return courseSort === 'ascending' ? comparison : -comparison;
    });
  }, [courseSort, courses, i18n.language]);

  return (
    <>
      <div className="dashboard-header user-dashboard-header">
        <div className="user-dashboard-header-copy">
          <span className="user-dashboard-eyebrow">{t('dashboard.user.brandSubtitle')}</span>
          <h2>{activeLabel}</h2>
          <p className="dashboard-subtitle">
            {t('dashboard.user.greeting', { name: user.fullName })}
          </p>
        </div>
        <div className="dashboard-header-actions">
          {(activeTab === 'lessons' || activeTab === 'classes') && (
            <RefreshButton onRefresh={refreshActiveTab} />
          )}
          <span className="role-chip">{t(`common.roles.${user.role}`)}</span>
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {activeTab === 'lessons' && (
        <section className="user-dashboard-section" aria-labelledby="user-courses-title">
          <div className="user-dashboard-section-heading">
            <div>
              <h3 id="user-courses-title">{t('dashboard.user.myCourses')}</h3>
              <p>{t('dashboard.user.lessonsHint')}</p>
            </div>
            {!loadingCourses && !error && (
              <div
                className="user-dashboard-summary"
                role="group"
                aria-label={t('dashboard.user.myCourses')}
              >
                <div className="user-dashboard-stat">
                  <span className="user-dashboard-stat-icon"><Layers aria-hidden="true" size={18} /></span>
                  <span className="user-dashboard-stat-copy">
                    <strong>{courses.length}</strong>
                    <span>{t('dashboard.user.courseSummary')}</span>
                  </span>
                </div>
                <div className="user-dashboard-stat">
                  <span className="user-dashboard-stat-icon"><BookOpen aria-hidden="true" size={18} /></span>
                  <span className="user-dashboard-stat-copy">
                    <strong>{totalLessons}</strong>
                    <span>{t('dashboard.user.lessonSummary')}</span>
                  </span>
                </div>
              </div>
            )}
          </div>

          {loadingCourses ? (
            <DataLoader label={t('dashboard.user.loadingCourses')} />
          ) : courses.length === 0 ? (
            <div className="user-dashboard-empty">
              <BookOpen aria-hidden="true" size={24} />
              <p>{t('dashboard.user.noCourses')}</p>
            </div>
          ) : (
            <>
              {courses.length > 1 && (
                <div className="user-course-sort-toolbar">
                  <label className="user-course-sort-control" htmlFor="user-course-sort">
                    <span>{t('dashboard.user.sortCourses')}</span>
                    <select
                      id="user-course-sort"
                      value={courseSort}
                      onChange={(event) => setCourseSort(event.target.value)}
                    >
                      <option value="ascending">{t('dashboard.user.hskAscending')}</option>
                      <option value="descending">{t('dashboard.user.hskDescending')}</option>
                      <option value="current">{t('dashboard.user.currentCourseOrder')}</option>
                    </select>
                  </label>
                </div>
              )}
              <div className="course-grid user-course-grid">
                {sortedCourses.map((course, index) => (
                  <Link
                    key={course.id}
                    to={`/user/courses/${course.id}`}
                    className="course-card-link dashboard-card"
                  >
                    <span className="user-course-card-top">
                      <span className="user-course-card-index">
                        <BookOpen aria-hidden="true" size={18} />
                        <span>{String(index + 1).padStart(2, '0')}</span>
                      </span>
                      <ArrowUpRight aria-hidden="true" size={20} />
                    </span>
                    <h4 className="user-course-card-title">{course.title}</h4>
                    {course.visibility === 'CLASS' && (
                      <span className="material-badge material-badge-private" style={{ marginLeft: 0, justifySelf: 'start' }}>
                        {(course.classes || []).length
                          ? t('classes.privateTo', { names: course.classes.map((cls) => cls.name).join(', ') })
                          : t('classes.privateBadge')}
                      </span>
                    )}
                    {course.description && (
                      <p className="user-course-card-description">{course.description}</p>
                    )}
                    <span className="user-course-card-footer">
                      <span>{t('dashboard.user.lessonCount', { count: course.lessonCount })}</span>
                      <span>{t('dashboard.user.navLessons')}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {activeTab === 'classes' && (
        <MyClassesPanel
          ref={classesPanelRef}
          accessToken={accessToken}
          onMembershipChange={() => loadCourses({ silent: true })}
        />
      )}

      {activeTab === 'exam' && (
        <section className="dashboard-card user-exam-panel" aria-labelledby="user-exam-title">
          <span className="user-exam-icon"><ClipboardCheck aria-hidden="true" size={24} /></span>
          <div className="user-exam-copy">
            <h3 id="user-exam-title">{activeLabel}</h3>
            <p>{t('dashboard.user.examHint')}</p>
          </div>
          {user.examLocked ? (
            <p className="auth-error user-exam-notice">
              {t('dashboard.user.examLockedNotice')}
            </p>
          ) : (
            <Link to="/user/exam" className="btn btn-primary user-exam-action">
              {t('dashboard.user.goToExam')}
              <ArrowUpRight aria-hidden="true" size={17} />
            </Link>
          )}
        </section>
      )}

    </>
  );
}
