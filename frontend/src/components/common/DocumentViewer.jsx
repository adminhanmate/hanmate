import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DataLoader from './DataLoader';
import TransferProgress from './TransferProgress';
import {
  createTransferProgressReporter,
  readResponseBlobWithProgress,
} from '../../services/api/transferProgress';

/**
 * Hiển thị tài liệu PDF ngay trong website bằng Blob URL.
 */
export default function DocumentViewer({ material, accessToken, height = 680 }) {
  const { t } = useTranslation();
  const [objectUrl, setObjectUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadProgress, setDownloadProgress] = useState(null);
  const expectedFileSize = material?.fileSizeBytes;

  useEffect(() => {
    let cancelled = false;
    let url = '';
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError('');
      setObjectUrl('');
      setDownloadProgress({
        loaded: 0,
        total: null,
        percent: null,
        etaSeconds: null,
      });

      if (!material?.fileUrl) {
        setLoading(false);
        setError(t('common.documentNotFound'));
        setDownloadProgress(null);
        return;
      }

      try {
        const fileUrl = new URL(material.fileUrl, window.location.href);
        const sameOrigin = fileUrl.origin === window.location.origin;
        const headers = sameOrigin && accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
        const res = await fetch(fileUrl, {
          headers,
          credentials: sameOrigin ? 'include' : 'omit',
          signal: controller.signal,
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

        const blob = await readResponseBlobWithProgress(
          res,
          createTransferProgressReporter(setDownloadProgress),
          expectedFileSize,
        );
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setObjectUrl(url);
      } catch (err) {
        if (!cancelled && err.name !== 'AbortError') {
          setError(err.message || t('common.documentOpenFailed'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [material?.fileUrl, expectedFileSize, accessToken, t]);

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
      <div className="document-viewer">
        <div className="document-viewer-unsupported">
          <p>{t('common.unsupportedDocument', { format: material?.fileFormat || 'file' })}</p>
          {loading && (
            <TransferProgress
              direction="download"
              progress={downloadProgress}
            />
          )}
          {!loading && error && <p className="document-viewer-error">{error}</p>}
          {!loading && objectUrl && (
            <button type="button" className="btn" onClick={download}>
              {t('dashboard.lessonRead.downloadDoc')}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="document-viewer">
      <div
        className="document-viewer-frame"
        style={{ height: `min(${height}px, 75vh)`, minHeight: 420 }}
      >
        {loading && (
          <div className="document-viewer-state">
            <DataLoader label={t('common.loadingDocument')} />
            <TransferProgress
              direction="download"
              progress={downloadProgress}
            />
          </div>
        )}
        {!loading && error && (
          <div className="document-viewer-state document-viewer-error">
            <p>{error}</p>
            <p className="document-viewer-hint">{t('common.documentStorageHint')}</p>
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
