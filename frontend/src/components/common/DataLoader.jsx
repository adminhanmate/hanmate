export default function DataLoader({ label, className = '', compact = false }) {
  const classes = [
    'data-loader',
    compact && 'data-loader--compact',
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <span className={`loader${compact ? ' loader--compact' : ''}`} aria-hidden="true" />
    </div>
  );
}
