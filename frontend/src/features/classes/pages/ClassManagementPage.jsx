import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Plus } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import DashboardShell from '../../../layouts/DashboardShell';
import DataLoader from '../../../components/common/DataLoader';
import RefreshButton from '../../../components/common/RefreshButton';
import { buildTeacherMobileTabs } from '../../../components/dashboard/dashboard.config';
import {
  getClassesApi,
  getClassDetailApi,
  createClassApi,
  updateClassApi,
  deleteClassApi,
  rotateClassCodeApi,
  approveClassMemberApi,
  removeClassMemberApi,
  blockClassMemberApi,
  unblockClassMemberApi,
  setClassExamLockApi,
} from '../classes.api';

const EMPTY_FORM = { name: '', description: '', requireApproval: true };

function formatDate(value, locale) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Quản lý lớp riêng của giáo viên/admin: tạo lớp, chia sẻ mã lớp, bật/tắt
 * yêu cầu xác nhận, duyệt hoặc xoá thành viên. Bài học/tài liệu "Riêng cho
 * lớp" được gắn lớp ở trang Quản lý bài học.
 */
export default function ClassManagementPage({ embedded = false }) {
  const { t, i18n } = useTranslation();
  const { user, accessToken } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN';

  // Mở thẳng bài học lớn trong trang Quản lý bài học (admin: mục Bài học trong trang Admin).
  function openCourse(courseId) {
    navigate(embedded ? '/admin?section=courses' : '/courses/manage', { state: { openCourseId: courseId } });
  }

  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState(null); // null | { mode: 'create' | 'edit', id?, name, description, requireApproval }
  const [saving, setSaving] = useState(false);

  const [activeClass, setActiveClass] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyMember, setBusyMember] = useState(null);

  async function loadClasses() {
    if (!accessToken) return;
    setLoading(true);
    setError('');
    try {
      setClasses(await getClassesApi(accessToken));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadClasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  async function openClass(classId) {
    setError('');
    setNotice('');
    setLoadingDetail(true);
    try {
      setActiveClass(await getClassDetailApi(accessToken, classId));
    } catch (err) {
      setError(err.message);
      setActiveClass(null);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function refreshDetail() {
    if (!activeClass) return;
    try {
      setActiveClass(await getClassDetailApi(accessToken, activeClass.id));
    } catch (err) {
      setError(err.message);
    }
  }

  // Nút "Làm mới": tải lại danh sách lớp hoặc lớp đang mở, giữ nguyên nội dung đang hiển thị.
  async function refreshPage() {
    if (!accessToken) return;
    setError('');
    if (activeClass) {
      await refreshDetail();
      return;
    }
    try {
      setClasses(await getClassesApi(accessToken));
    } catch (err) {
      setError(err.message);
    }
  }

  function backToList() {
    setActiveClass(null);
    setForm(null);
    setNotice('');
    loadClasses();
  }

  function openCreateForm() {
    setForm({ mode: 'create', ...EMPTY_FORM });
  }

  function openEditForm(cls) {
    setForm({
      mode: 'edit',
      id: cls.id,
      name: cls.name,
      description: cls.description || '',
      requireApproval: Boolean(cls.requireApproval),
    });
  }

  async function submitForm(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        requireApproval: form.requireApproval,
      };
      if (form.mode === 'create') {
        const created = await createClassApi(accessToken, payload);
        setForm(null);
        await loadClasses();
        if (created?.id) await openClass(created.id);
      } else {
        await updateClassApi(accessToken, form.id, payload);
        setForm(null);
        if (activeClass?.id === form.id) await refreshDetail();
        else await loadClasses();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cls) {
    if (!window.confirm(t('classes.confirmDelete', { name: cls.name }))) return;
    setError('');
    try {
      await deleteClassApi(accessToken, cls.id);
      backToList();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRotateCode() {
    if (!window.confirm(t('classes.confirmRotateCode'))) return;
    setError('');
    try {
      await rotateClassCodeApi(accessToken, activeClass.id);
      await refreshDetail();
      setNotice(t('classes.codeRotated'));
    } catch (err) {
      setError(err.message);
    }
  }

  async function copyCode(code) {
    try {
      await navigator.clipboard.writeText(code);
      setNotice(t('classes.codeCopied'));
    } catch {
      setNotice(code);
    }
  }

  async function handleApprove(member) {
    setError('');
    setBusyMember(member.userId);
    try {
      await approveClassMemberApi(accessToken, activeClass.id, member.userId);
      await refreshDetail();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyMember(null);
    }
  }

  async function handleRemove(member) {
    const key = member.status === 'PENDING' ? 'classes.confirmReject' : 'classes.confirmRemoveMember';
    if (!window.confirm(t(key, { name: member.fullName }))) return;
    setError('');
    setBusyMember(member.userId);
    try {
      await removeClassMemberApi(accessToken, activeClass.id, member.userId);
      await refreshDetail();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyMember(null);
    }
  }

  /** Chạy một thao tác trên học viên rồi tải lại chi tiết lớp. */
  async function runMemberAction(member, action, confirmKey) {
    if (confirmKey && !window.confirm(t(confirmKey, { name: member.fullName }))) return;
    setError('');
    setNotice('');
    setBusyMember(member.userId);
    try {
      await action();
      await refreshDetail();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyMember(null);
    }
  }

  function handleToggleExamLock(member) {
    const locking = !member.examLocked;
    return runMemberAction(
      member,
      () => setClassExamLockApi(accessToken, activeClass.id, member.userId, locking),
      locking ? 'classes.confirmExamLock' : null,
    );
  }

  function handleBlock(member) {
    return runMemberAction(
      member,
      () => blockClassMemberApi(accessToken, activeClass.id, member.userId),
      'classes.confirmBlock',
    );
  }

  function handleUnblock(member) {
    return runMemberAction(
      member,
      () => unblockClassMemberApi(accessToken, activeClass.id, member.userId),
      'classes.confirmUnblock',
    );
  }

  const classForm = form && (
    <div className="dashboard-card" style={{ padding: 20, marginBottom: 16 }}>
      <h3 style={{ marginTop: 0 }}>
        {form.mode === 'create' ? t('classes.createTitle') : t('classes.editTitle')}
      </h3>
      <form className="simple-form" onSubmit={submitForm}>
        <label>
          {t('classes.nameLabel')}
          <input
            type="text"
            value={form.name}
            maxLength={100}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
        </label>
        <label>
          {t('classes.descriptionLabel')}
          <textarea
            value={form.description}
            maxLength={1000}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            style={{ minHeight: 70 }}
          />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={form.requireApproval}
            onChange={(e) => setForm({ ...form, requireApproval: e.target.checked })}
            style={{ width: 'auto' }}
          />
          {t('classes.requireApprovalLabel')}
        </label>
        <div className="visibility-picker-hint">
          {form.requireApproval ? t('classes.requireApprovalOnHint') : t('classes.requireApprovalOffHint')}
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? t('dashboard.courseManagement.saving') : t('common.save')}
          </button>
          <button type="button" className="btn" onClick={() => setForm(null)} disabled={saving}>
            {t('common.cancel')}
          </button>
        </div>
      </form>
    </div>
  );

  const members = activeClass?.members || [];
  const pending = members.filter((m) => m.status === 'PENDING');
  const approved = members.filter((m) => m.status === 'APPROVED');

  const memberTable = (list, isPending) => (
    <table className="data-table class-member-table">
      <thead>
        <tr>
          <th>{t('classes.memberName')}</th>
          <th>{t('classes.memberEmail')}</th>
          <th>{isPending ? t('classes.requestedAt') : t('classes.approvedAt')}</th>
          <th>{t('dashboard.courseManagement.colActions')}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((m) => (
          <tr key={m.userId}>
            <td>
              {m.fullName}
              {!isPending && m.examLocked && (
                <span className="status-pill disabled class-exam-locked-pill">{t('classes.examLockedBadge')}</span>
              )}
            </td>
            <td>{m.email}</td>
            <td>{formatDate(isPending ? m.requestedAt : m.approvedAt, i18n.language)}</td>
            <td>
              <div className="row-actions">
                {!isPending && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busyMember === m.userId}
                    onClick={() => handleToggleExamLock(m)}
                  >
                    {m.examLocked ? t('classes.unlockExam') : t('classes.lockExam')}
                  </button>
                )}
                {!isPending && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busyMember === m.userId}
                    onClick={() => handleBlock(m)}
                  >
                    {t('classes.blockMember')}
                  </button>
                )}
                {isPending && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyMember === m.userId}
                    onClick={() => handleApprove(m)}
                  >
                    {t('classes.approve')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busyMember === m.userId}
                  onClick={() => handleRemove(m)}
                >
                  {isPending ? t('classes.reject') : t('classes.removeMember')}
                </button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  const content = (
    <div className={embedded ? 'embedded-course-content' : ''}>
      {/* Một hàng: quay lại / tên lớp ở trái, Làm mới + thao tác ở phải. */}
      <div className="page-toolbar">
        <h2 className="sr-only">{t('classes.manageTitle')}</h2>
        {activeClass && !loadingDetail && (
          <>
            <button type="button" className="btn page-back-button" onClick={backToList}>
              <ArrowLeft size={16} aria-hidden="true" />
              <span>{t('classes.backToList').replace(/^←\s*/, '')}</span>
            </button>
            <div className="page-toolbar-title page-toolbar-title-own-row">
              <strong>{activeClass.name}</strong>
            </div>
          </>
        )}
        <div className="page-toolbar-actions">
          <RefreshButton onRefresh={refreshPage} disabled={loadingDetail} />
          {!activeClass && !loadingDetail && (
            <button type="button" className="btn btn-primary" onClick={openCreateForm}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('classes.create').replace(/^\+\s*/, '')}</span>
            </button>
          )}
          {activeClass && !loadingDetail && (
            <>
              <button type="button" className="btn" onClick={() => openEditForm(activeClass)}>
                {t('common.edit')}
              </button>
              <button type="button" className="btn btn-danger" onClick={() => handleDelete(activeClass)}>
                {t('common.delete')}
              </button>
            </>
          )}
        </div>
      </div>

      {error && <p className="auth-error">{error}</p>}
      {notice && <p className="class-notice" role="status">{notice}</p>}

      {!activeClass && !loadingDetail && (
        <>
          {classForm}

          <div className="dashboard-card" style={{ padding: 16 }}>
            {loading ? (
              <DataLoader label={t('classes.loading')} />
            ) : classes.length === 0 ? (
              <p className="empty-state">{t('classes.empty')}</p>
            ) : (
              <div className="class-grid">
                {classes.map((c) => (
                  <button key={c.id} type="button" className="class-card" onClick={() => openClass(c.id)}>
                    <strong style={{ fontSize: 16 }}>{c.name}</strong>
                    {c.description && <span style={{ fontSize: 13, opacity: 0.75 }}>{c.description}</span>}
                    <span className="class-code" style={{ fontSize: 15 }}>{c.joinCode}</span>
                    <span style={{ fontSize: 13, opacity: 0.8 }}>
                      {t('classes.memberCount', { count: Number(c.memberCount) || 0 })}
                      {' · '}
                      {t('classes.courseCount', { count: Number(c.courseCount) || 0 })}
                    </span>
                    {Number(c.pendingCount) > 0 && (
                      <span className="class-status class-status-pending">
                        {t('classes.pendingCount', { count: Number(c.pendingCount) })}
                      </span>
                    )}
                    <span style={{ fontSize: 12, opacity: 0.65 }}>
                      {c.requireApproval ? t('classes.approvalOn') : t('classes.approvalOff')}
                      {isAdmin && c.ownerName ? ` · ${t('classes.owner', { name: c.ownerName })}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {loadingDetail && <DataLoader label={t('classes.loadingDetail')} />}

      {activeClass && !loadingDetail && (
        <>
          {classForm}

          <div className="dashboard-card" style={{ padding: 16, marginBottom: 16 }}>
            {(activeClass.description || (isAdmin && activeClass.ownerName)) && (
              <p className="class-detail-meta">
                {activeClass.description}
                {activeClass.description && isAdmin && activeClass.ownerName ? ' · ' : ''}
                {isAdmin && activeClass.ownerName ? t('classes.owner', { name: activeClass.ownerName }) : ''}
              </p>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>{t('classes.joinCode')}:</span>
              <span className="class-code">{activeClass.joinCode}</span>
              <button type="button" className="btn" onClick={() => copyCode(activeClass.joinCode)}>
                {t('classes.copyCode')}
              </button>
              <button type="button" className="btn" onClick={handleRotateCode}>
                {t('classes.rotateCode')}
              </button>
            </div>
            <div className="visibility-picker-hint" style={{ marginTop: 8 }}>
              {activeClass.requireApproval ? t('classes.requireApprovalOnHint') : t('classes.requireApprovalOffHint')}
            </div>
          </div>

          <div className="dashboard-card" style={{ padding: 20, marginBottom: 16 }}>
            <h4 style={{ marginTop: 0 }}>{t('classes.pendingTitle', { count: pending.length })}</h4>
            {pending.length === 0 ? (
              <p className="empty-state">{t('classes.noPending')}</p>
            ) : (
              memberTable(pending, true)
            )}
          </div>

          <div className="dashboard-card" style={{ padding: 20, marginBottom: 16 }}>
            <h4 style={{ marginTop: 0 }}>{t('classes.membersTitle', { count: approved.length })}</h4>
            {approved.length === 0 ? (
              <p className="empty-state">{t('classes.noMembers')}</p>
            ) : (
              memberTable(approved, false)
            )}
          </div>

          {(activeClass.blocked || []).length > 0 && (
            <div className="dashboard-card" style={{ padding: 20, marginBottom: 16 }}>
              <h4 style={{ marginTop: 0 }}>{t('classes.blockedTitle', { count: activeClass.blocked.length })}</h4>
              <p className="visibility-picker-hint">{t('classes.blockedHint')}</p>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t('classes.memberName')}</th>
                    <th>{t('classes.memberEmail')}</th>
                    <th>{t('classes.blockedAt')}</th>
                    <th>{t('dashboard.courseManagement.colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {activeClass.blocked.map((b) => (
                    <tr key={b.userId}>
                      <td>{b.fullName}</td>
                      <td>{b.email}</td>
                      <td>{formatDate(b.blockedAt, i18n.language)}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn"
                            disabled={busyMember === b.userId}
                            onClick={() => handleUnblock(b)}
                          >
                            {t('classes.unblockMember')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="dashboard-card" style={{ padding: 20 }}>
            <h4 style={{ marginTop: 0 }}>{t('classes.sharedContentTitle')}</h4>
            <p className="visibility-picker-hint">{t('classes.sharedContentHint')}</p>
            {(activeClass.courses || []).length === 0 && (activeClass.materials || []).length === 0 ? (
              <p className="empty-state">{t('classes.noSharedContent')}</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {(activeClass.courses || []).map((c) => (
                  <li key={`course-${c.id}`}>
                    <button type="button" className="link-button" onClick={() => openCourse(c.id)}>
                      <strong>{c.title}</strong>
                    </button>
                    <span className="material-badge">
                      {c.visibility === 'CLASS' ? t('classes.privateBadge') : t('classes.publicBadge')}
                    </span>
                  </li>
                ))}
                {(activeClass.materials || []).map((m) => (
                  <li key={`material-${m.id}`}>
                    <button type="button" className="link-button" onClick={() => openCourse(m.courseId)}>
                      {m.title}
                    </button>
                    <span style={{ opacity: 0.65, fontSize: 13 }}>{` · ${m.courseTitle} / ${m.lessonTitle}`}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );

  if (embedded) return content;

  const navItems = [
    isAdmin
      ? { key: 'users', label: t('common.nav.users'), icon: 'users', to: '/admin' }
      : { key: 'students', label: t('common.nav.students'), icon: 'graduation', to: '/teacher' },
    { key: 'courses', label: t('common.nav.courses'), icon: 'book', to: '/courses/manage' },
    { key: 'materials', label: t('common.nav.materials'), icon: 'folder', to: '/courses/materials' },
    { key: 'classes', label: t('common.nav.classes'), icon: 'school', to: '/classes/manage' },
  ].map((item) => ({ ...item, active: location.pathname === item.to }));

  return (
    <DashboardShell
      brandSubtitle={isAdmin ? t('dashboard.admin.brandSubtitle') : t('dashboard.teacher.brandSubtitle')}
      navItems={navItems}
      mobileTabs={user.role === 'TEACHER' ? buildTeacherMobileTabs({ t, pathname: location.pathname }) : []}
      mobileTabsLabel={t('header.menu')}
    >
      {content}
    </DashboardShell>
  );
}
