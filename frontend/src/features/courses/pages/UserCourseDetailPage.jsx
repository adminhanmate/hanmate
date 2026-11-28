import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getCourseDetailApi } from '../courses.api';
import DataLoader from '../../../components/common/DataLoader';

export default function UserCourseDetailPage() {
  const { t, i18n } = useTranslation();
  const { courseId } = useParams();
  const { user, accessToken, logout } = useAuth();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('course');

  const sortedLessons = useMemo(() => {
    const lessons = course?.lessons;
    if (!Array.isArray(lessons)) return [];

    const comparePosition = (first, second) =>
      (Number(first.position) || 0) - (Number(second.position) || 0);

    if (sortBy === 'course') return [...lessons];

    if (sortBy === 'title-asc' || sortBy === 'title-desc') {
      const direction = sortBy === 'title-asc' ? 1 : -1;
      return [...lessons].sort((first, second) => (
        direction * (first.title || '').localeCompare(
          second.title || '',
          i18n.language,
          { numeric: true, sensitivity: 'base' }
        )
      ));
    }

    const direction = sortBy === 'newest' ? -1 : 1;
    return [...lessons].sort((first, second) => {
      const firstDate = Date.parse(first.created_at || '') || 0;
      const secondDate = Date.parse(second.created_at || '') || 0;
      return direction * (firstDate - secondDate) || comparePosition(first, second);
    });
  }, [course?.lessons, i18n.language, sortBy]);

  useEffect(() => {
    if (!accessToken) return;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getCourseDetailApi(accessToken, courseId);
        setCourse(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [accessToken, courseId]);

  return (
    <div className="dashboard">
      <p className="breadcrumb">
        <Link to="/user">{t('dashboard.courseDetail.backToList')}</Link>
      </p>

      <div className="dashboard-header">
        <div>
          <h2>{loading ? '' : course?.title}</h2>
          {course?.description && <p className="dashboard-subtitle">{course.description}</p>}
        </div>
        <span className="role-chip">{user.role}</span>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {loading && <DataLoader label={t('dashboard.courseDetail.loading')} />}

      {!loading && course && (
        <div className="dashboard-card" style={{ padding: 20 }}>
          {course.lessons.length === 0 ? (
            <p className="empty-state">{t('dashboard.courseDetail.noLessons')}</p>
          ) : (
            <>
              <div className="lesson-sort-toolbar">
                <span className="lesson-sort-count">
                  {t('dashboard.user.lessonCount', { count: course.lessons.length })}
                </span>
                <label className="lesson-sort-control" htmlFor="user-course-lesson-sort">
                  <span>{t('dashboard.courseDetail.sortLessons')}</span>
                  <select
                    id="user-course-lesson-sort"
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value)}
                  >
                    <option value="course">{t('dashboard.courseDetail.courseOrder')}</option>
                    <option value="title-asc">{t('dashboard.courseDetail.titleAscending')}</option>
                    <option value="title-desc">{t('dashboard.courseDetail.titleDescending')}</option>
                    <option value="newest">{t('dashboard.courseDetail.newestFirst')}</option>
                    <option value="oldest">{t('dashboard.courseDetail.oldestFirst')}</option>
                  </select>
                </label>
              </div>
              <div className="lesson-list">
                {sortedLessons.map((lesson) => (
                  <div key={lesson.id} className="lesson-list-item">
                    <Link to={`/user/courses/${course.id}/lessons/${lesson.id}`}>
                      {lesson.title}
                    </Link>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="dashboard-footer">
        <button type="button" className="btn" onClick={logout}>
          {t('dashboard.logout')}
        </button>
      </div>
    </div>
  );
}
