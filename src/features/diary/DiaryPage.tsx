import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { databaseSchema, money, newId } from '../../domain/domain';
import { saveDiary } from '../../domain/rhythm';
import type { Diary, DiaryMessage } from '../../domain/rhythmSchema';
import { kindLabels } from '../../domain/rhythmTemplates';
import { diaryRequest, chatWithDiary, summarizeDiary } from '../../assistant/diaryAi';
import { diaryViews } from '../../assistant/diaryMemory';
import { Sheet } from '../../ui/Sheet';
import { DraftForm, useDraftStatus } from '../../ui/draftState';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { PageHeader } from '../../ui/PageHeader';
import { Card, Confirm, ErrorNotice, useRhythmActions } from '../rhythm/shared';
import '../rhythm/rhythm.css';

export function DiaryPage() {
  const app = useApp(),
    [search, setSearch] = useState(''),
    [tag, setTag] = useState(''),
    [date, setDate] = useState('');
  const [selected, setSelected] = useState<string | null>(null),
    [editing, setEditing] = useState<Diary | 'new' | null>(null);
  const rows = [...(app.db.diaries ?? [])]
    .filter(
      d =>
        (!date || d.date === date) &&
        (!tag || d.tags.includes(tag)) &&
        `${d.content} ${d.aiSummary} ${d.tags.join(' ')}`
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const tags = [...new Set((app.db.diaries ?? []).flatMap(d => d.tags))].sort();
  const entry = app.db.diaries?.find(d => d.id === selected);
  return (
    <div className="rhythm-page">
      <PageHeader title="日记" subtitle="把日子留下来，也给心绪一个落脚处。" />
      <button className="primary-button" onClick={() => setEditing('new')}>
        ＋ 写一篇日记
      </button>
      <div className="diary-filter">
        <label className="search-field">
          <Search size={17} />
          <input
            aria-label="搜索日记"
            placeholder="搜索正文、摘要或标签"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
        <div className="rhythm-columns">
          <label>
            按日期浏览
            <input
              aria-label="筛选日记日期"
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
            />
          </label>
          <ChoicePicker
            label="日记标签"
            value={tag}
            options={[{ id: '', label: '全部标签' }, ...tags.map(id => ({ id, label: id }))]}
            onChange={setTag}
          />
        </div>
        {date && (
          <button className="text-button" onClick={() => setDate('')}>
            显示全部日期
          </button>
        )}
      </div>
      <div className="diary-list">
        {rows.map(d => (
          <button className="diary-row" key={d.id} onClick={() => setSelected(d.id)}>
            <div className="diary-row-head">
              <time>{d.date}</time>
              <span className="label-pill">心情 {d.moodScore}/5</span>
            </div>
            <p className="diary-preview">
              {d.content.slice(0, 180)}
              {d.content.length > 180 ? '…' : ''}
            </p>
            {d.tags.length > 0 && (
              <div className="diary-tags">
                {d.tags.map(t => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            )}
            {d.aiSummary && <p className="diary-summary-preview">{d.aiSummary}</p>}
          </button>
        ))}
      </div>
      {!rows.length && (
        <div className="diary-empty">
          {app.db.diaries?.length
            ? '没有符合条件的日记，试试调整筛选。'
            : '不必写得完整，也不必每天写。\n从此刻的一句话开始就好。'}
        </div>
      )}
      {entry && !editing && (
        <DiaryDetail
          key={entry.id}
          entry={entry}
          close={() => setSelected(null)}
          edit={() => setEditing(entry)}
        />
      )}
      {editing && (
        <DiaryEditor
          entry={editing === 'new' ? undefined : editing}
          close={() => setEditing(null)}
          saved={id => {
            setEditing(null);
            setSelected(id);
          }}
        />
      )}
    </div>
  );
}
function DiaryEditor({
  entry,
  close,
  saved,
}: {
  entry?: Diary;
  close: () => void;
  saved: (id: string) => void;
}) {
  const c = useRhythmActions(),
    [date, setDate] = useState(entry?.date ?? c.app.today),
    [content, setContent] = useState(entry?.content ?? ''),
    [mood, setMood] = useState(entry?.moodScore ?? 3),
    [tags, setTags] = useState(entry?.tags.join('，') ?? '');
  return (
    <Sheet title={entry ? '编辑日记' : '写日记'} close={close} protectChanges saving={c.saving}>
      <DraftForm
        className="rhythm-form"
        onSubmit={e => {
          e.preventDefault();
          void c.act(async () => {
            let id = '';
            await c.save(db => {
              const result = saveDiary(
                db,
                {
                  date,
                  content,
                  moodScore: mood,
                  tags: [
                    ...new Set(
                      tags
                        .split(/[,，\n]/)
                        .map(t => t.trim())
                        .filter(Boolean),
                    ),
                  ],
                },
                entry?.id,
              );
              id = result.entry.id;
              return result.db;
            }, '保存日记');
            saved(id);
          });
        }}
      >
        <label>
          日记日期
          <input
            aria-label="日记日期"
            type="date"
            required
            max={c.app.today}
            value={date}
            onChange={e => setDate(e.target.value)}
          />
        </label>
        <ChoicePicker
          label="今天的心情"
          value={String(mood)}
          options={[
            { id: '1', label: '1 · 很低落' },
            { id: '2', label: '2 · 有些疲惫' },
            { id: '3', label: '3 · 平平稳稳' },
            { id: '4', label: '4 · 还不错' },
            { id: '5', label: '5 · 很舒心' },
          ]}
          onChange={v => setMood(Number(v))}
        />
        <label>
          正文
          <textarea
            aria-label="日记正文"
            required
            maxLength={50000}
            rows={12}
            placeholder="今天发生了什么，此刻又是什么感受……"
            value={content}
            onChange={e => setContent(e.target.value)}
          />
        </label>
        <label>
          标签（用逗号分隔）
          <input
            aria-label="日记标签输入"
            value={tags}
            maxLength={600}
            onChange={e => setTags(e.target.value)}
          />
        </label>
        <p className="field-hint">
          保存时绑定所选日期的节律快照。补写旧日记时，快照按当前留存记录计算，不代表当时已保存过的状态。
        </p>
        <ErrorNotice error={c.error} />
        <button className="primary-button" disabled={c.saving}>
          保存日记
        </button>
      </DraftForm>
    </Sheet>
  );
}
function DiaryDetail({
  entry,
  close,
  edit,
}: {
  entry: Diary;
  close: () => void;
  edit: () => void;
}) {
  const c = useRhythmActions(),
    nav = useNavigation(),
    [chat, setChat] = useState(false),
    [remove, setRemove] = useState(false),
    [summaryBusy, setSummaryBusy] = useState(false),
    summaryController = useRef<AbortController | null>(null),
    attempted = useRef('');
  const current = useRef(entry);
  current.current = entry;
  async function summary() {
    if (summaryController.current) return;
    const controller = new AbortController();
    summaryController.current = controller;
    setSummaryBusy(true);
    c.setError('');
    const base = current.current;
    try {
      if (c.app.demo) throw Error('示例模式不发送日记到 AI');
      const result = await summarizeDiary(base, c.app.aiConfig, c.app.apiKey, controller.signal);
      await c.save(db => {
        const latest = db.diaries?.find(d => d.id === base.id);
        if (
          controller.signal.aborted ||
          !latest ||
          latest.content !== base.content ||
          latest.date !== base.date ||
          latest.moodScore !== base.moodScore ||
          JSON.stringify(latest.tags) !== JSON.stringify(base.tags)
        )
          throw Error('日记已变化，旧摘要未覆盖新内容');
        return databaseSchema.parse({
          ...db,
          diaries: db.diaries!.map(d =>
            d.id === base.id
              ? {
                  ...d,
                  aiSummary: result.summary,
                  aiKeyEvents: result.keyEvents,
                  summaryFor: base.updatedAt,
                }
              : d,
          ),
        });
      }, '保存日记摘要');
    } catch (e) {
      if (!controller.signal.aborted) c.setError(e instanceof Error ? e.message : '摘要未完成');
    } finally {
      summaryController.current = null;
      setSummaryBusy(false);
    }
  }
  useEffect(() => {
    if (
      c.r.autoSummary &&
      !entry.aiSummary &&
      attempted.current !== entry.updatedAt &&
      !c.app.demo
    ) {
      attempted.current = entry.updatedAt;
      void summary();
    }
  }, [entry.id, entry.updatedAt, c.r.autoSummary]);
  useEffect(() => () => summaryController.current?.abort(), []);
  const snapshot = entry.dailySnapshot;
  return (
    <Sheet title={`${entry.date} 的日记`} close={close} protectChanges className="diary-detail">
      <div className="rhythm-form">
        <div className="diary-detail-bar">
          <span className="label-pill">心情 {entry.moodScore}/5</span>
          <div className="diary-detail-actions">
            <button className="text-button" onClick={edit}>
              编辑日记
            </button>
            <button className="text-button danger-action" onClick={() => setRemove(true)}>
              删除日记
            </button>
          </div>
        </div>
        <div className="diary-content">{entry.content}</div>
        {entry.tags.length > 0 && (
          <div className="diary-tags">
            {entry.tags.map(t => (
              <span key={t}>{t}</span>
            ))}
          </div>
        )}
        <details className="diary-snapshot">
          <summary>保存时的节律快照 · {kindLabels[snapshot.kind]}</summary>
          <p>
            本周授课 {Number(snapshot.weekHours.toFixed(2))} 小时
            <br />
            本月净收入 ¥{money(snapshot.netCents)} · 平衡线 ¥{money(snapshot.balanceCents)}
            <br />
            回血：{snapshot.careCompleted.join('、') || '还没有打卡，也没关系'}
          </p>
        </details>
        <Card title="这一天的摘要">
          <p>{entry.aiSummary || '尚未提炼摘要。正文始终保存在本机。'}</p>
          {entry.aiKeyEvents.length > 0 && (
            <div className="diary-tags">
              {entry.aiKeyEvents.map(k => (
                <span key={k}>{k}</span>
              ))}
            </div>
          )}
          <div className="rhythm-actions">
            <button disabled={summaryBusy || c.app.demo} onClick={() => void summary()}>
              {summaryBusy ? '正在提炼…' : '用已有 AI 提炼摘要'}
            </button>
            {summaryBusy && (
              <button onClick={() => summaryController.current?.abort()}>停止提炼</button>
            )}
          </div>
          <label className="rhythm-check">
            <input
              type="checkbox"
              checked={c.r.autoSummary}
              disabled={c.saving}
              onChange={e =>
                void c.act(() =>
                  c.change(r => {
                    r.autoSummary = e.target.checked;
                  }, '设置日记自动摘要'),
                )
              }
            />
            保存后自动提炼摘要
          </label>
          <p className="field-hint">
            开启后，保存并打开日记会向已配置的模型发送正文、日期、心情与标签，可能产生模型费用。默认关闭。
          </p>
        </Card>
        <ErrorNotice error={c.error} />
        <button className="primary-button" onClick={() => setChat(v => !v)}>
          {chat ? '收起 AI 对话' : '与 AI 聊聊 / 梳理思绪'}
        </button>
        {!c.app.apiKey && (
          <button
            className="text-button"
            onClick={() => {
              close();
              nav.open({ type: 'settings' });
            }}
          >
            前往现有助手设置配置 Key
          </button>
        )}
        {chat && <DiaryChat entry={entry} />}
        {remove && (
          <Confirm
            title="删除这篇日记？"
            close={() => setRemove(false)}
            busy={c.saving}
            confirm={() =>
              void c.act(async () => {
                summaryController.current?.abort();
                await c.save(
                  db => ({ ...db, diaries: db.diaries?.filter(d => d.id !== entry.id) }),
                  '删除日记及关联对话',
                );
                close();
              })
            }
          >
            正文、摘要和该篇关联对话将一起删除，可通过操作记录撤销。其他日记保留。
          </Confirm>
        )}
      </div>
    </Sheet>
  );
}
function DiaryChat({ entry }: { entry: Diary }) {
  const c = useRhythmActions(),
    [question, setQuestion] = useState(''),
    [running, setRunning] = useState(false),
    [partial, setPartial] = useState(''),
    [clear, setClear] = useState(false),
    [info, setInfo] = useState('');
  const [unsaved, setUnsaved] = useState<{
    id: string;
    content: string;
    save: () => Promise<void>;
  } | null>(null);
  useDraftStatus({ dirty: !!question || !!unsaved, saving: running });
  const controller = useRef<AbortController | null>(null),
    latest = useRef(entry);
  latest.current = entry;
  const activeReplyId = useRef('');
  useEffect(() => () => controller.current?.abort(), []);
  async function send(text: string) {
    if (controller.current || unsaved || !text.trim()) return;
    if (c.app.demo) {
      c.setError('示例模式不发送日记到 AI');
      return;
    }
    if (!c.app.apiKey.trim()) {
      c.setError('请先在现有助手设置中填写 API Key');
      return;
    }
    if (latest.current.chatHistory.length > 996) {
      c.setError('这篇日记的对话已达保留上限，请先导出备份后清空重聊');
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setRunning(true);
    setPartial('');
    c.setError('');
    const base = latest.current,
      userId = newId(),
      replyId = newId();
    activeReplyId.current = replyId;
    const request = diaryRequest(base, c.app.db.diaries ?? [], text, c.r.diaryPrivacy);
    setInfo(
      `本次梳理参考了 ${request.references.length} 篇历史日记${request.truncated ? '，部分资料按上下文预算截取' : ''}`,
    );
    let output = '',
      lastSaved = '',
      lastCheckpoint = Date.now(),
      queue = Promise.resolve();
    const persist = (content: string, status: DiaryMessage['status']) =>
      c.app.editDatabase(
        db => {
          const existing = db.diaries?.find(d => d.id === base.id);
          if (!existing || !existing.chatHistory.some(m => m.id === userId))
            throw Error('日记或本轮对话已移除，未重新写回');
          const message: DiaryMessage = {
            id: replyId,
            role: 'assistant',
            content,
            at: new Date().toISOString(),
            status,
            references: request.references,
          };
          return databaseSchema.parse({
            ...db,
            diaries: db.diaries!.map(d =>
              d.id === base.id
                ? { ...d, chatHistory: [...d.chatHistory.filter(m => m.id !== replyId), message] }
                : d,
            ),
          });
        },
        status === 'complete' ? '保存日记 AI 回复' : '保留日记部分回复',
      );
    try {
      await c.app.editDatabase(db => {
        const existing = db.diaries?.find(d => d.id === base.id);
        if (!existing) throw Error('日记已不存在');
        return databaseSchema.parse({
          ...db,
          diaries: db.diaries!.map(d =>
            d.id === base.id
              ? {
                  ...d,
                  chatHistory: [
                    ...d.chatHistory,
                    {
                      id: userId,
                      role: 'user',
                      content: text.trim(),
                      at: new Date().toISOString(),
                      status: 'complete',
                      references: [],
                    },
                  ],
                }
              : d,
          ),
        });
      }, '保存日记提问');
      setQuestion('');
      output = await chatWithDiary(c.app.aiConfig, c.app.apiKey, request, abort.signal, value => {
        output = value;
        setPartial(value);
        if (Date.now() - lastCheckpoint > 1800 && value !== lastSaved) {
          lastCheckpoint = Date.now();
          lastSaved = value;
          queue = queue
            .then(() => persist(value, 'interrupted'))
            .then(() => {})
            .catch(e => {
              c.setError(e instanceof Error ? e.message : '部分回复未保存');
              abort.abort();
            });
        }
      });
      await queue;
      await persist(output, 'complete');
    } catch (e) {
      await queue;
      let saved = true;
      try {
        if (output) await persist(output, 'interrupted');
      } catch {
        saved = false;
        const content = output;
        setUnsaved({
          id: replyId,
          content,
          save: async () => {
            await persist(content, 'interrupted');
          },
        });
      }
      c.setError(
        !saved
          ? '回复尚未保存，文字暂留在当前页面。请重试保存后再关闭。'
          : abort.signal.aborted
            ? output
              ? '本轮已停止，收到的部分回复已保留。'
              : '本轮已停止，提问已保留。'
            : e instanceof Error
              ? e.message
              : '本轮未完成，提问已保留',
      );
    } finally {
      controller.current = null;
      setRunning(false);
      setPartial('');
      activeReplyId.current = '';
    }
  }
  const referenceIds = entry.chatHistory.at(-1)?.references ?? [];
  return (
    <div className="diary-chat">
      <h3>和这一页日记聊聊</h3>
      <label className="rhythm-check">
        <input
          type="checkbox"
          checked={c.r.diaryPrivacy}
          disabled={running || c.saving}
          onChange={e =>
            void c.act(() =>
              c.change(r => {
                r.diaryPrivacy = e.target.checked;
              }, '设置日记财务隐私'),
            )
          }
        />
        隐藏具体财务金额
      </label>
      <p className="field-hint">
        点击发送时，当前日记、选取的历史记录和对话会发送到已配置的模型。金额开关只隐藏快照中的具体金额，正文和你主动写出的金额仍会发送。
      </p>
      <div className="diary-prompts">
        {diaryViews.map(view => (
          <button
            key={view.id}
            disabled={running || !!unsaved || c.app.demo}
            onClick={() => void send(view.prompt)}
          >
            {view.label}
          </button>
        ))}
      </div>
      {(info || referenceIds.length > 0) && (
        <p className="field-hint" role="status">
          {info || `本次梳理参考了 ${referenceIds.length} 篇历史日记`}
        </p>
      )}
      {referenceIds.length > 0 && (
        <details>
          <summary>查看引用日期</summary>
          <p className="field-hint">{referenceIds.map(r => r.date).join('、')}</p>
        </details>
      )}
      {entry.chatHistory
        .filter(m => m.id !== unsaved?.id && (!running || m.id !== activeReplyId.current))
        .map(message => (
          <article className={`diary-message ${message.role}`} key={message.id}>
            <small>
              {message.role === 'user' ? '我' : 'AI'}
              {message.status === 'interrupted' ? ' · 未完成的回复' : ''}
            </small>
            <div className="diary-content">{message.content}</div>
          </article>
        ))}
      {running && (
        <article className="diary-message assistant">
          <small>AI · 正在回复</small>
          <div className="diary-content" aria-live="polite">
            {partial || '正在整理这一页与相关记忆…'}
          </div>
        </article>
      )}
      {unsaved && (
        <article className="diary-message assistant" data-unsaved-reply>
          <small>AI · 尚未保存</small>
          <div className="diary-content">{unsaved.content}</div>
          <button
            disabled={c.saving}
            onClick={() =>
              void c.act(async () => {
                await unsaved.save();
                setUnsaved(null);
              })
            }
          >
            重试保存回复
          </button>
        </article>
      )}
      <ErrorNotice error={c.error} />
      <form
        className="diary-compose"
        onSubmit={e => {
          e.preventDefault();
          void send(question);
        }}
      >
        <textarea
          aria-label="日记 AI 提问"
          placeholder="你也可以从任意话题开始……"
          rows={3}
          maxLength={4000}
          value={question}
          onChange={e => setQuestion(e.target.value)}
        />
        <div className="diary-compose-actions">
          <button
            className="primary-button"
            disabled={running || !!unsaved || !question.trim() || c.app.demo}
          >
            发送
          </button>
          {running && (
            <button
              type="button"
              className="secondary-button"
              onClick={() => controller.current?.abort()}
            >
              停止回复
            </button>
          )}
          <button
            type="button"
            className="secondary-button"
            disabled={running || !!unsaved || !entry.chatHistory.length}
            onClick={() => setClear(true)}
          >
            清空重聊
          </button>
        </div>
      </form>
      {clear && (
        <Confirm
          title="清空这篇日记的对话？"
          close={() => setClear(false)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.save(
                db => ({
                  ...db,
                  diaries: db.diaries?.map(d =>
                    d.id === entry.id ? { ...d, chatHistory: [] } : d,
                  ),
                }),
                '清空日记关联对话',
              );
              setClear(false);
              setInfo('');
            })
          }
        >
          只清空关联对话，日记正文、快照和摘要保留。
        </Confirm>
      )}
    </div>
  );
}
