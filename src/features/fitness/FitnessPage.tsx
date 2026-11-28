import { DraftForm } from '../../ui/draftState';
import { useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { localDay, offsetDay } from '../../domain/domain';
import {
  exerciseCatalogInput,
  workoutInput,
  exerciseCategories,
} from '../../domain/wellnessSchema';
import type { ExerciseCatalogEntry, Workout, Exercise } from '../../domain/wellnessSchema';
import { exerciseLibrary } from '../../domain/exerciseLibrary';
import { saveExerciseCatalog, saveWorkout } from '../../domain/wellness';
import { Sheet } from '../../ui/Sheet';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { DistributionCard } from '../../ui/DistributionCard';
import { PeriodPicker } from '../../ui/PeriodPicker';
import { PageHeader } from '../../ui/PageHeader';
import { InfoTip } from '../../ui/InfoTip';
import { RecordActions } from '../../ui/RecordActions';
import { errorText } from '../../ui/feedback';
import { useApp } from '../../app/AppContext';
import { useRecordCommands } from '../records/useRecordCommands';
import { ledgerRange } from '../../domain/ledger';
import type { LedgerPeriod } from '../../domain/ledger';
import './wellness.css';

const blankExercise = (name = '', category: Exercise['category'] = '力量训练'): Exercise => ({
  name,
  category,
  sets: null,
  reps: null,
  weightKg: null,
  minutes: null,
  distanceKm: null,
});

const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
function dayHeading(day: string, today: string) {
  if (day === today) return '今天';
  if (day === offsetDay(today, -1)) return '昨天';
  const date = new Date(`${day}T12:00`);
  const label = `${date.getMonth() + 1}月${date.getDate()}日 · 周${weekdays[date.getDay()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? label : `${day.slice(0, 4)}年${label}`;
}

/** Groups in first-seen order, so callers sort first. */
function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.entries()];
}

const matches = (query: string, ...fields: string[]) =>
  !query.trim() || fields.join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

export function FitnessPage() {
  const { db, busy, today } = useApp();
  const commands = useRecordCommands();
  const [view, setView] = useState<'records' | 'library'>('records');
  const [day, setDay] = useState(today);
  const [period, setPeriod] = useState<LedgerPeriod>('week');
  const [editor, setEditor] = useState<Workout | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [catalogEditor, setCatalogEditor] = useState<ExerciseCatalogEntry | 'new' | null>(null);
  const [adding, setAdding] = useState(false);
  const [optionSearch, setOptionSearch] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = busy || saving;

  const { start, end } = ledgerRange(day, period);
  const records = db.workouts
    .filter(r => r.date >= start && r.date <= end)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const done = records.filter(r => r.status === 'done');
  const exercises = done.flatMap(r => r.exercises);
  const distribution = exerciseCategories.map(c => {
    const count = exercises.filter(e => e.category === c).length;
    return { id: c, label: c, value: count, count };
  });
  const usedCategories = exerciseCategories.filter(c =>
    db.exerciseCatalog.some(e => e.category === c),
  );
  const catalogue = db.exerciseCatalog.filter(
    e => (!category || e.category === category) && matches(search, e.name, e.bodyPart),
  );
  // Without a filter the list reads as sections; a search or chip shows one flat result list.
  const filtered = !!category || !!search.trim();
  const sections: [string, ExerciseCatalogEntry[]][] = filtered
    ? [['', catalogue]]
    : exerciseCategories
        .map(c => [c, catalogue.filter(e => e.category === c)] as [string, ExerciseCatalogEntry[]])
        .filter(([, rows]) => rows.length > 0);
  const options = exerciseLibrary.filter(e =>
    matches(optionSearch, e.name, e.category, e.bodyPart),
  );

  const startWorkout = (e: ExerciseCatalogEntry) =>
    setEditor({
      id: '',
      title: e.name,
      date: localDay(),
      status: 'done',
      durationMinutes: null,
      note: '',
      exercises: [blankExercise(e.name, e.category)],
      createdAt: '',
      updatedAt: '',
    });
  const removeWorkout = (id: string) => commands.remove('workout', id, '删除训练');
  const saveCatalog = async (input: unknown, id?: string) => {
    if (locked) return;
    setSaving(true);
    setError('');
    try {
      await commands.save(
        saveExerciseCatalog(db, input, id).db,
        id ? '编辑运动目录' : '添加运动目录',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="健身"
        subtitle={`本周期 ${done.length} 次训练 · 我的运动 ${db.exerciseCatalog.length} 项`}
      />
      <div className="segmented page-tabs">
        <button className={view === 'records' ? 'selected' : ''} onClick={() => setView('records')}>
          训练与统计
        </button>
        <button className={view === 'library' ? 'selected' : ''} onClick={() => setView('library')}>
          我的运动 · {db.exerciseCatalog.length}
        </button>
      </div>
      {view === 'records' ? (
        <>
          <PeriodPicker day={day} period={period} onDay={setDay} onPeriod={setPeriod} />
          <div className="wellness-metrics">
            <div>
              <strong>{done.length}</strong>
              <span>已完成训练</span>
            </div>
            <div>
              <strong>{done.reduce((n, r) => n + (r.durationMinutes ?? 0), 0)}</strong>
              <span>已记录分钟</span>
            </div>
            <div>
              <strong>{exercises.reduce((n, e) => n + (e.distanceKm ?? 0), 0).toFixed(1)}</strong>
              <span>累计公里</span>
            </div>
          </div>
          <DistributionCard
            title="运动类型分布"
            rows={distribution}
            format={n => n + ' 项'}
            scope="仅已完成训练，按运动项目条数统计；未填写的时长、组次和负重不估算"
          />
          <button className="primary-button" disabled={locked} onClick={() => setEditor('new')}>
            <Plus size={18} />
            记录训练
          </button>
          <div className="wellness-records">
            {groupBy(records, r => r.date).map(([date, rows]) => (
              <section className="wellness-day" key={date} aria-label={dayHeading(date, today)}>
                <h3 className="list-group-label">{dayHeading(date, today)}</h3>
                {rows.map(r => (
                  <RecordActions
                    key={r.id}
                    title={r.title}
                    disabled={locked}
                    edit={() => setEditor(r)}
                    remove={() => removeWorkout(r.id)}
                  >
                    <button className="wellness-record" onClick={() => setEditor(r)}>
                      <span>
                        <strong>{r.title}</strong>
                        <small>
                          {r.exercises.map(e => e.name).join('、')}
                          {r.durationMinutes !== null ? ` · ${r.durationMinutes} 分钟` : ''}
                        </small>
                      </span>
                      <b className={r.status === 'planned' ? 'is-planned' : undefined}>
                        {r.status === 'done' ? '已完成' : '计划'}
                      </b>
                    </button>
                  </RecordActions>
                ))}
              </section>
            ))}
            {!records.length && (
              <p className="wellness-empty">这段时间还没有训练记录，从一次散步开始也可以。</p>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="exercise-library-heading">
            <p>
              常做的运动，点一下就能记录
              <InfoTip>
                点右侧 ···
                或长按可编辑、移出；也可以告诉助手「在我的运动里添加……」。调整目录不会改动已有训练。
              </InfoTip>
            </p>
            <button
              className="black-button"
              disabled={locked}
              onClick={() => {
                setAdding(true);
                setOptionSearch('');
                setError('');
              }}
            >
              <Plus size={17} />
              添加运动
            </button>
          </div>
          <label className="search-field">
            <Search size={17} />
            <input
              className="wellness-search"
              aria-label="搜索运动"
              value={search}
              placeholder="搜索名称或部位"
              onChange={e => setSearch(e.target.value)}
            />
          </label>
          {usedCategories.length > 1 && (
            <div className="chip-row exercise-chips" role="group" aria-label="运动类型">
              {['', ...usedCategories].map(c => (
                <button
                  key={c || 'all'}
                  type="button"
                  className="chip"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  {c || '全部'}
                </button>
              ))}
            </div>
          )}
          {sections.map(([label, rows]) => (
            <section className="exercise-section" key={label || 'results'}>
              {label && <h3 className="list-group-label">{label}</h3>}
              <div className="exercise-library">
                {rows.map(e => (
                  <RecordActions
                    key={e.id}
                    title={e.name}
                    disabled={locked}
                    edit={() => setCatalogEditor(e)}
                    removeLabel="移出我的运动"
                    removeHint="仅移出目录，已保存的训练记录和统计保持不变。"
                    remove={() => commands.remove('exercise', e.id, '移出我的运动')}
                  >
                    <button disabled={locked} onClick={() => startWorkout(e)}>
                      <span>
                        <strong>{e.name}</strong>
                        <small>
                          {label
                            ? e.bodyPart || e.category
                            : [e.category, e.bodyPart].filter(Boolean).join(' · ')}
                        </small>
                      </span>
                      <span className="exercise-log" aria-hidden="true">
                        <Plus size={15} />
                        记一次
                      </span>
                    </button>
                  </RecordActions>
                ))}
              </div>
            </section>
          ))}
          {!catalogue.length && (
            <p className="wellness-empty">
              {db.exerciseCatalog.length
                ? '没有找到，换个关键词或分类试试。'
                : '还没有运动，点「添加运动」挑几项常做的。'}
            </p>
          )}
        </>
      )}
      {adding && (
        <Sheet title="添加到我的运动" close={() => setAdding(false)} saving={locked}>
          <div className="exercise-add-panel">
            <label className="search-field">
              <Search size={17} />
              <input
                className="wellness-search"
                aria-label="搜索可选运动"
                value={optionSearch}
                onChange={e => setOptionSearch(e.target.value)}
                placeholder="搜索更多运动，例如网球、登山"
              />
            </label>
            <button
              className="add-inline"
              disabled={locked}
              onClick={() => {
                setAdding(false);
                setCatalogEditor('new');
              }}
            >
              <Plus size={17} />
              自定义一个运动
            </button>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            {groupBy(options, e => e.category).map(([group, rows]) => (
              <section className="exercise-section" key={group}>
                <h3 className="list-group-label">{group}</h3>
                <div className="exercise-library">
                  {rows.map(e => {
                    const added = db.exerciseCatalog.some(
                      r => r.name.toLocaleLowerCase() === e.name.toLocaleLowerCase(),
                    );
                    return (
                      <button
                        key={e.id}
                        disabled={locked || added}
                        onClick={() =>
                          void saveCatalog({
                            name: e.name,
                            category: e.category,
                            bodyPart: e.bodyPart,
                          }).catch(e => setError(errorText(e)))
                        }
                      >
                        <span>
                          <strong>{e.name}</strong>
                          <small>{e.bodyPart}</small>
                        </span>
                        {added ? <small>已添加</small> : <Plus size={18} />}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            {!options.length && <p className="wellness-empty">参考目录里没有，可以自定义一个。</p>}
            <p className="field-hint">只加入「我的运动」，不会生成训练记录。</p>
          </div>
        </Sheet>
      )}
      {catalogEditor && (
        <Sheet
          title={catalogEditor === 'new' ? '自定义运动' : '编辑运动'}
          protectChanges
          saving={locked}
          close={() => setCatalogEditor(null)}
        >
          <CatalogForm
            entry={catalogEditor === 'new' ? undefined : catalogEditor}
            busy={locked}
            save={async input => {
              await saveCatalog(input, catalogEditor === 'new' ? undefined : catalogEditor.id);
              setCatalogEditor(null);
            }}
          />
        </Sheet>
      )}
      {editor && (
        <Sheet
          title={editor === 'new' || !editor.id ? '记录训练' : '编辑训练'}
          protectChanges
          saving={locked}
          close={() => setEditor(null)}
        >
          <WorkoutForm
            catalog={db.exerciseCatalog}
            record={editor === 'new' ? undefined : editor}
            busy={locked}
            save={async input => {
              const saved = saveWorkout(
                db,
                input,
                editor === 'new' ? undefined : editor.id || undefined,
              );
              await commands.save(saved.db, '保存训练');
              setEditor(null);
            }}
            remove={
              editor !== 'new' && editor.id
                ? async () => {
                    await removeWorkout(editor.id);
                    setEditor(null);
                  }
                : undefined
            }
          />
        </Sheet>
      )}
    </>
  );
}
function CatalogForm({
  entry,
  busy,
  save,
}: {
  entry?: ExerciseCatalogEntry;
  busy: boolean;
  save: (input: unknown) => Promise<void>;
}) {
  const [category, setCategory] = useState<Exercise['category']>(entry?.category ?? '其他运动'),
    [error, setError] = useState('');
  return (
    <DraftForm
      className="record-form"
      onSubmit={async e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError('');
        try {
          await save(
            exerciseCatalogInput.parse({
              name: f.get('name'),
              category,
              bodyPart: f.get('bodyPart'),
            }),
          );
        } catch (e) {
          setError(errorText(e));
        }
      }}
    >
      <label>
        运动名称
        <input name="name" required maxLength={160} defaultValue={entry?.name} />
      </label>
      <ChoicePicker
        label="运动分类"
        value={category}
        onChange={v => setCategory(v as Exercise['category'])}
        options={exerciseCategories.map(c => ({ id: c, label: c }))}
      />
      <label>
        身体部位或用途（选填）
        <input
          name="bodyPart"
          maxLength={30}
          defaultValue={entry?.bodyPart ?? ''}
          placeholder="例如胸部、心肺、放松"
        />
      </label>
      <p className="field-hint">只改「我的运动」，已有训练的名称、分类和统计不变。</p>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        保存运动
      </button>
    </DraftForm>
  );
}
function WorkoutForm({
  record,
  busy,
  save,
  remove,
  catalog,
}: {
  catalog: ExerciseCatalogEntry[];
  record?: Workout;
  busy: boolean;
  save: (input: unknown) => Promise<void>;
  remove?: () => Promise<void>;
}) {
  const [items, setItems] = useState<Exercise[]>(record?.exercises ?? [blankExercise()]),
    [status, setStatus] = useState(record?.status ?? 'done'),
    [search, setSearch] = useState(''),
    [error, setError] = useState(''),
    [confirm, setConfirm] = useState(false);
  const patch = (index: number, value: Partial<Exercise>) =>
    setItems(items.map((e, i) => (i === index ? { ...e, ...value } : e)));
  return (
    <DraftForm
      draftValue={items}
      className="record-form"
      onSubmit={async e => {
        e.preventDefault();
        setError('');
        const f = new FormData(e.currentTarget);
        try {
          await save(
            workoutInput.parse({
              title: f.get('title'),
              date: f.get('date'),
              status,
              durationMinutes: f.get('duration') ? Number(f.get('duration')) : null,
              note: f.get('note'),
              exercises: items,
            }),
          );
        } catch (err) {
          setError(errorText(err));
        }
      }}
    >
      <label>
        训练名称
        <input
          name="title"
          aria-label="训练名称"
          required
          maxLength={160}
          defaultValue={record?.title ?? '今日训练'}
        />
      </label>
      <div className="form-grid">
        <label>
          训练日期
          <input
            name="date"
            aria-label="训练日期"
            type="date"
            required
            defaultValue={record?.date ?? localDay()}
          />
        </label>
        <label>
          总时长（分钟，选填）
          <input
            name="duration"
            type="number"
            step="0.1"
            min="0.1"
            max="1440"
            defaultValue={record?.durationMinutes ?? ''}
          />
        </label>
      </div>
      <ChoicePicker
        label="训练状态"
        value={status}
        onChange={v => setStatus(v as 'planned' | 'done')}
        options={[
          { id: 'done', label: '已完成' },
          { id: 'planned', label: '训练计划' },
        ]}
      />
      <label>
        从运动库添加
        <input
          value={search}
          placeholder="如卧推、慢跑、拉伸"
          onChange={e => setSearch(e.target.value)}
        />
      </label>
      {search && (
        <div className="exercise-suggestions">
          {catalog
            .filter(e => `${e.name}${e.bodyPart}`.includes(search))
            .slice(0, 16)
            .map(e => (
              <button
                key={e.id}
                type="button"
                onClick={() => {
                  setItems(
                    items.length === 1 && !items[0].name
                      ? [blankExercise(e.name, e.category)]
                      : [...items, blankExercise(e.name, e.category)],
                  );
                  setSearch('');
                }}
              >
                {e.name} · {e.category}
              </button>
            ))}
        </div>
      )}
      {items.map((item, index) => (
        <fieldset className="exercise-editor" key={index}>
          <legend>运动 {index + 1}</legend>
          <label>
            运动名称
            <input
              aria-label={`运动${index + 1}名称`}
              value={item.name}
              required
              maxLength={160}
              onChange={e => patch(index, { name: e.target.value })}
            />
          </label>
          <ChoicePicker
            label={`运动${index + 1}分类`}
            value={item.category}
            options={exerciseCategories.map(c => ({ id: c, label: c }))}
            onChange={v => patch(index, { category: v as Exercise['category'] })}
          />
          <div className="form-grid">
            {(
              [
                ['sets', '组数'],
                ['reps', '每组次数'],
                ['weightKg', '每次负重 kg'],
                ['minutes', '运动分钟'],
                ['distanceKm', '距离 km'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={`运动${index + 1}${label}`}
                  inputMode="decimal"
                  type="number"
                  min="0.01"
                  step={key === 'sets' || key === 'reps' ? '1' : '0.01'}
                  value={item[key] ?? ''}
                  onChange={e =>
                    patch(index, { [key]: e.target.value === '' ? null : Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            className="text-button"
            disabled={items.length === 1}
            onClick={() => setItems(items.filter((_, i) => i !== index))}
          >
            <Trash2 size={15} />
            移除此项目
          </button>
        </fieldset>
      ))}
      <button
        className="add-inline"
        type="button"
        disabled={items.length >= 80}
        onClick={() => setItems([...items, blankExercise()])}
      >
        <Plus size={16} />
        添加自定义运动
      </button>
      <p className="field-hint">只填已知的指标即可；同一动作的组次不同，可分成多行。</p>
      <label>
        备注
        <textarea name="note" maxLength={2000} defaultValue={record?.note ?? ''} />
      </label>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        保存训练
      </button>
      {remove && (
        <button
          type="button"
          className="delete-button"
          disabled={busy}
          onClick={async () => {
            if (!confirm) {
              setConfirm(true);
              return;
            }
            try {
              await remove();
            } catch (e) {
              setError(errorText(e));
            }
          }}
        >
          {confirm ? '确认删除这次训练' : '删除训练记录'}
        </button>
      )}
    </DraftForm>
  );
}
