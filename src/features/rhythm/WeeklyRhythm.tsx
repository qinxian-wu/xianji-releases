import { useState } from 'react';
import { useNavigation } from '../../app/NavigationContext';
import { newId, offsetDay } from '../../domain/domain';
import { applyDayTemplate, dayPlan, updateRhythm, weekStart } from '../../domain/rhythm';
import { categoryLabels, kindLabels } from '../../domain/rhythmTemplates';
import type { RhythmBlock, RhythmKind } from '../../domain/rhythmSchema';
import { rhythmBlockSchema } from '../../domain/rhythmSchema';
import { Sheet } from '../../ui/Sheet';
import { DraftForm } from '../../ui/draftState';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { useOptionalFocus } from '../focus/FocusController';
import { Card, Confirm, ErrorNotice, useRhythmActions } from './shared';

const blockMinutes = (block: RhythmBlock) => {
  const [sh, sm] = block.start.split(':').map(Number);
  const [eh, em] = block.end.split(':').map(Number);
  return Math.max(5, Math.min(180, eh * 60 + em - (sh * 60 + sm)));
};

export function WeeklyRhythm() {
  const c = useRhythmActions(),
    nav = useNavigation(),
    focus = useOptionalFocus(),
    [date, setDate] = useState(c.app.today),
    [week, setWeek] = useState(weekStart(c.app.today));
  const [template, setTemplate] = useState<RhythmKind | null>(null),
    [editing, setEditing] = useState<RhythmBlock | null>(null),
    [removing, setRemoving] = useState('');
  const plan = dayPlan(c.app.db, date);
  const saveBlocks = (edit: (blocks: RhythmBlock[]) => RhythmBlock[], label: string) =>
    c.save(db => {
      const current = dayPlan(db, date);
      return updateRhythm(db, r => {
        r.days = [
          ...r.days.filter(d => d.date !== date),
          {
            ...current,
            blocks: edit(current.blocks).sort((a, b) => a.start.localeCompare(b.start)),
          },
        ];
      });
    }, label);
  return (
    <Card title="一周生活节律" subtitle="集中排课，给独处留下完整的时间。">
      <div className="week-controls">
        <button
          aria-label="上一周"
          onClick={() => {
            const next = offsetDay(week, -7);
            setWeek(next);
            setDate(next);
          }}
        >
          ‹ 上周
        </button>
        <button
          onClick={() => {
            setWeek(weekStart(c.app.today));
            setDate(c.app.today);
          }}
        >
          回到今天
        </button>
        <button
          aria-label="下一周"
          onClick={() => {
            const next = offsetDay(week, 7);
            setWeek(next);
            setDate(next);
          }}
        >
          下周 ›
        </button>
      </div>
      <div className="rhythm-week">
        {Array.from({ length: 7 }, (_, i) => {
          const day = offsetDay(week, i),
            type = dayPlan(c.app.db, day).kind;
          return (
            <button
              key={day}
              className={`${day === date ? 'selected' : ''} ${day === c.app.today ? 'is-today' : ''}`}
              aria-pressed={day === date}
              aria-label={`${day} ${kindLabels[type]}`}
              onClick={() => setDate(day)}
            >
              <span>{'一二三四五六日'[i]}</span>
              <strong>{Number(day.slice(8))}</strong>
              <small className={`kind-${type}`}>
                {type === 'quiet' ? '静音' : type === 'light' ? '轻课' : '主力'}
              </small>
              <i aria-hidden="true" className={day === c.app.today ? 'today-dot' : ''} />
            </button>
          );
        })}
      </div>
      <div className="rhythm-day-heading">
        <h3>
          {date} · {kindLabels[plan.kind]}
        </h3>
        <p className="field-hint">模板是参考，留白和调整都可以。</p>
      </div>
      <ChoicePicker
        label="套用日模板"
        value={plan.kind}
        options={Object.entries(kindLabels).map(([id, label]) => ({ id, label }))}
        onChange={v => setTemplate(v as RhythmKind)}
      />
      <div className="rhythm-timeline">
        {plan.blocks.map(block => (
          <div
            key={block.id}
            className={`rhythm-block block-${block.category}${block.done ? ' is-done' : ''}`}
          >
            <button
              className="block-toggle"
              aria-pressed={block.done}
              aria-label={`${block.done ? '取消完成' : '完成'} ${block.title}`}
              disabled={c.saving}
              onClick={() =>
                void c.act(() =>
                  saveBlocks(
                    blocks => blocks.map(b => (b.id === block.id ? { ...b, done: !b.done } : b)),
                    '更新日程块完成状态',
                  ),
                )
              }
            >
              <time>
                {block.start}–{block.end}
              </time>
              <strong>{block.title}</strong>
              {block.hint && <small>{block.hint}</small>}
            </button>
            <div className="rhythm-block-footer">
              <em>
                {categoryLabels[block.category]} · {block.done ? '已完成' : '轻点完成'}
              </em>
              <div className="rhythm-block-actions">
                {!block.done && (block.category === 'anchor' || /冥想/.test(block.title)) && (
                  <button
                    onClick={() => {
                      const matched = /\b(5|10|15)\s*(?:分钟|min)/i.exec(block.title);
                      const mins = matched ? (Number(matched[1]) as 5 | 10 | 15) : null;
                      if (mins && c.r.meditation.session?.status !== 'active') {
                        void c.act(() =>
                          c.change(r => {
                            r.meditation.minutes = mins;
                          }, '按节律块同步冥想时长'),
                        );
                      }
                      nav.setRhythmSection('restore');
                    }}
                  >
                    去冥想
                  </button>
                )}
                {!block.done && block.category === 'work' && /授课/.test(block.title) && (
                  <button onClick={() => nav.setRhythmSection('overview')}>记课时</button>
                )}
                {!block.done && block.category === 'work' && c.app.modules.focus && focus && (
                  <button
                    onClick={() => {
                      focus.openPrefilledEditor({
                        title: block.title,
                        durationMinutes: blockMinutes(block),
                        note: block.hint,
                      });
                      nav.setTab('focus');
                    }}
                  >
                    去专注
                  </button>
                )}
                <button onClick={() => setEditing(block)} aria-label={`编辑 ${block.title}`}>
                  编辑
                </button>
                <button onClick={() => setRemoving(block.id)} aria-label={`删除 ${block.title}`}>
                  删除
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <button
        className="text-button"
        onClick={() =>
          setEditing({
            id: newId(),
            start: '09:00',
            end: '10:00',
            title: '',
            hint: '',
            category: 'daily',
            done: false,
          })
        }
      >
        ＋ 添加日程块
      </button>
      <ErrorNotice error={c.error} />
      {template && (
        <Confirm
          title="替换这一天的时间表？"
          close={() => setTemplate(null)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.save(db => applyDayTemplate(db, date, template), '套用日模板');
              setTemplate(null);
            })
          }
        >
          将套用「{kindLabels[template]}」，替换 {date}{' '}
          的日程块和完成状态，其他日期保留。可在操作记录中撤销。
        </Confirm>
      )}
      {removing && (
        <Confirm
          title="删除这个日程块？"
          close={() => setRemoving('')}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await saveBlocks(blocks => blocks.filter(b => b.id !== removing), '删除日程块');
              setRemoving('');
            })
          }
        >
          只删除这一天的日程块。
        </Confirm>
      )}
      {editing && (
        <Sheet title="编辑日程块" close={() => setEditing(null)} protectChanges saving={c.saving}>
          <DraftForm
            className="rhythm-form"
            onSubmit={e => {
              e.preventDefault();
              void c.act(async () => {
                const block = rhythmBlockSchema.parse(editing);
                await saveBlocks(
                  blocks => [...blocks.filter(b => b.id !== block.id), block],
                  '保存日程块',
                );
                setEditing(null);
              });
            }}
          >
            <div className="rhythm-columns">
              <label>
                开始时间
                <input
                  aria-label="日程块开始时间"
                  type="time"
                  required
                  value={editing.start}
                  onChange={e => setEditing({ ...editing, start: e.target.value })}
                />
              </label>
              <label>
                结束时间
                <input
                  aria-label="日程块结束时间"
                  type="time"
                  required
                  value={editing.end}
                  onChange={e => setEditing({ ...editing, end: e.target.value })}
                />
              </label>
            </div>
            <label>
              事项标题
              <input
                aria-label="日程块标题"
                required
                maxLength={300}
                value={editing.title}
                onChange={e => setEditing({ ...editing, title: e.target.value })}
              />
            </label>
            <label>
              温和提示
              <textarea
                aria-label="日程块提示"
                maxLength={1000}
                value={editing.hint}
                onChange={e => setEditing({ ...editing, hint: e.target.value })}
              />
            </label>
            <ChoicePicker
              label="日程块类别"
              value={editing.category}
              options={Object.entries(categoryLabels).map(([id, label]) => ({ id, label }))}
              onChange={v => setEditing({ ...editing, category: v as RhythmBlock['category'] })}
            />
            <ErrorNotice error={c.error} />
            <button className="primary-button" disabled={c.saving}>
              保存日程块
            </button>
          </DraftForm>
        </Sheet>
      )}
    </Card>
  );
}
