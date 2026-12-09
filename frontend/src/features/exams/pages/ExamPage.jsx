import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getExamApi, submitExamApi } from '../exams.api';
import DataLoader from '../../../components/common/DataLoader';
import LoginActivity from '../../../pages/security/LoginActivity';

export default function ExamPage() {
  const { t } = useTranslation();
  const { user, accessToken, logout } = useAuth();
  const [exam, setExam] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');

  useEffect(() => {
    if (!accessToken) return;
    (async () => {
      setLoading(true);
      setError('');
      setErrorCode('');
      try {
        const data = await getExamApi(accessToken);
        setExam(data);
      } catch (err) {
        setError(err.message);
        setErrorCode(err.code || '');
      } finally {
        setLoading(false);
      }
    })();
  }, [accessToken]);

  async function loadExam() {
    setLoading(true);
    setError('');
    setErrorCode('');
    setExam(null);
    try {
      const data = await getExamApi(accessToken);
      setExam(data);
    } catch (err) {
      setError(err.message);
      setErrorCode(err.code || '');
    } finally {
      setLoading(false);
    }
  }

  function selectAnswer(questionId, optionIndex) {
    setAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await submitExamApi(accessToken, exam.attemptId, answers);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetake() {
    setAnswers({});
    setResult(null);
    await loadExam();
  }

  const backPath = user?.role === 'TEACHER' ? '/teacher' : '/user';

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <div>
          <h2>{t('dashboard.exam.title')}</h2>
          <p className="dashboard-subtitle">{t('dashboard.exam.greeting', { name: user.fullName })}</p>
        </div>
        <span className="role-chip">{user.role}</span>
      </div>

      {error && <p className="auth-error">{error}</p>}
      {['MULTIPLE_ACTIVE_SESSIONS', 'EXAM_IN_PROGRESS', 'EXAM_DEVICE_SUPERSEDED'].includes(errorCode) && (
        <>
          <LoginActivity accessToken={accessToken} activeOnly />
          {!exam && !loading && (
            <div className="dashboard-footer">
              <button type="button" className="btn btn-primary" onClick={loadExam}>
                {t('dashboard.exam.retry')}
              </button>
            </div>
          )}
        </>
      )}

      {loading ? (
        <DataLoader label={t('dashboard.exam.loading')} />
      ) : !exam ? null : result ? (
        <div className="dashboard-card" style={{ padding: 24 }}>
          <h3 style={{ marginTop: 0 }}>{t('dashboard.exam.resultTitle')}</h3>
          <p style={{ fontSize: 32, fontWeight: 700, margin: '4px 0 16px' }}>
            {result.score.toFixed(1)} / 10
          </p>
          <p style={{ opacity: 0.8, marginBottom: 20 }}>
            {t('dashboard.exam.correctCount', { correct: result.correctCount, total: result.totalQuestions })}
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {exam.questions.map((q, idx) => {
              const detail = result.details.find((d) => d.questionId === q.id);
              return (
                <div key={q.id} style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                  <p style={{ fontWeight: 600, marginBottom: 8 }}>
                    {t('dashboard.exam.question', { num: idx + 1 })} {q.question}
                  </p>
                  {q.options.map((opt, optIdx) => {
                    const isChosen = detail?.chosenIndex === optIdx;
                    const isCorrectOption = detail?.correctIndex === optIdx;
                    let color = 'inherit';
                    if (isCorrectOption) color = '#2fbf71';
                    else if (isChosen && !isCorrectOption) color = '#ff6b6b';
                    return (
                      <p key={optIdx} style={{ margin: '4px 0', color, fontSize: 14 }}>
                        {isChosen ? '● ' : '○ '}
                        {opt}
                        {isCorrectOption && `  ${t('dashboard.exam.correctAnswer')}`}
                      </p>
                    );
                  })}
                </div>
              );
            })}
          </div>

          <div className="dashboard-footer" style={{ marginTop: 24 }}>
            <button type="button" className="btn btn-primary" onClick={handleRetake}>
              {t('dashboard.exam.retake')}
            </button>
          </div>
        </div>
      ) : (
        <form className="dashboard-card" style={{ padding: 24 }} onSubmit={handleSubmit}>
          <h3 style={{ marginTop: 0 }}>{exam.title}</h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {exam.questions.map((q, idx) => (
              <fieldset key={q.id} style={{ border: 'none', padding: 0, margin: 0 }}>
                <legend style={{ fontWeight: 600, marginBottom: 8 }}>
                  {t('dashboard.exam.question', { num: idx + 1 })} {q.question}
                </legend>
                {q.options.map((opt, optIdx) => (
                  <label
                    key={optIdx}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '6px 0', fontSize: 14 }}
                  >
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={answers[q.id] === optIdx}
                      onChange={() => selectAnswer(q.id, optIdx)}
                    />
                    {opt}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>

          <div className="dashboard-footer" style={{ marginTop: 24 }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? t('dashboard.exam.submitting') : t('dashboard.exam.submit')}
            </button>
          </div>
        </form>
      )}

      <div className="dashboard-footer">
        <Link to={backPath} className="btn">
          {t('dashboard.exam.backToUser')}
        </Link>
        <button type="button" className="btn" onClick={logout}>
          {t('dashboard.logout')}
        </button>
      </div>
    </div>
  );
}
