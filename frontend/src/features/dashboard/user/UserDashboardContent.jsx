import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, BookOpen, ClipboardCheck } from 'lucide-react';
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
      <h2 className="sr-only">{activeLabel}</h2>

      {error && <p className="auth-error">{error}</p>}

      {activeTab === 'lessons' && (
        <section className="user-dashboard-section" aria-labelledby="user-courses-title">
          <h3 id="user-courses-title" className="sr-only">{t('dashboard.user.myCourses')}</h3>
          {loadingCourses || publicCourses.length === 0 ? (
            <>
              <div className="page-toolbar">
                <div className="page-toolbar-actions">
                  <RefreshButton onRefresh={() => loadCourses({ silent: true })} />
                </div>
              </div>
              {loadingCourses ? (
                <DataLoader label={t('dashboard.user.loadingCourses')} />
              ) : (
                <div className="user-dashboard-empty">
                  <BookOpen aria-hidden="true" size={24} />
                  <p>{t('dashboard.user.noCourses')}</p>
                </div>
              )}
            </>
          ) : (
            <CourseBrowser
              courses={publicCourses}
              idPrefix="public-courses"
              summary={`${t('dashboard.user.courseCountShort', { count: publicCourses.length })} · ${t('dashboard.user.lessonCount', { count: totalLessons })}`}
              actions={<RefreshButton onRefresh={() => loadCourses({ silent: true })} />}
            />
          )}
        </section>
      )}

      {activeTab === 'classes' && (
        <MyClassesPanel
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
