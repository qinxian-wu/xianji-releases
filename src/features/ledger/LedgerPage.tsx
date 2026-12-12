import { LedgerLookup, SpendingTrend } from './LedgerTools';
import { useRef, useState } from 'react';
import { ArrowLeft, Plus, Wallet, Search } from 'lucide-react';
import { money } from '../../domain/domain';
import type { Transaction } from '../../domain/domain';
import { expenseCategories, incomeCategories } from '../../domain/categories';
import { periodTransactions } from '../../domain/ledger';
import { distribution } from '../../domain/statistics';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { PageHeader } from '../../ui/PageHeader';
import { PeriodPicker } from '../../ui/PeriodPicker';
import { RecordActions } from '../../ui/RecordActions';
import { CategoryFilter } from '../../ui/CategoryFilter';
import { DistributionCard } from '../../ui/DistributionCard';
import { Empty } from '../../ui/feedback';
import { useRecordCommands } from '../records/useRecordCommands';
import { dayTitle } from '../calendar/CalendarPage';
import { CategorySummary } from './CategorySummary';
import { TransactionRow } from './TransactionRow';

const periodNames = { day: '当日', week: '当周', month: '当月', year: '当年' };
const scopeNames = { all: '收支总览', expense: '支出', income: '收入' } as const;

function byDay(records: Transaction[]) {
  const groups = new Map<string, Transaction[]>();
  [...records]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .forEach(record => {
      const bucket = groups.get(record.date);
      if (bucket) bucket.push(record);
      else groups.set(record.date, [record]);
    });
  return [...groups];
}

export function LedgerPage() {
  const { db, today, busy } = useApp();
  const { ledger: view, setLedger } = useNavigation();
  const commands = useRecordCommands();
  const [lookupOpen, setLookupOpen] = useState(false);
  const selected = periodTransactions(db.transactions, view.day, view.period);
  const overview = useRef<HTMLElement>(null);
  const detailFilters = useRef<HTMLDivElement>(null);
  const chartKind = view.kind === 'income' ? 'income' : 'expense';
  const chartLabel = scopeNames[chartKind];
  const rows = distribution(
    selected.filter(t => t.kind === chartKind),
    t => t.category,
    t => t.amountCents,
  );
  const selectRow = (category: string) => {
    setLedger({ kind: category ? chartKind : view.kind, category });
    if (category) detailFilters.current?.scrollIntoView({ block: 'start' });
  };
  const scoped = selected.filter(t => view.kind === 'all' || t.kind === view.kind);
  const visible = scoped.filter(t => !view.category || t.category === view.category);
  const visibleTotal = (kind: Transaction['kind']) =>
    visible.reduce((sum, t) => sum + (t.kind === kind ? t.amountCents : 0), 0);
  const income = selected
    .filter(t => t.kind === 'income')
    .reduce((sum, t) => sum + t.amountCents, 0);
  const expense = selected
    .filter(t => t.kind === 'expense')
    .reduce((sum, t) => sum + t.amountCents, 0);
  return (
    <>
      <PageHeader
        title="记账"
        trailing={
          <button className="lookup-open" onClick={() => setLookupOpen(true)}>
            <Search size={16} />
            查账
          </button>
        }
        subtitle={`${periodNames[view.period]}收支 · ${selected.length} 笔`}
      />
      {lookupOpen && (
        <LedgerLookup
          selected={selected}
          close={() => setLookupOpen(false)}
          edit={row => commands.openRecord('transaction', row)}
        />
      )}
      <PeriodPicker
        period={view.period}
        day={view.day}
        onPeriod={period => setLedger({ period })}
        onDay={day => setLedger({ day })}
      />
      <section ref={overview} className="ledger-summary" aria-label="收支汇总">
        <div className="ledger-top">
          <span>{periodNames[view.period]}支出</span>
          <span>全部分类</span>
        </div>
        <div className="ledger-figures">
          <div className="ledger-total num">
            <span>¥</span>
            {money(expense)}
          </div>
          <SpendingTrend />
        </div>
        <div className="ledger-bottom">
          <span>
            收入 <b className="num">¥{money(income)}</b>
          </span>
          <span>
            结余 <b className="num">¥{money(income - expense)}</b>
          </span>
        </div>
      </section>
      <div className="segmented ledger-scopes" role="group" aria-label="账单范围">
        {(['all', 'expense', 'income'] as const).map(kind => (
          <button
            key={kind}
            aria-pressed={view.kind === kind}
            className={view.kind === kind ? 'selected' : ''}
            onClick={() => setLedger({ kind, category: '' })}
          >
            {kind === 'all' ? scopeNames.all : scopeNames[kind] + '分类'}
          </button>
        ))}
      </div>
      <DistributionCard
        title={chartLabel + '分类分布'}
        rows={rows}
        format={value => '¥' + money(value)}
        scope={`占本期${chartLabel}的比例 · 点分类查看明细`}
        selected={view.category}
        onSelect={selectRow}
        list={<CategorySummary rows={rows} selected={view.category} onSelect={selectRow} />}
      />
      <div ref={detailFilters} className="filter-row ledger-filter">
        <CategoryFilter
          presets={[
            ...(view.kind !== 'income'
              ? [...expenseCategories, ...db.categoryCatalog.expense]
              : []),
            ...(view.kind !== 'expense' ? [...incomeCategories, ...db.categoryCatalog.income] : []),
          ]}
          records={db.transactions.filter(t => view.kind === 'all' || t.kind === view.kind)}
          value={view.category}
          onChange={category => setLedger({ category })}
          label="筛选账目分类"
        />
        {(view.kind !== 'all' || view.category) && (
          <button
            className="text-button"
            onClick={() => {
              setLedger({ kind: 'all', category: '' });
              overview.current?.scrollIntoView({ block: 'start' });
            }}
          >
            <ArrowLeft size={16} />
            返回收支总览
          </button>
        )}
      </div>
      <div className="section-heading ledger-heading">
        <h2>
          {view.category && view.category + ' · '}
          {view.kind === 'all' ? '收支' : chartLabel}明细 <span>{visible.length}</span>
        </h2>
        <button disabled={busy} onClick={() => commands.openRecord('transaction')}>
          <Plus size={16} />
          记一笔
        </button>
      </div>
      {view.category && (
        <p className="ledger-subtotal">
          分类小计　{view.kind !== 'income' && `支出 ¥${money(visibleTotal('expense'))}　`}
          {view.kind !== 'expense' && `收入 ¥${money(visibleTotal('income'))}`}
        </p>
      )}
      {byDay(visible).map(([day, records]) => {
        const dayExpense = records
          .filter(t => t.kind === 'expense')
          .reduce((n, t) => n + t.amountCents, 0);
        const dayIncome = records
          .filter(t => t.kind === 'income')
          .reduce((n, t) => n + t.amountCents, 0);
        return (
          <section className="ledger-day" key={day} aria-label={day}>
            <header>
              <span>{dayTitle(day, today)}</span>
              <span className="num">
                {dayIncome > 0 && `收 ¥${money(dayIncome)}`}
                {dayIncome > 0 && dayExpense > 0 && ' · '}
                {dayExpense > 0 && `支 ¥${money(dayExpense)}`}
              </span>
            </header>
            <div className="record-list">
              {records.map(record => (
                <RecordActions
                  key={record.id}
                  title={record.title}
                  disabled={busy}
                  edit={() => commands.openRecord('transaction', record)}
                  remove={() => commands.remove('transaction', record.id, '已删除账目')}
                >
                  <TransactionRow
                    record={record}
                    edit={() => commands.openRecord('transaction', record)}
                  />
                </RecordActions>
              ))}
            </div>
          </section>
        );
      })}
      {!visible.length && (
        <Empty
          icon={<Wallet size={26} />}
          title={
            view.category
              ? '这个分类还没有记录'
              : '所选期间暂无' + (view.kind === 'all' ? '收支' : chartLabel)
          }
          text={
            view.category
              ? '所选期间暂无此类收支，可以切换日期或记一笔。'
              : '可以切换日期，或记下第一笔。'
          }
        />
      )}
    </>
  );
}
