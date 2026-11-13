import { useTranslation } from 'react-i18next';
import './Footer.css';

export default function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="app-footer">
      <div className="app-footer__inner">
        <span>漢 {t('header.appName')}</span>
        <span>{new Date().getFullYear()} · {t('footer.copyright')}</span>
      </div>
    </footer>
  );
}
