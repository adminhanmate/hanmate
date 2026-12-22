import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  analyzeSentenceApi,
  createSentencePatternApi,
  deleteSentencePatternApi,
  exportSentencePatternTrainingApi,
  listSentencePatternsApi,
  updateSentencePatternApi,
} from '../admin/aiDocuments.api';
import SentenceStructure from '../ai/components/SentenceStructure';
import { patternErrorMessage, tokenSubject } from './sentencePatternUtils';
import './SentencePatternManager.css';

const EMPTY_FORM = {
  pattern: '',
  title: '',
  explanation: '',
  example_zh: '',
  example_pinyin: '',
  example_vi: '',
  enabled: true,
};

/**
 * Quản lý cấu trúc câu.
 * - Giáo viên/admin trong trang Bài học: truyền courseId/lessonId (+ tiêu đề) → chỉ xem và thêm
 *   cấu trúc của bài học đó.
 * - Admin ở mục Tài liệu AI: không truyền courseId → xem tất cả, hiện cột phạm vi, có nút
 *   "Đưa vào dữ liệu huấn luyện" (canExport).
 */
export default function SentencePatternManager({
  accessToken,
  isAdmin = false,
  canExport = false,
  courseId,
  courseTitle,
  lessonId,
  lessonTitle,
}) {
  const { t } = useTranslation();
  const scoped = Boolean(courseId || lessonId);
  const currentUserId = tokenSubject(accessToken);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(null); // null = đóng form; có id = đang sửa
  const [saving, setSaving] = useState(false);
  const [testText, setTestText] = useState('');
  const [preview, setPreview] = useState(undefined); // undefined = chưa thử; null = không khớp
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await listSentencePatternsApi(accessToken, { courseId, lessonId });
      setItems(result.items || []);
    } catch (requestError) {
      setError(patternErrorMessage(requestError, t('sentencePatterns.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [accessToken, courseId, lessonId, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tải danh sách khi đổi bài học
    load();
  }, [load]);

  // Dữ liệu fine-tune cần đủ câu ví dụ chữ Hán + pinyin + tiếng Việt.
  function hasFullExample(item) {
    return Boolean(item.example_zh && item.example_pinyin && item.example_vi);
  }

  function canEdit(item) {
    return isAdmin || item.created_by === currentUserId;
  }

  function openCreate() {
    setForm({ ...EMPTY_FORM });
    setTestText('');
    setPreview(undefined);
    setNotice('');
  }

  function openEdit(item) {
    setForm({
      id: item.id,
      pattern: item.pattern,
      title: item.title,
      explanation: item.explanation || '',
      example_zh: item.example_zh || '',
      example_pinyin: item.example_pinyin || '',
      example_vi: item.example_vi || '',
      enabled: item.enabled,
      course_id: item.course_id,
      course_title: item.course_title,
      lesson_id: item.lesson_id,
      lesson_title: item.lesson_title,
    });
    setTestText(item.example_zh || '');
    setPreview(undefined);
    setNotice('');
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    if (field === 'pattern') setPreview(undefined);
  }

  async function runPreview() {
    const text = testText.trim() || form.example_zh.trim();
    if (!form.pattern.trim() || !text) {
      setError(t('sentencePatterns.previewNeedsInput'));
      return;
    }
    setError('');
    try {
      const result = await analyzeSentenceApi(accessToken, text, form.pattern.trim());
      setPreview(result.structure ? { ...result.structure, pattern: form.pattern.trim(), title: form.title } : null);
    } catch (requestError) {
      setError(patternErrorMessage(requestError, t('sentencePatterns.previewFailed')));
    }
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const { id, ...fields } = form;
    // Thêm mới trong trang bài học: gắn với khóa học/bài học đang mở.
    const payload = id
      ? fields
      : {
          ...fields,
          course_id: courseId ? String(courseId) : null,
          course_title: courseTitle || null,
          lesson_id: lessonId ? String(lessonId) : null,
          lesson_title: lessonTitle || null,
        };
    try {
      if (id) await updateSentencePatternApi(accessToken, id, payload);
      else await createSentencePatternApi(accessToken, payload);
      setForm(null);
      setNotice(t(id ? 'sentencePatterns.updated' : 'sentencePatterns.created'));
      await load();
    } catch (requestError) {
      setError(patternErrorMessage(requestError, t('sentencePatterns.saveFailed')));
    } finally {
      setSaving(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(t('sentencePatterns.confirmDelete', { pattern: item.pattern }))) return;
    setBusyId(item.id);
    setError('');
    try {
      await deleteSentencePatternApi(accessToken, item.id);
      setNotice(t('sentencePatterns.deleted'));
      await load();
    } catch (requestError) {
      setError(patternErrorMessage(requestError, t('sentencePatterns.deleteFailed')));
    } finally {
      setBusyId(null);
    }
  }

  async function exportTraining(item) {
    setBusyId(item.id);
    setError('');
    try {
      const updated = await exportSentencePatternTrainingApi(accessToken, item.id);
      setNotice(t('sentencePatterns.exported', { version: updated.training_version }));
      await load();
    } catch (requestError) {
      setError(patternErrorMessage(requestError, t('sentencePatterns.exportFailed')));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="sentence-patterns" aria-label={t('sentencePatterns.title')}>
      <div className="sentence-patterns-header">
        <div>
          <h4>{t('sentencePatterns.title')}</h4>
          <p>{t(scoped ? 'sentencePatterns.descriptionLesson' : 'sentencePatterns.descriptionAll')}</p>
        </div>
        {!form && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            {t('sentencePatterns.add')}
          </button>
        )}
      </div>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {notice && <p className="sentence-patterns-notice" role="status">{notice}</p>}

      {form && (
        <form className="simple-form sentence-patterns-form" onSubmit={submit}>
          <label>
            {t('sentencePatterns.patternLabel')}
            <input
              value={form.pattern}
              onChange={(event) => updateField('pattern', event.target.value)}
              placeholder="S + 想 + V + O"
              maxLength={255}
              required
            />
            <small className="sentence-patterns-help">{t('sentencePatterns.patternHelp')}</small>
          </label>
          <label>
            {t('sentencePatterns.titleLabel')}
            <input
              value={form.title}
              onChange={(event) => updateField('title', event.target.value)}
              placeholder={t('sentencePatterns.titlePlaceholder')}
              maxLength={255}
              required
            />
          </label>
          <label>
            {t('sentencePatterns.explanationLabel')}
            <textarea
              value={form.explanation}
              onChange={(event) => updateField('explanation', event.target.value)}
              rows={2}
              maxLength={1000}
            />
          </label>
          <div className="sentence-patterns-example-grid">
            <label>
              {t('sentencePatterns.exampleZhLabel')}
              <input
                lang="zh-Hans"
                value={form.example_zh}
                onChange={(event) => updateField('example_zh', event.target.value)}
                placeholder="我想订一间房。"
                maxLength={500}
              />
            </label>
            <label>
              {t('sentencePatterns.examplePinyinLabel')}
              <input
                value={form.example_pinyin}
                onChange={(event) => updateField('example_pinyin', event.target.value)}
                placeholder="Wǒ xiǎng dìng yì jiān fáng."
                maxLength={500}
              />
            </label>
            <label>
              {t('sentencePatterns.exampleViLabel')}
              <input
                value={form.example_vi}
                onChange={(event) => updateField('example_vi', event.target.value)}
                placeholder="Tôi muốn đặt một phòng."
                maxLength={1000}
              />
            </label>
          </div>
          <label className="sentence-patterns-checkbox">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => updateField('enabled', event.target.checked)}
            />
            {t('sentencePatterns.enabledLabel')}
          </label>

          <div className="sentence-patterns-preview">
            <div className="sentence-patterns-preview-row">
              <input
                lang="zh-Hans"
                value={testText}
                onChange={(event) => setTestText(event.target.value)}
                placeholder={t('sentencePatterns.testPlaceholder')}
                aria-label={t('sentencePatterns.testPlaceholder')}
                maxLength={500}
              />
              <button type="button" className="btn" onClick={runPreview}>
                {t('sentencePatterns.testButton')}
              </button>
            </div>
            {preview === null && <p className="sentence-patterns-muted">{t('sentencePatterns.noMatch')}</p>}
            {preview && <SentenceStructure structure={preview} compact />}
          </div>

          <div className="row-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? t('sentencePatterns.saving') : t('common.save')}
            </button>
            <button type="button" className="btn" onClick={() => setForm(null)} disabled={saving}>
              {t('common.cancel')}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="sentence-patterns-muted">{t('sentencePatterns.loading')}</p>
      ) : items.length === 0 ? (
        <p className="empty-state">{t('sentencePatterns.empty')}</p>
      ) : (
        <ul className="sentence-patterns-list">
          {items.map((item) => (
            <li key={item.id} className={`sentence-patterns-item${item.enabled ? '' : ' is-disabled'}`}>
              <div className="sentence-patterns-item-main">
                <div className="sentence-patterns-item-head">
                  <code className="sentence-structure-formula">{item.pattern}</code>
                  <strong>{item.title}</strong>
                  {!item.enabled && <span className="badge">{t('sentencePatterns.disabled')}</span>}
                  {item.training_record_id && (
                    <span className="badge sentence-patterns-trained">
                      {t('sentencePatterns.inTraining', { version: item.training_version })}
                    </span>
                  )}
                </div>
                {item.explanation && <p>{item.explanation}</p>}
                {item.example_zh && (
                  <p className="sentence-patterns-example">
                    <span lang="zh-Hans">{item.example_zh}</span>
                    {item.example_pinyin && <span> · {item.example_pinyin}</span>}
                    {item.example_vi && <span> · {item.example_vi}</span>}
                  </p>
                )}
                {!scoped && (
                  <p className="sentence-patterns-scope">
                    {item.course_title || item.lesson_title
                      ? [item.course_title, item.lesson_title].filter(Boolean).join(' › ')
                      : t('sentencePatterns.shared')}
                  </p>
                )}
              </div>
              <div className="row-actions">
                {canExport && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => exportTraining(item)}
                    disabled={busyId === item.id || !hasFullExample(item)}
                    title={t(hasFullExample(item) ? 'sentencePatterns.exportHelp' : 'sentencePatterns.exportNeedsExample')}
                  >
                    {t(item.training_record_id ? 'sentencePatterns.reexport' : 'sentencePatterns.export')}
                  </button>
                )}
                {canEdit(item) && (
                  <>
                    <button type="button" className="btn" onClick={() => openEdit(item)} disabled={busyId === item.id}>
                      {t('common.edit')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => remove(item)}
                      disabled={busyId === item.id}
                    >
                      {t('common.delete')}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
