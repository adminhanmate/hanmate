/**
 * Bảng hạn mức dữ liệu v4: 6 chủ đề × 6 nhóm tác vụ, mỗi ô cần 20 mẫu.
 * Ô đủ/thiếu/trống được tô khác nhau; bấm vào ô để lọc danh sách mẫu.
 */
function cellState(count, target) {
  if (count >= target) return 'complete';
  if (count > 0) return 'partial';
  return 'empty';
}

function ScopeRow({ label, rows }) {
  return (
    <div className="ai-quota-scope-row">
      <span>{label}</span>
      <div>
        {rows.map(({ key, name, count, target }) => (
          <span key={key} className={`ai-quota-chip is-${cellState(count, target)}`}>
            {name ? `${name} ` : ''}
            <strong>{count}/{target}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function DatasetQuotaBoard({
  quota,
  pinyinAuto = 0,
  pinyinWarnings = [],
  qualityWarnings = [],
  activeTopic,
  activeCategory,
  onSelect,
  t,
}) {
  if (!quota) return null;
  const topicLabel = (topic) => t(`dashboard.admin.aiData.dataset.topics.${topic}`, topic);
  const categoryLabel = (category) => t(`dashboard.admin.aiData.categories.${category}`, category);
  const percent = quota.required ? Math.round((quota.present / quota.required) * 100) : 0;
  const scope = quota.scope || {};
  const topicRows = (group) => quota.topics.map((topic) => ({
    key: topic,
    name: topicLabel(topic),
    count: scope[group]?.[topic]?.count ?? 0,
    target: scope[group]?.[topic]?.target ?? 0,
  }));
  const single = (group) => [{
    key: group,
    name: '',
    count: scope[group]?.count ?? 0,
    target: scope[group]?.target ?? 0,
  }];

  return (
    <section className="ai-quota-board" aria-labelledby="ai-quota-title">
      <div className="ai-quota-heading">
        <div>
          <h3 id="ai-quota-title">{t('dashboard.admin.aiData.dataset.quota.title')}</h3>
          <p>{t('dashboard.admin.aiData.dataset.quota.description', { target: quota.target_per_cell })}</p>
        </div>
        <div className="ai-quota-progress">
          <strong>{t('dashboard.admin.aiData.dataset.quota.progress', { present: quota.present, required: quota.required })}</strong>
          <span>
            {quota.complete
              ? t('dashboard.admin.aiData.dataset.quota.complete')
              : t('dashboard.admin.aiData.dataset.quota.missing', { count: quota.missing })}
          </span>
          <div className="ai-quota-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>

      <div className="ai-quota-table-wrap">
        <table className="ai-quota-table">
          <thead>
            <tr>
              <th scope="col">{t('dashboard.admin.aiData.dataset.quota.topicColumn')}</th>
              {quota.categories.map((category) => (
                <th key={category} scope="col">{categoryLabel(category)}</th>
              ))}
              <th scope="col">{t('dashboard.admin.aiData.dataset.quota.totalColumn')}</th>
            </tr>
          </thead>
          <tbody>
            {quota.topics.map((topic) => {
              const cells = quota.cells[topic] || {};
              const total = quota.categories.reduce((sum, category) => sum + (cells[category]?.count || 0), 0);
              const target = quota.categories.length * quota.target_per_cell;
              return (
                <tr key={topic}>
                  <th scope="row">{topicLabel(topic)}</th>
                  {quota.categories.map((category) => {
                    const cell = cells[category] || { count: 0, target: quota.target_per_cell };
                    const active = activeTopic === topic && activeCategory === category;
                    return (
                      <td key={category}>
                        <button
                          type="button"
                          className={`ai-quota-cell is-${cellState(cell.count, cell.target)}${active ? ' is-active' : ''}`}
                          aria-pressed={active}
                          aria-label={t('dashboard.admin.aiData.dataset.quota.cellLabel', {
                            topic: topicLabel(topic),
                            category: categoryLabel(category),
                            count: cell.count,
                            target: cell.target,
                          })}
                          onClick={() => onSelect(active ? '' : topic, active ? '' : category)}
                        >
                          {cell.count}<small>/{cell.target}</small>
                        </button>
                      </td>
                    );
                  })}
                  <td className={`ai-quota-total is-${cellState(total, target)}`}>
                    {total}<small>/{target}</small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="ai-quota-scope">
        <strong>
          {t('dashboard.admin.aiData.dataset.quota.scopeTitle')}
          {' · '}
          {t('dashboard.admin.aiData.dataset.quota.scopeProgress', {
            present: quota.scope_present,
            required: quota.scope_required,
          })}
        </strong>
        <ScopeRow label={t('dashboard.admin.aiData.dataset.quota.missingEval')} rows={topicRows('missing_evidence_eval')} />
        <ScopeRow label={t('dashboard.admin.aiData.dataset.quota.missingTrain')} rows={topicRows('missing_evidence_train')} />
        <ScopeRow label={t('dashboard.admin.aiData.dataset.quota.oosEval')} rows={single('out_of_scope_eval')} />
        <ScopeRow label={t('dashboard.admin.aiData.dataset.quota.oosTrain')} rows={single('out_of_scope_train')} />
        {quota.correct_sentences && (
          <ScopeRow
            label={t('dashboard.admin.aiData.dataset.quota.correctSentences', {
              min: quota.correct_sentences[quota.topics[0]]?.recommended_min ?? 3,
              max: quota.correct_sentences[quota.topics[0]]?.recommended_max ?? 5,
            })}
            rows={quota.topics.map((topic) => ({
              key: topic,
              name: topicLabel(topic),
              count: quota.correct_sentences[topic]?.count ?? 0,
              target: quota.correct_sentences[topic]?.recommended_min ?? 3,
            }))}
          />
        )}
      </div>

      {pinyinAuto > 0 && (
        <p className="ai-quota-note">{t('dashboard.admin.aiData.dataset.quota.pinyinAuto', { count: pinyinAuto })}</p>
      )}
      {pinyinWarnings.length > 0 && (
        <details className="ai-quota-warnings">
          <summary>{t('dashboard.admin.aiData.dataset.quota.pinyinWarnings', { count: pinyinWarnings.length })}</summary>
          <ul>
            {pinyinWarnings.map((warning) => (
              <li key={warning.id}>
                <code>{warning.id}</code>
                {' '}
                <span lang="zh-Hans">{warning.zh}</span>
                {' · '}
                {warning.pinyin}
                {' · '}
                {t('dashboard.admin.aiData.dataset.quota.suggested')}: {warning.suggested}
              </li>
            ))}
          </ul>
        </details>
      )}
      {qualityWarnings.length > 0 && (
        <details className="ai-quota-warnings">
          <summary>{t('dashboard.admin.aiData.dataset.quota.qualityWarnings', { count: qualityWarnings.length })}</summary>
          <ul>
            {qualityWarnings.map((warning) => (
              <li key={`${warning.id}-${warning.field}-${warning.code}`}>
                <code>{warning.id}</code>
                {' · '}
                {warning.field}
                {' · '}
                {t(`dashboard.admin.aiData.dataset.quota.qualityCodes.${warning.code}`, warning.code)}
                {warning.detail ? <>: <span lang="zh-Hans">{warning.detail}</span></> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
