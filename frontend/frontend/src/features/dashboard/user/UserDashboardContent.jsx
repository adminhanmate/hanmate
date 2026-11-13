import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getCoursesApi } from '../../courses/courses.api';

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

  useEffect(() => {
    (async () => {
      setLoadingCourses(true);
      setError('');
      try {
        const data = await getCoursesApi(accessToken);
        setCourses(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoadingCourses(false);
      }
    })();
  }, [accessToken]);

  const activeLabel = t(
    activeTab === 'exam' ? 'dashboard.user.navExam' : 'dashboard.user.navLessons'
  );

  return (
    <>
      <div className="dashboard-header">
        <div>
          <h2>{activeLabel}</h2>
          <p className="dashboard-subtitle">
            {t('dashboard.user.greeting', { name: user.fullName })}
          </p>
        </div>
        <span className="role-chip">{t(`common.roles.${user.role}`)}</span>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {activeTab === 'lessons' && (
        <>
          <p style={{ opacity: 0.8, marginBottom: 16 }}>
            {t('dashboard.user.lessonsHint')}
          </p>
          {loadingCourses ? (
            <p className="empty-state">{t('dashboard.user.loadingCourses')}</p>
          ) : courses.length === 0 ? (
            <p className="empty-state">{t('dashboard.user.noCourses')}</p>
          ) : (
            <div className="course-grid">
              {courses.map((course) => (
                <Link
                  key={course.id}
                  to={`/user/courses/${course.id}`}
                  className="course-card-link dashboard-card"
                >
                  <h4>{course.title}</h4>
                  <p>
                    {t('dashboard.user.lessonCount', { count: course.lessonCount })}
                    {course.description ? ` · ${course.description}` : ''}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      {activeTab === 'exam' && (
        <div className="dashboard-card" style={{ padding: 20 }}>
          {user.examLocked ? (
            <p className="auth-error" style={{ marginBottom: 0 }}>
              {t('dashboard.user.examLockedNotice')}
            </p>
          ) : (
            <>
              <p style={{ opacity: 0.8, marginBottom: 16 }}>
                {t('dashboard.user.examHint')}
              </p>
              <Link to="/user/exam" className="btn btn-primary">
                {t('dashboard.user.goToExam')}
              </Link>
            </>
          )}
        </div>
      )}
    </>
  );
}
