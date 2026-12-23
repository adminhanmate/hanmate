import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DataLoader from './DataLoader';
import TransferProgress from './TransferProgress';
import {
  createTransferProgressReporter,
  readResponseBlobWithProgress,
} from '../../services/api/transferProgress';

// Định dạng xem trực tiếp được trên web. Word/PowerPoint dựng bằng thư viện
// chạy hoàn toàn trên trình duyệt (docx-preview, pptx-preview) - tải lười
// (lazy import) để không làm nặng bundle chính. .doc/.ppt (định dạng nhị phân
// cũ) không đọc được nên chỉ cho tải về.
const INLINE_FORMATS = new Set(['pdf', 'docx', 'pptx']);

/**
 * Dựng file Word/PowerPoint vào 1 khung div. Lỗi dựng (file hỏng, tính năng
 * chưa hỗ trợ) thì báo để người dùng tải file về xem bằng phần mềm.
 */
function OfficePreview({ blob, format, onError }) {
  const { t } = useTranslation();
  const containerRef = useRef(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !blob) return undefined;
    let cancelled = false;
    let previewer = null;
    container.innerHTML = '';
    setRendering(true);

    (async () => {
      try {
        if (format === 'docx') {
          const { renderAsync } = await import('docx-preview');
          if (cancelled) return;
          await renderAsync(blob, container, undefined, {
            className: 'docx',
            inWrapper: true,
            ignoreLastRenderedPageBreak: true,
            renderComments: false,
            renderChanges: false,
          });
        } else {
          const { init } = await import('pptx-preview');
          if (cancelled) return;
          const width = Math.max(320, Math.min(container.clientWidth || 960, 1280) - 4);
          previewer = init(container, { width, height: Math.round((width * 9) / 16), mode: 'list' });
          await previewer.preview(await blob.arrayBuffer());
        }
      } catch {
        if (!cancelled) onError(t('common.officePreviewFailed'));
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      try {
        previewer?.destroy();
      } catch {
        // Thư viện có thể đã tự dọn DOM.
      }
      container.innerHTML = '';
    };
  }, [blob, format, onError, t]);

  return (
    <>
      {rendering && <DataLoader label={t('common.loadingDocument')} />}
      <div ref={containerRef} className={`office-preview office-preview-${format}`} />
    </>
  );
}

/**
 * Hiển thị tài liệu ngay trong website bằng Blob URL: PDF trong iframe,
 * Word/PowerPoint dựng thành HTML; định dạng khác cho tải về.
 */
export default function DocumentViewer({ material, accessToken, height = 680 }) {
  const { t } = useTranslation();
  const [objectUrl, setObjectUrl] = useState('');
  const [blob, setBlob] = useState(null);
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
      setBlob(null);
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

        const loaded = await readResponseBlobWithProgress(
          res,
          createTransferProgressReporter(setDownloadProgress),
          expectedFileSize,
        );
        if (cancelled) return;
        url = URL.createObjectURL(loaded);
        setBlob(loaded);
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

  const format = (material?.fileFormat || '').toLowerCase();
  const isPdf = format === 'pdf';

  if (!INLINE_FORMATS.has(format)) {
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
        {!loading && !error && blob && !isPdf && (
          <div className="office-preview-scroll">
            <OfficePreview blob={blob} format={format} onError={setError} />
          </div>
        )}
        {!loading && !error && objectUrl && isPdf && (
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
            {isPdf && (
              <a href={objectUrl} target="_blank" rel="noopener noreferrer" className="btn">
                {t('dashboard.lessonRead.openDocument')}
              </a>
            )}
            <button type="button" className="btn" onClick={download}>
              {t('dashboard.lessonRead.downloadDoc')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
