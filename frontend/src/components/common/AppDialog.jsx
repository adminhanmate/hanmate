import { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Hộp thoại dùng chung: nền mờ, đóng bằng Esc / bấm ra ngoài / nút X.
 * size: 'md' (mặc định) | 'lg' (soạn bài kiểm tra).
 */
export default function AppDialog({ title, onClose, size = 'md', closeLabel, children, footer }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      className="app-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className={`app-dialog app-dialog-${size}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="app-dialog-header">
          <h3>{title}</h3>
          <button type="button" className="btn app-dialog-close" onClick={onClose} aria-label={closeLabel}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="app-dialog-body">{children}</div>
        {footer && <footer className="app-dialog-footer">{footer}</footer>}
      </section>
    </div>
  );
}
