import { useTranslation } from 'react-i18next';

export default function SessionRestoreLoader() {
  const { t } = useTranslation();

  return (
    <main className="session-restore" role="status" aria-busy="true">
      <span className="sr-only">{t('auth.checkingSession')}</span>
      <div className="session-restore__topbar" aria-hidden="true">
        <span className="session-restore__bar session-restore__bar--brand" />
        <span className="session-restore__bar session-restore__bar--action" />
      </div>
      <div className="session-restore__layout" aria-hidden="true">
        <aside className="session-restore__sidebar">
          <span className="session-restore__bar session-restore__bar--nav" />
          <span className="session-restore__bar session-restore__bar--nav" />
          <span className="session-restore__bar session-restore__bar--nav" />
        </aside>
        <section className="session-restore__content">
          <div className="session-restore__bar session-restore__bar--heading" />
          <div className="session-restore__bar session-restore__bar--description" />
          <div className="session-restore__cards">
            <span className="session-restore__bar session-restore__bar--card" />
            <span className="session-restore__bar session-restore__bar--card" />
            <span className="session-restore__bar session-restore__bar--card" />
          </div>
        </section>
      </div>
    </main>
  );
}
