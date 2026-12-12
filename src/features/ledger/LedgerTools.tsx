import { useMemo, useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import type { Transaction } from '../../domain/domain';
import { money } from '../../domain/domain';
import { ledgerRange } from '../../domain/ledger';
import { useNavigation } from '../../app/NavigationContext';
import { useApp } from '../../app/AppContext';
import { Sheet } from '../../ui/Sheet';
import { TransactionRow } from './TransactionRow';
import { lookup, spendingSeries } from './lookup';
import type { Direction } from './lookup';
import './ledgerTools.css';

export function LedgerLookup({
  close,
  edit,
  selected,
}: {
  close: () => void;
  edit: (row: Transaction) => void;
  selected: Transaction[];
}) {
  const { db } = useApp();
  const { ledger } = useNavigation();
  const [query, setQuery] = useState(''),
    [amount, setAmount] = useState('');
  const [inPeriod, setInPeriod] = useState(false);
  const [direction, setDirection] = useState<Direction>('all');
  const [limit, setLimit] = useState(40);
  const { start, end } = ledgerRange(ledger.day, ledger.period);
  const data = useMemo(
    () => lookup(inPeriod ? selected : db.transactions, query, direction, amount),
    [inPeriod, selected, db.transactions, query, direction, amount],
  );
  const clear = () => {
    setAmount('');
    setQuery('');
    setInPeriod(false);
    setDirection('all');
    setLimit(40);
  };
  return (
    <Sheet title="查账" close={close} className="lookup-sheet">
      <div className="lookup-controls">
        <div className="search-field">
          <Search size={17} />
          <input
            aria-label="搜索账目"
            value={query}
            maxLength={160}
            placeholder="名称、分类、备注或日期"
            onChange={e => {
              setLimit(40);
              setQuery(e.target.value);
            }}
          />
          {query && (
            <button aria-label="清空账目搜索" onClick={() => setQuery('')}>
              <X size={16} />
            </button>
          )}
        </div>
        <div className="lookup-range">
          <input
            aria-label="精确金额"
            inputMode="decimal"
            placeholder="金额（元）"
            maxLength={16}
            value={amount}
            onChange={e => {
              setLimit(40);
              setAmount(e.target.value);
            }}
          />
          <div className="segmented" role="group" aria-label="查账日期">
            {[false, true].map(value => (
              <button
                key={String(value)}
                aria-pressed={value === inPeriod}
                className={value === inPeriod ? 'selected' : ''}
                onClick={() => {
                  setLimit(40);
                  setInPeriod(value);
                }}
              >
                {value ? '本期' : '全部日期'}
              </button>
            ))}
          </div>
        </div>
        <div className="lookup-kind">
          {(['all', 'expense', 'income'] as const).map(k => (
            <button
              className="chip"
              key={k}
              aria-pressed={k === direction}
              onClick={() => {
                setLimit(40);
                setDirection(k);
              }}
            >
              {{ all: '全部', income: '收入', expense: '支出' }[k]}
            </button>
          ))}
          <button className="text-button" onClick={clear}>
            重置
          </button>
        </div>
        <p className="field-hint">
          {inPeriod ? (start === end ? start : start + ' 至 ' + end) : '跨月份查找'} ·
          用空格组合关键词，金额精确匹配
        </p>
      </div>
      {!data ? (
        <p className="error-text" role="alert">
          请输入大于 0 的金额，最多两位小数。
        </p>
      ) : (
        <>
          <div className="lookup-totals" role="status">
            <b>{data.results.length} 笔</b>
            <span>支出 ¥{money(data.expense)}</span>
            <span>收入 ¥{money(data.income)}</span>
          </div>
          {!data.results.length && (
            <p className="quiet-placeholder">没有匹配的账目，试试放宽条件。</p>
          )}
          {data.results.slice(0, limit).map((t, i) => (
            <div key={t.id} className="lookup-entry">
              {data.results[i - 1]?.date !== t.date && <time>{t.date}</time>}
              <TransactionRow
                record={t}
                edit={() => {
                  close();
                  edit(t);
                }}
              />
            </div>
          ))}
          {data.results.length > limit && (
            <button className="text-button" onClick={() => setLimit(n => n + 40)}>
              再看 {Math.min(40, data.results.length - limit)} 笔
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}

export function SpendingTrend() {
  const { db } = useApp();
  const {
    ledger: { day, period },
    setLedger,
  } = useNavigation();
  const [open, setOpen] = useState(false);
  const rows = useMemo(
    () => spendingSeries(db.transactions, day, period),
    [db.transactions, day, period],
  );
  const peak = Math.max(...rows.map(r => r.expense));
  const yearly = period === 'year';
  const label = period === 'day' ? '近七天支出' : '支出走势';
  const populated = rows.filter(r => r.count);
  const highest = rows.find(r => r.expense === peak);
  const drill = (date: string) => {
    setLedger({ period: yearly ? 'month' : 'day', day: date, kind: 'all', category: '' });
    setOpen(false);
    window.scrollTo(0, 0);
  };
  const name = (d: string) =>
    yearly ? Number(d.slice(5, 7)) + '月' : d.slice(5).replace('-', '/');
  const height = (n: number) => (peak ? (n / peak) * 100 + '%' : '0%');
  return (
    <>
      <button
        type="button"
        className="spending-trend"
        aria-label="查看收支走势"
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true">
          {rows.map(row => (
            <i
              key={row.date}
              className={peak && row.expense === peak ? 'is-peak' : ''}
              style={{ height: height(row.expense), minHeight: row.expense ? 2 : 0 }}
            />
          ))}
        </span>
        <small>
          {label}
          <ChevronRight size={13} />
        </small>
      </button>
      {open && (
        <Sheet title="收支走势" close={() => setOpen(false)} className="trend-sheet">
          <p className="field-hint">
            {yearly ? day.slice(0, 4) + ' 年' : rows[0].date + ' 至 ' + rows[rows.length - 1].date}{' '}
            · 全部分类
          </p>
          <div className="trend-body">
            <div className="trend-chart" aria-hidden="true">
              {rows.map(r => (
                <span key={r.date}>
                  <i
                    className={r.expense === peak ? 'is-peak' : ''}
                    style={{ height: height(r.expense), minHeight: r.expense ? 3 : 0 }}
                  />
                </span>
              ))}
            </div>
            <div className="trend-legend">
              <span>{name(rows[0].date)}</span>
              <strong>
                {peak && highest
                  ? name(highest.date) + ' 支出最高 ¥' + money(peak)
                  : '这段时间没有支出'}
              </strong>
              <span>{name(rows[rows.length - 1].date)}</span>
            </div>
            {!!populated.length && (
              <div className="trend-head">
                <span>{yearly ? '月份' : '日期'}</span>
                <span>支出（元）</span>
                <span>收入（元）</span>
              </div>
            )}
            {populated.map(r => (
              <button className="trend-row" key={r.date} onClick={() => drill(r.date)}>
                <span>{name(r.date)}</span>
                <strong>{r.expense ? money(r.expense) : '—'}</strong>
                <span>{r.income ? money(r.income) : '—'}</span>
                <ChevronRight size={14} />
                {r.expense > 0 && <i style={{ width: height(r.expense) }} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
