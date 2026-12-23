import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import {
  getCoursesApi,
  createCourseApi,
  updateCourseApi,
  deleteCourseApi,
  getCourseDetailApi,
  getLessonDetailApi,
  createLessonApi,
  updateLessonApi,
  deleteLessonApi,
} from '../../teaching/courses/courses.api';

import {
  getLessonMaterialsApi,
  addLessonMaterialApi,
  updateLessonMaterialApi,
  deleteLessonMaterialApi,
} from '../../teaching/materials/materials.api';
import DashboardShell from '../../../layouts/DashboardShell';
import { buildTeacherMobileTabs } from '../../../components/dashboard/dashboard.config';
import MaterialViewer, { MaterialBadges } from '../../../components/common/MaterialViewer';
import { isValidLink } from '../../../components/common/materialLinks';
import { getClassesApi } from '../../classes/classes.api';
import VisibilityPicker, { isVisibilityValid } from '../../classes/VisibilityPicker';
import DataLoader from '../../../components/common/DataLoader';
import RefreshButton from '../../../components/common/RefreshButton';
import TransferProgress from '../../../components/common/TransferProgress';
import { createTransferProgressReporter } from '../../../services/api/transferProgress';
import SentencePatternManager from '../../sentence-patterns/SentencePatternManager';
import CourseExamsPanel from '../../exams/components/CourseExamsPanel';

const EMPTY_COURSE_FORM = { title: '', description: '', visibility: 'PUBLIC', classIds: [] };

// Nguồn tài liệu: file tải lên server hoặc link YouTube / Google Drive.
const SOURCE_TYPES = ['UPLOAD', 'YOUTUBE', 'DRIVE'];
const EMPTY_LESSON_FORM = { title: '', content: '' };

// 4 kỹ năng - phải khớp với enum SkillType bên backend.
const SKILL_ORDER = ['LISTENING', 'SPEAKING', 'READING', 'WRITING'];
// Danh sách hiển thị trong dropdown "Nội dung" của form thêm/sửa tài liệu -
// thêm Video vào cùng 4 kỹ năng để giáo viên thấy rõ đây là loại nội dung
// gì (dropdown tự khoá ở "Video" khi file đang chọn là video, xem isVideoMaterial).
const CONTENT_TYPE_ORDER = [...SKILL_ORDER, 'VIDEO'];

// Dung lượng tối đa theo loại file (bytes); đồng bộ với giới hạn API/proxy
// để báo lỗi sớm ngay khi chọn file.
const MATERIAL_MAX_BYTES = {
  IMAGE: 10 * 1024 * 1024, // 10MB
  VIDEO: 500 * 1024 * 1024, // 500MB
  AUDIO: 30 * 1024 * 1024, // 30MB
  DOCUMENT: 700 * 1024 * 1024, // 700MB
};

// Suy ra loại file (để chọn giới hạn dung lượng + kiểu xem trước) từ MIME
// type của file (đủ tin cậy hơn là dựa vào đuôi file ở phía frontend).
function getFileKind(file) {
  if (!file) return null;
  if (file.type.startsWith('image/')) return 'IMAGE';
  if (file.type.startsWith('video/')) return 'VIDEO';
  if (file.type.startsWith('audio/')) return 'AUDIO';
  return 'DOCUMENT';
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export default function CourseManagementPage({ embedded = false }) {
  const { t } = useTranslation();
  const { user, accessToken } = useAuth();
  const location = useLocation();

  function navItemsForRole(role, pathname) {
    const base =
      role === 'ADMIN'
        ? [{ key: 'users', label: t('common.nav.users'), icon: 'users', to: '/admin' }]
        : [{ key: 'students', label: t('common.nav.students'), icon: 'graduation', to: '/teacher' }];

    return [
      ...base,
      { key: 'courses', label: t('common.nav.courses'), icon: 'book', to: '/courses/manage' },
      { key: 'materials', label: t('common.nav.materials'), icon: 'folder', to: '/courses/materials' },
      { key: 'classes', label: t('common.nav.classes'), icon: 'school', to: '/classes/manage' },
    ].map((item) => ({ ...item, active: pathname === item.to }));
  }

  // 'list' = danh sách bài học lớn | 'course' = xem 1 bài học lớn + các bài học nhỏ
  const [view, setView] = useState('list');

  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [error, setError] = useState('');

  const [courseForm, setCourseForm] = useState(null); // null = ẩn form, object = đang mở form (thêm/sửa)
  const [savingCourse, setSavingCourse] = useState(false);

  const [previewMaterial, setPreviewMaterial] = useState(null);

  // Lớp riêng của giáo viên (admin: mọi lớp) - dùng cho lựa chọn "Riêng cho lớp".
  const [ownClasses, setOwnClasses] = useState([]);

  const [activeCourse, setActiveCourse] = useState(null); // CourseDetailResponse khi ở view 'course'
  const [loadingCourseDetail, setLoadingCourseDetail] = useState(false);

  const [lessonForm, setLessonForm] = useState(null); // null = ẩn | { mode: 'create'|'edit', id?, title, content }
  const [savingLesson, setSavingLesson] = useState(false);

  // ---------- Tài liệu nghe/nói/đọc/viết đính kèm 1 bài học nhỏ ----------
  const [patternsLessonId, setPatternsLessonId] = useState(null); // id bài học đang mở panel cấu trúc câu
  const [materialsLessonId, setMaterialsLessonId] = useState(null); // id bài học nhỏ đang mở panel tài liệu
  const [materials, setMaterials] = useState([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [materialForm, setMaterialForm] = useState(null); // null | { mode, id?, skillType, title, description, file }
  const [savingMaterial, setSavingMaterial] = useState(false);
  const [materialUploadProgress, setMaterialUploadProgress] = useState(null);
  const [materialUploadComplete, setMaterialUploadComplete] = useState(false);
  const [filePreviewUrl, setFilePreviewUrl] = useState(null); // xem trước ảnh/video vừa chọn (chưa upload)

  // Tạo URL xem trước cục bộ (chưa upload lên server) mỗi khi giáo viên chọn
  // 1 file ảnh/video mới trong form thêm/sửa tài liệu; luôn dọn URL cũ khi
  // đổi file khác hoặc đóng form, tránh rò rỉ bộ nhớ (memory leak).
  useEffect(() => {
    if (!materialForm?.file) {
      setFilePreviewUrl(null);
      return undefined;
    }
    const kind = getFileKind(materialForm.file);
    if (kind !== 'IMAGE' && kind !== 'VIDEO') {
      setFilePreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(materialForm.file);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [materialForm?.file]);

  // Loại + trạng thái vượt dung lượng của file đang chọn trong form (nếu có)
  // - dùng để hiển thị cảnh báo và chặn nút Lưu, tính lại mỗi lần render.
  const selectedFileKind = materialForm?.file ? getFileKind(materialForm.file) : null;
  const selectedFileMaxBytes = selectedFileKind ? MATERIAL_MAX_BYTES[selectedFileKind] : null;
  const selectedFileTooLarge =
    !!materialForm?.file && !!selectedFileMaxBytes && materialForm.file.size > selectedFileMaxBytes;

  async function loadCourses() {
    if (!accessToken) return;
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
  }

  useEffect(() => {
    loadCourses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return undefined;
    let cancelled = false;
    getClassesApi(accessToken)
      .then((data) => {
        if (!cancelled) setOwnClasses(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        // Không tải được danh sách lớp thì vẫn quản lý bài học bình thường (chỉ chọn được Công khai).
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  // Khi được điều hướng tới từ trang "Tất cả tài liệu" (AllMaterialsPage) với
  // state { openCourseId }, tự động mở đúng khóa học đó thay vì luôn dừng ở
  // danh sách - giúp giáo viên bấm vào 1 tài liệu là tới thẳng nơi quản lý nó.
  useEffect(() => {
    const openCourseId = location.state?.openCourseId;
    if (openCourseId && accessToken) {
      openCourseDetail(openCourseId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, accessToken]);

  async function openCourseDetail(courseId) {
    if (!accessToken) return;
    setError('');
    setLoadingCourseDetail(true);
    setView('course');
    try {
      const data = await getCourseDetailApi(accessToken, courseId);
      setActiveCourse(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingCourseDetail(false);
    }
  }

  // Nút "Làm mới": tải lại dữ liệu của màn hình đang xem (danh sách bài học
  // lớn, hoặc bài học lớn đang mở + panel tài liệu đang mở) mà không xoá nội
  // dung đang hiển thị và không đóng form đang nhập dở.
  async function refreshPage() {
    if (!accessToken) return;
    setError('');
    const fail = (err) => setError(err.message);
    const tasks = [
      getClassesApi(accessToken)
        .then((data) => setOwnClasses(Array.isArray(data) ? data : []))
        .catch(() => {}),
    ];
    if (view === 'course' && activeCourse) {
      tasks.push(getCourseDetailApi(accessToken, activeCourse.id).then(setActiveCourse).catch(fail));
      if (materialsLessonId) {
        tasks.push(
          getLessonMaterialsApi(accessToken, activeCourse.id, materialsLessonId).then(setMaterials).catch(fail),
        );
      }
    } else {
      tasks.push(getCoursesApi(accessToken).then(setCourses).catch(fail));
    }
    await Promise.all(tasks);
  }

  function backToList() {
    setView('list');
    setActiveCourse(null);
    setLessonForm(null);
    setPatternsLessonId(null);
    closeMaterialsPanel();
    loadCourses();
  }

  // ---------- Course form (thêm / sửa bài học lớn) ----------

  function openCreateCourseForm() {
    setCourseForm({ mode: 'create', ...EMPTY_COURSE_FORM });
  }

  function openEditCourseForm(course) {
    setCourseForm({
      mode: 'edit',
      id: course.id,
      title: course.title,
      description: course.description || '',
      visibility: course.visibility || 'PUBLIC',
      classIds: course.classIds || [],
    });
  }

  async function submitCourseForm(e) {
    e.preventDefault();
    setError('');
    if (!isVisibilityValid(courseForm)) {
      setError(t('classes.chooseAtLeastOneClass'));
      return;
    }
    setSavingCourse(true);
    try {
      const payload = {
        title: courseForm.title.trim(),
        description: courseForm.description.trim() || null,
        visibility: courseForm.visibility,
        // Bài công khai vẫn gắn được lớp (tuỳ chọn) để hiện trong trang lớp.
        classIds: courseForm.classIds,
      };
      if (courseForm.mode === 'create') {
        await createCourseApi(accessToken, payload);
      } else {
        await updateCourseApi(accessToken, courseForm.id, payload);
      }
      setCourseForm(null);
      await loadCourses();
      if (view === 'course' && activeCourse && courseForm.mode === 'edit' && activeCourse.id === courseForm.id) {
        await openCourseDetail(activeCourse.id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCourse(false);
    }
  }

  async function handleDeleteCourse(course) {
    setError('');
    const confirmed = window.confirm(
      t('dashboard.courseManagement.confirmDeleteCourse', { title: course.title, count: course.lessonCount })
    );
    if (!confirmed) return;

    try {
      await deleteCourseApi(accessToken, course.id);
      await loadCourses();
    } catch (err) {
      setError(err.message);
    }
  }

  // ---------- Lesson form (thêm / sửa bài học nhỏ) ----------

  function openCreateLessonForm() {
    setLessonForm({ mode: 'create', ...EMPTY_LESSON_FORM });
  }

  async function openEditLessonForm(lessonSummary) {
    setError('');
    try {
      const detail = await getLessonDetailApi(accessToken, activeCourse.id, lessonSummary.id);
      setLessonForm({ mode: 'edit', id: detail.id, title: detail.title, content: detail.content || '' });
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitLessonForm(e) {
    e.preventDefault();
    setError('');
    setSavingLesson(true);
    try {
      const payload = { title: lessonForm.title.trim(), content: lessonForm.content };
      if (lessonForm.mode === 'create') {
        await createLessonApi(accessToken, activeCourse.id, payload);
      } else {
        await updateLessonApi(accessToken, activeCourse.id, lessonForm.id, payload);
      }
      setLessonForm(null);
      await openCourseDetail(activeCourse.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingLesson(false);
    }
  }

  async function handleDeleteLesson(lesson) {
    setError('');
    const confirmed = window.confirm(t('dashboard.courseManagement.confirmDeleteLesson', { title: lesson.title }));
    if (!confirmed) return;

    try {
      await deleteLessonApi(accessToken, activeCourse.id, lesson.id);
      if (materialsLessonId === lesson.id) {
        closeMaterialsPanel();
      }
      await openCourseDetail(activeCourse.id);
    } catch (err) {
      setError(err.message);
    }
  }

  // ---------- Tài liệu nghe/nói/đọc/viết đính kèm 1 bài học nhỏ ----------

  async function loadMaterials(lessonId) {
    setLoadingMaterials(true);
    try {
      const data = await getLessonMaterialsApi(accessToken, activeCourse.id, lessonId);
      setMaterials(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMaterials(false);
    }
  }

  async function openLessonMaterials(lesson) {
    setError('');
    setMaterialForm(null);
    if (materialsLessonId === lesson.id) {
      // Đang mở sẵn cho bài học này -> bấm lại thì đóng.
      closeMaterialsPanel();
      return;
    }
    setMaterialsLessonId(lesson.id);
    await loadMaterials(lesson.id);
  }

  function closeMaterialsPanel() {
    setMaterialsLessonId(null);
    setMaterials([]);
    setMaterialForm(null);
  }

  function openAddMaterialForm() {
    setMaterialForm({
      mode: 'create',
      sourceType: 'UPLOAD',
      linkUrl: '',
      skillType: 'LISTENING',
      title: '',
      description: '',
      file: null,
      visibility: 'PUBLIC',
      classIds: [],
    });
  }

  function openEditMaterialForm(material) {
    const sourceType = material.sourceType || 'UPLOAD';
    setMaterialForm({
      mode: 'edit',
      id: material.id,
      sourceType,
      existingSourceType: sourceType,
      linkUrl: sourceType === 'UPLOAD' ? '' : material.fileUrl || '',
      visibility: material.visibility || 'PUBLIC',
      classIds: material.classIds || [],
      // Link Drive dạng video không có kỹ năng -> chọn "Video" trong dropdown.
      skillType: material.skillType || (sourceType === 'DRIVE' && material.fileType === 'VIDEO' ? 'VIDEO' : 'LISTENING'),
      title: material.title,
      description: material.description || '',
      file: null,
      // Loại file gốc của tài liệu (dùng để biết đây có phải Video hay
      // không khi giáo viên chưa chọn file mới để thay thế - xem
      // isVideoMaterial bên dưới).
      existingFileType: material.fileType,
    });
  }

  // Video đã tách riêng khỏi 4 kỹ năng nghe/nói/đọc/viết nên không cần
  // chọn kỹ năng. Xác định tài liệu đang thêm/sửa có phải Video không:
  // ưu tiên file MỚI vừa chọn (nếu có), nếu không thì dựa vào file gốc
  // đang có sẵn (khi sửa mà chưa thay file).
  // Link YouTube luôn là Video; link Drive do giáo viên chọn loại nội dung.
  const isLinkSource = materialForm ? materialForm.sourceType !== 'UPLOAD' : false;
  const isVideoMaterial = !materialForm
    ? false
    : materialForm.sourceType === 'YOUTUBE'
      ? true
      : materialForm.sourceType === 'DRIVE'
        ? materialForm.skillType === 'VIDEO'
        : (materialForm.file ? selectedFileKind === 'VIDEO' : materialForm.existingFileType === 'VIDEO');
  const contentTypeOptions = materialForm?.sourceType === 'DRIVE'
    ? CONTENT_TYPE_ORDER
    : isVideoMaterial ? ['VIDEO'] : SKILL_ORDER;

  async function submitMaterialForm(e) {
    e.preventDefault();
    setError('');

    if (isLinkSource) {
      if (!isValidLink(materialForm.sourceType, materialForm.linkUrl)) {
        setError(materialForm.sourceType === 'YOUTUBE' ? t('materials.invalidYouTube') : t('materials.invalidDrive'));
        return;
      }
    } else if (
      !materialForm.file
      && (materialForm.mode === 'create' || (materialForm.existingSourceType || 'UPLOAD') !== 'UPLOAD')
    ) {
      setError(t('dashboard.courseManagement.pleaseChooseFile'));
      return;
    }
    if (!isVisibilityValid(materialForm)) {
      setError(t('classes.chooseAtLeastOneClass'));
      return;
    }
    if (!isLinkSource && selectedFileTooLarge) {
      setError(
        t('dashboard.courseManagement.fileTooLargeError', {
          size: formatFileSize(materialForm.file.size),
          max: formatFileSize(selectedFileMaxBytes),
        })
      );
      return;
    }

    setSavingMaterial(true);
    const hasFileUpload = !isLinkSource && Boolean(materialForm.file);
    if (hasFileUpload) {
      setMaterialUploadProgress({
        loaded: 0,
        total: materialForm.file.size,
        percent: 0,
        etaSeconds: null,
      });
      setMaterialUploadComplete(false);
    }
    try {
      const formData = new FormData();
      // Video không cần skillType (đã tách riêng khỏi nghe/nói/đọc/viết).
      if (!isVideoMaterial) {
        formData.append('skillType', materialForm.skillType);
      }
      formData.append('title', materialForm.title.trim());
      if (materialForm.description.trim()) {
        formData.append('description', materialForm.description.trim());
      }
      formData.append('sourceType', materialForm.sourceType);
      if (isLinkSource) {
        formData.append('linkUrl', materialForm.linkUrl.trim());
      } else if (materialForm.file) {
        formData.append('file', materialForm.file);
      }
      formData.append('visibility', materialForm.visibility);
      if (materialForm.visibility === 'CLASS') {
        materialForm.classIds.forEach((classId) => formData.append('classIds', classId));
      }

      const transferOptions = hasFileUpload
        ? {
          onUploadProgress: createTransferProgressReporter(setMaterialUploadProgress),
          onUploadComplete: () => setMaterialUploadComplete(true),
        }
        : {};
      if (materialForm.mode === 'create') {
        await addLessonMaterialApi(
          accessToken,
          activeCourse.id,
          materialsLessonId,
          formData,
          transferOptions,
        );
      } else {
        await updateLessonMaterialApi(
          accessToken,
          activeCourse.id,
          materialsLessonId,
          materialForm.id,
          formData,
          transferOptions,
        );
      }
      setMaterialForm(null);
      await loadMaterials(materialsLessonId);
    } catch (err) {
      setError(err.message);
    } finally {
      setMaterialUploadProgress(null);
      setMaterialUploadComplete(false);
      setSavingMaterial(false);
    }
  }

  async function handleDeleteMaterial(material) {
    setError('');
    const confirmed = window.confirm(t('dashboard.courseManagement.confirmDeleteMaterial', { title: material.title }));
    if (!confirmed) return;

    try {
      await deleteLessonMaterialApi(accessToken, activeCourse.id, materialsLessonId, material.id);
      await loadMaterials(materialsLessonId);
    } catch (err) {
      setError(err.message);
    }
  }

  const content = (
    <div className={embedded ? 'embedded-course-content' : ''}>
      {/* Một hàng: quay lại / tên bài học lớn ở trái, Làm mới + thêm mới ở phải. */}
      <div className="page-toolbar">
        <h2 className="sr-only">{t('dashboard.courseManagement.title')}</h2>
        {view === 'course' && (
          <button type="button" className="btn page-back-button" onClick={backToList}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>{t('dashboard.courseManagement.backToCourseList').replace(/^←\s*/, '')}</span>
          </button>
        )}
        {view === 'course' && activeCourse && !loadingCourseDetail && (
          <div className="page-toolbar-title page-toolbar-title-own-row">
            <strong>{activeCourse.title}</strong>
            {activeCourse.description && <span>{activeCourse.description}</span>}
          </div>
        )}
        <div className="page-toolbar-actions">
          <RefreshButton onRefresh={refreshPage} disabled={loadingCourseDetail} />
          {view === 'list' && (
            <button type="button" className="btn btn-primary" onClick={openCreateCourseForm}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('dashboard.courseManagement.addCourse').replace(/^\+\s*/, '')}</span>
            </button>
          )}
          {view === 'course' && activeCourse && !loadingCourseDetail && (
            <button type="button" className="btn btn-primary" onClick={openCreateLessonForm}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('dashboard.courseManagement.addLesson').replace(/^\+\s*/, '')}</span>
            </button>
          )}
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {view === 'list' && (
        <>
          {courseForm && (
            <div className="dashboard-card" style={{ padding: 20, marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>
                {courseForm.mode === 'create'
                  ? t('dashboard.courseManagement.addCourseTitle')
                  : t('dashboard.courseManagement.editCourseTitle')}
              </h3>
              <form className="simple-form course-form-grid" onSubmit={submitCourseForm}>
                <label className="course-form-title">
                  {t('dashboard.courseManagement.courseNameLabel')}
                  <input
                    type="text"
                    value={courseForm.title}
                    onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })}
                    required
                  />
                </label>
                <label className="course-form-description">
                  {t('dashboard.courseManagement.descriptionLabel')}
                  <textarea
                    value={courseForm.description}
                    onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })}
                    style={{ minHeight: 80 }}
                  />
                </label>
                <VisibilityPicker
                  kind="course"
                  value={courseForm}
                  classes={ownClasses}
                  onChange={(next) => setCourseForm({ ...courseForm, ...next })}
                />
                <div className="form-actions">
                  <button type="submit" className="btn btn-primary" disabled={savingCourse}>
                    {savingCourse ? t('dashboard.courseManagement.saving') : t('common.save')}
                  </button>
                  <button type="button" className="btn" onClick={() => setCourseForm(null)}>
                    {t('common.cancel')}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="dashboard-card">
            {loadingCourses ? (
              <DataLoader label={t('dashboard.courseManagement.loadingCourses')} />
            ) : courses.length === 0 ? (
              <p className="empty-state">{t('dashboard.courseManagement.noCourses')}</p>
            ) : (
              <table className="data-table course-data-table">
                <thead>
                  <tr>
                    <th className="data-table-name">{t('dashboard.courseManagement.colName')}</th>
                    <th>{t('dashboard.courseManagement.colLessonCount')}</th>
                    <th>{t('dashboard.courseManagement.colCreator')}</th>
                    <th>{t('dashboard.courseManagement.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.map((c) => (
                    <tr key={c.id}>
                      <td className="data-table-name">
                        <strong>{c.title}</strong>
                        {c.visibility === 'CLASS' && (
                          <span className="material-badge material-badge-private">
                            {(c.classes || []).length
                              ? t('classes.privateTo', { names: c.classes.map((cls) => cls.name).join(', ') })
                              : t('classes.privateBadge')}
                          </span>
                        )}
                        {c.visibility !== 'CLASS' && (c.classes || []).length > 0 && (
                          <span className="material-badge material-badge-public">
                            {t('classes.publicInClasses', { names: c.classes.map((cls) => cls.name).join(', ') })}
                          </span>
                        )}
                        {c.description && (
                          <div className="data-table-sub">{c.description}</div>
                        )}
                      </td>
                      <td data-label={t('dashboard.courseManagement.colLessonCount')}>{c.lessonCount}</td>
                      <td data-label={t('dashboard.courseManagement.colCreator')}>{c.createdByName}</td>
                      <td className="data-table-actions">
                        <div className="row-actions">
                          <button type="button" className="btn" onClick={() => openCourseDetail(c.id)}>
                            {t('dashboard.courseManagement.manageLessons')}
                          </button>
                          <button type="button" className="btn" onClick={() => openEditCourseForm(c)}>
                            {t('common.edit')}
                          </button>
                          <button type="button" className="btn btn-danger" onClick={() => handleDeleteCourse(c)}>
                            {t('common.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {view === 'course' && (
        <>
          {loadingCourseDetail || !activeCourse ? (
            <DataLoader label={t('dashboard.courseDetail.loading')} />
          ) : (
            <>

              {lessonForm && (
                <div className="dashboard-card" style={{ padding: 20, marginBottom: 16 }}>
                  <h3 style={{ marginTop: 0 }}>
                    {lessonForm.mode === 'create'
                      ? t('dashboard.courseManagement.addLessonTitle')
                      : t('dashboard.courseManagement.editLessonTitle')}
                  </h3>
                  <form className="simple-form" onSubmit={submitLessonForm}>
                    <label>
                      {t('dashboard.courseManagement.lessonNameLabel')}
                      <input
                        type="text"
                        value={lessonForm.title}
                        onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
                        required
                      />
                    </label>
                    <label>
                      {t('dashboard.courseManagement.lessonContentLabel')}
                      <textarea
                        value={lessonForm.content}
                        onChange={(e) => setLessonForm({ ...lessonForm, content: e.target.value })}
                        placeholder={t('dashboard.courseManagement.lessonContentPlaceholder')}
                        style={{ minHeight: 220 }}
                      />
                    </label>
                    <div className="form-actions">
                      <button type="submit" className="btn btn-primary" disabled={savingLesson}>
                        {savingLesson ? t('dashboard.courseManagement.saving') : t('common.save')}
                      </button>
                      <button type="button" className="btn" onClick={() => setLessonForm(null)}>
                        {t('common.cancel')}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              <div className="dashboard-card" style={{ padding: 20 }}>
                {activeCourse.lessons.length === 0 ? (
                  <p className="empty-state">{t('dashboard.courseManagement.noLessons')}</p>
                ) : (
                  <div className="lesson-list">
                    {activeCourse.lessons.map((l) => (
                      <div key={l.id}>
                        <div className="lesson-list-item">
                          <span>{l.title}</span>
                          <div className="row-actions">
                            <button type="button" className="btn" onClick={() => openEditLessonForm(l)}>
                              {t('common.edit')}
                            </button>
                            <button type="button" className="btn" onClick={() => openLessonMaterials(l)}>
                              {materialsLessonId === l.id ? (
                                t('dashboard.courseManagement.closeMaterials')
                              ) : (
                                <>
                                  <span className="label-full">{t('dashboard.courseManagement.openMaterials')}</span>
                                  <span className="label-short">{t('dashboard.courseManagement.openMaterialsShort')}</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              className="btn"
                              aria-expanded={patternsLessonId === l.id}
                              onClick={() => setPatternsLessonId((current) => (current === l.id ? null : l.id))}
                            >
                              {patternsLessonId === l.id
                                ? t('sentencePatterns.lessonButtonClose')
                                : t('sentencePatterns.lessonButton')}
                            </button>
                            <button type="button" className="btn btn-danger" onClick={() => handleDeleteLesson(l)}>
                              {t('common.delete')}
                            </button>
                          </div>
                        </div>

                        {patternsLessonId === l.id && (
                          <div className="dashboard-card" style={{ padding: 16, margin: '8px 0 4px' }}>
                            <SentencePatternManager
                              accessToken={accessToken}
                              isAdmin={user.role === 'ADMIN'}
                              courseId={activeCourse.id}
                              courseTitle={activeCourse.title}
                              lessonId={l.id}
                              lessonTitle={l.title}
                            />
                          </div>
                        )}

                        {materialsLessonId === l.id && (
                          <div className="dashboard-card" style={{ padding: 16, margin: '8px 0 4px' }}>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 8,
                              }}
                            >
                              <h4 style={{ margin: 0 }}>{t('dashboard.courseManagement.materialsTitle')}</h4>
                              <button type="button" className="btn btn-primary" onClick={openAddMaterialForm}>
                                {t('dashboard.courseManagement.addMaterial')}
                              </button>
                            </div>

                            {materialForm && (
                              <form className="simple-form" onSubmit={submitMaterialForm} style={{ marginTop: 12 }}>
                                <div>
                                  <div style={{ fontWeight: 600, marginBottom: 6 }}>{t('materials.sourceLabel')}</div>
                                  <div className="source-type-options" role="radiogroup">
                                    {SOURCE_TYPES.map((source) => (
                                      <label key={source}>
                                        <input
                                          type="radio"
                                          name="material-source"
                                          value={source}
                                          checked={materialForm.sourceType === source}
                                          disabled={savingMaterial}
                                          onChange={() =>
                                            setMaterialForm({
                                              ...materialForm,
                                              sourceType: source,
                                              skillType:
                                                source !== 'DRIVE' && materialForm.skillType === 'VIDEO'
                                                  ? 'LISTENING'
                                                  : materialForm.skillType,
                                            })
                                          }
                                          style={{ width: 'auto' }}
                                        />
                                        {t(`materials.source${source.charAt(0)}${source.slice(1).toLowerCase()}`)}
                                      </label>
                                    ))}
                                  </div>
                                </div>
                                <label>
                                  {t('dashboard.courseManagement.contentTypeLabel')}
                                  <select
                                    value={isVideoMaterial ? 'VIDEO' : materialForm.skillType}
                                    disabled={isVideoMaterial && materialForm.sourceType !== 'DRIVE'}
                                    onChange={(e) => setMaterialForm({ ...materialForm, skillType: e.target.value })}
                                  >
                                    {contentTypeOptions.map((skill) => (
                                      <option key={skill} value={skill}>
                                        {t(`common.skills.${skill}`)}
                                      </option>
                                    ))}
                                  </select>
                                  {isVideoMaterial && (
                                    <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>
                                      {materialForm.sourceType === 'YOUTUBE'
                                        ? t('materials.youTubeVideoHint')
                                        : t('dashboard.courseManagement.videoHint')}
                                    </div>
                                  )}
                                </label>
                                <label>
                                  {t('dashboard.courseManagement.materialNameLabel')}
                                  <input
                                    type="text"
                                    value={materialForm.title}
                                    onChange={(e) => setMaterialForm({ ...materialForm, title: e.target.value })}
                                    placeholder={t('dashboard.courseManagement.materialNamePlaceholder')}
                                    required
                                  />
                                </label>
                                <label>
                                  {t('dashboard.courseManagement.materialDescLabel')}
                                  <textarea
                                    value={materialForm.description}
                                    onChange={(e) =>
                                      setMaterialForm({ ...materialForm, description: e.target.value })
                                    }
                                    style={{ minHeight: 60 }}
                                  />
                                </label>
                                {isLinkSource ? (
                                  <label>
                                    {materialForm.sourceType === 'YOUTUBE'
                                      ? t('materials.youTubeLinkLabel')
                                      : t('materials.driveLinkLabel')}
                                    <input
                                      type="url"
                                      inputMode="url"
                                      value={materialForm.linkUrl}
                                      onChange={(e) => setMaterialForm({ ...materialForm, linkUrl: e.target.value })}
                                      placeholder={
                                        materialForm.sourceType === 'YOUTUBE'
                                          ? 'https://www.youtube.com/watch?v=...'
                                          : 'https://drive.google.com/file/d/.../view'
                                      }
                                      maxLength={2048}
                                      required
                                    />
                                    <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>
                                      {materialForm.sourceType === 'YOUTUBE'
                                        ? t('materials.youTubeLinkHint')
                                        : t('materials.driveLinkHint')}
                                    </div>
                                  </label>
                                ) : (
                                <label>
                                  {materialForm.mode === 'create'
                                  || (materialForm.existingSourceType || 'UPLOAD') !== 'UPLOAD'
                                    ? t('dashboard.courseManagement.chooseFileLabel')
                                    : t('dashboard.courseManagement.replaceFileLabel')}
                                  <input
                                    type="file"
                                    accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"
                                    onChange={(e) =>
                                      setMaterialForm({ ...materialForm, file: e.target.files[0] || null })
                                    }
                                  />
                                  <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>
                                    {t('dashboard.courseManagement.fileSizeLimits')}
                                  </div>
                                </label>
                                )}

                                <VisibilityPicker
                                  kind="material"
                                  value={materialForm}
                                  classes={ownClasses}
                                  disabled={savingMaterial}
                                  onChange={(next) => setMaterialForm({ ...materialForm, ...next })}
                                />

                                {!isLinkSource && materialForm.file && (
                                  <div
                                    style={{
                                      marginTop: 4,
                                      padding: 8,
                                      borderRadius: 8,
                                      background: 'rgba(127,127,127,0.08)',
                                    }}
                                  >
                                    {/* Xem trước video/ảnh ngay trên trình duyệt - chưa upload lên server,
                                        chỉ đọc trực tiếp từ file trên máy giáo viên (URL.createObjectURL). */}
                                    {selectedFileKind === 'VIDEO' && filePreviewUrl && (
                                      <video
                                        controls
                                        src={filePreviewUrl}
                                        style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 6, display: 'block' }}
                                      />
                                    )}
                                    {selectedFileKind === 'IMAGE' && filePreviewUrl && (
                                      <img
                                        src={filePreviewUrl}
                                        alt={t('dashboard.courseManagement.viewFile')}
                                        style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 6, display: 'block' }}
                                      />
                                    )}
                                    <div
                                      style={{
                                        fontSize: 12,
                                        marginTop: filePreviewUrl ? 6 : 0,
                                        color: selectedFileTooLarge ? '#d33' : 'inherit',
                                        opacity: selectedFileTooLarge ? 1 : 0.75,
                                      }}
                                    >
                                      {materialForm.file.name} · {formatFileSize(materialForm.file.size)}
                                      {selectedFileTooLarge &&
                                        t('dashboard.courseManagement.fileTooLarge', {
                                          max: formatFileSize(selectedFileMaxBytes),
                                        })}
                                    </div>
                                  </div>
                                )}

                                {materialUploadProgress && (
                                  <TransferProgress
                                    direction="upload"
                                    progress={materialUploadProgress}
                                    processing={materialUploadComplete}
                                  />
                                )}

                                <div className="form-actions">
                                  <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={savingMaterial || (!isLinkSource && selectedFileTooLarge)}
                                  >
                                    {savingMaterial ? t('dashboard.courseManagement.uploading') : t('common.save')}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn"
                                    onClick={() => setMaterialForm(null)}
                                    disabled={savingMaterial}
                                  >
                                    {t('common.cancel')}
                                  </button>
                                </div>
                              </form>
                            )}

                            <div style={{ marginTop: 16 }}>
                              {loadingMaterials ? (
                                <DataLoader label={t('dashboard.courseManagement.loadingMaterials')} />
                              ) : materials.length === 0 ? (
                                <p className="empty-state">{t('dashboard.courseManagement.noMaterials')}</p>
                              ) : (
                                <>
                                  {/* Video tách riêng khỏi 4 kỹ năng nghe/nói/đọc/viết. */}
                                  {[
                                    { key: 'VIDEO', items: materials.filter((m) => m.fileType === 'VIDEO' && !m.skillType) },
                                    ...SKILL_ORDER.map((skill) => ({
                                      key: skill,
                                      items: materials.filter((m) => m.skillType === skill),
                                    })),
                                  ].map(({ key, items }) => (items.length === 0 ? null : (
                                    <div key={key} style={{ marginBottom: 14 }}>
                                      <div style={{ fontWeight: 600, marginBottom: 6 }}>{t(`common.skills.${key}`)}</div>
                                      <div className="lesson-list">
                                        {items.map((m) => (
                                          <div key={m.id} className="lesson-list-item">
                                            <span>
                                              {m.title}
                                              <MaterialBadges material={m} />
                                              {m.description && (
                                                <div style={{ fontSize: 12, opacity: 0.7 }}>{m.description}</div>
                                              )}
                                              <button
                                                type="button"
                                                className="btn"
                                                onClick={() => setPreviewMaterial(m)}
                                                style={{ marginTop: 4, fontSize: 13, padding: '4px 10px' }}
                                              >
                                                {t('dashboard.courseManagement.viewFile')}
                                                {m.fileFormat ? ` (.${m.fileFormat})` : ''}
                                              </button>
                                            </span>
                                            <div className="row-actions">
                                              <button
                                                type="button"
                                                className="btn"
                                                onClick={() => openEditMaterialForm(m)}
                                              >
                                                {t('common.edit')}
                                              </button>
                                              <button
                                                type="button"
                                                className="btn btn-danger"
                                                onClick={() => handleDeleteMaterial(m)}
                                              >
                                                {t('common.delete')}
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )))}
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <CourseExamsPanel key={activeCourse.id} accessToken={accessToken} course={activeCourse} />
            </>
          )}
        </>
      )}


      {previewMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewMaterial.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewMaterial(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(0,0,0,.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            style={{
              width: 'min(1100px, 96vw)',
              height: 'min(900px, 94vh)',
              background: 'var(--body-color)',
              borderRadius: 14,
              overflow: 'auto',
              padding: 18,
              boxSizing: 'border-box',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0 }}>
                  {previewMaterial.title}
                  <MaterialBadges material={previewMaterial} />
                </h3>
                {previewMaterial.description && (
                  <div style={{ fontSize: 13, opacity: .7, marginTop: 4 }}>{previewMaterial.description}</div>
                )}
              </div>
              <button type="button" className="btn" onClick={() => setPreviewMaterial(null)}>{t('common.close')}</button>
            </div>
            <MaterialViewer material={previewMaterial} accessToken={accessToken} />
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <DashboardShell
      brandSubtitle={user.role === 'ADMIN' ? t('dashboard.admin.brandSubtitle') : t('dashboard.teacher.brandSubtitle')}
      navItems={navItemsForRole(user.role, location.pathname)}
      mobileTabs={user.role === 'TEACHER' ? buildTeacherMobileTabs({ t, pathname: location.pathname }) : []}
      mobileTabsLabel={t('header.menu')}
    >
      {content}
    </DashboardShell>
  );
}
