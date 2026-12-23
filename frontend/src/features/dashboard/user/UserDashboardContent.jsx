import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, BookOpen, ClipboardCheck, Layers } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getCoursesApi } from '../../courses/courses.api';
import DataLoader from '../../../components/common/DataLoader';
import MyClassesPanel from '../../classes/MyClassesPanel';
import CourseBrowser from '../../courses/components/CourseBrowser';
import RefreshButton from '../../../components/common/RefreshButton';

/**
 * User dashboard content.
 * Route/layout concerns stay in pages/user/UserPage.jsx.
 * API endpoints are intentionally unchanged.
 */
export default function UserDashboardContent({ activeTab = 'lessons' }) {
  const { t } = useTranslation();
  const { user, accessToken } = useAuth();
  const [courses, setCourses] = useState([]);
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
  // Tab "Bài học" chỉ gồm bài học công khai; bài học riêng của lớp nằm ở tab "Lớp học".
  const publicCourses = useMemo(
    () => courses.filter((course) => (course.visibility || 'PUBLIC') === 'PUBLIC'),
    [courses],
  );
  const totalLessons = publicCourses.reduce(
    (total, course) => total + (Number(course.lessonCount) || 0),
    0,
  );

  return (
    <>
      <div className="dashboard-header user-dashboard-header page-header-actions-only">
        <div className="user-dashboard-header-copy sr-only">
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
                    <strong>{publicCourses.length}</strong>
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
          ) : publicCourses.length === 0 ? (
            <div className="user-dashboard-empty">
              <BookOpen aria-hidden="true" size={24} />
              <p>{t('dashboard.user.noCourses')}</p>
            </div>
          ) : (
            <CourseBrowser courses={publicCourses} idPrefix="public-courses" />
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
