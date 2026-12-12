import { useState } from 'react';
import { Check } from 'lucide-react';
import { newId } from '../../domain/domain';
import { toggleCheck } from '../../domain/rhythm';
import { Sheet } from '../../ui/Sheet';
import { DraftForm } from '../../ui/draftState';
import { Card, Confirm, ErrorNotice, useRhythmActions } from './shared';

export function RestoreBoard() {
  const c = useRhythmActions();
  const [editing, setEditing] = useState<{
      list: 'careItems' | 'avoidItems';
      id: string;
      title: string;
      hint: string;
    } | null>(null),
    [removing, setRemoving] = useState<{ list: 'careItems' | 'avoidItems'; id: string } | null>(
      null,
    );
  const ids = c.r.checks.find(x => x.date === c.app.today)?.ids ?? [];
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
    </>
  );
}
