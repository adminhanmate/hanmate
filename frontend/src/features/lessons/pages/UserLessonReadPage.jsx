import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getLessonDetailApi } from '../lessons.api';
import DocumentViewer from '../../../components/common/DocumentViewer';
import DataLoader from '../../../components/common/DataLoader';

// 4 kỹ năng - phải khớp với enum SkillType bên backend.
const SKILL_ORDER = ['LISTENING', 'SPEAKING', 'READING', 'WRITING'];

// Hiển thị đúng loại trình phát theo MaterialType trả về từ backend
// (IMAGE/VIDEO/AUDIO/DOCUMENT) - xem entity MaterialType.
function MaterialViewer({ material, accessToken }) {
  const { t } = useTranslation();
  switch (material.fileType) {
    case 'IMAGE':
      return (
        <img
          src={material.fileUrl}
          alt={material.title}
          style={{ maxWidth: '100%', borderRadius: 8, marginTop: 8 }}
        />
      );
    case 'VIDEO':
      return (
        <video controls style={{ maxWidth: '100%', borderRadius: 8, marginTop: 8 }}>
          <source src={material.fileUrl} />
        </video>
      );
    case 'AUDIO':
      return (
        <audio controls style={{ width: '100%', marginTop: 8 }}>
          <source src={material.fileUrl} />
        </audio>
      );
    case 'DOCUMENT':
      return <DocumentViewer material={material} accessToken={accessToken} />;
    default:
      return null;
  }
}

export default function UserLessonReadPage() {
  const { t } = useTranslation();
  const { courseId, lessonId } = useParams();
  const { user, accessToken, logout } = useAuth();
  const [lesson, setLesson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!accessToken) return;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getLessonDetailApi(accessToken, courseId, lessonId);
        setLesson(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [accessToken, courseId, lessonId]);

  const materials = lesson?.materials || [];

  return (
    <div className="dashboard">
      <p className="breadcrumb">
        <Link to={`/user/courses/${courseId}`}>
          {t('dashboard.lessonRead.backTo', {
            name: lesson?.courseTitle ? `"${lesson.courseTitle}"` : t('dashboard.lessonRead.backToLessonList'),
          })}
        </Link>
      </p>

      <div className="dashboard-header">
        <div>
          <h2>{loading ? '' : lesson?.title}</h2>
        </div>
        <span className="role-chip">{user.role}</span>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {loading && <DataLoader label={t('dashboard.lessonRead.loading')} />}

      {!loading && lesson && (
        <>
          <div className="dashboard-card" style={{ padding: 24 }}>
            {lesson.content ? (
              <div className="lesson-content">{lesson.content}</div>
            ) : (
              <p className="empty-state">{t('dashboard.lessonRead.noContent')}</p>
            )}
          </div>

          {materials.some((m) => m.fileType === 'VIDEO') && (
            <div className="dashboard-card" style={{ padding: 24, marginTop: 16 }}>
              <h3 style={{ marginTop: 0 }}>{t('dashboard.lessonRead.video')}</h3>
              {materials
                .filter((m) => m.fileType === 'VIDEO')
                .map((m) => (
                  <div key={m.id} style={{ marginBottom: 16 }}>
                    <div style={{ fontWeight: 500 }}>{m.title}</div>
                    {m.description && (
                      <div style={{ fontSize: 13, opacity: 0.75, marginTop: 2 }}>{m.description}</div>
                    )}
                    <MaterialViewer material={m} accessToken={accessToken} />
                  </div>
                ))}
            </div>
          )}

          {materials.some((m) => m.skillType) && (
            <div className="dashboard-card" style={{ padding: 24, marginTop: 16 }}>
              <h3 style={{ marginTop: 0 }}>{t('dashboard.lessonRead.materials')}</h3>
              {SKILL_ORDER.map((skill) => {
                const items = materials.filter((m) => m.skillType === skill);
                if (items.length === 0) return null;
                return (
                  <div key={skill} style={{ marginBottom: 20 }}>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>{t(`common.skills.${skill}`)}</div>
                    {items.map((m) => (
                      <div key={m.id} style={{ marginBottom: 16 }}>
                        <div style={{ fontWeight: 500 }}>{m.title}</div>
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

      <div className="dashboard-footer">
        <button type="button" className="btn" onClick={logout}>
          {t('dashboard.logout')}
        </button>
      </div>
    </div>
  );
}
