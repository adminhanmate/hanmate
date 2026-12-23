import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock, Headphones, XCircle } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getMyExamsApi, startExamApi, submitExamApi } from '../exams.api';
import DataLoader from '../../../components/common/DataLoader';
import LoginActivity from '../../../pages/security/LoginActivity';
import StudentPageShell, { StudentPageHeader } from '../../../layouts/StudentPageShell';
import ExamAudio from '../components/ExamAudio';
import { formatScore } from '../components/MyExamsList';

const DEVICE_CODES = ['EXAM_DEVICE_SUPERSEDED', 'EXAM_IN_PROGRESS', 'SESSION_INVALID'];
const storageKey = (attemptId) => `hanmate.exam.answers.${attemptId}`;

function readSavedAnswers(attemptId) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey(attemptId)) || '{}');
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function isAnswered(question, value) {
  if (question.type === 'MULTIPLE') return Array.isArray(value) && value.length > 0;
  if (question.type === 'SHORT') return typeof value === 'string' && value.trim().length > 0;
  return Number.isInteger(value);
}

function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

const letter = (index) => String.fromCharCode(65 + index);

/** Đổi bài kiểm tra (vd. mở bài đang làm dở) thì dựng lại trang để không lẫn trạng thái. */
export default function ExamPage() {
  const { examId } = useParams();
  return <ExamPageContent key={examId} examId={examId} />;
}

function ExamPageContent({ examId }) {
  const { t } = useTranslation();
  const { accessToken } = useAuth();

  const [info, setInfo] = useState(null); // mục trong danh sách bài kiểm tra
  const [examLocked, setExamLocked] = useState(false);
  const [session, setSession] = useState(null); // { attemptId, exam, deadline (ms, đồng hồ máy) }
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [otherExamId, setOtherExamId] = useState('');

  const answersRef = useRef(answers);
  const submittingRef = useRef(false);

  const showError = useCallback((err) => {
    setError(err.message);
    setErrorCode(err.code || '');
    setOtherExamId(err.code === 'EXAM_OTHER_IN_PROGRESS' ? err.data?.examId || '' : '');
  }, []);

  const clearError = useCallback(() => {
    setError('');
    setErrorCode('');
    setOtherExamId('');
  }, []);

  const start = useCallback(async () => {
    clearError();
    setStarting(true);
    try {
      const data = await startExamApi(accessToken, examId);
      const offset = Date.parse(data.serverNow) - Date.now();
      const saved = readSavedAnswers(data.attemptId);
      answersRef.current = saved;
      setAnswers(saved);
      setResult(null);
      setSession({
        attemptId: data.attemptId,
        exam: data.exam,
        resumed: Boolean(data.resumed),
        deadline: data.deadlineAt ? Date.parse(data.deadlineAt) - offset : null,
      });
    } catch (err) {
      showError(err);
    } finally {
      setStarting(false);
    }
  }, [accessToken, examId, clearError, showError]);

  const loadInfo = useCallback(async ({ autoResume = false } = {}) => {
    if (!accessToken) return;
    setLoading(true);
    clearError();
    try {
      const data = await getMyExamsApi(accessToken);
      const found = (data?.exams || []).find((exam) => exam.id === examId) || null;
      setExamLocked(Boolean(data?.examLocked));
      setInfo(found);
      if (found && autoResume && found.activeAttemptId && !data?.examLocked && !found.classLocked) {
        await start();
      }
    } catch (err) {
      showError(err);
    } finally {
      setLoading(false);
    }
  }, [accessToken, examId, clearError, showError, start]);

  useEffect(() => {
    loadInfo({ autoResume: true });
  }, [loadInfo]);

  const submit = useCallback(async ({ auto = false } = {}) => {
    if (!session || submittingRef.current) return;
    const current = answersRef.current;
    if (!auto) {
      const unanswered = session.exam.questions.filter((q) => !isAnswered(q, current[q.id])).length;
      const message = unanswered > 0
        ? t('exams.take.confirmSubmitUnanswered', { count: unanswered })
        : t('exams.take.confirmSubmit');
      if (!window.confirm(message)) return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    clearError();
    try {
      const payload = {};
      for (const q of session.exam.questions) {
        if (isAnswered(q, current[q.id])) payload[q.id] = current[q.id];
      }
      const data = await submitExamApi(accessToken, session.attemptId, payload);
      window.localStorage.removeItem(storageKey(session.attemptId));
      setResult({ ...data, auto });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      showError(err);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [accessToken, session, t, clearError, showError]);

  // Đồng hồ đếm ngược; hết giờ thì tự nộp bài.
  useEffect(() => {
    if (!session?.deadline || result) {
      setRemaining(null);
      return undefined;
    }
    let autoSubmitted = false;
    const tick = () => {
      const left = session.deadline - Date.now();
      setRemaining(left);
      if (left <= 0 && !autoSubmitted) {
        autoSubmitted = true;
        submit({ auto: true });
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [session, result, submit]);

  // Nhắc trước khi rời trang khi đang làm bài.
  useEffect(() => {
    if (!session || result) return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [session, result]);

  function setAnswer(questionId, value) {
    const next = { ...answersRef.current, [questionId]: value };
    answersRef.current = next;
    setAnswers(next);
    if (session) {
      try {
        window.localStorage.setItem(storageKey(session.attemptId), JSON.stringify(next));
      } catch { /* bộ nhớ đầy: vẫn làm bài bình thường */ }
    }
  }

  function toggleMultiple(questionId, index) {
    const current = Array.isArray(answersRef.current[questionId]) ? answersRef.current[questionId] : [];
    setAnswer(questionId, current.includes(index)
      ? current.filter((value) => value !== index)
      : [...current, index].sort((a, b) => a - b));
  }

  function backToIntro() {
    setSession(null);
    setResult(null);
    setAnswers({});
    answersRef.current = {};
    loadInfo();
  }

  const exam = session?.exam;
  const answeredCount = exam ? exam.questions.filter((q) => isAnswered(q, answers[q.id])).length : 0;
  const pageTitle = exam?.title || info?.title || t('exams.list.title');

  function renderDeviceHelp() {
    if (!DEVICE_CODES.includes(errorCode)) return null;
    return (
      <div className="exam-device-help">
        <p className="visibility-picker-hint">{t('exams.take.deviceHint')}</p>
        <LoginActivity accessToken={accessToken} activeOnly />
        <div className="dashboard-footer">
          <button type="button" className="btn btn-primary" onClick={start} disabled={starting}>
            {t('exams.take.retry')}
          </button>
        </div>
      </div>
    );
  }

  function renderIntro() {
    if (!info) {
      return !error && <p className="empty-state">{t('exams.take.notFound')}</p>;
    }
    const used = Number(info.attemptsUsed) || 0;
    const noAttemptsLeft = info.maxAttempts != null && used >= Number(info.maxAttempts) && !info.activeAttemptId;
    const locked = examLocked || info.classLocked;
    return (
      <div className="dashboard-card exam-intro">
        <p className="exam-intro-course">{info.courseTitle}</p>
        <h3>{info.title}</h3>
        <p className="visibility-picker-hint">
          {info.lessonId ? t('exams.editor.scopeLesson', { title: info.lessonTitle }) : t('exams.editor.scopeFinal')}
        </p>
        {info.description && <p className="exam-intro-description">{info.description}</p>}
        <dl className="exam-intro-facts">
          <div><dt>{t('exams.take.questions')}</dt><dd>{Number(info.questionCount) || 0}</dd></div>
          <div>
            <dt>{t('exams.take.timeLimit')}</dt>
            <dd>{info.timeLimitMinutes ? t('exams.timeLimitValue', { minutes: info.timeLimitMinutes }) : t('exams.noTimeLimit')}</dd>
          </div>
          <div>
            <dt>{t('exams.take.attempts')}</dt>
            <dd>{info.maxAttempts ? `${used} / ${info.maxAttempts}` : used}</dd>
          </div>
          <div><dt>{t('exams.take.bestScore')}</dt><dd>{formatScore(info.bestScore)}</dd></div>
        </dl>
        <ul className="exam-intro-rules">
          <li>{t('exams.take.ruleLatestDevice')}</li>
          {info.timeLimitMinutes && <li>{t('exams.take.ruleAutoSubmit')}</li>}
          <li>{t('exams.take.ruleSaved')}</li>
        </ul>
        {examLocked && <p className="auth-error">{t('dashboard.user.examLockedNotice')}</p>}
        {!examLocked && info.classLocked && <p className="auth-error">{t('exams.status.classLocked')}</p>}
        {noAttemptsLeft && <p className="auth-error">{t('exams.status.noAttemptsLeft')}</p>}
        <div className="dashboard-footer">
          <button
            type="button"
            className="btn btn-primary"
            onClick={start}
            disabled={starting || locked || noAttemptsLeft}
          >
            {starting
              ? t('exams.take.starting')
              : info.activeAttemptId ? t('exams.continue') : used > 0 ? t('exams.retake') : t('exams.start')}
          </button>
        </div>
      </div>
    );
  }

  function renderQuestionInput(q, index) {
    const value = answers[q.id];
    if (q.type === 'SHORT') {
      return (
        <input
          type="text"
          className="exam-short-input"
          maxLength={200}
          value={typeof value === 'string' ? value : ''}
          placeholder={t('exams.take.shortPlaceholder')}
          onChange={(e) => setAnswer(q.id, e.target.value)}
          disabled={submitting}
          aria-label={t('exams.questionNumber', { num: index + 1 })}
        />
      );
    }
    return (
      <div className="exam-options">
        {q.options.map((option, optionIndex) => {
          const checked = q.type === 'MULTIPLE'
            ? Array.isArray(value) && value.includes(optionIndex)
            : value === optionIndex;
          return (
            <label key={optionIndex} className={`exam-option ${checked ? 'is-checked' : ''}`}>
              <input
                type={q.type === 'MULTIPLE' ? 'checkbox' : 'radio'}
                name={`q-${q.id}`}
                checked={checked}
                onChange={() => (q.type === 'MULTIPLE' ? toggleMultiple(q.id, optionIndex) : setAnswer(q.id, optionIndex))}
                disabled={submitting}
              />
              <span className="exam-option-letter">{letter(optionIndex)}</span>
              <span>{option}</span>
            </label>
          );
        })}
      </div>
    );
  }

  function renderTaking() {
    const urgent = remaining != null && remaining <= 60_000;
    return (
      <form
        className="exam-take"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="dashboard-card exam-take-bar" role="status">
          <strong className="exam-take-title">{exam.title}</strong>
          <span className="exam-take-progress">
            {t('exams.take.answered', { answered: answeredCount, total: exam.questions.length })}
          </span>
          {remaining != null && (
            <span className={`exam-timer ${urgent ? 'is-urgent' : ''}`} aria-label={t('exams.take.timeLeft')}>
              <Clock size={16} aria-hidden="true" /> {formatClock(remaining)}
            </span>
          )}
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? t('exams.take.submitting') : t('exams.take.submit')}
          </button>
        </div>
        {session.resumed && <p className="class-notice">{t('exams.take.resumed')}</p>}

        <ol className="exam-question-list">
          {exam.questions.map((q, index) => (
            <li key={q.id} className="dashboard-card exam-question">
              <div className="exam-question-head">
                <strong>{t('exams.questionNumber', { num: index + 1 })}</strong>
                <span className="course-exam-pill">{t(`exams.types.${q.type}`)}</span>
                <span className="exam-question-points">{t('exams.points', { count: q.points })}</span>
              </div>
              {q.audioUrl && (
                <div className="exam-question-audio">
                  <span className="exam-editor-audio-label">
                    <Headphones size={16} aria-hidden="true" /> {t('exams.take.listen')}
                  </span>
                  <ExamAudio audioUrl={q.audioUrl} audioSource={q.audioSource} title={q.prompt} accessToken={accessToken} />
                </div>
              )}
              <p className="exam-question-prompt">{q.prompt}</p>
              {q.type === 'MULTIPLE' && <p className="visibility-picker-hint">{t('exams.take.multipleHint')}</p>}
              {renderQuestionInput(q, index)}
            </li>
          ))}
        </ol>

        <div className="dashboard-footer">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? t('exams.take.submitting') : t('exams.take.submit')}
          </button>
        </div>
      </form>
    );
  }

  function describeAnswer(q, value) {
    if (q.type === 'SHORT') {
      if (Array.isArray(value)) return value.join(' / ');
      return typeof value === 'string' && value.trim() ? value : t('exams.result.noAnswer');
    }
    const list = Array.isArray(value) ? value : Number.isInteger(value) ? [value] : [];
    if (list.length === 0) return t('exams.result.noAnswer');
    return list.map((index) => `${letter(index)}. ${q.options?.[index] ?? ''}`).join('; ');
  }

  function renderResult() {
    const details = new Map((result.details || []).map((detail) => [detail.questionId, detail]));
    return (
      <div className="exam-result">
        <div className="dashboard-card exam-result-summary">
          <h3>{t('exams.result.title')}</h3>
          <p className="exam-result-score">{formatScore(result.score)} <small>/ 10</small></p>
          <p>{t('exams.result.correct', { correct: result.correctCount, total: result.totalQuestions })}</p>
          {result.late && <p className="auth-error">{t('exams.result.late')}</p>}
          {!result.late && result.auto && <p className="class-notice">{t('exams.result.autoSubmitted')}</p>}
          {!result.showAnswers && <p className="visibility-picker-hint">{t('exams.result.answersHidden')}</p>}
          <div className="dashboard-footer">
            <Link to="/user/exam" className="btn">{t('exams.result.backToList')}</Link>
            <button type="button" className="btn btn-primary" onClick={backToIntro}>{t('exams.result.again')}</button>
          </div>
        </div>

        {result.showAnswers && (
          <ol className="exam-question-list">
            {exam.questions.map((q, index) => {
              const detail = details.get(q.id);
              if (!detail) return null;
              return (
                <li key={q.id} className={`dashboard-card exam-question exam-review ${detail.correct ? 'is-correct' : 'is-wrong'}`}>
                  <div className="exam-question-head">
                    {detail.correct
                      ? <CheckCircle2 size={18} aria-hidden="true" className="exam-review-icon" />
                      : <XCircle size={18} aria-hidden="true" className="exam-review-icon" />}
                    <strong>{t('exams.questionNumber', { num: index + 1 })}</strong>
                    <span className="exam-question-points">{detail.earned} / {detail.points}</span>
                  </div>
                  <p className="exam-question-prompt">{q.prompt}</p>
                  <p><span className="exam-review-label">{t('exams.result.yourAnswer')}</span> {describeAnswer(q, detail.chosen)}</p>
                  {!detail.correct && (
                    <p>
                      <span className="exam-review-label">{t('exams.result.correctAnswer')}</span>{' '}
                      {describeAnswer(q, detail.correctAnswer)}
                    </p>
                  )}
                  {detail.explanation && (
                    <p className="exam-review-explanation">
                      <span className="exam-review-label">{t('exams.result.explanation')}</span> {detail.explanation}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    );
  }

  return (
    <StudentPageShell activeKey="exam">
      <StudentPageHeader
        back={{ to: '/user/exam', label: t('exams.take.backToList') }}
        title={pageTitle}
      />

      {error && <p className="auth-error" role="alert">{error}</p>}
      {otherExamId && (
        <p>
          <Link to={`/user/exams/${encodeURIComponent(otherExamId)}`} className="btn btn-primary">
            {t('exams.take.openOtherExam')}
          </Link>
        </p>
      )}
      {renderDeviceHelp()}
      {session && !result && errorCode === 'EXAM_ATTEMPT_INVALID' && (
        <p>
          <button type="button" className="btn" onClick={backToIntro}>{t('exams.take.backToIntro')}</button>
        </p>
      )}

      {loading || (starting && !session) ? (
        <DataLoader label={t('exams.loading')} />
      ) : result && exam ? (
        renderResult()
      ) : exam ? (
        renderTaking()
      ) : (
        renderIntro()
      )}
    </StudentPageShell>
  );
}
