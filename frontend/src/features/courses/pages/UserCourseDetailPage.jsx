import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  BookOpenText,
  ChevronDown,
  ChevronRight,
  Info,
  ListTree,
  FileText,
  Paperclip,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getCourseDetailApi } from '../courses.api';
import { getLessonDetailApi } from '../../lessons/lessons.api';
import DataLoader from '../../../components/common/DataLoader';
import MaterialViewer, { MaterialBadges } from '../../../components/common/MaterialViewer';
import MaterialIcon from '../../../components/common/MaterialIcon';
import StudentPageShell, { StudentPageHeader } from '../../../layouts/StudentPageShell';
import MyExamsList from '../../exams/components/MyExamsList';

// 4 kỹ năng - phải khớp với enum SkillType bên backend.
const SKILL_ORDER = ['LISTENING', 'SPEAKING', 'READING', 'WRITING'];

/** Nhóm tài liệu: theo kỹ năng; video không gắn kỹ năng và tài liệu còn lại có nhóm riêng. */
function groupMaterials(materials) {
  const groups = SKILL_ORDER.map((skill) => ({
    key: skill,
    items: materials.filter((m) => m.skillType === skill),
  }));
  groups.push({ key: 'VIDEO', items: materials.filter((m) => !m.skillType && m.fileType === 'VIDEO') });
  groups.push({ key: 'OTHER', items: materials.filter((m) => !m.skillType && m.fileType !== 'VIDEO') });
  return groups.filter((group) => group.items.length > 0);
}

/**
 * Trang học của học viên (/user/courses/:courseId[/lessons/:lessonId]):
 * - Bên trái: "Thông tin chung" + danh sách bài; bài đang mở có 2 mục
 *   "Nội dung bài học" và "Tài liệu tham khảo".
 * - Bên phải: nội dung mục đang chọn; tài liệu chia nhóm, bấm vào để mở xem ngay.
 * Trên điện thoại danh sách bài thu gọn thành nút "Danh sách bài".
 * ?section=materials mở thẳng phần tài liệu.
 */
export default function UserCourseDetailPage() {
  const { t } = useTranslation();
  const { courseId, lessonId } = useParams();
  const navigate = useNavigate();
  // Mở từ trang lớp ở tab "Lớp học" thì giữ ngữ cảnh để quay lại đúng lớp.
  const fromClass = useLocation().state?.fromClass;
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, accessToken } = useAuth();

  const [course, setCourse] = useState(null);
  const [loadingCourse, setLoadingCourse] = useState(true);
  const [lesson, setLesson] = useState(null);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [error, setError] = useState('');
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [openMaterialIds, setOpenMaterialIds] = useState(() => new Set());

  // silent = làm mới: giữ nội dung đang hiển thị, không hiện màn hình tải.
  const loadCourse = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoadingCourse(true);
    setError('');
    try {
      setCourse(await getCourseDetailApi(accessToken, courseId));
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoadingCourse(false);
    }
  }, [accessToken, courseId]);

  const loadLesson = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken || !lessonId) return;
    if (!silent) setLoadingLesson(true);
    setError('');
    try {
      setLesson(await getLessonDetailApi(accessToken, courseId, lessonId));
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoadingLesson(false);
    }
  }, [accessToken, courseId, lessonId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  useEffect(() => {
    loadLesson();
  }, [loadLesson]);

  const lessons = Array.isArray(course?.lessons) ? course.lessons : [];
  const lessonIndex = lessons.findIndex((item) => item.id === lessonId);
  const currentLesson = lessonId && lesson?.id === lessonId ? lesson : null;
  const materials = currentLesson?.materials || [];
  const requestedSection = searchParams.get('section');
  // Chưa chọn mục: bài không có nội dung nhưng có tài liệu thì mở thẳng phần tài liệu.
  const section = requestedSection === 'materials' || requestedSection === 'content'
    ? requestedSection
    : (currentLesson && !currentLesson.content && materials.length > 0 ? 'materials' : 'content');
  const linkState = fromClass ? { fromClass } : undefined;

  // nextSection: 'content' | 'materials' khi bấm mục con; bỏ trống = tự chọn theo bài.
  function openLesson(nextLessonId, nextSection) {
    setOutlineOpen(false);
    setOpenMaterialIds(new Set());
    const query = nextSection ? `?section=${nextSection}` : '';
    if (nextLessonId === lessonId) {
      setSearchParams(nextSection ? { section: nextSection } : {}, { replace: true, state: linkState });
      return;
    }
    navigate(`/user/courses/${courseId}/lessons/${nextLessonId}${query}`, { state: linkState });
  }

  function openGeneralInfo() {
    setOutlineOpen(false);
    navigate(`/user/courses/${courseId}`, { state: linkState });
  }

  function toggleMaterial(id) {
    setOpenMaterialIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function refresh() {
    return Promise.all([loadCourse({ silent: true }), loadLesson({ silent: true })]);
  }

  const back = fromClass
    ? { to: `/user?tab=classes&class=${encodeURIComponent(fromClass.id)}`, label: t('classes.backToClass', { name: fromClass.name }) }
    : { to: '/user', label: t('dashboard.courseDetail.backToList') };

  // Bài chưa có bài đọc: giải thích rõ và chỉ chỗ học tiếp (tài liệu đính kèm hoặc bài sau).
  function renderNoContent() {
    const nextLesson = lessonIndex >= 0 ? lessons[lessonIndex + 1] : null;
    return (
      <div className="lesson-empty" role="status">
        <span className="lesson-empty-icon"><FileText size={22} aria-hidden="true" /></span>
        <div className="lesson-empty-body">
          <strong>{t('dashboard.lessonRead.noContentTitle')}</strong>
          <p>
            {materials.length > 0
              ? t('dashboard.lessonRead.noContentWithMaterials', { count: materials.length })
              : t('dashboard.lessonRead.noContentEmpty')}
          </p>
          <div className="lesson-empty-actions">
            {materials.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={() => openLesson(lessonId, 'materials')}>
                <Paperclip size={16} aria-hidden="true" />
                <span>{t('dashboard.courseLearning.viewMaterials', { count: materials.length })}</span>
              </button>
            )}
            {nextLesson && (
              <button type="button" className="btn" onClick={() => openLesson(nextLesson.id)}>
                <span>{t('dashboard.lessonRead.nextLesson', { title: nextLesson.title })}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  function renderMain() {
    if (!lessonId) {
      return (
        <section className="course-learning-panel" aria-labelledby="course-info-title">
          <h3 id="course-info-title" className="course-learning-panel-title">{t('dashboard.courseLearning.generalInfo')}</h3>
          <dl className="course-info-list">
            <div>
              <dt>{t('dashboard.courseLearning.courseName')}</dt>
              <dd>{course.title}</dd>
            </div>
            {course.description && (
              <div>
                <dt>{t('dashboard.courseLearning.description')}</dt>
                <dd>{course.description}</dd>
              </div>
            )}
            <div>
              <dt>{t('dashboard.courseLearning.lessonTotal')}</dt>
              <dd>{t('dashboard.user.lessonCount', { count: lessons.length })}</dd>
            </div>
            {fromClass && (
              <div>
                <dt>{t('dashboard.courseLearning.class')}</dt>
                <dd>{fromClass.name}</dd>
              </div>
            )}
          </dl>
          {lessons.length > 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => openLesson(lessons[0].id)}>
              <BookOpenText size={16} aria-hidden="true" />
              <span>{t('dashboard.courseLearning.start')}</span>
            </button>
          ) : (
            <p className="empty-state">{t('dashboard.courseDetail.noLessons')}</p>
          )}
        </section>
      );
    }

    if (loadingLesson || !currentLesson) {
      return error ? null : <DataLoader label={t('dashboard.lessonRead.loading')} />;
    }

    if (section === 'content') {
      return (
        <section className="course-learning-panel" aria-labelledby="lesson-content-title">
          <h3 id="lesson-content-title" className="course-learning-panel-title">
            {t('dashboard.courseLearning.lessonContent')}
          </h3>
          {currentLesson.content ? (
            <div className="lesson-content">{currentLesson.content}</div>
          ) : (
            renderNoContent()
          )}
          {currentLesson.content && materials.length > 0 && (
            <button type="button" className="btn course-learning-next" onClick={() => openLesson(lessonId, 'materials')}>
              <Paperclip size={16} aria-hidden="true" />
              <span>{t('dashboard.courseLearning.viewMaterials', { count: materials.length })}</span>
            </button>
          )}
        </section>
      );
    }

    return (
      <section className="course-learning-panel" aria-labelledby="lesson-materials-title">
        <h3 id="lesson-materials-title" className="course-learning-panel-title">
          {t('dashboard.courseLearning.materials')}
        </h3>
        {materials.length === 0 ? (
          <p className="empty-state">{t('dashboard.courseLearning.noMaterials')}</p>
        ) : (
          groupMaterials(materials).map((group) => (
            <fieldset key={group.key} className="material-group">
              <legend>
                {group.key === 'OTHER'
                  ? t('dashboard.courseLearning.otherMaterials')
                  : t(`common.skills.${group.key}`)}
              </legend>
              <ul className="material-file-list">
                {group.items.map((material) => {
                  const open = openMaterialIds.has(material.id);
                  return (
                    <li key={material.id} className={open ? 'is-open' : ''}>
                      <button
                        type="button"
                        className="material-file-row"
                        aria-expanded={open}
                        onClick={() => toggleMaterial(material.id)}
                      >
                        <MaterialIcon material={material} />
                        <span className="material-file-name">
                          {material.title}
                          {material.fileFormat && <small>.{material.fileFormat}</small>}
                        </span>
                        <MaterialBadges material={material} />
                        <ChevronDown size={16} aria-hidden="true" className="material-file-chevron" />
                      </button>
                      {open && (
                        <div className="material-file-preview">
                          {material.description && <p className="material-file-description">{material.description}</p>}
                          <MaterialViewer material={material} accessToken={accessToken} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          ))
        )}
      </section>
    );
  }

  return (
    <StudentPageShell activeKey={fromClass ? 'classes' : 'lessons'}>
      <StudentPageHeader
        back={back}
        title={course?.title || ''}
        subtitle={currentLesson?.title}
        onRefresh={refresh}
        className="course-learning-toolbar"
      >
        {course && (
          <div className="page-toolbar-title course-learning-heading">
            <strong>{course.title}</strong>
            {lessonIndex >= 0 && (
              <span>{t('dashboard.courseLearning.lessonOf', { index: lessonIndex + 1, total: lessons.length })}</span>
            )}
          </div>
        )}
        {course && lessons.length > 0 && (
          <button
            type="button"
            className="btn course-outline-toggle"
            aria-expanded={outlineOpen}
            aria-controls="course-outline"
            onClick={() => setOutlineOpen((open) => !open)}
          >
            <ListTree size={16} aria-hidden="true" />
            <span>{t('dashboard.courseLearning.outline')}</span>
          </button>
        )}
      </StudentPageHeader>

      {error && <p className="auth-error">{error}</p>}

      {loadingCourse && <DataLoader label={t('dashboard.courseDetail.loading')} />}

      {!loadingCourse && course && (
        <div className="course-learning">
          <nav
            id="course-outline"
            className={`course-outline ${outlineOpen ? 'is-open' : ''}`}
            aria-label={t('dashboard.courseLearning.outline')}
          >
            <button
              type="button"
              className={`course-outline-item course-outline-info ${!lessonId ? 'is-active' : ''}`}
              aria-current={!lessonId ? 'page' : undefined}
              onClick={openGeneralInfo}
            >
              <Info size={16} aria-hidden="true" />
              <span>{t('dashboard.courseLearning.generalInfo')}</span>
            </button>
            {lessons.map((item, index) => {
              const active = item.id === lessonId;
              return (
                <div key={item.id} className={`course-outline-lesson ${active ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="course-outline-item"
                    aria-expanded={active}
                    onClick={() => openLesson(item.id)}
                  >
                    <span className="course-outline-index">{index + 1}</span>
                    <span className="course-outline-name">{item.title}</span>
                    {active ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                  </button>
                  {active && (
                    <ul className="course-outline-sections">
                      <li>
                        <button
                          type="button"
                          className={section === 'content' ? 'is-active' : ''}
                          aria-current={section === 'content' ? 'page' : undefined}
                          onClick={() => openLesson(item.id, 'content')}
                        >
                          {t('dashboard.courseLearning.lessonContent')}
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          className={section === 'materials' ? 'is-active' : ''}
                          aria-current={section === 'materials' ? 'page' : undefined}
                          onClick={() => openLesson(item.id, 'materials')}
                        >
                          {t('dashboard.courseLearning.materials')}
                          {currentLesson && <span className="course-outline-count">{materials.length}</span>}
                        </button>
                      </li>
                    </ul>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="course-learning-main">
            {lessonId && currentLesson && (
              <h3 className="course-learning-lesson-title">{currentLesson.title}</h3>
            )}
            {renderMain()}
            {!lessonId && user?.role === 'USER' && (
              <MyExamsList accessToken={accessToken} courseId={course.id} hideWhenEmpty />
            )}
          </div>
        </div>
      )}
    </StudentPageShell>
  );
}
