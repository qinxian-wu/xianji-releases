import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { newId } from '../../domain/domain';
import { toggleCheck } from '../../domain/rhythm';
import { Sheet } from '../../ui/Sheet';
import { DraftForm } from '../../ui/draftState';
import { FocusNative, focusNativeAvailable } from '../focus/focusNative';
import { previewBowl, useMeditation } from './MeditationController';
import { Card, Confirm, ErrorNotice, useRhythmActions } from './shared';

export function RestoreBoard() {
  const c = useRhythmActions(),
    meditation = useMeditation();
  const [editing, setEditing] = useState<{
      list: 'careItems' | 'avoidItems';
      id: string;
      title: string;
      hint: string;
    } | null>(null),
    [removing, setRemoving] = useState<{ list: 'careItems' | 'avoidItems'; id: string } | null>(
      null,
    ),
    [stop, setStop] = useState(false);
  const ids = c.r.checks.find(x => x.date === c.app.today)?.ids ?? [];
  const seconds = meditation.active ? meditation.remaining : c.r.meditation.minutes * 60;
  const phaseSecond = (c.r.meditation.minutes * 60 - meditation.remaining) % 12;
  const animationDelay = useMemo(
    () => `-${((Date.now() - (c.r.meditation.session?.startedAt ?? Date.now())) / 1000) % 12}s`,
    [c.r.meditation.session?.id, meditation.active],
  );
  const phase = !meditation.active
    ? '给自己一小段安静'
    : phaseSecond < 4
      ? '缓缓吸气'
      : phaseSecond < 6
        ? '轻停感受'
        : '慢慢呼气';
  return (
    <>
      <Card
        title="今日低刺激回血"
        subtitle={`${c.app.today} · 没全做到也没关系，明天继续照顾好自己。`}
        action={
          <button
            className="text-button"
            onClick={() => setEditing({ list: 'careItems', id: newId(), title: '', hint: '' })}
          >
            ＋ 项目
          </button>
        }
      >
        <div className="care-list">
          {c.r.careItems.map(item => {
            const checked = ids.includes(item.id);
            return (
              <div className="care-row" key={item.id}>
                <button
                  className="care-toggle"
                  aria-pressed={checked}
                  disabled={c.saving}
                  onClick={() =>
                    void c.act(() =>
                      c.save(db => toggleCheck(db, c.app.today, item.id), '温和回血打卡'),
                    )
                  }
                >
                  <span aria-hidden="true">{checked && <Check size={13} strokeWidth={3} />}</span>
                  <div>
                    <strong>{item.title}</strong>
                    {item.hint && <small>{item.hint}</small>}
                  </div>
                </button>
                <button
                  className="text-button"
                  aria-label={`管理 ${item.title}`}
                  onClick={() => setEditing({ list: 'careItems', ...item })}
                >
                  编辑
                </button>
              </div>
            );
          })}
        </div>
      </Card>
      <Card
        title="呼吸冥想"
        subtitle="4 秒吸气 · 2 秒轻停 · 6 秒呼气。跟不上时，回到自然呼吸就好。"
      >
        <div className="duration-options">
          {([5, 10, 15] as const).map(minutes => (
            <button
              key={minutes}
              aria-pressed={c.r.meditation.minutes === minutes}
              disabled={meditation.active || c.saving}
              onClick={() =>
                void c.act(() =>
                  c.change(r => {
                    r.meditation.minutes = minutes;
                  }, '设置冥想时长'),
                )
              }
            >
              {minutes} 分钟
            </button>
          ))}
        </div>
        <div className={`breathing-space${meditation.active ? ' is-breathing' : ''}`}>
          <div className="breathing-ring" style={{ animationDelay }} />
          <div className="breathing-caption">
            <strong className="num" role="timer" aria-label="冥想剩余时间">
              {String(Math.floor(seconds / 60)).padStart(2, '0')}:
              {String(seconds % 60).padStart(2, '0')}
            </strong>
            <span>{phase}</span>
          </div>
        </div>
        <label className="rhythm-check">
          <input
            type="checkbox"
            checked={c.r.meditation.keepAwake}
            disabled={c.saving}
            onChange={e =>
              void c.act(() =>
                c.change(r => {
                  r.meditation.keepAwake = e.target.checked;
                }, '设置冥想常亮'),
              )
            }
          />
          冥想时保持屏幕常亮
        </label>
        <label className="rhythm-check">
          <input
            type="checkbox"
            checked={c.r.meditation.vibrate}
            disabled={c.saving}
            onChange={e =>
              void c.act(() =>
                c.change(r => {
                  r.meditation.vibrate = e.target.checked;
                }, '设置冥想震动'),
              )
            }
          />
          结束时轻微震动
        </label>
        <div className="meditation-actions">
          <button
            className="primary-button"
            disabled={c.saving || c.app.demo}
            onClick={() => (meditation.active ? setStop(true) : void c.act(meditation.start))}
          >
            {meditation.active ? '结束本次冥想' : '开始冥想'}
          </button>
          <div className="meditation-secondary">
            <button onClick={() => void c.act(previewBowl)}>试音</button>
            {focusNativeAvailable() && (
              <button
                onClick={() =>
                  void c.act(async () => {
                    await FocusNative.requestNotifications();
                    if (!meditation.exact) await FocusNative.openPermission({ kind: 'exact' });
                  })
                }
              >
                结束提醒设置
              </button>
            )}
          </div>
        </div>
        {!meditation.exact && (
          <p className="field-hint">
            系统尚未允许精确闹钟，后台结束提示可能延迟；倒计时仍按实际经过时间恢复。
          </p>
        )}
        <p className="field-hint">
          完整结束后，按结束时刻点亮晨间（15:00 前）或晚间冥想。提前结束不会自动打卡。
        </p>
        <ErrorNotice error={meditation.error || c.error} />
      </Card>
      <Card
        title="Not-To-Do · 舍弃清单"
        subtitle="主动少做一点，是在照顾自己。"
        action={
          <button
            className="text-button"
            onClick={() => setEditing({ list: 'avoidItems', id: newId(), title: '', hint: '' })}
          >
            ＋ 一条
          </button>
        }
      >
        <div className="care-list">
          {c.r.avoidItems.map(item => {
            const checked = ids.includes(item.id);
            return (
              <div className="care-row" key={item.id}>
                <button
                  className="care-toggle"
                  aria-pressed={checked}
                  disabled={c.saving}
                  onClick={() =>
                    void c.act(() =>
                      c.save(db => toggleCheck(db, c.app.today, item.id), '守住今日边界'),
                    )
                  }
                >
                  <span aria-hidden="true">{checked && <Check size={13} strokeWidth={3} />}</span>
                  <div>
                    <strong>{item.title}</strong>
                    <small>{checked ? '今日已守住' : '轻点记下今日已守住'}</small>
                  </div>
                </button>
                <button
                  className="text-button"
                  aria-label={`管理 ${item.title}`}
                  onClick={() => setEditing({ list: 'avoidItems', ...item })}
                >
                  编辑
                </button>
              </div>
            );
          })}
        </div>
      </Card>
      {editing && (
        <Sheet
          title={editing.list === 'careItems' ? '编辑回血项目' : '编辑舍弃清单'}
          close={() => setEditing(null)}
          protectChanges
          saving={c.saving}
        >
          <DraftForm
            className="rhythm-form"
            onSubmit={e => {
              e.preventDefault();
              void c.act(async () => {
                await c.change(r => {
                  const { list, ...item } = editing;
                  r[list] = [...r[list].filter(x => x.id !== item.id), item];
                }, '保存温和清单');
                setEditing(null);
              });
            }}
          >
            <label>
              名称
              <textarea
                aria-label="温和清单名称"
                value={editing.title}
                maxLength={300}
                required
                onChange={e => setEditing({ ...editing, title: e.target.value })}
              />
            </label>
            <label>
              提示
              <input
                aria-label="温和清单提示"
                maxLength={1000}
                value={editing.hint}
                onChange={e => setEditing({ ...editing, hint: e.target.value })}
              />
            </label>
            <ErrorNotice error={c.error} />
            <button className="primary-button" disabled={c.saving}>
              保存项目
            </button>
            <button
              type="button"
              className="delete-button"
              onClick={() => setRemoving({ list: editing.list, id: editing.id })}
            >
              删除项目
            </button>
          </DraftForm>
        </Sheet>
      )}
      {removing && (
        <Confirm
          title="删除这个项目？"
          close={() => setRemoving(null)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.change(r => {
                r[removing.list] = r[removing.list].filter(x => x.id !== removing.id);
              }, '删除温和清单项目');
              setRemoving(null);
              setEditing(null);
            })
          }
        >
          项目删除后历史打卡和已有日记快照仍保留。
        </Confirm>
      )}
      {stop && (
        <Confirm
          title="结束这段安静时间？"
          close={() => setStop(false)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await meditation.stop();
              setStop(false);
            })
          }
        >
          可以按自己的节奏停下来，本次不会自动打卡。
        </Confirm>
      )}
    </>
  );
}
