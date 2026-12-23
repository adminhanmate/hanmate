import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, ClipboardCheck, Plus } from 'lucide-react';
import DataLoader from '../../../components/common/DataLoader';
import { deleteExamApi, getCourseExamsApi } from '../exams.api';
import ExamEditorDialog from './ExamEditorDialog';

/**
 * Danh sách bài kiểm tra của một bài học lớn (giáo viên sở hữu hoặc admin):
 * bài kiểm tra theo từng bài học nhỏ và bài kiểm tra tổng kết (không gắn bài học nhỏ).
 */
export default function CourseExamsPanel({ accessToken, course }) {
  const { t } = useTranslation();
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState(null); // { examId } | null

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await getCourseExamsApi(accessToken, course.id);
      setExams(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [accessToken, course.id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDelete(exam) {
    if (!window.confirm(t('exams.manage.confirmDelete', { title: exam.title }))) return;
    setError('');
    try {
      await deleteExamApi(accessToken, exam.id);
      setNotice(t('exams.manage.deleted'));
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const finals = exams.filter((exam) => !exam.lessonId);
  const byLesson = exams.filter((exam) => exam.lessonId);

  function renderExam(exam) {
    return (
      <li key={exam.id} className="course-exam-item">
        <div className="course-exam-main">
          <strong>{exam.title}</strong>
          <div className="course-exam-meta">
            <span className={`course-exam-pill ${exam.published ? 'is-published' : 'is-draft'}`}>
              {exam.published ? t('exams.manage.published') : t('exams.manage.draft')}
            </span>
            <span>{exam.lessonId ? t('exams.editor.scopeLesson', { title: exam.lessonTitle }) : t('exams.editor.scopeFinal')}</span>
            <span>{t('exams.questionCount', { count: Number(exam.questionCount) || 0 })}</span>
            <span>
              {exam.timeLimitMinutes
                ? t('exams.timeLimitValue', { minutes: exam.timeLimitMinutes })
                : t('exams.noTimeLimit')}
            </span>
            <span>
              {exam.maxAttempts ? t('exams.maxAttemptsValue', { count: exam.maxAttempts }) : t('exams.unlimitedAttempts')}
            </span>
            <span>{t('exams.manage.attemptCount', { count: Number(exam.attemptCount) || 0 })}</span>
          </div>
        </div>
        <div className="row-actions">
          <Link to={`/courses/exams/${encodeURIComponent(exam.id)}/results`} className="btn btn-primary">
            <BarChart3 size={16} aria-hidden="true" />
            {t('exams.results.open')}
          </Link>
          <button type="button" className="btn" onClick={() => setEditor({ examId: exam.id })}>
            {t('common.edit')}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => handleDelete(exam)}>
            {t('common.delete')}
          </button>
        </div>
      </li>
    );
  }

  return (
    <section className="dashboard-card course-exams-panel" aria-labelledby={`course-exams-${course.id}`}>
      <div className="course-exams-head">
        <div>
          <h3 id={`course-exams-${course.id}`}>
            <ClipboardCheck size={20} aria-hidden="true" /> {t('exams.manage.title')}
          </h3>
          <p className="visibility-picker-hint">{t('exams.manage.hint')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditor({ examId: null })}>
          <Plus size={16} aria-hidden="true" /> {t('exams.manage.create')}
        </button>
      </div>

      {notice && <p className="class-notice" role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}

      {loading ? (
        <DataLoader label={t('exams.loading')} compact />
      ) : exams.length === 0 ? (
        <p className="empty-state">{t('exams.manage.empty')}</p>
      ) : (
        <>
          {finals.length > 0 && (
            <>
              <h4 className="course-exams-group">{t('exams.manage.finalGroup')}</h4>
              <ul className="course-exam-list">{finals.map(renderExam)}</ul>
            </>
          )}
          {byLesson.length > 0 && (
            <>
              <h4 className="course-exams-group">{t('exams.manage.lessonGroup')}</h4>
              <ul className="course-exam-list">{byLesson.map(renderExam)}</ul>
            </>
          )}
        </>
      )}

      {editor && (
        <ExamEditorDialog
          accessToken={accessToken}
          course={course}
          examId={editor.examId}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            setNotice(t('exams.manage.saved'));
            load();
          }}
        />
      )}
    </section>
  );
}
