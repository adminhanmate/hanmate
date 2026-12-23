import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';

/**
 * Nút "Làm mới": chỉ gọi lại API lấy dữ liệu của trang (onRefresh trả về
 * Promise), giữ nguyên nội dung đang hiển thị trong lúc tải — không tải lại
 * toàn bộ trang như F5.
 */
export default function RefreshButton({ onRefresh, disabled = false, className = '' }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy || !onRefresh) return;
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`btn refresh-button${className ? ` ${className}` : ''}`}
      onClick={handleClick}
      disabled={busy || disabled}
      aria-busy={busy}
      title={t('common.refreshHint')}
    >
      <RefreshCw size={16} aria-hidden="true" className={busy ? 'refresh-button-spin' : undefined} />
      <span>{busy ? t('common.refreshing') : t('common.refresh')}</span>
    </button>
  );
}
