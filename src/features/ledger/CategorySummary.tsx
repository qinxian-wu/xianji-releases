import { money } from '../../domain/domain';
import type { DistributionRow } from '../../domain/statistics';

export function CategorySummary({
  rows,
  selected,
  onSelect,
}: {
  rows: DistributionRow[];
  selected: string;
  onSelect: (category: string) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  if (!total) return null;
  return (
    <div className="category-summary">
      {rows.map(({ id: category, value: amount, count }) => (
        <button
          key={category}
          aria-pressed={category === selected}
          onClick={() => onSelect(category === selected ? '' : category)}
        >
          <span className="category-summary-head">
            <span className="category-summary-label">
              {category}
              <small>
                {count} 笔 · {Math.round((amount / total) * 100)}%
              </small>
            </span>
            <strong>¥{money(amount)}</strong>
          </span>
          <div className="category-bar">
            <i style={{ width: `${(amount / total) * 100}%` }} />
          </div>
        </button>
      ))}
    </div>
  );
}
