import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getCourseDetailApi } from '../courses.api';
import DataLoader from '../../../components/common/DataLoader';
import StudentPageShell, { StudentPageHeader } from '../../../layouts/StudentPageShell';

export default function UserCourseDetailPage() {
  const { t, i18n } = useTranslation();
  const { courseId } = useParams();
  // Mở từ thẻ lớp ở tab "Lớp học" thì nút quay lại trở về đúng tab đó.
  const fromClass = useLocation().state?.fromClass;
  const { accessToken } = useAuth();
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

  // silent = làm mới: giữ nội dung đang hiển thị, không hiện màn hình tải.
  const loadCourse = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await getCourseDetailApi(accessToken, courseId);
      setCourse(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [accessToken, courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  return (
    <StudentPageShell activeKey={fromClass ? 'classes' : 'lessons'}>
      <StudentPageHeader
        back={fromClass
          ? { to: `/user?tab=classes&class=${encodeURIComponent(fromClass.id)}`, label: t('classes.backToClass', { name: fromClass.name }) }
          : { to: '/user', label: t('dashboard.courseDetail.backToList') }}
        title={loading ? '' : course?.title}
        subtitle={course?.description}
        onRefresh={() => loadCourse({ silent: true })}
      />

      {error && <p className="auth-error">{error}</p>}

      {loading && <DataLoader label={t('dashboard.courseDetail.loading')} />}

      {!loading && course && (
        <div className="dashboard-card user-subpage-card">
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
                    <Link
                      to={`/user/courses/${course.id}/lessons/${lesson.id}`}
                      state={fromClass ? { fromClass } : undefined}
                    >
                      {lesson.title}
                    </Link>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </StudentPageShell>
  );
}
