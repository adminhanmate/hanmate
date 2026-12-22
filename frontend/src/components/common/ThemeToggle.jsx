import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../features/theme/ThemeContext';

// Nút chuyển đổi giao diện sáng/tối, dùng chung cho các trang
// User / Teacher / Admin (và có thể tái sử dụng ở nơi khác).
export default function ThemeToggle({ className = '' }) {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  // Hiệu ứng lan tròn bắt đầu từ tâm nút (kể cả khi bấm bằng bàn phím).
  function handleClick(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    toggleTheme({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  }

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      onClick={handleClick}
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
