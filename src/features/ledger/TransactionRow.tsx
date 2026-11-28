import { money } from '../../domain/domain';
import type { Transaction } from '../../domain/domain';

export function TransactionRow({ record, edit }: { record: Transaction; edit: () => void }) {
  const income = record.kind === 'income';
  return (
    <button className="transaction-row" onClick={edit}>
      <span className={`category-icon${income ? ' income' : ''}`} aria-hidden="true">
        {record.category.slice(0, 1)}
      </span>
      <span className="transaction-info">
        <strong>{record.title}</strong>
        <small>
          {record.category}
          {record.note ? ` · ${record.note}` : ''}
        </small>
      </span>
      <strong className={`amount${income ? ' income' : ''}`}>
        {income ? '+' : '−'}
        {money(record.amountCents)}
      </strong>
    </button>
  );
}
