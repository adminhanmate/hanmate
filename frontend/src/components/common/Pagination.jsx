import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Các số trang hiển thị: luôn có trang đầu/cuối, quanh trang hiện tại ±1, còn lại là "…".
function pageItems(page, pageCount) {
  const pages = new Set([1, pageCount, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const items = [];
  sorted.forEach((p, index) => {
    if (index > 0 && p - sorted[index - 1] > 1) items.push(`gap-${p}`);
    items.push(p);
  });
  return items;
}

/** Thanh chọn trang: « Trước · 1 … 4 5 6 … 12 · Sau ». Ẩn khi chỉ có 1 trang. */
export default function Pagination({ page, pageCount, onChange }) {
  const { t } = useTranslation();
  if (pageCount <= 1) return null;

  return (
    <nav className="pagination" aria-label={t('common.pagination.label')}>
      <button
        type="button"
        className="pagination-button"
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        aria-label={t('common.pagination.previous')}
      >
        <ChevronLeft size={16} aria-hidden="true" />
        <span>{t('common.pagination.previous')}</span>
      </button>
      {pageItems(page, pageCount).map((item) => (typeof item === 'string' ? (
        <span key={item} className="pagination-gap" aria-hidden="true">…</span>
      ) : (
        <button
          key={item}
          type="button"
          className={`pagination-button pagination-page${item === page ? ' is-active' : ''}`}
          onClick={() => onChange(item)}
          aria-current={item === page ? 'page' : undefined}
          aria-label={t('common.pagination.page', { page: item })}
        >
          {item}
        </button>
      )))}
      <button
        type="button"
        className="pagination-button"
        onClick={() => onChange(page + 1)}
        disabled={page >= pageCount}
        aria-label={t('common.pagination.next')}
      >
        <span>{t('common.pagination.next')}</span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
