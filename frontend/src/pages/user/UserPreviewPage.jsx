import './UserPreviewPage.css';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import { getCoursesApi as getTeacherCoursesApi } from '../../features/teaching/courses/courses.api';
import DataLoader from '../../components/common/DataLoader';
import DashboardShell from '../../layouts/DashboardShell';
import NavIcon from '../../components/common/NavIcon';

/**
 * Trang xem trước giao diện USER dành cho TEACHER và ADMIN.
 * Đây là preview, không đổi role và không giả mạo phiên đăng nhập USER.
 * Dữ liệu khóa học lấy từ API quản lý của TEACHER/ADMIN để preview có nội dung thật.
 */
export default function UserPreviewPage({ embedded = false }) {
  const { t } = useTranslation();
  const { user, accessToken } = useAuth();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState('lessons');
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const backItem = user?.role === 'ADMIN'
    ? { key: 'admin', label: t('common.nav.users'), icon: 'users', to: '/admin' }
    : { key: 'students', label: t('common.nav.students'), icon: 'graduation', to: '/teacher' };

  const navItems = [
    backItem,
    { key: 'userPreview', label: t('common.nav.userPreview'), icon: 'eye', to: '/preview/user' },
    { key: 'courses', label: t('common.nav.courses'), icon: 'book', to: '/courses/manage' },
  ];

  useEffect(() => {
    if (!accessToken) return undefined;
    let cancelled = false;
    async function loadCourses() {
      setLoading(true);
      setError('');
      try {
        const data = await getTeacherCoursesApi(accessToken);
        if (!cancelled) setCourses(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!cancelled) setError(err.message || t('dashboard.userPreview.loadFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadCourses();
    return () => { cancelled = true; };
  }, [accessToken]);

  const content = (
    <div className="user-preview-page">
        <div className="preview-banner">
          <div>
            <strong><NavIcon icon="eye" /> {t('common.nav.userPreview')}</strong>
            <p>{t('dashboard.userPreview.banner')}</p>
          </div>
          <span className="preview-badge">Preview · User</span>
        </div>

        <div className="dashboard-header">
          <div>
            <h2>{activeTab === 'lessons' ? t('dashboard.user.navLessons') : activeTab === 'exam' ? t('dashboard.user.navExam') : t('dashboard.user.navProfile')}</h2>
            <p className="dashboard-subtitle">{t('dashboard.userPreview.greeting', { name: user?.fullName || 'User' })}</p>
          </div>
          <span className="role-chip">User view</span>
        </div>

        <div className="preview-tabs" role="tablist" aria-label="User preview tabs">
          <button className={activeTab === 'lessons' ? 'active' : ''} onClick={() => setActiveTab('lessons')}><NavIcon icon="book" /> {t('dashboard.user.navLessons')}</button>
          <button className={activeTab === 'exam' ? 'active' : ''} onClick={() => setActiveTab('exam')}><NavIcon icon="exam" /> {t('dashboard.user.navExam')}</button>
          <button className={activeTab === 'profile' ? 'active' : ''} onClick={() => setActiveTab('profile')}><NavIcon icon="user" /> {t('dashboard.user.navProfile')}</button>
        </div>

        {activeTab === 'lessons' && (
          <section>
            <p className="preview-hint">{t('dashboard.user.lessonsHint')}</p>
            {error && <p className="auth-error">{error}</p>}
            {loading ? (
              <DataLoader label={t('dashboard.user.loadingCourses')} />
            ) : courses.length === 0 ? (
              <div className="dashboard-card preview-empty">
                <span aria-hidden="true"><NavIcon icon="book" /></span>
                <h3>{t('dashboard.user.noCourses')}</h3>
                <p>{t('dashboard.userPreview.noCourses')}</p>
              </div>
            ) : (
              <div className="course-grid">
                {courses.map((course) => (
                  <article key={course.id} className="course-card-link dashboard-card preview-course-card">
                    <div className="preview-course-icon" aria-hidden="true"><NavIcon icon="book" /></div>
                    <div>
                      <h4>{course.title}</h4>
                      <p>{t('dashboard.user.lessonCount', { count: course.lessonCount || 0 })}</p>
                      {course.description && <small>{course.description}</small>}
                    </div>
                    <button type="button" className="btn btn-primary preview-disabled" disabled>
                      {t('dashboard.userPreview.viewLesson')}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'exam' && (
          <section className="dashboard-card preview-feature-card">
            <div className="preview-feature-icon" aria-hidden="true"><NavIcon icon="exam" /></div>
            <h3>{t('dashboard.user.navExam')}</h3>
            <p>{t('dashboard.userPreview.examDescription')}</p>
            <button type="button" className="btn btn-primary preview-disabled" disabled>
              {t('dashboard.user.goToExam')}
            </button>
            <small>{t('dashboard.userPreview.disabledNotice')}</small>
          </section>
        )}

        {activeTab === 'profile' && (
          <section className="dashboard-card profile-card preview-profile-card">
            <div className="info-row"><span>{t('dashboard.user.fullName')}</span><span>{user?.fullName || t('common.sampleUser')}</span></div>
            <div className="info-row"><span>{t('dashboard.user.email')}</span><span>{user?.email || 'user@example.com'}</span></div>
            <div className="info-row"><span>{t('dashboard.user.role')}</span><span className="badge badge-user">USER</span></div>
            <div className="info-row"><span>{t('dashboard.user.examPermission')}</span><span className="status-pill enabled">{t('dashboard.user.examAllowed')}</span></div>
            <div className="preview-feature-card compact">
              <h3>{t('dashboard.user.changePassword')}</h3>
              <p>{t('dashboard.userPreview.profileDescription')}</p>
              <button type="button" className="btn preview-disabled" disabled>{t('dashboard.user.changePassword')}</button>
            </div>
          </section>
        )}
    </div>
  );

  if (embedded) return content;

  return (
    <DashboardShell
      brandSubtitle={t('common.nav.userPreview')}
      navItems={navItems.map((item) => ({ ...item, active: location.pathname === item.to }))}
    >
      {content}
    </DashboardShell>
  );
}
