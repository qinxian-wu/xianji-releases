import { diaryLimits } from '../../domain/diaryLimits';
import { diaryLocalTime } from '../../domain/diaryTime';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FragmentLibrary } from './FragmentLibrary';
import { assembleFragments, saveFromFragments, usedFragmentIds } from './fragments';
import { localMatch } from '../../domain/search';
import {
  ChevronRight,
  NotebookPen,
  Lightbulb,
  MessageSquareHeart,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { databaseSchema, money, newId } from '../../domain/domain';
import { addDiaryFragment, removeDiaryFragment, saveDiary } from '../../domain/rhythm';
import type {
  Diary,
  DiaryFragment,
  DiaryIdea,
  DiaryIdeaStatus,
  DiaryMessage,
} from '../../domain/rhythmSchema';
import { allDiaryPersonas, resolveDiaryPersona, writingRulesOf } from '../../domain/diaryPersonas';
import { kindLabels } from '../../domain/rhythmTemplates';
import { diaryRequest, chatWithDiary, summarizeDiary } from '../../assistant/diaryAi';
import { diaryViews } from '../../assistant/diaryMemory';
import { readRules } from '../../assistant/personalRules';
import type { CallCharge } from '../../assistant/billing';
import { Sheet } from '../../ui/Sheet';
import { DraftForm, useDraftStatus } from '../../ui/draftState';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { PageHeader } from '../../ui/PageHeader';
import { UsageDetails } from '../assistant/UsageDetails';
import { Card, Confirm, ErrorNotice, useRhythmActions } from '../rhythm/shared';
import { DiaryDialogueSheet } from './DiaryDialogueSheet';
import { DiaryStudioSheet } from './DiaryStudioSheet';
import {
  IdeaDetailSheet,
  IdeaDialogueSheet,
  IdeaEditorSheet,
  ideaStatusLabels,
} from './IdeaSheets';
import '../rhythm/rhythm.css';

export function DiaryPage() {
  const app = useApp(),
    c = useRhythmActions(),
    nav = useNavigation(),
    [search, setSearch] = useState(''),
    [tag, setTag] = useState(''),
    [date, setDate] = useState(''),
    [fragmentText, setFragmentText] = useState(nav.fragmentDraft.current),
    [library, setLibrary] = useState(false),
    [deleting, setDeleting] = useState<DiaryFragment | null>(null),
    [sources, setSources] = useState<DiaryFragment[]>([]),
    [ideaSearch, setIdeaSearch] = useState(''),
    [ideaStatus, setIdeaStatus] = useState<'all' | DiaryIdeaStatus>('all');
  const [selected, setSelected] = useState<string | null>(null),
    [editing, setEditing] = useState<Diary | 'new' | null>(null),
    [dialogueOpen, setDialogueOpen] = useState(false),
    [selectedIdeaId, setSelectedIdeaId] = useState<string | null>(null),
    [editingIdea, setEditingIdea] = useState<DiaryIdea | 'new' | null>(null),
    [ideaChatTarget, setIdeaChatTarget] = useState<DiaryIdea | 'new' | null>(null),
    [studioTab, setStudioTab] = useState<'personas' | 'rules' | 'memories' | null>(null);
  useEffect(() => {
    if (nav.diaryQuickLaunch === 'idea') {
      nav.setDiarySection('ideas');
      setIdeaChatTarget('new');
      nav.setDiaryQuickLaunch(null);
    }
  }, [nav.diaryQuickLaunch]);
  const rows = useMemo(() => {
    const matches = localMatch(search);
    return (app.db.diaries ?? [])
      .filter(
        d =>
          (!date || d.date === date) &&
          (!tag || d.tags.includes(tag)) &&
          matches(d.content, d.aiSummary, d.tags.join(' ')),
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }, [app.db.diaries, date, tag, search]);
  const tags = [...new Set((app.db.diaries ?? []).flatMap(d => d.tags))].sort();
  const entry = app.db.diaries?.find(d => d.id === selected);
  const allIdeas = [...(c.r.diaryIdeas ?? [])].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const ideas = allIdeas.filter(
    i =>
      (ideaStatus === 'all' || i.status === ideaStatus) &&
      `${i.title} ${i.content} ${i.tags.join(' ')}`
        .toLocaleLowerCase()
        .includes(ideaSearch.trim().toLocaleLowerCase()),
  );
  const selectedIdea = allIdeas.find(i => i.id === selectedIdeaId);
  const hasIdeaDraft = (c.r.diaryDraftSessions ?? []).some(
    s => s.id === 'draft-idea' && s.messages.length > 0,
  );
  const activePersona = resolveDiaryPersona(c.r);
  const fragments = c.r.diaryFragments ?? [];
  const used = useMemo(
    () => usedFragmentIds(fragments, app.db.diaries ?? []),
    [fragments, app.db.diaries],
  );
  const todayFragments = fragments.filter(f => f.date === app.today);
  const hasDraft = (c.r.diaryDraftSessions ?? []).some(
    s => s.date === app.today && s.kind !== 'idea' && s.messages.length > 0,
  );
  return (
    <div className="rhythm-page">
      <PageHeader
        title="日记"
        subtitle={
          nav.diarySection === 'diary'
            ? (app.db.diaries?.length ?? 0) + ' 篇日记 · ' + fragments.length + ' 条碎片'
            : '把念头记下来，慢慢展开'
        }
        trailing={
          <button
            type="button"
            className="text-button diary-studio-btn"
            onClick={() => setStudioTab('personas')}
          >
            <SlidersHorizontal size={14} /> {activePersona.name}
          </button>
        }
      />
      <div className="segmented" role="tablist" aria-label="日记与灵感切换">
        <button
          type="button"
          role="tab"
          aria-selected={nav.diarySection === 'diary'}
          className={nav.diarySection === 'diary' ? 'selected' : ''}
          onClick={() => nav.setDiarySection('diary')}
        >
          生活日记
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={nav.diarySection === 'ideas'}
          className={nav.diarySection === 'ideas' ? 'selected' : ''}
          onClick={() => nav.setDiarySection('ideas')}
        >
          灵感盒{allIdeas.length > 0 ? ` (${allIdeas.length})` : ''}
        </button>
      </div>

      {nav.diarySection === 'diary' ? (
        <>
          <div className="diary-entry-actions">
            <button type="button" className="primary-button" onClick={() => setDialogueOpen(true)}>
              <MessageSquareHeart size={16} />
              {hasDraft ? '继续与 AI 聊今天' : '与 AI 聊今天'}
            </button>
            <button type="button" className="secondary-button" onClick={() => setEditing('new')}>
              ＋ 写一篇日记
            </button>
          </div>
          <div className="diary-fragment-bar">
            <div className="fragment-title">
              <strong>
                <NotebookPen size={17} />
                今日随手记
              </strong>
              <button type="button" onClick={() => setLibrary(true)}>
                碎片回顾
                <ChevronRight size={15} />
              </button>
            </div>
            <div className="diary-fragment-input">
              <textarea
                aria-label="随手记一句当下"
                rows={3}
                maxLength={diaryLimits.fragment}
                placeholder="此刻，有什么想记住的？"
                value={fragmentText}
                disabled={c.saving}
                onChange={e => {
                  nav.fragmentDraft.current = e.target.value;
                  setFragmentText(e.target.value);
                }}
              />
            </div>
            <div className="fragment-composer-footer">
              <small>
                {fragmentText.length} / {diaryLimits.fragment} 字{fragmentText ? ' · 未保存' : ''}
              </small>
              <button
                type="button"
                className="black-button"
                disabled={c.saving || !fragmentText.trim()}
                onClick={() =>
                  void c.act(async () => {
                    await c.save(
                      db => addDiaryFragment(db, { date: app.today, text: fragmentText }).db,
                      '记下今日碎片',
                    );
                    if (nav.fragmentDraft.current === fragmentText) {
                      nav.fragmentDraft.current = '';
                      setFragmentText('');
                    }
                  })
                }
              >
                记一句
              </button>
            </div>
            <ErrorNotice error={c.error} />
            {todayFragments.length > 0 && (
              <div className="diary-fragment-chips">
                {todayFragments.map(f => (
                  <span className={`fragment-chip${used.has(f.id) ? ' is-used' : ''}`} key={f.id}>
                    <time>
                      {diaryLocalTime(f.at)}
                      {used.has(f.id) && (
                        <>
                          <br />
                          已成篇
                        </>
                      )}
                    </time>
                    <span>{f.text}</span>
                    <button
                      type="button"
                      aria-label={`删除碎片 ${diaryLocalTime(f.at)}`}
                      disabled={c.saving}
                      onClick={() => setDeleting(f)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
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
                  <div className="diary-row-meta">
                    <time>{d.date}</time>
                    {(d.mode === 'dialogue' || d.mode === 'mixed') && (
                      <span className="diary-mode-badge">
                        {d.mode === 'mixed' ? '混合成篇' : '对话成篇'}
                      </span>
                    )}
                  </div>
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
                : '不必写得完整，也不必每天写。\n晚上和 AI 聊几句，也能自然整理成一篇。'}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="diary-entry-actions">
            <button
              type="button"
              className="primary-button"
              onClick={() => setIdeaChatTarget('new')}
            >
              <Lightbulb size={16} />
              {hasIdeaDraft ? '继续聊刚才的 Idea' : '与 AI 聊个新 Idea'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setEditingIdea('new')}
            >
              ＋ 速记一条灵感
            </button>
          </div>
          <div className="diary-filter">
            <label className="search-field">
              <Search size={17} />
              <input
                aria-label="搜索灵感"
                placeholder="搜索灵感标题、内容或标签"
                value={ideaSearch}
                onChange={e => setIdeaSearch(e.target.value)}
              />
            </label>
            <div className="idea-status-filter" role="group" aria-label="按状态筛选灵感">
              {(
                [['all', '全部'], ...Object.entries(ideaStatusLabels)] as [
                  'all' | DiaryIdeaStatus,
                  string,
                ][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={ideaStatus === id}
                  className={ideaStatus === id ? 'selected' : ''}
                  onClick={() => setIdeaStatus(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="diary-list">
            {ideas.map(idea => (
              <button
                className="diary-row idea-card"
                key={idea.id}
                onClick={() => setSelectedIdeaId(idea.id)}
              >
                <div className="diary-row-head">
                  <div className="diary-row-meta">
                    <span className="idea-status-pill">{ideaStatusLabels[idea.status]}</span>
                    <time>{idea.updatedAt.slice(0, 10)}</time>
                  </div>
                  {idea.chatHistory.length > 0 && (
                    <span className="label-pill">{idea.chatHistory.length} 条讨论</span>
                  )}
                </div>
                <strong className="idea-card-title">{idea.title}</strong>
                <p className="diary-preview">
                  {idea.content.slice(0, 140)}
                  {idea.content.length > 140 ? '…' : ''}
                </p>
                {idea.tags.length > 0 && (
                  <div className="diary-tags">
                    {idea.tags.map(t => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                )}
              </button>
            ))}
          </div>
          {!ideas.length && (
            <div className="diary-empty">
              {allIdeas.length
                ? '没有符合条件的灵感，试试切换状态或关键词。'
                : '白天突然冒出什么有趣念头时，直接找 AI 聊两句并存进这里，和日常日记互不混杂。'}
            </div>
          )}
        </>
      )}
      {library && (
        <FragmentLibrary
          items={fragments}
          used={used}
          close={() => setLibrary(false)}
          remove={setDeleting}
          compose={chosen => {
            setSources(chosen);
            setEditing('new');
          }}
        />
      )}
      {deleting && (
        <Confirm
          title="删除这条碎片？"
          busy={c.saving}
          close={() => setDeleting(null)}
          confirm={() =>
            void c.act(async () => {
              await c.save(db => removeDiaryFragment(db, deleting.id), '删除随手记碎片');
              setDeleting(null);
            })
          }
        >
          删除后，已写好的日记仍会保留。可在操作记录中撤销。
          <span className="fragment-snippet" style={{ display: 'block' }}>
            {deleting.text}
          </span>
          {c.error && (
            <span role="alert" className="error-text">
              {c.error}
            </span>
          )}
        </Confirm>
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
          sources={sources}
          close={() => {
            setEditing(null);
            setSources([]);
          }}
          saved={id => {
            setEditing(null);
            setLibrary(false);
            setSources([]);
            setSelected(id);
          }}
        />
      )}
      {dialogueOpen && (
        <DiaryDialogueSheet
          date={app.today}
          close={() => setDialogueOpen(false)}
          onSavedDiary={id => {
            setDialogueOpen(false);
            setSelected(id);
          }}
          openStudio={tab => setStudioTab(tab ?? 'personas')}
        />
      )}
      {selectedIdea && !editingIdea && !ideaChatTarget && (
        <IdeaDetailSheet
          idea={selectedIdea}
          close={() => setSelectedIdeaId(null)}
          onEdit={() => setEditingIdea(selectedIdea)}
          onContinueChat={() => setIdeaChatTarget(selectedIdea)}
        />
      )}
      {editingIdea && (
        <IdeaEditorSheet
          idea={editingIdea === 'new' ? undefined : editingIdea}
          date={app.today}
          close={() => setEditingIdea(null)}
          onSaved={id => {
            setEditingIdea(null);
            setSelectedIdeaId(id);
          }}
        />
      )}
      {ideaChatTarget && (
        <IdeaDialogueSheet
          existingIdea={
            ideaChatTarget === 'new' ? undefined : allIdeas.find(i => i.id === ideaChatTarget.id)
          }
          date={app.today}
          close={() => setIdeaChatTarget(null)}
          onSavedIdea={id => {
            setIdeaChatTarget(null);
            setSelectedIdeaId(id);
          }}
          openStudio={tab => setStudioTab(tab ?? 'personas')}
        />
      )}
      {studioTab && <DiaryStudioSheet initialTab={studioTab} close={() => setStudioTab(null)} />}
    </div>
  );
}
function DiaryEditor({
  entry,
  sources,
  close,
  saved,
}: {
  entry?: Diary;
  sources: DiaryFragment[];
  close: () => void;
  saved: (id: string) => void;
}) {
  const c = useRhythmActions(),
    [assembled] = useState(() => assembleFragments(sources)),
    [date, setDate] = useState(entry?.date ?? assembled.date ?? c.app.today),
    [content, setContent] = useState(entry?.content ?? assembled.content),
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
              const input = {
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
              };
              const result = sources.length
                ? saveFromFragments(db, sources, input)
                : saveDiary(db, input, entry?.id);
              id = result.entry.id;
              return result.db;
            }, '保存日记');
            saved(id);
          });
        }}
      >
        {sources.length > 0 && (
          <p className="field-hint">
            已按时间整理 {sources.length} 条碎片。
            {c.r.autoSummary
              ? '你已开启自动摘要，保存后将尝试调用已配置的模型。'
              : '整理在本机完成。'}
          </p>
        )}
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
            maxLength={diaryLimits.content}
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
      const result = await summarizeDiary(
        base,
        c.app.aiConfig,
        c.app.apiKey,
        controller.signal,
        c.app.rates,
      );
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
                  charges: [...(d.charges ?? []), result.charge].slice(-100),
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
          {entry.charges && entry.charges.length > 0 && <UsageDetails calls={entry.charges} />}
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
    personas = allDiaryPersonas(c.r),
    [personaId, setPersonaId] = useState(() => resolveDiaryPersona(c.r, entry.personaId).id),
    [question, setQuestion] = useState(''),
    [replyStage, setReplyStage] = useState('正在认真想一想'),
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
    setReplyStage(c.app.aiConfig.provider === 'deepseek' ? '正在认真想一想' : '正在回复');
    setRunning(true);
    setPartial('');
    c.setError('');
    const base = latest.current,
      userId = newId(),
      replyId = newId();
    activeReplyId.current = replyId;
    const persona = resolveDiaryPersona(c.r, personaId);
    const writingRules = writingRulesOf(c.r);
    const personalRules = writingRules.usePersonalRules ? await readRules().catch(() => []) : [];
    const request = diaryRequest(base, c.app.db.diaries ?? [], text, c.r.diaryPrivacy, {
      persona,
      writingRules,
      personalRules,
    });
    setInfo(
      `本次梳理参考了 ${request.references.length} 篇历史日记${request.truncated ? '，部分资料按上下文预算截取' : ''}`,
    );
    let output = '',
      lastSaved = '',
      lastCheckpoint = Date.now(),
      turnCharges: CallCharge[] = [],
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
            personaId: persona.id,
            personaName: persona.name,
            ...(turnCharges.length ? { charges: [...turnCharges] } : {}),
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
      output = await chatWithDiary(
        c.app.aiConfig,
        c.app.apiKey,
        request,
        abort.signal,
        value => {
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
        },
        {
          rates: c.app.rates,
          onStage: setReplyStage,
          onCharge: charge => {
            turnCharges.push(charge);
          },
        },
      );
      await queue;
      await persist(output, 'complete');
    } catch (e) {
      await queue;
      let saved = true;
      try {
        if (output || turnCharges.length) await persist(output || '本轮未生成正文', 'interrupted');
      } catch {
        saved = false;
        const content = output || '本轮未生成正文';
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
  const activePersona = resolveDiaryPersona(c.r, personaId);
  return (
    <div className="diary-chat">
      <h3>和这一页日记聊聊</h3>
      <div className="persona-strip" role="radiogroup" aria-label="选择梳理性格">
        {personas.map(p => (
          <button
            key={p.id}
            type="button"
            className={activePersona.id === p.id ? 'selected' : ''}
            disabled={running}
            onClick={() => setPersonaId(p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>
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
              {message.role === 'user' ? '我' : message.personaName || 'AI'}
              {message.status === 'interrupted' ? ' · 未完成的回复' : ''}
            </small>
            <div className="diary-content">{message.content}</div>
            <UsageDetails calls={message.charges ?? (message.charge ? [message.charge] : [])} />
          </article>
        ))}
      {running && (
        <article className="diary-message assistant">
          <small>
            {activePersona.name} · {replyStage}
          </small>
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
          maxLength={diaryLimits.question}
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
