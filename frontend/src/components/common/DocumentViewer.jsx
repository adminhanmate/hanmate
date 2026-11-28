import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DataLoader from './DataLoader';

const API_BASE = import.meta.env.VITE_API_BASE_URL;

/**
 * Hiển thị tài liệu PDF ngay trong website bằng Blob URL.
 * Request tới backend có Authorization nên URL Cloudinary không xuất hiện
 * trong iframe/trình duyệt của người dùng.
 */
export default function DocumentViewer({ material, accessToken, height = 680 }) {
  const { t } = useTranslation();
  const [objectUrl, setObjectUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let url = '';

    async function load() {
      setLoading(true);
      setError('');
      setObjectUrl('');

      if (!material?.id) {
        setLoading(false);
        setError(t('common.documentNotFound'));
        return;
      }

      try {
        const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
        const res = await fetch(`${API_BASE}/materials/${material.id}/view`, {
          headers,
          credentials: 'include',
        });

        if (!res.ok) {
          let message = `${t('common.documentLoadFailed')} (${res.status}).`;
          try {
            const data = await res.json();
            if (data?.message) message = data.message;
          } catch {
            // Backend có thể trả body không phải JSON.
          }
          throw new Error(message);
        }

        const blob = await res.blob();
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setObjectUrl(url);
      } catch (err) {
        if (!cancelled) setError(err.message || t('common.documentOpenFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [material?.id, accessToken, t]);

  function download() {
    if (!objectUrl) return;
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = `${material?.title || 'tai-lieu'}.${material?.fileFormat || 'pdf'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const isPdf = (material?.fileFormat || '').toLowerCase() === 'pdf';

  if (!isPdf) {
    return (
      <div className="document-viewer document-viewer-unsupported">
        <p>{t('common.unsupportedDocument', { format: material?.fileFormat || 'file' })}</p>
        <p>{t('common.pdfInline')}</p>
      </div>
    );
  }

  return (
    <div className="document-viewer">
      <div
        className="document-viewer-frame"
        style={{ height: `min(${height}px, 75vh)`, minHeight: 420 }}
      >
        {loading && <DataLoader className="document-viewer-state" label={t('common.loadingDocument')} />}
        {!loading && error && (
          <div className="document-viewer-state document-viewer-error">
            <p>{error}</p>
            <p className="document-viewer-hint">{t('common.cloudinaryHint')}</p>
          </div>
        )}
        {!loading && !error && objectUrl && (
          <iframe
            title={material.title}
            src={objectUrl}
            style={{ width: '100%', height: '100%', border: 0 }}
          />
        )}
      </div>

      <div className="document-viewer-actions">
        {objectUrl && (
          <>
            <a href={objectUrl} target="_blank" rel="noopener noreferrer" className="btn">
              {t('dashboard.lessonRead.openDocument')}
            </a>
            <button type="button" className="btn" onClick={download}>
              {t('dashboard.lessonRead.downloadDoc')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
