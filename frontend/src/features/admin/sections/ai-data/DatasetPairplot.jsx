import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getDatasetPairplotApi } from '../../aiDocuments.api';

const VARIABLES = ['user_len', 'zh_len', 'pinyin_units', 'vi_words'];
const SPLIT_COLORS = {
  train: '#4d9fff',
  validation: '#f4b84b',
  test: '#32c7a1',
};
const CELL = 148;
const GAP = 6;
const LEFT = 52;
const TOP = 30;
const WIDTH = LEFT + VARIABLES.length * (CELL + GAP);
const HEIGHT = TOP + VARIABLES.length * (CELL + GAP) + 8;

function scale(value, min, max, size) {
  if (max === min) return size / 2;
  return ((value - min) / (max - min)) * size;
}

function histogram(values, bins = 10) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return [values.length];
  const counts = new Array(bins).fill(0);
  values.forEach((value) => {
    const index = Math.min(bins - 1, Math.floor(((value - min) / (max - min)) * bins));
    counts[index] += 1;
  });
  return counts;
}

/** Ma trận pairplot vẽ trực tiếp bằng SVG từ dữ liệu thật (đường chéo: histogram). */
export default function DatasetPairplot({ accessToken }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let active = true;
    const load = (version) => getDatasetPairplotApi(accessToken, version)
      .then((result) => {
        if (active) setRows(result.features || []);
      })
      .catch(() => {
        if (version !== 'v1') load('v1');
      });
    // Cố định bộ v2 — đúng bộ đã dùng để huấn luyện A/B và chấm điểm so sánh.
    load('v2');
    return () => {
      active = false;
    };
  }, [accessToken]);

  const ranges = useMemo(() => Object.fromEntries(
    VARIABLES.map((key) => {
      const values = rows.map((row) => Number(row[key]) || 0);
      return [key, values.length ? [Math.min(...values), Math.max(...values)] : [0, 1]];
    }),
  ), [rows]);

  if (!rows.length) return null;

  return (
    <div className="ai-data-pairplot-wrap">
      <div className="ai-data-pairplot-legend">
        {Object.entries(SPLIT_COLORS).map(([split, color]) => (
          <span key={split}>
            <span className="admin-chart-dot" style={{ '--chart-color': color }} />
            {t(`dashboard.admin.aiData.splits.${split}`)}
          </span>
        ))}
      </div>
      <svg
        className="ai-data-pairplot"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={t('dashboard.admin.aiData.dataDistributionPairplot')}
      >
        {VARIABLES.map((xKey, col) => (
          <text
            key={`x-${xKey}`}
            x={LEFT + col * (CELL + GAP) + CELL / 2}
            y={18}
            textAnchor="middle"
            className="ai-data-pairplot-axis"
          >
            {xKey}
          </text>
        ))}
        {VARIABLES.map((yKey, rowIdx) => (
          <g key={`row-${yKey}`}>
            <text
              x={LEFT - 8}
              y={TOP + rowIdx * (CELL + GAP) + CELL / 2}
              textAnchor="middle"
              className="ai-data-pairplot-axis"
              transform={`rotate(-90 ${LEFT - 8} ${TOP + rowIdx * (CELL + GAP) + CELL / 2})`}
            >
              {yKey}
            </text>
            {VARIABLES.map((xKey, colIdx) => {
              const cellX = LEFT + colIdx * (CELL + GAP);
              const cellY = TOP + rowIdx * (CELL + GAP);
              const [xMin, xMax] = ranges[xKey];
              const [yMin, yMax] = ranges[yKey];
              if (xKey === yKey) {
                const counts = histogram(rows.map((row) => Number(row[xKey]) || 0));
                const maxCount = Math.max(...counts, 1);
                const barW = CELL / counts.length;
                return (
                  <g key={`${yKey}-${xKey}`}>
                    <rect x={cellX} y={cellY} width={CELL} height={CELL} className="ai-data-pairplot-cell" />
                    {counts.map((count, bin) => {
                      const h = (count / maxCount) * (CELL - 12);
                      return (
                        <rect
                          key={bin}
                          x={cellX + bin * barW + 1}
                          y={cellY + CELL - 6 - h}
                          width={Math.max(barW - 2, 1)}
                          height={h}
                          className="ai-data-pairplot-hist"
                        />
                      );
                    })}
                  </g>
                );
              }
              return (
                <g key={`${yKey}-${xKey}`}>
                  <rect x={cellX} y={cellY} width={CELL} height={CELL} className="ai-data-pairplot-cell" />
                  {rows.map((row, index) => (
                    <circle
                      key={index}
                      cx={cellX + scale(Number(row[xKey]) || 0, xMin, xMax, CELL - 12) + 6}
                      cy={cellY + CELL - 6 - scale(Number(row[yKey]) || 0, yMin, yMax, CELL - 12)}
                      r="2.4"
                      fill={SPLIT_COLORS[row.split] || SPLIT_COLORS.train}
                      opacity="0.7"
                    />
                  ))}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
