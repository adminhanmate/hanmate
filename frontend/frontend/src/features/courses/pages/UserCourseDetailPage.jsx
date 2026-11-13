import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getCourseDetailApi } from '../courses.api';

export default function UserCourseDetailPage() {
  const { t } = useTranslation();
  const { courseId } = useParams();
  const { user, accessToken, logout } = useAuth();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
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
          <h2>{loading ? t('dashboard.courseDetail.loading') : course?.title}</h2>
          {course?.description && <p className="dashboard-subtitle">{course.description}</p>}
        </div>
        <span className="role-chip">{user.role}</span>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {!loading && course && (
        <div className="dashboard-card" style={{ padding: 20 }}>
          {course.lessons.length === 0 ? (
            <p className="empty-state">{t('dashboard.courseDetail.noLessons')}</p>
          ) : (
            <div className="lesson-list">
              {course.lessons.map((l) => (
                <div key={l.id} className="lesson-list-item">
                  <Link to={`/user/courses/${course.id}/lessons/${l.id}`}>{l.title}</Link>
                </div>
              ))}
            </div>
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
