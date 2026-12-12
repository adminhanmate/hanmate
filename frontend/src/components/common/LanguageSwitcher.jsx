import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

const LANGUAGES = [
  { code: 'vi', native: 'Tiếng Việt' },
  { code: 'en', native: 'English' },
  { code: 'zh', native: '中文' },
];

export default function LanguageSwitcher({ className = '' }) {
  const { i18n, t } = useTranslation();
  const normalizedLanguage = (i18n.resolvedLanguage || i18n.language || 'vi').split('-')[0];
  const current = LANGUAGES.some((lang) => lang.code === normalizedLanguage)
    ? normalizedLanguage
    : 'vi';

  const handleChange = async (event) => {
    const nextLanguage = event.target.value;
    if (nextLanguage === current) return;
    await i18n.changeLanguage(nextLanguage);
  };

  return (
    <label className={`language-switcher-wrap ${className}`.trim()}>
      <span className="language-switcher-icon" aria-hidden="true"><Globe size={16} strokeWidth={1.5} /></span>
      <span className="sr-only">{t('header.language')}</span>
      <select
        className="language-switcher"
        value={current}
        onChange={handleChange}
        aria-label={t('header.language')}
        title={t('header.language')}
      >
        {LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.native}
          </option>
        ))}
      </select>
    </label>
  );
}
