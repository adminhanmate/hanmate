import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck, Lock, PlayCircle } from 'lucide-react';
import DataLoader from '../../../components/common/DataLoader';
import RefreshButton from '../../../components/common/RefreshButton';
import { getMyExamsApi } from '../exams.api';

export function formatScore(score) {
  return score == null ? '—' : Number(score).toFixed(1);
}

/**
 * Bài kiểm tra học viên được làm, nhóm theo bài học lớn:
 * bài kiểm tra tổng kết trước, sau đó theo từng bài học nhỏ.
 */
export default function MyExamsList({ accessToken, courseId, showHeader = true, hideWhenEmpty = false }) {
  const { t } = useTranslation();
  const [data, setData] = useState({ examLocked: false, exams: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const result = await getMyExamsApi(accessToken, courseId);
      setData({ examLocked: Boolean(result?.examLocked), exams: Array.isArray(result?.exams) ? result.exams : [] });
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [accessToken, courseId]);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const exam of data.exams) {
      if (!map.has(exam.courseId)) map.set(exam.courseId, { courseId: exam.courseId, courseTitle: exam.courseTitle, exams: [] });
      map.get(exam.courseId).exams.push(exam);
    }
    for (const group of map.values()) {
      group.exams.sort((a, b) => Number(Boolean(a.lessonId)) - Number(Boolean(b.lessonId)));
    }
    return [...map.values()];
  }, [data.exams]);

  function examStatus(exam) {
    if (data.examLocked) return { locked: true, text: t('exams.status.accountLocked') };
    if (exam.classLocked) return { locked: true, text: t('exams.status.classLocked') };
    if (exam.activeAttemptId) return { locked: false, text: t('exams.status.inProgress'), resume: true };
    const used = Number(exam.attemptsUsed) || 0;
    if (exam.maxAttempts != null && used >= Number(exam.maxAttempts)) {
      return { locked: true, text: t('exams.status.noAttemptsLeft'), finished: true };
    }
    return { locked: false, text: '' };
  }

  if (hideWhenEmpty && !loading && !error && !data.examLocked && groups.length === 0) return null;

  return (
    <section className="dashboard-card my-exams" aria-labelledby="my-exams-title">
      {showHeader && (
        <div className="my-exams-head">
          <span className="user-exam-icon"><ClipboardCheck aria-hidden="true" size={24} /></span>
          <div className="user-exam-copy">
            <h3 id="my-exams-title">{t('exams.list.title')}</h3>
            <p>{t('exams.list.hint')}</p>
          </div>
          <RefreshButton onRefresh={() => load({ silent: true })} />
        </div>
      )}

      {data.examLocked && <p className="auth-error" role="alert">{t('dashboard.user.examLockedNotice')}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}

      {loading ? (
        <DataLoader label={t('exams.loading')} compact />
      ) : groups.length === 0 ? (
        !error && <p className="empty-state">{t('exams.list.empty')}</p>
      ) : (
        groups.map((group) => (
          <div key={group.courseId} className="my-exams-group">
            {!courseId && <h4 className="course-exams-group">{group.courseTitle}</h4>}
            <ul className="course-exam-list">
              {group.exams.map((exam) => {
                const status = examStatus(exam);
                const used = Number(exam.attemptsUsed) || 0;
                return (
                  <li key={exam.id} className={`course-exam-item ${status.locked ? 'is-locked' : ''}`}>
                    <div className="course-exam-main">
                      <strong>{exam.title}</strong>
                      <div className="course-exam-meta">
                        <span>{exam.lessonId
                          ? t('exams.editor.scopeLesson', { title: exam.lessonTitle })
                          : t('exams.editor.scopeFinal')}</span>
                        <span>{t('exams.questionCount', { count: Number(exam.questionCount) || 0 })}</span>
                        <span>
                          {exam.timeLimitMinutes
                            ? t('exams.timeLimitValue', { minutes: exam.timeLimitMinutes })
                            : t('exams.noTimeLimit')}
                        </span>
                        <span>
                          {exam.maxAttempts
                            ? t('exams.attemptsUsedOf', { used, max: exam.maxAttempts })
                            : t('exams.attemptsUsed', { used })}
                        </span>
                        {exam.bestScore != null && (
                          <span className="course-exam-pill is-published">
                            {t('exams.bestScore', { score: formatScore(exam.bestScore) })}
                          </span>
                        )}
                        {status.text && (
                          <span className={`course-exam-pill ${status.locked ? 'is-locked' : 'is-progress'}`}>
                            {status.locked && <Lock size={12} aria-hidden="true" />} {status.text}
                          </span>
                        )}
                      </div>
                    </div>
                    {!status.locked && (
                      <Link to={`/user/exams/${encodeURIComponent(exam.id)}`} className="btn btn-primary">
                        <PlayCircle size={16} aria-hidden="true" />
                        {status.resume ? t('exams.continue') : used > 0 ? t('exams.retake') : t('exams.start')}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
