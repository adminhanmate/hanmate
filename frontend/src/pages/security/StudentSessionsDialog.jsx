import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import LoginActivity from './LoginActivity';

export default function StudentSessionsDialog({
  student,
  accessToken,
  viewerRole,
  onClose,
  onCurrentSessionRevoked,
}) {
  const { t } = useTranslation();

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!student) return null;

  return (
    <div
      className="student-sessions-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="student-sessions-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('security.studentSessionsTitle', { name: student.fullName })}
      >
        <button type="button" className="student-sessions-close" onClick={onClose}>
          {t('security.closeDialog')}
        </button>
        <LoginActivity
          accessToken={accessToken}
          targetUser={student}
          viewerRole={viewerRole}
          onCurrentSessionRevoked={onCurrentSessionRevoked}
        />
      </section>
    </div>
  );
}
