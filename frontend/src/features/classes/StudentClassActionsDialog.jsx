import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import AppDialog from '../../components/common/AppDialog';
import { blockClassMemberApi, removeClassMemberApi, setClassExamLockApi } from './classes.api';

/**
 * Giáo viên quản lý một học viên trong từng lớp của mình: khóa/mở khóa làm bài kiểm tra
 * của lớp, chặn khỏi lớp, xóa khỏi lớp. Giáo viên KHÔNG xem được thiết bị đăng nhập của học viên.
 */
export default function StudentClassActionsDialog({ student, accessToken, onClose, onChanged }) {
  const { t } = useTranslation();
  const [busyClassId, setBusyClassId] = useState(null);
  const [error, setError] = useState('');

  async function run(cls, action, confirmKey) {
    if (confirmKey && !window.confirm(t(confirmKey, { name: student.fullName }))) return;
    setError('');
    setBusyClassId(cls.id);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyClassId(null);
    }
  }

  return (
    <AppDialog
      title={t('classes.manageStudentTitle', { name: student.fullName })}
      closeLabel={t('common.close')}
      onClose={onClose}
    >
      <p className="visibility-picker-hint" style={{ marginTop: 0 }}>{t('classes.manageStudentHint')}</p>
      {error && <p className="auth-error">{error}</p>}
      <ul className="student-class-actions">
        {(student.classes || []).map((cls) => (
          <li key={cls.id}>
            <div className="student-class-actions-name">
              <strong>{cls.name}</strong>
              {cls.examLocked && (
                <span className="status-pill disabled class-exam-locked-pill">{t('classes.examLockedBadge')}</span>
              )}
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="btn"
                disabled={busyClassId === cls.id}
                onClick={() => run(
                  cls,
                  () => setClassExamLockApi(accessToken, cls.id, student.id, !cls.examLocked),
                  cls.examLocked ? null : 'classes.confirmExamLock',
                )}
              >
                {cls.examLocked ? t('classes.unlockExam') : t('classes.lockExam')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busyClassId === cls.id}
                onClick={() => run(cls, () => blockClassMemberApi(accessToken, cls.id, student.id), 'classes.confirmBlock')}
              >
                {t('classes.blockMember')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busyClassId === cls.id}
                onClick={() => run(
                  cls,
                  () => removeClassMemberApi(accessToken, cls.id, student.id),
                  'classes.confirmRemoveMember',
                )}
              >
                {t('classes.removeMember')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </AppDialog>
  );
}
