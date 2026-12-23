import { useTranslation } from 'react-i18next';
import DocumentViewer from './DocumentViewer';
import { linkEmbedUrl } from './materialLinks';

/**
 * Trình xem tài liệu bài học dùng chung cho học viên và giáo viên:
 * - Link YouTube -> iframe youtube-nocookie; link Google Drive -> iframe /preview
 *   (file phải được chia sẻ "Bất kỳ ai có đường liên kết").
 * - File tải lên: ảnh, video, audio phát trực tiếp; PDF/Word/PowerPoint xem
 *   trực tiếp qua DocumentViewer, định dạng khác cho tải về.
 */
export default function MaterialViewer({ material, accessToken, compact = false }) {
  const { t } = useTranslation();
  if (!material) return null;

  if (material.sourceType === 'YOUTUBE' || material.sourceType === 'DRIVE') {
    const embedUrl = linkEmbedUrl(material);
    const isVideo = material.sourceType === 'YOUTUBE' || material.fileType === 'VIDEO';
    return (
      <div>
        {embedUrl ? (
          <iframe
            title={material.title}
            src={embedUrl}
            className={`material-embed ${isVideo ? 'material-embed-video' : 'material-embed-document'}`}
            style={compact && !isVideo ? { minHeight: 0, height: 320 } : undefined}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <p className="document-viewer-error">{t('materials.invalidLink')}</p>
        )}
        <div className="material-link-actions">
          <a href={material.fileUrl} target="_blank" rel="noopener noreferrer">
            {material.sourceType === 'YOUTUBE' ? t('materials.openOnYouTube') : t('materials.openOnDrive')}
          </a>
          {material.sourceType === 'DRIVE' && (
            <span style={{ opacity: 0.7, marginLeft: 8 }}>{t('materials.driveShareHint')}</span>
          )}
        </div>
      </div>
    );
  }

  switch (material.fileType) {
    case 'IMAGE':
      return (
        <a href={material.fileUrl} target="_blank" rel="noopener noreferrer">
          <img
            src={material.fileUrl}
            alt={material.title}
            loading="lazy"
            style={{
              maxWidth: '100%',
              maxHeight: compact ? 160 : undefined,
              objectFit: compact ? 'cover' : undefined,
              borderRadius: 8,
              marginTop: 8,
              display: 'block',
            }}
          />
        </a>
      );
    case 'VIDEO':
      return (
        <video
          controls
          preload="metadata"
          style={{ width: '100%', maxHeight: compact ? 160 : undefined, borderRadius: 8, marginTop: 8, background: '#000' }}
        >
          <source src={material.fileUrl} />
        </video>
      );
    case 'AUDIO':
      return (
        <audio controls preload="metadata" style={{ width: '100%', marginTop: 8 }}>
          <source src={material.fileUrl} />
        </audio>
      );
    case 'DOCUMENT':
      return <DocumentViewer material={material} accessToken={accessToken} height={compact ? 420 : 680} />;
    default:
      return null;
  }
}

/** Nhãn nhỏ cạnh tên tài liệu: nguồn link + phạm vi riêng cho lớp. */
export function MaterialBadges({ material }) {
  const { t } = useTranslation();
  if (!material) return null;
  const classNames = (material.classes || []).map((c) => c.name).filter(Boolean);
  return (
    <>
      {material.sourceType === 'YOUTUBE' && <span className="material-badge material-badge-youtube">YouTube</span>}
      {material.sourceType === 'DRIVE' && <span className="material-badge material-badge-drive">Drive</span>}
      {material.visibility === 'CLASS' && (
        <span className="material-badge material-badge-private" title={classNames.join(', ')}>
          {classNames.length
            ? t('classes.privateTo', { names: classNames.join(', ') })
            : t('classes.privateBadge')}
        </span>
      )}
    </>
  );
}
