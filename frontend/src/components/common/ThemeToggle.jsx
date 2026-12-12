import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../features/theme/ThemeContext';

// Nút chuyển đổi giao diện sáng/tối, dùng chung cho các trang
// User / Teacher / Admin (và có thể tái sử dụng ở nơi khác).
export default function ThemeToggle({ className = '' }) {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      title={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {isDark ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
      </span>
      <span className="theme-toggle-label">{isDark ? t('theme.dark') : t('theme.light')}</span>
    </button>
  );
}
