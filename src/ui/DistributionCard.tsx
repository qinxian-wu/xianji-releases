import { useState } from 'react';
import type { ReactNode } from 'react';
import type { DistributionRow } from '../domain/statistics';
import { chartColors } from '../domain/chartColors';
import './statistics.css';

export function DistributionCard({
  title,
  rows,
  format,
  scope,
  selected = '',
  onSelect,
  list,
  children,
}: {
  title: string;
  rows: DistributionRow[];
  format: (value: number) => string;
  scope: string;
  selected?: string;
  onSelect?: (id: string) => void;
  list?: ReactNode;
  children?: ReactNode;
}) {
  const [view, setView] = useState<'list' | 'chart'>('list');
  const values = rows.filter(row => Number.isFinite(row.value) && row.value > 0),
    total = values.reduce((sum, row) => sum + row.value, 0);
  const colors = chartColors(values.map(row => row.id)),
    color = (id: string) => colors.get(id)!;
  let offset = 0;
  const slices = values.map(row => {
    const share = (row.value / total) * 100;
    const slice = { ...row, offset, share };
    offset += share;
    return slice;
  });
  const percent = (share: number) => (share > 0 && share < 0.1 ? '<0.1%' : share.toFixed(1) + '%');
  const activate = (id: string) => onSelect?.(id === selected ? '' : id);
  return (
    <section className="distribution-card" aria-label={title}>
      <header>
        <h3>{title}</h3>
        <div className="distribution-toggle" aria-label={title + '显示方式'}>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>
            明细
          </button>
          <button type="button" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>
            环形图
          </button>
        </div>
      </header>
      <p className="distribution-scope">{scope}</p>
      {children}
      {view === 'chart' && (
        <div className="distribution-ring">
          <svg viewBox="0 0 200 200" role="img" aria-label={title + '：总计' + format(total)}>
            <circle cx="100" cy="100" r="76" fill="none" stroke="var(--line)" strokeWidth="28" />
            {slices.map(row => (
              <circle
                key={row.id}
                cx="100"
                cy="100"
                r="76"
                fill="none"
                stroke={color(row.id)}
                strokeWidth={selected === row.id ? 32 : 28}
                pathLength="100"
                strokeDasharray={row.share + ' ' + (100 - row.share)}
                strokeDashoffset={-row.offset}
                transform="rotate(-90 100 100)"
                tabIndex={onSelect ? 0 : undefined}
                role={onSelect ? 'button' : undefined}
                aria-label={row.label + '：' + format(row.value) + '，' + percent(row.share)}
                onClick={() => activate(row.id)}
                onKeyDown={e => {
                  if (onSelect && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    activate(row.id);
                  }
                }}
              >
                <title>
                  {row.label} · {format(row.value)} · {percent(row.share)}
                </title>
              </circle>
            ))}
          </svg>
          <div className="distribution-center">
            <small>{total ? '合计' : '暂无数据'}</small>
            <strong>{format(total)}</strong>
          </div>
        </div>
      )}
      {view === 'list' && list ? (
        list
      ) : (
        <div className="distribution-legend">
          {slices.map(row => (
            <button
              type="button"
              key={row.id}
              disabled={!onSelect}
              aria-pressed={selected === row.id}
              onClick={() => activate(row.id)}
            >
              <i style={{ background: color(row.id) }} />
              <span>
                {row.label}
                <small>{row.count} 条</small>
              </span>
              <strong>
                {format(row.value)}
                <small>{percent(row.share)}</small>
              </strong>
            </button>
          ))}
        </div>
      )}
      {!total && <p className="distribution-empty">这个范围暂无可统计记录</p>}
      {selected && onSelect && (
        <button type="button" className="text-button" onClick={() => onSelect('')}>
          清除图表筛选：{selected}
        </button>
      )}
    </section>
  );
}
