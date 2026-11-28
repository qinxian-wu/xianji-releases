import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { daySchema, localDay } from '../domain/domain';
import { ledgerRange, replaceLedgerMonth, shiftLedgerDay } from '../domain/ledger';
import type { LedgerPeriod } from '../domain/ledger';

const labels = { day: '日', week: '周', month: '月', year: '年' };
export function PeriodPicker({
  period,
  day,
  onPeriod,
  onDay,
}: {
  period: LedgerPeriod;
  day: string;
  onPeriod: (period: LedgerPeriod) => void;
  onDay: (day: string) => void;
}) {
  const [year, setYear] = useState(day.slice(0, 4));
  useEffect(() => setYear(day.slice(0, 4)), [day]);
  const range = ledgerRange(day, period);
  function move(direction: -1 | 1) {
    const next = shiftLedgerDay(day, period, direction);
    if (daySchema.safeParse(next).success) onDay(next);
  }
  return (
    <section className="ledger-period" aria-label="记账统计周期">
      <div className="period-tabs" role="group" aria-label="统计单位">
        {(Object.keys(labels) as LedgerPeriod[]).map(value => (
          <button
            type="button"
            key={value}
            aria-pressed={value === period}
            onClick={() => onPeriod(value)}
          >
            {labels[value]}
          </button>
        ))}
      </div>
      <div className="period-navigation">
        <button
          type="button"
          className="icon-button"
          aria-label={`上一${labels[period]}`}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={19} />
        </button>
        {period === 'year' ? (
          <label className="year-field">
            <input
              aria-label="记账年份"
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={year}
              onChange={e => {
                const value = e.target.value;
                setYear(value);
                if (/^[1-9]\d{3}$/.test(value))
                  onDay(replaceLedgerMonth(day, `${value}-${day.slice(5, 7)}`));
              }}
              onBlur={() => setYear(day.slice(0, 4))}
            />
            <span>年</span>
          </label>
        ) : (
          <input
            aria-label={
              period === 'month' ? '记账月份' : period === 'week' ? '选择周内日期' : '记账日期'
            }
            type={period === 'month' ? 'month' : 'date'}
            value={period === 'month' ? day.slice(0, 7) : day}
            onChange={e => {
              const value = e.target.value;
              if (period === 'month') {
                if (/^[1-9]\d{3}-\d{2}$/.test(value) && daySchema.safeParse(value + '-01').success)
                  onDay(replaceLedgerMonth(day, value));
              } else if (daySchema.safeParse(value).success) onDay(value);
            }}
          />
        )}
        <button
          type="button"
          className="icon-button"
          aria-label={`下一${labels[period]}`}
          onClick={() => move(1)}
        >
          <ChevronRight size={19} />
        </button>
        <button className="text-button" onClick={() => onDay(localDay())}>
          本{labels[period]}
        </button>
      </div>
      <p className="period-range">
        {period === 'day' ? range.start : `${range.start} — ${range.end}`}
        {period === 'week' && ' · 周一至周日'}
      </p>
    </section>
  );
}
