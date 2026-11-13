import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export default function Unauthorized() {
  const { t } = useTranslation();
  return (
    <div className="auth-form">
      <h2>{t('auth.unauthorized.title')}</h2>
      <p>{t('auth.unauthorized.body')}</p>
      <Link to="/" className="link-button">{t('auth.unauthorized.backHome')}</Link>
    </div>
  );
}
