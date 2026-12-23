import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';

// Mũi tên xoay ít nhất 1 vòng mỗi lần bấm, kể cả khi dữ liệu về rất nhanh,
// để người dùng thấy rõ trang vừa được làm mới.
const MIN_SPIN_MS = 800;

/**
 * Nút "Làm mới" dùng chung cho mọi trang (học viên, giáo viên, admin):
 * chỉ gọi lại API lấy dữ liệu (onRefresh có thể trả về Promise), giữ nguyên
 * nội dung đang hiển thị — không tải lại toàn bộ trang như F5.
 * loading: trạng thái tải do trang tự quản lý (mũi tên cũng xoay khi true).
 */
export default function RefreshButton({ onRefresh, loading = false, disabled = false }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function handleClick() {
    if (busy || loading || !onRefresh) return;
    setBusy(true);
    const startedAt = Date.now();
    try {
      await onRefresh();
    } finally {
      const remaining = MIN_SPIN_MS - (Date.now() - startedAt);
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
      if (mounted.current) setBusy(false);
    }
  }

  const spinning = busy || loading;

  return (
    <button
      type="button"
      className="btn refresh-button"
      onClick={handleClick}
      disabled={spinning || disabled}
      aria-busy={spinning}
      title={t('common.refreshHint')}
      aria-label={spinning ? t('common.refreshing') : t('common.refresh')}
    >
      <RefreshCw size={16} aria-hidden="true" className={`refresh-button-icon${spinning ? ' is-spinning' : ''}`} />
      <span className="refresh-button-label">{spinning ? t('common.refreshing') : t('common.refresh')}</span>
    </button>
  );
}
