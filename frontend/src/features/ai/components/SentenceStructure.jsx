import './SentenceStructure.css';

/**
 * Hiển thị câu đã tách theo cấu trúc câu (dữ liệu do dịch vụ AI trả về trong
 * message.metadata.structure hoặc từ API thử tách câu):
 * { pattern, title, explanation, segments: [{ text, kind: 'slot'|'fixed', label, pinyin }] }
 *
 * showPinyin: hiện pinyin dưới từng phần (theo nút Pinyin của khung chat).
 */
export default function SentenceStructure({ structure, showPinyin = true, compact = false }) {
  if (!structure?.segments?.length) return null;

  return (
    <div className={`sentence-structure${compact ? ' is-compact' : ''}`}>
      {(structure.pattern || structure.title) && (
        <div className="sentence-structure-head">
          {structure.pattern && <code className="sentence-structure-formula">{structure.pattern}</code>}
          {structure.title && <span className="sentence-structure-title">{structure.title}</span>}
        </div>
      )}
      <ol className="sentence-structure-parts" aria-label="Các thành phần của câu">
        {structure.segments.map((segment, index) => (
          <li
            // eslint-disable-next-line react/no-array-index-key -- thứ tự các phần là cố định
            key={`${index}-${segment.text}`}
            className={`sentence-structure-part is-${segment.kind === 'fixed' ? 'fixed' : 'slot'}`}
          >
            <span className="sentence-structure-text" lang="zh-Hans">{segment.text}</span>
            {showPinyin && segment.pinyin && (
              <span className="sentence-structure-pinyin">{segment.pinyin}</span>
            )}
            <span className="sentence-structure-label">{segment.label}</span>
            {segment.meaning && (
              <span className="sentence-structure-meaning">{segment.meaning}</span>
            )}
          </li>
        ))}
      </ol>
      {structure.explanation && !compact && (
        <p className="sentence-structure-explanation">{structure.explanation}</p>
      )}
    </div>
  );
}
