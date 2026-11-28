import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { localDay, newId } from '../../domain/domain';
import { rhythmOf, updateRhythm } from '../../domain/rhythm';
import type { Rhythm } from '../../domain/rhythmSchema';
import { Sheet } from '../../ui/Sheet';
import { DraftForm } from '../../ui/draftState';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { Card, Confirm, ErrorNotice, useRhythmActions } from './shared';

const frequencies = [
  { id: 'always', label: '每次冷启动都弹出' },
  { id: 'daily', label: '每天首次打开弹出' },
  { id: 'off', label: '暂时关闭' },
];
const colors = [
  { id: 'yellow', label: '淡黄' },
  { id: 'sage', label: '鼠尾草绿' },
  { id: 'peach', label: '暖桃' },
  { id: 'lilac', label: '淡紫' },
];
export function AnchorFrequency() {
  const c = useRhythmActions();
  return (
    <div className="rhythm-form">
      <ChoicePicker
        label="醒目小纸条弹出频率"
        value={c.r.popup}
        options={frequencies}
        disabled={c.saving}
        onChange={value =>
          void c.act(() =>
            c.change(r => {
              r.popup = value as Rhythm['popup'];
            }, '设置纸条弹出频率'),
          )
        }
      />
      <ErrorNotice error={c.error} />
    </div>
  );
}
export function AnchorPopup() {
  const app = useApp(),
    nav = useNavigation(),
    seen = useRef(false),
    [open, setOpen] = useState(false),
    [error, setError] = useState('');
  const r = rhythmOf(app.db);
  useEffect(() => {
    if (!app.loaded || app.demo || seen.current || !app.modules.rhythm) return;
    seen.current = true;
    if (
      r.anchors.some(n => n.enabled) &&
      r.popup !== 'off' &&
      (r.popup === 'always' || r.lastPopupDay !== localDay())
    )
      setOpen(true);
  }, [app.loaded, app.demo, app.modules.rhythm, r]);
  async function close(edit = false) {
    try {
      await app.editDatabase(
        db =>
          updateRhythm(db, next => {
            next.lastPopupDay = localDay();
          }),
        '查看醒目小纸条',
      );
      setOpen(false);
      if (edit) {
        nav.close();
        nav.setTab('rhythm');
      }
    } catch {
      setError('阅读状态未保存，请重试');
    }
  }
  if (!open) return null;
  return (
    <Sheet
      title="给此刻的自己"
      close={() => void close()}
      saving={app.busy}
      className="anchor-popup"
    >
      <div className="rhythm-form">
        <p className="field-hint">先记起重要的事，再慢慢开始。</p>
        {r.anchors
          .filter(n => n.enabled)
          .map(n => (
            <p key={n.id} className={`anchor-paper paper-${n.color}`}>
              {n.text}
            </p>
          ))}
        <ErrorNotice error={error} />
        <button className="primary-button" disabled={app.busy} onClick={() => void close()}>
          知道了
        </button>
        <button className="text-button" disabled={app.busy} onClick={() => void close(true)}>
          去编辑纸条
        </button>
      </div>
    </Sheet>
  );
}
export function Anchors() {
  const c = useRhythmActions(),
    [editing, setEditing] = useState<Rhythm['anchors'][number] | null>(null),
    [removing, setRemoving] = useState('');
  return (
    <Card
      title="醒目小纸条"
      subtitle="把当前最重要的原则，留在眼前。"
      action={
        <button
          className="text-button"
          onClick={() => setEditing({ id: newId(), text: '', color: 'yellow', enabled: true })}
        >
          ＋ 纸条
        </button>
      }
    >
      <div className="anchor-grid">
        {c.r.anchors.map(note => (
          <div
            key={note.id}
            className={`anchor-paper paper-${note.color}${note.enabled ? '' : ' is-muted'}`}
          >
            <button className="anchor-text" onClick={() => setEditing(note)}>
              {note.text}
            </button>
            <div className="rhythm-actions">
              <button
                aria-pressed={note.enabled}
                onClick={() =>
                  void c.act(() =>
                    c.change(r => {
                      r.anchors.find(x => x.id === note.id)!.enabled = !note.enabled;
                    }, '切换纸条展示'),
                  )
                }
              >
                {note.enabled ? '展示中' : '已隐藏'}
              </button>
              <button onClick={() => setEditing(note)}>编辑</button>
              <button onClick={() => setRemoving(note.id)}>删除</button>
            </div>
          </div>
        ))}
      </div>
      <AnchorFrequency />
      <ErrorNotice error={c.error} />
      {editing && (
        <Sheet title="编辑醒目纸条" close={() => setEditing(null)} protectChanges saving={c.saving}>
          <DraftForm
            className="rhythm-form"
            onSubmit={e => {
              e.preventDefault();
              void c.act(async () => {
                await c.change(r => {
                  r.anchors = [...r.anchors.filter(x => x.id !== editing.id), editing];
                }, '保存纸条');
                setEditing(null);
              });
            }}
          >
            <label>
              纸条内容
              <textarea
                aria-label="纸条内容"
                value={editing.text}
                maxLength={1000}
                required
                rows={5}
                onChange={e => setEditing({ ...editing, text: e.target.value })}
              />
            </label>
            <ChoicePicker
              label="纸张底色"
              value={editing.color}
              options={colors}
              onChange={color => setEditing({ ...editing, color: color as typeof editing.color })}
            />
            <label className="rhythm-check">
              <input
                type="checkbox"
                checked={editing.enabled}
                onChange={e => setEditing({ ...editing, enabled: e.target.checked })}
              />
              在启动纸条中展示
            </label>
            <ErrorNotice error={c.error} />
            <button className="primary-button" disabled={c.saving}>
              保存纸条
            </button>
          </DraftForm>
        </Sheet>
      )}
      {removing && (
        <Confirm
          title="删除这张纸条？"
          close={() => setRemoving('')}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.change(r => {
                r.anchors = r.anchors.filter(x => x.id !== removing);
              }, '删除纸条');
              setRemoving('');
            })
          }
        >
          删除后可以从设置中的操作记录撤销。
        </Confirm>
      )}
    </Card>
  );
}
