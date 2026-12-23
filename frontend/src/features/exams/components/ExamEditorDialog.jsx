import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Copy, Headphones, Plus, Trash2 } from 'lucide-react';
import AppDialog from '../../../components/common/AppDialog';
import DataLoader from '../../../components/common/DataLoader';
import { driveTarget, youTubeId } from '../../../components/common/materialLinks';
import { getAllMaterialsApi } from '../../teaching/materials/materials.api';
import { createExamApi, getManagedExamApi, updateExamApi } from '../exams.api';
import ExamAudio from './ExamAudio';

export const QUESTION_TYPES = ['SINGLE', 'MULTIPLE', 'SHORT'];
const MAX_QUESTIONS = 200;
const MAX_OPTIONS = 8;

let keySeed = 0;
const nextKey = () => {
  keySeed += 1;
  return `k${Date.now().toString(36)}${keySeed}`;
};

function blankQuestion(type) {
  return {
    key: nextKey(),
    id: null,
    type,
    prompt: '',
    options: type === 'SHORT' ? [] : ['', '', '', ''],
    correct: type === 'MULTIPLE' ? [] : 0,
    accepted: '',
    points: 1,
    explanation: '',
    audioMode: 'none',
    audioUrl: '',
    audioSource: '',
    audioLink: '',
  };
}

/** Câu hỏi từ server (có đáp án) -> state của form. */
function toFormQuestion(question) {
  const base = blankQuestion(question.type);
  return {
    ...base,
    id: question.id,
    prompt: question.prompt || '',
    options: question.options || [],
    correct: question.type === 'MULTIPLE' ? question.answer?.indexes || [] : question.answer?.index ?? 0,
    accepted: (question.answer?.accepted || []).join('\n'),
    points: question.points ?? 1,
    explanation: question.explanation || '',
    audioMode: question.audioUrl ? (question.audioSource === 'UPLOAD' ? 'material' : 'link') : 'none',
    audioUrl: question.audioUrl || '',
    audioSource: question.audioSource || '',
    audioLink: question.audioSource === 'UPLOAD' ? '' : question.audioUrl || '',
  };
}

function linkSource(raw) {
  if (youTubeId(raw)) return 'YOUTUBE';
  if (driveTarget(raw)) return 'DRIVE';
  return null;
}

/** Trả về { payload } hoặc { error, index } (index = câu bị lỗi, -1 nếu lỗi chung). */
function buildPayload(form, t) {
  const title = form.title.trim();
  if (!title) return { error: t('exams.editor.errorTitle'), index: -1 };
  const timeLimit = form.timeLimitMinutes === '' ? null : Number(form.timeLimitMinutes);
  if (timeLimit !== null && (!Number.isInteger(timeLimit) || timeLimit < 1 || timeLimit > 600)) {
    return { error: t('exams.editor.errorTimeLimit'), index: -1 };
  }
  const maxAttempts = form.maxAttempts === '' ? null : Number(form.maxAttempts);
  if (maxAttempts !== null && (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100)) {
    return { error: t('exams.editor.errorMaxAttempts'), index: -1 };
  }
  if (form.published && form.questions.length === 0) return { error: t('exams.editor.errorNoQuestions'), index: -1 };

  const questions = [];
  for (const [index, q] of form.questions.entries()) {
    const fail = (key) => ({ error: t('exams.editor.questionError', { num: index + 1, reason: t(key) }), index });
    if (!q.prompt.trim()) return fail('exams.editor.errorPrompt');
    const points = Number(q.points);
    if (!Number.isFinite(points) || points <= 0 || points > 100) return fail('exams.editor.errorPoints');
    const item = {
      id: q.id || undefined,
      type: q.type,
      prompt: q.prompt.trim(),
      points,
      explanation: q.explanation.trim() || null,
    };
    if (q.type === 'SHORT') {
      const accepted = [...new Set(q.accepted.split('\n').map((line) => line.trim()).filter(Boolean))];
      if (accepted.length === 0) return fail('exams.editor.errorAccepted');
      if (accepted.length > 10) return fail('exams.editor.errorAcceptedMax');
      item.answer = { accepted };
    } else {
      const options = q.options.map((option) => option.trim());
      if (options.length < 2 || options.some((option) => !option)) return fail('exams.editor.errorOptions');
      item.options = options;
      if (q.type === 'SINGLE') {
        if (!(q.correct >= 0 && q.correct < options.length)) return fail('exams.editor.errorCorrect');
        item.answer = { index: q.correct };
      } else {
        const indexes = [...new Set(q.correct)].filter((i) => i < options.length).sort((a, b) => a - b);
        if (indexes.length === 0) return fail('exams.editor.errorCorrectMultiple');
        item.answer = { indexes };
      }
    }
    if (q.audioMode === 'material') {
      if (!q.audioUrl) return fail('exams.editor.errorAudioMaterial');
      item.audioUrl = q.audioUrl;
      item.audioSource = q.audioSource;
    } else if (q.audioMode === 'link') {
      const source = linkSource(q.audioLink);
      if (!source) return fail('exams.editor.errorAudioLink');
      item.audioUrl = q.audioLink.trim();
      item.audioSource = source;
    }
    questions.push(item);
  }
  return {
    payload: {
      lessonId: form.lessonId || null,
      title,
      description: form.description.trim() || null,
      timeLimitMinutes: timeLimit,
      maxAttempts,
      showAnswers: form.showAnswers,
      published: form.published,
      questions,
    },
  };
}

/**
 * Soạn bài kiểm tra cho bài học lớn `course`: tổng kết (không chọn bài học nhỏ) hoặc theo bài học nhỏ.
 * examId = null -> tạo mới (defaultLessonId gợi ý bài học nhỏ).
 */
export default function ExamEditorDialog({ accessToken, course, examId, defaultLessonId = '', onClose, onSaved }) {
  const { t } = useTranslation();
  const [form, setForm] = useState(() => ({
    lessonId: defaultLessonId,
    title: '',
    description: '',
    timeLimitMinutes: '',
    maxAttempts: '',
    showAnswers: true,
    published: false,
    questions: [blankQuestion('SINGLE')],
  }));
  const [loading, setLoading] = useState(Boolean(examId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorIndex, setErrorIndex] = useState(-1);
  const [attemptCount, setAttemptCount] = useState(0);
  const [materials, setMaterials] = useState([]);

  useEffect(() => {
    if (!examId) return undefined;
    let cancelled = false;
    getManagedExamApi(accessToken, examId)
      .then((exam) => {
        if (cancelled) return;
        setAttemptCount(Number(exam.attemptCount) || 0);
        setForm({
          lessonId: exam.lessonId || '',
          title: exam.title || '',
          description: exam.description || '',
          timeLimitMinutes: exam.timeLimitMinutes ?? '',
          maxAttempts: exam.maxAttempts ?? '',
          showAnswers: exam.showAnswers !== false,
          published: Boolean(exam.published),
          questions: (exam.questions || []).map(toFormQuestion),
        });
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [accessToken, examId]);

  // File audio/video (tải lên hoặc link) của bài học lớn này để làm câu nghe.
  useEffect(() => {
    let cancelled = false;
    getAllMaterialsApi(accessToken)
      .then((list) => {
        if (cancelled) return;
        setMaterials((Array.isArray(list) ? list : []).filter((m) => m.courseId === course.id
          && (m.fileType === 'AUDIO' || m.fileType === 'VIDEO')));
      })
      .catch(() => { /* không có danh sách thì vẫn dán link được */ });
    return () => { cancelled = true; };
  }, [accessToken, course.id]);

  const lessonOptions = useMemo(() => course.lessons || [], [course.lessons]);

  function patch(changes) {
    setForm((current) => ({ ...current, ...changes }));
  }

  function patchQuestion(key, changes) {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((q) => (q.key === key ? { ...q, ...changes } : q)),
    }));
  }

  function addQuestion(type) {
    if (form.questions.length >= MAX_QUESTIONS) return;
    setForm((current) => ({ ...current, questions: [...current.questions, blankQuestion(type)] }));
  }

  function moveQuestion(index, delta) {
    setForm((current) => {
      const next = [...current.questions];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, questions: next };
    });
  }

  function duplicateQuestion(index) {
    setForm((current) => {
      if (current.questions.length >= MAX_QUESTIONS) return current;
      const copy = { ...current.questions[index], key: nextKey(), id: null, options: [...current.questions[index].options] };
      const next = [...current.questions];
      next.splice(index + 1, 0, copy);
      return { ...current, questions: next };
    });
  }

  function removeQuestion(key) {
    setForm((current) => ({ ...current, questions: current.questions.filter((q) => q.key !== key) }));
  }

  function changeType(q, type) {
    if (type === q.type) return;
    patchQuestion(q.key, {
      type,
      options: type === 'SHORT' ? [] : (q.options.length >= 2 ? q.options : ['', '', '', '']),
      correct: type === 'MULTIPLE' ? [] : 0,
    });
  }

  function setOption(q, index, value) {
    patchQuestion(q.key, { options: q.options.map((option, i) => (i === index ? value : option)) });
  }

  function addOption(q) {
    if (q.options.length >= MAX_OPTIONS) return;
    patchQuestion(q.key, { options: [...q.options, ''] });
  }

  function removeOption(q, index) {
    if (q.options.length <= 2) return;
    const options = q.options.filter((_, i) => i !== index);
    const shift = (value) => (value > index ? value - 1 : value);
    patchQuestion(q.key, {
      options,
      correct: q.type === 'MULTIPLE'
        ? q.correct.filter((value) => value !== index).map(shift)
        : (q.correct === index ? 0 : shift(q.correct)),
    });
  }

  function toggleMultiple(q, index) {
    patchQuestion(q.key, {
      correct: q.correct.includes(index) ? q.correct.filter((value) => value !== index) : [...q.correct, index],
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    const result = buildPayload(form, t);
    if (result.error) {
      setError(result.error);
      setErrorIndex(result.index);
      if (result.index >= 0) {
        document.getElementById(`exam-question-${form.questions[result.index]?.key}`)?.scrollIntoView({
          behavior: 'smooth', block: 'center',
        });
      }
      return;
    }
    setError('');
    setErrorIndex(-1);
    setSaving(true);
    try {
      const saved = examId
        ? await updateExamApi(accessToken, examId, result.payload)
        : await createExamApi(accessToken, course.id, result.payload);
      onSaved(saved);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const totalPoints = form.questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);

  return (
    <AppDialog
      size="lg"
      title={examId ? t('exams.editor.editTitle') : t('exams.editor.createTitle', { course: course.title })}
      closeLabel={t('common.close')}
      onClose={onClose}
      footer={!loading && (
        <>
          <span className="exam-editor-summary">
            {t('exams.editor.summary', { count: form.questions.length, points: totalPoints })}
          </span>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>{t('common.cancel')}</button>
          <button type="submit" form="exam-editor-form" className="btn btn-primary" disabled={saving}>
            {saving ? t('dashboard.courseManagement.saving') : t('common.save')}
          </button>
        </>
      )}
    >
      {loading ? (
        <DataLoader label={t('exams.loading')} />
      ) : (
        <form id="exam-editor-form" className="simple-form exam-editor" onSubmit={handleSave} noValidate>
          {attemptCount > 0 && <p className="class-notice">{t('exams.editor.hasAttempts', { count: attemptCount })}</p>}

          <div className="exam-editor-grid">
            <label className="exam-editor-wide">
              {t('exams.editor.titleLabel')}
              <input
                type="text"
                value={form.title}
                maxLength={150}
                placeholder={t('exams.editor.titlePlaceholder')}
                onChange={(e) => patch({ title: e.target.value })}
                required
              />
            </label>
            <label>
              {t('exams.editor.scopeLabel')}
              <select value={form.lessonId} onChange={(e) => patch({ lessonId: e.target.value })}>
                <option value="">{t('exams.editor.scopeFinal')}</option>
                {lessonOptions.map((lesson) => (
                  <option key={lesson.id} value={lesson.id}>{t('exams.editor.scopeLesson', { title: lesson.title })}</option>
                ))}
              </select>
            </label>
            <label>
              {t('exams.editor.timeLimitLabel')}
              <input
                type="number"
                min={1}
                max={600}
                inputMode="numeric"
                placeholder={t('exams.editor.unlimited')}
                value={form.timeLimitMinutes}
                onChange={(e) => patch({ timeLimitMinutes: e.target.value })}
              />
            </label>
            <label>
              {t('exams.editor.maxAttemptsLabel')}
              <input
                type="number"
                min={1}
                max={100}
                inputMode="numeric"
                placeholder={t('exams.editor.unlimited')}
                value={form.maxAttempts}
                onChange={(e) => patch({ maxAttempts: e.target.value })}
              />
            </label>
            <label className="exam-editor-wide">
              {t('exams.editor.descriptionLabel')}
              <textarea
                value={form.description}
                maxLength={2000}
                rows={2}
                onChange={(e) => patch({ description: e.target.value })}
              />
            </label>
            <label className="exam-editor-check">
              <input type="checkbox" checked={form.showAnswers} onChange={(e) => patch({ showAnswers: e.target.checked })} />
              {t('exams.editor.showAnswersLabel')}
            </label>
            <label className="exam-editor-check">
              <input type="checkbox" checked={form.published} onChange={(e) => patch({ published: e.target.checked })} />
              {t('exams.editor.publishedLabel')}
            </label>
          </div>

          <ol className="exam-editor-questions">
            {form.questions.map((q, index) => (
              <li
                key={q.key}
                id={`exam-question-${q.key}`}
                className={`exam-editor-question ${errorIndex === index ? 'has-error' : ''}`}
              >
                <div className="exam-editor-question-head">
                  <strong>{t('exams.questionNumber', { num: index + 1 })}</strong>
                  <select
                    value={q.type}
                    onChange={(e) => changeType(q, e.target.value)}
                    aria-label={t('exams.editor.typeLabel')}
                  >
                    {QUESTION_TYPES.map((type) => (
                      <option key={type} value={type}>{t(`exams.types.${type}`)}</option>
                    ))}
                  </select>
                  <label className="exam-editor-points">
                    {t('exams.editor.pointsLabel')}
                    <input
                      type="number"
                      min={0.5}
                      max={100}
                      step={0.5}
                      value={q.points}
                      onChange={(e) => patchQuestion(q.key, { points: e.target.value })}
                    />
                  </label>
                  <div className="exam-editor-question-tools">
                    <button type="button" className="btn btn-icon" onClick={() => moveQuestion(index, -1)}
                      disabled={index === 0} aria-label={t('exams.editor.moveUp')} title={t('exams.editor.moveUp')}>
                      <ArrowUp size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className="btn btn-icon" onClick={() => moveQuestion(index, 1)}
                      disabled={index === form.questions.length - 1} aria-label={t('exams.editor.moveDown')}
                      title={t('exams.editor.moveDown')}>
                      <ArrowDown size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className="btn btn-icon" onClick={() => duplicateQuestion(index)}
                      aria-label={t('exams.editor.duplicate')} title={t('exams.editor.duplicate')}>
                      <Copy size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className="btn btn-icon btn-danger" onClick={() => removeQuestion(q.key)}
                      aria-label={t('exams.editor.removeQuestion')} title={t('exams.editor.removeQuestion')}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <label>
                  {t('exams.editor.promptLabel')}
                  <textarea
                    value={q.prompt}
                    maxLength={2000}
                    rows={2}
                    onChange={(e) => patchQuestion(q.key, { prompt: e.target.value })}
                  />
                </label>

                <div className="exam-editor-audio">
                  <span className="exam-editor-audio-label">
                    <Headphones size={16} aria-hidden="true" /> {t('exams.editor.audioLabel')}
                  </span>
                  <select
                    value={q.audioMode}
                    onChange={(e) => patchQuestion(q.key, { audioMode: e.target.value })}
                    aria-label={t('exams.editor.audioLabel')}
                  >
                    <option value="none">{t('exams.editor.audioNone')}</option>
                    <option value="material">{t('exams.editor.audioMaterial')}</option>
                    <option value="link">{t('exams.editor.audioLink')}</option>
                  </select>
                  {q.audioMode === 'material' && (
                    materials.length === 0 && !q.audioUrl ? (
                      <span className="visibility-picker-hint">{t('exams.editor.noAudioMaterials')}</span>
                    ) : (
                      <select
                        value={q.audioUrl}
                        aria-label={t('exams.editor.audioMaterial')}
                        onChange={(e) => {
                          if (e.target.value === q.audioUrl) return;
                          const material = materials.find((m) => m.fileUrl === e.target.value);
                          patchQuestion(q.key, {
                            audioUrl: material?.fileUrl || '',
                            audioSource: material?.sourceType || '',
                          });
                        }}
                      >
                        <option value="">{t('exams.editor.chooseMaterial')}</option>
                        {q.audioUrl && !materials.some((m) => m.fileUrl === q.audioUrl) && (
                          <option value={q.audioUrl}>{t('exams.editor.currentAudio')}</option>
                        )}
                        {materials.map((m) => (
                          <option key={m.id} value={m.fileUrl}>{m.lessonTitle ? `${m.lessonTitle} · ` : ''}{m.title}</option>
                        ))}
                      </select>
                    )
                  )}
                  {q.audioMode === 'link' && (
                    <input
                      type="url"
                      value={q.audioLink}
                      placeholder={t('exams.editor.audioLinkPlaceholder')}
                      onChange={(e) => patchQuestion(q.key, { audioLink: e.target.value })}
                    />
                  )}
                </div>
                {q.audioMode === 'material' && q.audioUrl && (
                  <ExamAudio audioUrl={q.audioUrl} audioSource={q.audioSource} title={q.prompt} accessToken={accessToken} />
                )}

                {q.type === 'SHORT' ? (
                  <label>
                    {t('exams.editor.acceptedLabel')}
                    <textarea
                      value={q.accepted}
                      rows={2}
                      placeholder={t('exams.editor.acceptedPlaceholder')}
                      onChange={(e) => patchQuestion(q.key, { accepted: e.target.value })}
                    />
                    <span className="visibility-picker-hint">{t('exams.editor.acceptedHint')}</span>
                  </label>
                ) : (
                  <fieldset className="exam-editor-options">
                    <legend>
                      {q.type === 'SINGLE' ? t('exams.editor.optionsSingleHint') : t('exams.editor.optionsMultipleHint')}
                    </legend>
                    {q.options.map((option, optionIndex) => (
                      <div className="exam-editor-option" key={optionIndex}>
                        <input
                          type={q.type === 'SINGLE' ? 'radio' : 'checkbox'}
                          name={`correct-${q.key}`}
                          checked={q.type === 'SINGLE' ? q.correct === optionIndex : q.correct.includes(optionIndex)}
                          onChange={() => (q.type === 'SINGLE'
                            ? patchQuestion(q.key, { correct: optionIndex })
                            : toggleMultiple(q, optionIndex))}
                          aria-label={t('exams.editor.markCorrect', { letter: String.fromCharCode(65 + optionIndex) })}
                        />
                        <span className="exam-option-letter">{String.fromCharCode(65 + optionIndex)}</span>
                        <input
                          type="text"
                          value={option}
                          maxLength={500}
                          onChange={(e) => setOption(q, optionIndex, e.target.value)}
                          aria-label={t('exams.editor.optionLabel', { letter: String.fromCharCode(65 + optionIndex) })}
                        />
                        <button
                          type="button"
                          className="btn btn-icon"
                          onClick={() => removeOption(q, optionIndex)}
                          disabled={q.options.length <= 2}
                          aria-label={t('exams.editor.removeOption')}
                          title={t('exams.editor.removeOption')}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {q.options.length < MAX_OPTIONS && (
                      <button type="button" className="btn exam-editor-add-option" onClick={() => addOption(q)}>
                        <Plus size={14} aria-hidden="true" /> {t('exams.editor.addOption')}
                      </button>
                    )}
                  </fieldset>
                )}

                <label>
                  {t('exams.editor.explanationLabel')}
                  <input
                    type="text"
                    value={q.explanation}
                    maxLength={2000}
                    placeholder={t('exams.editor.explanationPlaceholder')}
                    onChange={(e) => patchQuestion(q.key, { explanation: e.target.value })}
                  />
                </label>
              </li>
            ))}
          </ol>

          <div className="exam-editor-add">
            {QUESTION_TYPES.map((type) => (
              <button key={type} type="button" className="btn" onClick={() => addQuestion(type)}
                disabled={form.questions.length >= MAX_QUESTIONS}>
                <Plus size={16} aria-hidden="true" /> {t(`exams.types.${type}`)}
              </button>
            ))}
          </div>

          {error && <p className="auth-error" role="alert">{error}</p>}
        </form>
      )}
    </AppDialog>
  );
}
