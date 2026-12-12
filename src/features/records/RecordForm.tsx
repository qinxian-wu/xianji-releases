import type { EventDraft } from '../calendar/availability';
import { DraftForm } from '../../ui/draftState';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Clock3 } from 'lucide-react';
import { conflictsFor, parseYuan, recordInput, schemas } from '../../domain/domain';
import type { Database, Event, RecordKind, RecordValue } from '../../domain/domain';
import { createRepeatingEvents } from '../../domain/repeatingEvents';
import type { EventRepeat } from '../../domain/repeatingEvents';
import type { RepeatFrequency } from '../../domain/recurrence';
import { editedTaskRepeat } from '../../domain/recurrence';
import {
  categoriesIn,
  eventCategories,
  expenseCategories,
  incomeCategories,
  taskCategories,
} from '../../domain/categories';
import { sessionConflicts } from '../../domain/tutoring';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { CategoryInput } from '../../ui/CategoryInput';
import { InfoTip } from '../../ui/InfoTip';
import { errorText } from '../../ui/feedback';
import { kindLabels } from './kinds';

export function RecordForm({
  taskLinkEnabled = true,
  kind,
  record,
  db,
  defaultDay,
  prefill,
  busy,
  onSave,
}: {
  taskLinkEnabled?: boolean;
  kind: RecordKind;
  record?: RecordValue;
  db: Database;
  defaultDay: string;
  prefill?: EventDraft;
  busy: boolean;
  onSave: (input: unknown, repeat?: EventRepeat) => Promise<void>;
}) {
  const defaults: Record<string, unknown> = record ? recordInput(record) : (prefill ?? {});
  const value = (key: string, fallback = '') => String(defaults[key] ?? fallback);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState('');
  const [frequency, setFrequency] = useState<string>(
    record && 'repeat' in record ? record.repeat?.frequency || 'none' : 'none',
  );
  const [ledgerKind, setLedgerKind] = useState(
    record && 'kind' in record ? record.kind : 'expense',
  );
  const [priority, setPriority] = useState(value('priority', 'normal'));
  const [taskId, setTaskId] = useState(value('taskId'));
  const [category, setCategory] = useState(
    value('category', kind === 'transaction' ? '餐饮' : '生活'),
  );
  const categoryOptions =
    kind === 'transaction'
      ? [
          ...(ledgerKind === 'expense' ? expenseCategories : incomeCategories),
          ...db.categoryCatalog[ledgerKind],
          ...categoriesIn(db.transactions.filter(t => t.kind === ledgerKind)),
        ]
      : [
          ...(kind === 'task' ? taskCategories : eventCategories),
          ...db.categoryCatalog[kind === 'task' ? 'task' : 'event'],
          ...categoriesIn(kind === 'task' ? db.tasks : db.events),
        ];
  const switchLedgerKind = (next: 'expense' | 'income') => {
    setLedgerKind(next);
    if (!record) setCategory(next === 'expense' ? '餐饮' : '工资');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? '');
    try {
      const input =
        kind === 'task'
          ? {
              title: get('title'),
              note: get('note'),
              category: get('category'),
              due: get('due') || null,
              priority: get('priority'),
              status: defaults.status || 'todo',
              reminderAt: get('reminderAt') || null,
              repeatFrom: defaults.repeatFrom || null,
              repeat: editedTaskRepeat(
                frequency,
                get('due'),
                get('repeatUntil'),
                record && 'repeat' in record ? record : undefined,
              ),
            }
          : kind === 'event'
            ? {
                title: get('title'),
                note: get('note'),
                category: get('category'),
                start: get('start'),
                end: get('end'),
                taskId: taskLinkEnabled ? get('taskId') || null : defaults.taskId || null,
                reminderAt: get('reminderAt') || null,
                seriesId: defaults.seriesId || null,
              }
            : {
                title: get('title'),
                note: get('note'),
                amountCents: parseYuan(get('amount')),
                kind: ledgerKind,
                category: get('category'),
                date: get('date'),
              };
      const parsed = schemas[kind].parse(input);
      if (
        kind !== 'transaction' &&
        get('reminderAt') &&
        get('reminderAt') !== value('reminderAt') &&
        new Date(get('reminderAt')).getTime() <= Date.now()
      )
        throw new Error('提醒时间已经过去，请选择未来时间');
      if (kind === 'event') {
        const candidates =
          !record && frequency !== 'none'
            ? createRepeatingEvents(db, parsed, {
                frequency: frequency as RepeatFrequency,
                count: Number(get('repeatCount')),
              }).events.slice(db.events.length)
            : [{ ...parsed, id: record?.id || 'new' } as Event];
        const conflicts = candidates.flatMap(candidate =>
          conflictsFor(
            [...db.events, ...candidates.filter(other => other.id !== candidate.id)],
            candidate,
          ),
        );
        const labels = [
          ...new Set([
            ...conflicts.map(c => `${c.title} ${c.start.slice(0, 10)}`),
            ...candidates.flatMap(candidate =>
              sessionConflicts(
                { ...db, events: [] },
                { ...candidate, status: 'planned' },
                candidate.id,
              ),
            ),
          ]),
        ];
        const warning =
          labels.slice(0, 5).join('、') + (labels.length > 5 ? `等 ${labels.length} 项` : '');
        if (warning && conflict !== warning) {
          setConflict(warning);
          return;
        }
      }
      await onSave(
        parsed,
        kind === 'event' && !record && frequency !== 'none'
          ? { frequency: frequency as RepeatFrequency, count: Number(get('repeatCount')) }
          : undefined,
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <DraftForm
      draftValue={{ ledgerKind, frequency, priority }}
      className="record-form"
      onSubmit={submit}
      onChange={() => setConflict('')}
    >
      {kind === 'transaction' && (
        <div className="segmented" role="group" aria-label="收支类型">
          <button
            type="button"
            className={ledgerKind === 'expense' ? 'selected' : ''}
            onClick={() => switchLedgerKind('expense')}
          >
            支出
          </button>
          <button
            type="button"
            className={ledgerKind === 'income' ? 'selected' : ''}
            onClick={() => switchLedgerKind('income')}
          >
            收入
          </button>
        </div>
      )}
      {kind === 'transaction' && (
        <label className="amount-field">
          <span>金额（元）</span>
          <div>
            <b>¥</b>
            <input
              aria-label="金额"
              name="amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              required
              defaultValue={
                record && 'amountCents' in record ? (record.amountCents / 100).toFixed(2) : ''
              }
            />
          </div>
        </label>
      )}
      <label>
        {kind === 'transaction' ? '记了什么' : '名称'}
        <input
          name="title"
          placeholder={
            kind === 'task'
              ? '接下来要做什么？'
              : kind === 'event'
                ? '给这段时间一个安排'
                : '例如：午餐、工资'
          }
          defaultValue={value('title')}
          maxLength={160}
          required
        />
      </label>
      <CategoryInput value={category} onChange={setCategory} options={categoryOptions} />
      {kind === 'task' && (
        <div className="form-grid">
          <label>
            截止日期
            <input name="due" aria-label="截止日期" type="date" defaultValue={value('due')} />
          </label>
          <div className="choice-field">
            <span>优先级</span>
            <div className="segmented" role="group" aria-label="优先级">
              {(
                [
                  ['normal', '普通'],
                  ['high', '重要'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={priority === id ? 'selected' : ''}
                  aria-pressed={priority === id}
                  onClick={() => setPriority(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <input type="hidden" name="priority" value={priority} />
          </div>
        </div>
      )}
      {kind === 'event' && (
        <>
          <div className="form-grid event-dates">
            <label>
              开始时间
              <input
                aria-label="开始时间"
                name="start"
                type="datetime-local"
                required
                defaultValue={value('start', `${defaultDay}T09:00`)}
              />
            </label>
            <label>
              结束时间
              <input
                aria-label="结束时间"
                name="end"
                type="datetime-local"
                required
                defaultValue={value('end', `${defaultDay}T10:00`)}
              />
            </label>
          </div>
          {taskLinkEnabled && (
            <>
              <ChoicePicker
                label="关联任务"
                value={taskId}
                onChange={setTaskId}
                options={[
                  { id: '', label: '不关联任务' },
                  ...db.tasks.map(t => ({
                    id: t.id,
                    label: t.title,
                    subtitle: t.due ?? undefined,
                  })),
                ]}
              />
              <input type="hidden" name="taskId" value={taskId} />
            </>
          )}
        </>
      )}
      {kind === 'transaction' && (
        <label>
          日期
          <input
            aria-label="记账日期"
            name="date"
            type="date"
            required
            defaultValue={value('date', defaultDay)}
          />
        </label>
      )}
      {kind !== 'transaction' && (
        <label>
          <span className="label-row">
            提醒时间 <span className="muted">选填</span>
            <InfoTip>
              到时发送本机通知，需允许通知；省电限制可能延迟送达。日程还可在设置 →
              通知与到期提醒中开启通知卡。
            </InfoTip>
          </span>
          <input
            name="reminderAt"
            aria-label="提醒时间"
            type="datetime-local"
            defaultValue={value('reminderAt')}
          />
        </label>
      )}
      {(kind === 'task' || (kind === 'event' && !record)) && (
        <>
          <ChoicePicker
            label="重复安排"
            value={frequency}
            onChange={next => {
              setFrequency(next);
              setConflict('');
            }}
            options={[
              { id: 'none', label: '不重复' },
              { id: 'daily', label: '每天' },
              { id: 'weekly', label: '每周' },
              { id: 'monthly', label: '每月' },
            ]}
          />
          {frequency !== 'none' &&
            (kind === 'task' ? (
              <label>
                重复截止日期（选填）
                <input
                  name="repeatUntil"
                  type="date"
                  defaultValue={record && 'repeat' in record ? record.repeat?.until || '' : ''}
                />
                <small className="field-hint">
                  完成后自动生成下一次；取消完成不会删除已生成的下一次。
                </small>
              </label>
            ) : (
              <label>
                生成次数（含首次）
                <input
                  name="repeatCount"
                  aria-label="重复次数"
                  type="number"
                  min="2"
                  max="52"
                  defaultValue="12"
                  required
                />
                <small className="field-hint">一次生成，之后每一次都可单独编辑或删除。</small>
              </label>
            ))}
        </>
      )}
      {kind === 'event' && record && 'seriesId' in record && record.seriesId && (
        <p className="field-hint">这是重复安排中的一次，本次编辑只影响这一条。</p>
      )}
      <label>
        备注 <span className="muted">选填</span>
        <textarea
          name="note"
          rows={3}
          placeholder="补充一点细节…"
          maxLength={2000}
          defaultValue={value('note')}
        />
      </label>
      {conflict && (
        <p className="warning" role="status">
          <Clock3 size={16} />
          与「{conflict}」重叠，再次点击保存将保留这个安排。
        </p>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <button disabled={busy} className="primary-button" type="submit">
        {busy
          ? '正在保存…'
          : conflict
            ? '仍然保存'
            : record
              ? '保存修改'
              : `添加${kindLabels[kind]}`}
      </button>
    </DraftForm>
  );
}
