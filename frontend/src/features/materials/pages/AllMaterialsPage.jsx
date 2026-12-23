import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getAllMaterialsApi } from '../../teaching/materials/materials.api';
import DataLoader from '../../../components/common/DataLoader';
import DashboardShell from '../../../layouts/DashboardShell';
import { buildTeacherMobileTabs } from '../../../components/dashboard/dashboard.config';
import MaterialViewer, { MaterialBadges } from '../../../components/common/MaterialViewer';
import MaterialIcon from '../../../components/common/MaterialIcon';
import RefreshButton from '../../../components/common/RefreshButton';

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
  const [openIds, setOpenIds] = useState(() => new Set());

  function toggleOpen(id) {
    setOpenIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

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

  // silent = làm mới: giữ danh sách đang hiển thị, không hiện màn hình tải.
  async function loadMaterials({ silent = false } = {}) {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await getAllMaterialsApi(accessToken);
      setMaterials(data);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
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
      {/* Một hàng: tìm kiếm + bộ lọc ở trái, Làm mới ở phải. */}
      <div className="page-toolbar">
        <h2 className="sr-only">{t('dashboard.allMaterials.title')}</h2>
        <input
          type="search"
          className="page-toolbar-search"
          placeholder={t('dashboard.allMaterials.searchPlaceholder')}
          aria-label={t('dashboard.allMaterials.searchPlaceholder')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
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
        {!loading && materials.length > 0 && (
          <span className="page-toolbar-meta">
            {t('dashboard.allMaterials.totalCount', {
              total: materials.length,
              video: videoCount,
              shown: filtered.length,
            })}
          </span>
        )}
        <div className="page-toolbar-actions">
          <RefreshButton onRefresh={() => loadMaterials({ silent: true })} loading={loading} />
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {loading ? (
        <DataLoader label={t('dashboard.allMaterials.loadingList')} />
      ) : materials.length === 0 ? (
        <p className="empty-state">{t('dashboard.allMaterials.emptyAll')}</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">{t('dashboard.allMaterials.emptyFiltered')}</p>
      ) : (
        /* Mỗi tài liệu một hàng gọn; bấm vào hàng để mở xem trước ngay bên dưới. */
        <ul className="material-file-list material-file-list-flat">
          {filtered.map((m) => {
            const open = openIds.has(m.id);
            return (
              <li key={m.id} className={open ? 'is-open' : ''}>
                <button
                  type="button"
                  className="material-file-row"
                  aria-expanded={open}
                  onClick={() => toggleOpen(m.id)}
                >
                  <MaterialIcon material={m} />
                  <span className="material-file-name">
                    <span className="material-file-title">
                      {m.title}
                      {m.fileFormat && <small>.{m.fileFormat}</small>}
                    </span>
                    <span className="material-file-meta">
                      {m.courseTitle || t('dashboard.allMaterials.courseDeleted')}
                      {m.lessonTitle ? ` · ${m.lessonTitle}` : ''}
                      {m.fileSizeBytes ? ` · ${formatFileSize(m.fileSizeBytes)}` : ''}
                      {m.createdByName ? t('dashboard.allMaterials.byAuthor', { name: m.createdByName }) : ''}
                      {m.createdAt ? ` · ${formatDate(m.createdAt, i18n.language)}` : ''}
                    </span>
                  </span>
                  {(m.skillType || m.fileType === 'VIDEO') && (
                    <span className="badge badge-user material-file-skill">
                      {m.skillType ? t(`common.skills.${m.skillType}`) : t('dashboard.allMaterials.fileTypeVideo')}
                    </span>
                  )}
                  <MaterialBadges material={m} />
                  <ChevronDown size={16} aria-hidden="true" className="material-file-chevron" />
                </button>
                {open && (
                  <div className="material-file-preview">
                    {m.description && <p className="material-file-description">{m.description}</p>}
                    <MaterialViewer material={m} accessToken={accessToken} />
                    {m.courseTitle && (
                      <Link to="/courses/manage" state={{ openCourseId: m.courseId }} className="material-file-course-link">
                        {t('dashboard.allMaterials.openCourse', { name: m.courseTitle })}
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </DashboardShell>
  );
}
