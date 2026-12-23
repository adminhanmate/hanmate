import { useCallback, useEffect, useImperativeHandle, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, BookOpen, School } from 'lucide-react';
import DataLoader from '../../components/common/DataLoader';
import CourseBrowser from '../courses/components/CourseBrowser';
import { getMyClassesApi, joinClassApi, leaveClassApi } from './classes.api';

/**
 * "Lớp học của tôi" cho học viên: nhập mã lớp để tham gia, xem trạng thái
 * (chờ duyệt / đã vào lớp) và rời lớp. onMembershipChange() được gọi sau khi
 * tham gia/rời lớp để trang tải lại danh sách bài học (bài học riêng của lớp).
 * ref.current.refresh(): làm mới danh sách lớp (dùng cho nút "Làm mới" ở đầu trang).
 * Bấm vào một lớp đã được duyệt -> trang của lớp (?class=ID) liệt kê mọi bài học
 * của lớp đó, cả bài riêng lẫn bài công khai được gắn lớp.
 */
export default function MyClassesPanel({ accessToken, onMembershipChange, ref }) {
  const { t } = useTranslation();
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedClassId = searchParams.get('class');

  function selectClass(classId) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (classId) next.set('class', classId);
      else next.delete('class');
      return next;
    });
  }

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    try {
      const data = await getMyClassesApi(accessToken);
      setClasses(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    load();
  }, [load]);

  useImperativeHandle(ref, () => ({
    refresh: () => {
      setError('');
      return load({ silent: true });
    },
  }), [load]);

  async function handleJoin(e) {
    e.preventDefault();
    const normalized = code.replace(/[\s-]/g, '').toUpperCase();
    setError('');
    setNotice('');
    if (!/^[A-Z0-9]{6,12}$/.test(normalized)) {
      setError(t('classes.invalidCode'));
      return;
    }
    setJoining(true);
    try {
      const result = await joinClassApi(accessToken, normalized);
      const className = result?.class?.name || normalized;
      setNotice(
        result?.status === 'APPROVED'
          ? t('classes.joinedNotice', { name: className })
          : t('classes.pendingNotice', { name: className }),
      );
      setCode('');
      await load({ silent: true });
      if (result?.status === 'APPROVED') onMembershipChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setJoining(false);
    }
  }

  async function handleLeave(cls) {
    const key = cls.status === 'PENDING' ? 'classes.confirmCancelRequest' : 'classes.confirmLeave';
    if (!window.confirm(t(key, { name: cls.name }))) return;
    setError('');
    setNotice('');
    setBusyId(cls.id);
    try {
      await leaveClassApi(accessToken, cls.id);
      await load({ silent: true });
      if (cls.status === 'APPROVED') onMembershipChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const selectedClass = classes.find((cls) => cls.id === selectedClassId && cls.status === 'APPROVED');

  if (selectedClassId && !loading && selectedClass) {
    const classCourses = selectedClass.courses || [];
    return (
      <section className="user-dashboard-section" aria-labelledby="user-class-title">
        <button type="button" className="link-button class-back-button" onClick={() => selectClass(null)}>
          <ArrowLeft size={16} aria-hidden="true" />
          {t('classes.backToMyClasses')}
        </button>
        <div className="user-dashboard-section-heading">
          <div>
            <h3 id="user-class-title">{selectedClass.name}</h3>
            <p>
              {selectedClass.ownerName ? t('classes.teacher', { name: selectedClass.ownerName }) : ''}
              {selectedClass.description ? ` · ${selectedClass.description}` : ''}
            </p>
          </div>
        </div>
        {error && <p className="auth-error" style={{ marginTop: 10 }}>{error}</p>}
        {classCourses.length === 0 ? (
          <div className="user-dashboard-empty">
            <BookOpen aria-hidden="true" size={24} />
            <p>{t('classes.noClassCourses')}</p>
          </div>
        ) : (
          <CourseBrowser
            courses={classCourses}
            showVisibility
            idPrefix={`class-${selectedClass.id}`}
            linkState={{ fromClass: { id: selectedClass.id, name: selectedClass.name } }}
          />
        )}
      </section>
    );
  }

  return (
    <section className="user-dashboard-section" aria-labelledby="user-classes-title">
      <div className="user-dashboard-section-heading">
        <div>
          <h3 id="user-classes-title">{t('classes.myClassesTitle')}</h3>
          <p>{t('classes.myClassesHint')}</p>
        </div>
      </div>

      <form className="class-join-form" onSubmit={handleJoin}>
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={t('classes.codePlaceholder')}
          aria-label={t('classes.joinCode')}
          maxLength={16}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="btn btn-primary" disabled={joining || !code.trim()}>
          {joining ? t('classes.joining') : t('classes.join')}
        </button>
      </form>

      {error && <p className="auth-error" style={{ marginTop: 10 }}>{error}</p>}
      {notice && <p className="class-notice" role="status" style={{ marginTop: 10 }}>{notice}</p>}

      <div style={{ marginTop: 14 }}>
        {loading ? (
          <DataLoader label={t('classes.loading')} />
        ) : classes.length === 0 ? (
          <div className="user-dashboard-empty">
            <School aria-hidden="true" size={24} />
            <p>{t('classes.noMyClasses')}</p>
          </div>
        ) : (
          <div className="class-grid">
            {classes.map((cls) => (
              <div key={cls.id} className="dashboard-card class-member-card">
                <button
                  type="button"
                  className="class-member-open"
                  onClick={() => selectClass(cls.id)}
                  disabled={cls.status !== 'APPROVED'}
                  aria-label={t('classes.openClass', { name: cls.name })}
                >
                  <span className="class-member-top">
                    <strong>{cls.name}</strong>
                    <span className={`class-status ${cls.status === 'APPROVED' ? 'class-status-approved' : 'class-status-pending'}`}>
                      {cls.status === 'APPROVED' ? t('classes.statusApproved') : t('classes.statusPending')}
                    </span>
                  </span>
                  {cls.description && <span className="class-member-meta">{cls.description}</span>}
                  <span className="class-member-meta">
                    {cls.ownerName ? t('classes.teacher', { name: cls.ownerName }) : ''}
                  </span>
                  {cls.status === 'APPROVED' ? (
                    <span className="class-member-courses">
                      <BookOpen size={16} aria-hidden="true" />
                      {t('classes.viewClassCourses', { count: (cls.courses || []).length })}
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </span>
                  ) : (
                    <span className="visibility-picker-hint">{t('classes.pendingCoursesHint')}</span>
                  )}
                </button>
                <div>
                  <button
                    type="button"
                    className="btn"
                    disabled={busyId === cls.id}
                    onClick={() => handleLeave(cls)}
                    style={{ fontSize: 13, padding: '4px 10px' }}
                  >
                    {cls.status === 'PENDING' ? t('classes.cancelRequest') : t('classes.leave')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
