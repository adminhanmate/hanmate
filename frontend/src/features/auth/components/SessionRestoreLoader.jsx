import { useTranslation } from 'react-i18next';

export default function SessionRestoreLoader() {
  const { t } = useTranslation();

  return (
    <main className="session-restore" role="status" aria-busy="true">
      <span className="sr-only">{t('auth.checkingSession')}</span>
      <div className="loader" aria-hidden="true" />
    </main>
  );
}
