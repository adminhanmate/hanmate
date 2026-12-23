import { useState } from 'react';
import { ArrowUp, CheckCircle2, PencilLine, Volume2 } from 'lucide-react';
import { practiceSentence } from '../services/ai.api';
import SentenceStructure from './SentenceStructure';
import './SentencePractice.css';

const MAX_RESULTS = 20;
const MAX_INPUT = 300;
const EXAMPLES = [
  'Máy bay bị trễ rồi à',
  'Tôi muốn trả phòng',
  '我要两个张票。',
  '洗手间在哪里吗？',
];
const STATUS = {
  translated: { label: 'Câu tiếng Trung', tone: 'info' },
  correct: { label: 'Câu đúng', tone: 'success' },
  corrected: { label: 'Đã sửa lỗi', tone: 'warning' },
  unsure: { label: 'Chưa chắc chắn', tone: 'muted' },
};
const SOURCE = {
  dataset: 'Câu mẫu đã kiểm duyệt',
  rule: 'Sửa theo quy tắc ngữ pháp',
  model: 'AI tạo tự động',
};

let resultSequence = 0;

/**
 * Màn "Luyện đặt câu": người học nhập câu tiếng Việt để xem câu tiếng Trung đúng
 * kèm ngữ pháp, hoặc nhập câu tiếng Trung để AI kiểm tra, chỉ chỗ sai và sửa.
 */
export default function SentencePractice({
  accessToken,
  onSpeak,
  showPinyin = true,
  showVietnamese = true,
  formatError = (error) => error?.message || 'Đã xảy ra lỗi khi kết nối với AI.',
}) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState([]);

  async function submit(text) {
    const content = text.trim();
    if (!content || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await practiceSentence(content, accessToken);
      resultSequence += 1;
      setResults((previous) => [{ ...result, id: resultSequence }, ...previous].slice(0, MAX_RESULTS));
      setDraft('');
    } catch (requestError) {
      setError(formatError(requestError));
    } finally {
      setBusy(false);
    }
  }

  function handleKeyDown(event) {
    // Enter để gửi, Shift+Enter để xuống dòng (giống ô chat).
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit(draft);
    }
  }

  return (
    <div className="ai-panel ai-practice-panel">
      <header className="ai-practice-header">
        <h1>Luyện đặt câu</h1>
        <p>
          Nhập câu <strong>tiếng Việt</strong> để xem cách nói tiếng Trung đúng kèm ngữ pháp,
          hoặc nhập câu <strong>tiếng Trung</strong> để AI kiểm tra, chỉ chỗ sai và sửa lại.
        </p>
      </header>

      <form
        className="ai-practice-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(draft);
        }}
      >
        <label className="ai-practice-label" htmlFor="ai-practice-input">Câu của bạn</label>
        <div className="ai-practice-input-row">
          <textarea
            id="ai-practice-input"
            value={draft}
            maxLength={MAX_INPUT}
            rows={2}
            placeholder="Ví dụ: Tôi muốn đổi tiền  hoặc  我想换钱。"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            disabled={busy}
          />
          <button type="submit" className="ai-practice-submit" disabled={busy || !draft.trim()}>
            <ArrowUp aria-hidden="true" size={18} />
            <span>Kiểm tra</span>
          </button>
        </div>
        <div className="ai-practice-examples" aria-label="Câu thử nhanh">
          {EXAMPLES.map((example) => (
            <button
              type="button"
              key={example}
              onClick={() => void submit(example)}
              disabled={busy}
              lang={/\p{Script=Han}/u.test(example) ? 'zh-Hans' : 'vi'}
            >
              {example}
            </button>
          ))}
        </div>
      </form>

      {busy && <p className="ai-thinking" role="status">AI đang phân tích câu...</p>}
      {error && <p className="ai-practice-error" role="alert">{error}</p>}

      <ol className="ai-practice-results" aria-live="polite">
        {results.map((result) => {
          const status = STATUS[result.status] || STATUS.unsure;
          const sentence = result.sentence;
          return (
            <li key={result.id} className={`ai-practice-card is-${status.tone}`}>
              <div className="ai-practice-card-head">
                <span className={`ai-practice-status is-${status.tone}`}>
                  {result.status === 'correct'
                    ? <CheckCircle2 aria-hidden="true" size={16} />
                    : <PencilLine aria-hidden="true" size={16} />}
                  {status.label}
                </span>
                {sentence?.source && (
                  <span className={`ai-practice-source is-${sentence.source}`}>{SOURCE[sentence.source]}</span>
                )}
              </div>

              <p className="ai-practice-input">
                <span>{result.input_language === 'zh' ? 'Bạn viết:' : 'Bạn muốn nói:'}</span>
                {' '}
                <span lang={result.input_language === 'zh' ? 'zh-Hans' : 'vi'}>{result.input}</span>
              </p>

              {result.corrections.length > 0 && (
                <ul className="ai-practice-corrections" aria-label="Chỗ sai và cách sửa">
                  {result.corrections.map((item, index) => (
                    // eslint-disable-next-line react/no-array-index-key -- danh sách cố định theo kết quả
                    <li key={index}>
                      {item.type !== 'word_order' && (item.wrong || item.correct) && (
                        <span className="ai-practice-diff" lang="zh-Hans">
                          {item.wrong && <del>{item.wrong}</del>}
                          {item.wrong && item.correct && ' → '}
                          {item.correct && <ins>{item.correct}</ins>}
                        </span>
                      )}
                      <span>{item.message}</span>
                    </li>
                  ))}
                </ul>
              )}
              {result.explanation && <p className="ai-practice-explanation">{result.explanation}</p>}

              {sentence && (
                <div className="ai-practice-sentence">
                  <span className="ai-practice-sentence-label">
                    {result.status === 'correct' ? 'Câu của bạn đã đúng' : 'Câu đúng'}
                  </span>
                  <button
                    type="button"
                    className="ai-practice-chinese"
                    lang="zh-Hans"
                    onClick={() => onSpeak?.(sentence.zh, `practice-${result.id}`)}
                    aria-label={`Nghe câu: ${sentence.zh}`}
                  >
                    <Volume2 aria-hidden="true" size={16} strokeWidth={1.75} />
                    <span>{sentence.zh}</span>
                  </button>
                  {showPinyin && sentence.pinyin && <span className="ai-practice-pinyin">{sentence.pinyin}</span>}
                  {showVietnamese && sentence.vi && (
                    <span className="ai-practice-vi">
                      {sentence.vi}
                      {sentence.vi_source === 'model' && <em> (nghĩa dịch tự động)</em>}
                    </span>
                  )}
                </div>
              )}

              {result.grammar && (
                <div className="ai-practice-grammar">
                  <span className="ai-practice-sentence-label">Ngữ pháp của câu</span>
                  <SentenceStructure structure={result.grammar} showPinyin={showPinyin} />
                </div>
              )}

              {result.notices.length > 0 && (
                <ul className="ai-practice-notices">
                  {result.notices.map((notice) => <li key={notice}>{notice}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
