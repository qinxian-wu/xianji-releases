import { useState } from 'react';
import { money, parseYuan } from '../../domain/domain';
import { addRhythmEntry, financeSummary, rhythmOf } from '../../domain/rhythm';
import type { Rhythm } from '../../domain/rhythmSchema';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { DraftForm } from '../../ui/draftState';
import { Sheet } from '../../ui/Sheet';
import { Card, Confirm, ErrorNotice, useRhythmActions } from './shared';

const ratios = [
  { id: '0.5', label: '1:0.5 · 熟练复用' },
  { id: '1', label: '1:1 · 常规备课' },
  { id: '2', label: '1:2 · 深度备课' },
];
const num = (n: number) => Number(n.toFixed(2));
const budgetFields = {
  rent: '房租',
  utilities: '水电 + 网费',
  food: '饮食 + 水果',
  shopping: '日常购物',
  hourlyRate: '家教时薪',
  safety: '安全结余线目标',
} as const;
export function FinanceBoard() {
  const c = useRhythmActions(),
    summary = financeSummary(c.app.db, c.app.today);
  const [editor, setEditor] = useState<'budget' | 'entry' | 'list' | null>(null),
    [reset, setReset] = useState<'month' | 'week' | null>(null),
    [savingYuan, setSavingYuan] = useState('300');
  const last = (c.app.db.operationHistory ?? []).find(
    o => o.state === 'applied' && o.label === '节律快捷收支',
  );
  const balancePercent = Math.min(100, (summary.balanceCents / c.r.budget.safety) * 100);
  const progressPercent = Math.max(0, Math.min(100, (summary.netCents / c.r.budget.safety) * 100));
  const hoursSaved = (Math.max(0, Number(savingYuan) || 0) * 100) / c.r.budget.hourlyRate;
  async function quick(minutes: number) {
    await c.save(
      db =>
        addRhythmEntry(db, {
          type: 'lesson',
          minutes,
          amountCents: Math.round((rhythmOf(db).budget.hourlyRate * minutes) / 60),
          date: c.app.today,
          title: `授课 ${minutes / 60} 小时`,
        }),
      '节律快捷收支',
    );
  }
  return (
    <>
      <Card
        title="财务止血看板"
        subtitle="把账算清楚，也给生活留一点余地。"
        action={
          <button className="text-button" onClick={() => setEditor('budget')}>
            预算设置
          </button>
        }
      >
        <div className="finance-hero">
          <span>本月累计净收入</span>
          <strong className="num">¥{money(summary.netCents)}</strong>
          <small>本月已授课 {num(summary.monthHours)} 小时</small>
        </div>
        <div
          className="finance-progress"
          role="progressbar"
          aria-label="安全结余进度"
          aria-valuemin={0}
          aria-valuemax={c.r.budget.safety / 100}
          aria-valuenow={Math.max(0, Math.min(c.r.budget.safety, summary.netCents)) / 100}
        >
          <i style={{ width: `${progressPercent}%` }} />
          <b style={{ left: `${balancePercent}%` }} />
        </div>
        <div className="finance-marks">
          <span>平衡线 ¥{money(summary.balanceCents)}</span>
          <span>安全线 ¥{money(c.r.budget.safety)}</span>
        </div>
        <div className="finance-status">
          <p>
            {summary.netCents >= summary.balanceCents
              ? `已越过止血线，结余 +¥${money(summary.netCents - summary.balanceCents)}`
              : `距离止血线还差 ¥${money(summary.balanceCents - summary.netCents)}，约需授课 ${num(summary.remainingHours)} 小时`}
          </p>
          <p className="field-hint">
            {summary.netCents >= c.r.budget.safety
              ? '已到达安全线，可以安心留白。'
              : `距离安全线还差 ¥${money(c.r.budget.safety - summary.netCents)}`}
          </p>
        </div>
        <div className="finance-primary-actions">
          <button
            className="black-button"
            disabled={c.saving}
            onClick={() => void c.act(() => quick(60))}
          >
            +1h 授课
          </button>
          <button
            className="black-button"
            disabled={c.saving}
            onClick={() => void c.act(() => quick(120))}
          >
            +2h 授课
          </button>
        </div>
        <div className="finance-secondary-actions">
          <button className="secondary-button" onClick={() => setEditor('entry')}>
            自定义收支
          </button>
          <button className="secondary-button" onClick={() => setEditor('list')}>
            本月流水
          </button>
        </div>
        <div className="finance-utility-actions">
          <button
            className="text-button"
            disabled={!last || c.saving}
            onClick={() => void c.act(() => c.app.undoOperation(last!.id))}
          >
            撤销上一笔
          </button>
          <button className="text-button" onClick={() => setReset('month')}>
            开启新月
          </button>
        </div>
        <p className="field-hint">
          收入读取现有账本，辅导到账只计一次；仅扣除本看板登记的计划外支出，日常预算不重复扣。已在辅导记录的课时无需再点快捷授课。
        </p>
        <ErrorNotice error={c.error} />
      </Card>
      <Card
        title="每周防透支"
        subtitle={`本周授课 ${num(summary.weekHours)}h · 含备课总投入 ${num(summary.totalHours)}h`}
        action={
          <button className="text-button" onClick={() => setReset('week')}>
            新的一周
          </button>
        }
      >
        <ChoicePicker
          label="授课与备课比"
          value={String(c.r.budget.prepRatio)}
          options={ratios}
          disabled={c.saving}
          onChange={value =>
            void c.act(() =>
              c.change(r => {
                r.budget.prepRatio = Number(value) as 0.5 | 1 | 2;
              }, '调整备课比'),
            )
          }
        />
        <p className={`rhythm-level level-${summary.level}`}>
          {summary.level === 'over'
            ? '本周已经投入很多了。社交电量消耗较大，建议推掉非必要加课，守住静音日。'
            : summary.level === 'ideal'
              ? '已达到本周最理想赚钱区间，可以安心收尾、留时间给自己。'
              : '节奏从容，保持集中排课，留出每周 2 天纯静音日。'}
        </p>
      </Card>
      <Card title="省钱换时间" subtitle="少一点开销，多一点不被打扰的时间。">
        <label className="rhythm-inline">
          计划少花（元）
          <input
            aria-label="计划少花金额"
            type="number"
            min="0"
            max="100000"
            step="1"
            value={savingYuan}
            onChange={e => setSavingYuan(e.target.value)}
          />
        </label>
        <input
          aria-label="省钱金额滑块"
          type="range"
          min="0"
          max="3000"
          step="50"
          value={Math.min(3000, Number(savingYuan) || 0)}
          onChange={e => setSavingYuan(e.target.value)}
        />
        <p className="finance-redeem-summary">
          少花 <strong>¥{num(Math.max(0, Number(savingYuan) || 0))}</strong>，相当于少上{' '}
          <strong>{num(hoursSaved)} 小时</strong>家教课；按当前 1:{c.r.budget.prepRatio}{' '}
          备课比算，为自己赎回 <strong>{num(hoursSaved * (1 + c.r.budget.prepRatio))} 小时</strong>
          安静时间。
        </p>
      </Card>
      {editor === 'budget' && <BudgetEditor close={() => setEditor(null)} />}
      {editor === 'entry' && <EntryEditor close={() => setEditor(null)} />}
      {editor === 'list' && (
        <Sheet title="本月流水" close={() => setEditor(null)}>
          <div className="rhythm-form">
            <p className="field-hint">可在原账本编辑或删除；更正后看板自动更新。</p>
            {summary.monthRows.length ? (
              [...summary.monthRows].reverse().map(t => (
                <div className="rhythm-list-row" key={t.id}>
                  <div>
                    <strong>{t.title}</strong>
                    <small>
                      {t.date} · {t.category}
                    </small>
                  </div>
                  <b>
                    {t.kind === 'income' ? '+' : '−'}¥{money(t.amountCents)}
                  </b>
                </div>
              ))
            ) : (
              <p>还没有流水，慢慢来。</p>
            )}
          </div>
        </Sheet>
      )}
      {reset && (
        <Confirm
          title={reset === 'month' ? '开启新月统计？' : '重新开始本周统计？'}
          close={() => setReset(null)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.change(r => {
                const marker = { day: c.app.today, at: new Date().toISOString() };
                if (reset === 'month') r.monthResets.push(marker);
                else r.weekResets.push(marker);
              }, '重置节律统计起点');
              setReset(null);
            })
          }
        >
          将从现在重新累计{reset === 'month' ? '月度收入与本周课时' : '本周课时'}
          ，预算和历史流水保留。自然周从周一开始，跨月会自动按新月份统计。
        </Confirm>
      )}
    </>
  );
}
function BudgetEditor({ close }: { close: () => void }) {
  const c = useRhythmActions(),
    [values, setValues] = useState(() =>
      Object.fromEntries(
        Object.keys(budgetFields).map(k => [
          k,
          String(c.r.budget[k as keyof typeof budgetFields] / 100),
        ]),
      ),
    );
  return (
    <Sheet title="预算与目标" close={close} protectChanges saving={c.saving}>
      <DraftForm
        className="rhythm-form"
        onSubmit={e => {
          e.preventDefault();
          void c.act(async () => {
            const parsed = Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                key,
                value.trim() === '0' ? 0 : parseYuan(value),
              ]),
            );
            await c.change(r => {
              r.budget = { ...r.budget, ...parsed };
            }, '保存节律预算');
            close();
          });
        }}
      >
        {Object.entries(budgetFields).map(([key, label]) => (
          <label key={key}>
            {label}（元）
            <input
              aria-label={label}
              inputMode="decimal"
              value={values[key]}
              required
              onChange={e => setValues({ ...values, [key]: e.target.value })}
            />
          </label>
        ))}
        <ErrorNotice error={c.error} />
        <button className="primary-button" disabled={c.saving}>
          保存预算
        </button>
      </DraftForm>
    </Sheet>
  );
}
function EntryEditor({ close }: { close: () => void }) {
  const c = useRhythmActions(),
    [type, setType] = useState<Rhythm['entries'][number]['type']>('lesson'),
    [hours, setHours] = useState('1'),
    [amount, setAmount] = useState(String(c.r.budget.hourlyRate / 100)),
    [date, setDate] = useState(c.app.today),
    [title, setTitle] = useState('');
  return (
    <Sheet title="自定义收支" close={close} protectChanges saving={c.saving}>
      <DraftForm
        className="rhythm-form"
        onSubmit={e => {
          e.preventDefault();
          void c.act(async () => {
            await c.save(
              db =>
                addRhythmEntry(db, {
                  type,
                  minutes: type === 'lesson' ? Math.round(Number(hours) * 60) : 0,
                  amountCents: parseYuan(amount),
                  date,
                  title:
                    title.trim() ||
                    (type === 'lesson'
                      ? '家教授课收入'
                      : type === 'extra'
                        ? '额外计划外支出'
                        : '其他收入'),
                }),
              '节律快捷收支',
            );
            close();
          });
        }}
      >
        <ChoicePicker
          label="收支类型"
          value={type}
          options={[
            { id: 'lesson', label: '家教授课收入' },
            { id: 'income', label: '其他收入' },
            { id: 'extra', label: '额外计划外支出' },
          ]}
          onChange={v => setType(v as typeof type)}
        />
        {type === 'lesson' && (
          <label>
            授课小时
            <input
              aria-label="授课小时"
              type="number"
              min="0.0167"
              max="24"
              step="any"
              value={hours}
              onChange={e => {
                setHours(e.target.value);
                setAmount(
                  (Math.round(Number(e.target.value) * c.r.budget.hourlyRate) / 100).toFixed(2),
                );
              }}
              required
            />
          </label>
        )}
        <label>
          金额（元）
          <input
            aria-label="收支金额"
            inputMode="decimal"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            required
          />
        </label>
        <label>
          日期
          <input
            aria-label="收支日期"
            type="date"
            max={c.app.today}
            value={date}
            onChange={e => setDate(e.target.value)}
            required
          />
        </label>
        <label>
          备注名称
          <input
            aria-label="收支名称"
            maxLength={160}
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
        </label>
        <ErrorNotice error={c.error} />
        <button className="primary-button" disabled={c.saving}>
          保存收支
        </button>
      </DraftForm>
    </Sheet>
  );
}
