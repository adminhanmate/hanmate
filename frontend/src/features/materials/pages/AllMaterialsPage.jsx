import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import { getAllMaterialsApi } from '../../teaching/materials/materials.api';
import DataLoader from '../../../components/common/DataLoader';
import DashboardShell from '../../../layouts/DashboardShell';
import { buildTeacherMobileTabs } from '../../../components/dashboard/dashboard.config';
import DocumentViewer from '../../../components/common/DocumentViewer';

// 4 kỹ năng - phải khớp với enum SkillType bên backend.
const SKILL_ORDER = ['LISTENING', 'SPEAKING', 'READING', 'WRITING'];

// Loại file (MaterialType bên backend) - đặt VIDEO lên đầu vì đây là loại
// tài liệu người dùng hay cần lọc riêng nhất.
const FILE_TYPE_ORDER = ['VIDEO', 'IMAGE', 'AUDIO', 'DOCUMENT'];

function formatFileSize(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function formatDate(value, locale) {
  if (!value) return '';
  const d = new Date(value);
  return d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Hiển thị đúng loại trình phát theo fileType (IMAGE/VIDEO/AUDIO/DOCUMENT),
// giống MaterialViewer bên UserLessonReadPage.jsx (trang học viên) để giáo
// viên xem trước tài liệu ngay tại đây, không cần mở từng bài học nhỏ.
function MaterialPreview({ material, accessToken }) {
  const { t } = useTranslation();
  switch (material.fileType) {
    case 'IMAGE':
      return (
        <img
          src={material.fileUrl}
          alt={material.title}
          style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 8 }}
        />
      );
    case 'VIDEO':
      return (
        <video controls style={{ width: '100%', maxHeight: 160, borderRadius: 8, background: '#000' }}>
          <source src={material.fileUrl} />
        </video>
      );
    case 'AUDIO':
      return <audio controls src={material.fileUrl} style={{ width: '100%' }} />;
    case 'DOCUMENT':
      return <DocumentViewer material={material} accessToken={accessToken} height={420} />;
    default:
      return null;
  }
}

export default function AllMaterialsPage() {
  const { t, i18n } = useTranslation();
  const { user, accessToken } = useAuth();
  const location = useLocation();

  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [skillFilter, setSkillFilter] = useState('ALL');
  const [fileTypeFilter, setFileTypeFilter] = useState('ALL');
  const [keyword, setKeyword] = useState('');

  function navItemsForRole(role, pathname) {
    const base =
      role === 'ADMIN'
        ? [{ key: 'users', label: t('common.nav.users'), icon: 'users', to: '/admin' }]
        : [{ key: 'students', label: t('common.nav.students'), icon: 'graduation', to: '/teacher' }];

    return [
      ...base,
      { key: 'courses', label: t('common.nav.courses'), icon: 'book', to: '/courses/manage' },
      { key: 'materials', label: t('common.nav.materials'), icon: 'folder', to: '/courses/materials' },
    ].map((item) => ({ ...item, active: pathname === item.to }));
  }

  async function loadMaterials() {
    if (!accessToken) return;
    setLoading(true);
    setError('');
    try {
      const data = await getAllMaterialsApi(accessToken);
      setMaterials(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMaterials();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return materials.filter((m) => {
      if (skillFilter !== 'ALL' && m.skillType !== skillFilter) return false;
      if (fileTypeFilter !== 'ALL' && m.fileType !== fileTypeFilter) return false;
      if (kw) {
        const haystack = `${m.title} ${m.description || ''} ${m.courseTitle || ''} ${m.lessonTitle || ''}`
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [materials, skillFilter, fileTypeFilter, keyword]);

  const videoCount = materials.filter((m) => m.fileType === 'VIDEO').length;

  return (
    <DashboardShell
      brandSubtitle={user?.role === 'ADMIN' ? t('dashboard.admin.brandSubtitle') : t('dashboard.teacher.brandSubtitle')}
      navItems={navItemsForRole(user?.role, location.pathname)}
      mobileTabs={user?.role === 'TEACHER' ? buildTeacherMobileTabs({ t, pathname: location.pathname }) : []}
      mobileTabsLabel={t('header.menu')}
    >
      <div className="dashboard-header">
        <div>
          <h2>{t('dashboard.allMaterials.title')}</h2>
          <p className="dashboard-subtitle">{t('dashboard.allMaterials.description')}</p>
        </div>
        <span className="role-chip">{user?.role}</span>
      </div>

      {error && <p className="auth-error">{error}</p>}

      <div className="dashboard-toolbar">
        <input
          type="text"
          placeholder={t('dashboard.allMaterials.searchPlaceholder')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          style={{ minWidth: 260, flex: 1 }}
        />
        <select value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)}>
          <option value="ALL">{t('dashboard.allMaterials.allSkills')}</option>
          {SKILL_ORDER.map((skill) => (
            <option key={skill} value={skill}>
              {t(`common.skills.${skill}`)}
            </option>
          ))}
        </select>
        <select value={fileTypeFilter} onChange={(e) => setFileTypeFilter(e.target.value)}>
          <option value="ALL">{t('dashboard.allMaterials.allFileTypes')}</option>
          {FILE_TYPE_ORDER.map((type) => (
            <option key={type} value={type}>
              {t(`dashboard.allMaterials.fileType${type.charAt(0)}${type.slice(1).toLowerCase()}`)}
            </option>
          ))}
        </select>
        <button type="button" className="btn" onClick={loadMaterials} disabled={loading}>
          {loading ? (
            <>
              <span className="loader loader--compact" aria-hidden="true" />
              <span className="sr-only">{t('dashboard.allMaterials.loading')}</span>
            </>
          ) : t('dashboard.allMaterials.reload')}
        </button>
      </div>

      {!loading && materials.length > 0 && (
        <p style={{ fontSize: 13, opacity: 0.7, marginTop: -8, marginBottom: 16 }}>
          {t('dashboard.allMaterials.totalCount', {
            total: materials.length,
            video: videoCount,
            shown: filtered.length,
          })}
        </p>
      )}

      {loading ? (
        <DataLoader label={t('dashboard.allMaterials.loadingList')} />
      ) : materials.length === 0 ? (
        <p className="empty-state">{t('dashboard.allMaterials.emptyAll')}</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">{t('dashboard.allMaterials.emptyFiltered')}</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: 16,
          }}
        >
          {filtered.map((m) => (
            <div key={m.id} className="dashboard-card" style={{ margin: 0, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                <span className="badge badge-user">
                  {m.skillType ? t(`common.skills.${m.skillType}`) : t('dashboard.allMaterials.fileTypeVideo')}
                </span>
                <span style={{ fontSize: 12, opacity: 0.65 }}>{formatDate(m.createdAt, i18n.language)}</span>
              </div>

              <MaterialPreview material={m} accessToken={accessToken} />

              <div style={{ marginTop: 10, fontWeight: 600 }}>{m.title}</div>
              {m.description && (
                <div style={{ fontSize: 12.5, opacity: 0.75, marginTop: 2 }}>{m.description}</div>
              )}

              <div style={{ fontSize: 12, opacity: 0.65, marginTop: 8 }}>
                {m.courseTitle ? (
                  <Link to={`/courses/manage`} state={{ openCourseId: m.courseId }}>
                    {m.courseTitle}
                  </Link>
                ) : (
                  t('dashboard.allMaterials.courseDeleted')
                )}
                {m.lessonTitle ? ` · ${m.lessonTitle}` : ''}
              </div>

              <div style={{ fontSize: 12, opacity: 0.55, marginTop: 4 }}>
                {m.fileFormat ? `.${m.fileFormat}` : ''} {m.fileSizeBytes ? `· ${formatFileSize(m.fileSizeBytes)}` : ''}
                {m.createdByName ? t('dashboard.allMaterials.byAuthor', { name: m.createdByName }) : ''}
              </div>
            </div>
          ))}
        </div>
      )}
    </DashboardShell>
  );
}
