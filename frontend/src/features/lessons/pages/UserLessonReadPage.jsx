import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getLessonDetailApi } from '../lessons.api';
import MaterialViewer, { MaterialBadges } from '../../../components/common/MaterialViewer';
import DataLoader from '../../../components/common/DataLoader';
import StudentPageShell, { StudentPageHeader } from '../../../layouts/StudentPageShell';

// 4 kỹ năng - phải khớp với enum SkillType bên backend.
const SKILL_ORDER = ['LISTENING', 'SPEAKING', 'READING', 'WRITING'];

export default function UserLessonReadPage() {
  const { t } = useTranslation();
  const { courseId, lessonId } = useParams();
  // Giữ ngữ cảnh "đi từ lớp học" để quay lại khóa học rồi về đúng tab Lớp học.
  const fromClass = useLocation().state?.fromClass;
  const { accessToken } = useAuth();
  const [lesson, setLesson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // silent = làm mới: giữ nội dung đang hiển thị, không hiện màn hình tải.
  const loadLesson = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await getLessonDetailApi(accessToken, courseId, lessonId);
      setLesson(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [accessToken, courseId, lessonId]);

  useEffect(() => {
    loadLesson();
  }, [loadLesson]);

  const materials = lesson?.materials || [];

  return (
    <StudentPageShell activeKey={fromClass ? 'classes' : 'lessons'}>
      <StudentPageHeader
        back={{
          to: `/user/courses/${courseId}`,
          state: fromClass ? { fromClass } : undefined,
          label: t('dashboard.lessonRead.backTo', {
            name: lesson?.courseTitle ? `"${lesson.courseTitle}"` : t('dashboard.lessonRead.backToLessonList'),
          }),
        }}
        title={loading ? '' : lesson?.title}
        onRefresh={() => loadLesson({ silent: true })}
      />

      {error && <p className="auth-error">{error}</p>}

      {loading && <DataLoader label={t('dashboard.lessonRead.loading')} />}

      {!loading && lesson && (
        <>
          <div className="dashboard-card user-subpage-card">
            {lesson.content ? (
              <div className="lesson-content">{lesson.content}</div>
            ) : (
              <p className="empty-state">{t('dashboard.lessonRead.noContent')}</p>
            )}
          </div>

          {materials.some((m) => m.fileType === 'VIDEO') && (
            <div className="dashboard-card user-subpage-card">
              <h3 style={{ marginTop: 0 }}>{t('dashboard.lessonRead.video')}</h3>
              {materials
                .filter((m) => m.fileType === 'VIDEO')
                .map((m) => (
                  <div key={m.id} style={{ marginBottom: 16 }}>
                    <div style={{ fontWeight: 500 }}>{m.title}<MaterialBadges material={m} /></div>
                    {m.description && (
                      <div style={{ fontSize: 13, opacity: 0.75, marginTop: 2 }}>{m.description}</div>
                    )}
                    <MaterialViewer material={m} accessToken={accessToken} />
                  </div>
                ))}
            </div>
          )}

          {materials.some((m) => m.skillType) && (
            <div className="dashboard-card user-subpage-card">
              <h3 style={{ marginTop: 0 }}>{t('dashboard.lessonRead.materials')}</h3>
              {SKILL_ORDER.map((skill) => {
                const items = materials.filter((m) => m.skillType === skill);
                if (items.length === 0) return null;
                return (
                  <div key={skill} style={{ marginBottom: 20 }}>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>{t(`common.skills.${skill}`)}</div>
                    {items.map((m) => (
                      <div key={m.id} style={{ marginBottom: 16 }}>
                        <div style={{ fontWeight: 500 }}>{m.title}<MaterialBadges material={m} /></div>
                        {m.description && (
                          <div style={{ fontSize: 13, opacity: 0.75, marginTop: 2 }}>{m.description}</div>
                        )}
                        <MaterialViewer material={m} accessToken={accessToken} />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </StudentPageShell>
  );
}
