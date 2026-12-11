import { useTranslation } from 'react-i18next';
import './TransferProgress.css';

function formatBytes(bytes) {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unitIndex]}`;
}

function formatDuration(seconds, t) {
  if (seconds < 60) return t('common.transfer.seconds', { count: seconds });
  return t('common.transfer.minutes', {
    minutes: Math.floor(seconds / 60),
    seconds: seconds % 60,
  });
}

export default function TransferProgress({
  direction,
  progress,
  processing = false,
}) {
  const { t } = useTranslation();
  if (!progress) return null;

  const percent = Number.isFinite(progress.percent)
    ? Math.max(0, Math.min(100, progress.percent))
    : null;
  const byteSummary = progress.total
    ? t(`common.transfer.${direction}Summary`, {
      loaded: formatBytes(progress.loaded),
      total: formatBytes(progress.total),
    })
    : t(`common.transfer.${direction}Bytes`, {
      loaded: formatBytes(progress.loaded),
    });
  const timeSummary = processing
    ? t('common.transfer.processing')
    : Number.isFinite(progress.etaSeconds)
      ? t('common.transfer.remaining', {
        time: formatDuration(progress.etaSeconds, t),
      })
      : t('common.transfer.estimating');

  return (
    <div className="transfer-progress">
      <div className="transfer-progress-heading">
        <span>{t(`common.transfer.${direction}`)}</span>
        {percent !== null && <strong>{Math.round(percent)}%</strong>}
      </div>
      <progress
        max="100"
        value={percent === null ? undefined : percent}
        aria-label={t(`common.transfer.${direction}`)}
      />
      <div className="transfer-progress-details">
        <span>{byteSummary}</span>
        <span>{timeSummary}</span>
      </div>
    </div>
  );
}
