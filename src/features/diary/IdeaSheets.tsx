import { diaryLimits } from '../../domain/diaryLimits';
import { useEffect, useRef, useState } from 'react';
import { ListPlus, MessageSquare, SlidersHorizontal, Sparkles } from 'lucide-react';
import { newId, saveRecord } from '../../domain/domain';
import { allDiaryPersonas, resolveDiaryPersona, writingRulesOf } from '../../domain/diaryPersonas';
import { removeDraftSession, removeIdea, saveIdea, upsertDraftSession } from '../../domain/rhythm';
import type {
  DiaryDraftSession,
  DiaryIdea,
  DiaryIdeaStatus,
  DiaryMessage,
} from '../../domain/rhythmSchema';
import { chatWithDiary, extractIdeaFromDialogue, ideaDraftRequest } from '../../assistant/diaryAi';
import { readRules } from '../../assistant/personalRules';
import type { CallCharge } from '../../assistant/billing';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { Sheet } from '../../ui/Sheet';
import { DraftForm, DraftStatus } from '../../ui/draftState';
import { UsageDetails } from '../assistant/UsageDetails';
import { Confirm, ErrorNotice, useRhythmActions } from '../rhythm/shared';

export const ideaStatusLabels: Record<DiaryIdeaStatus, string> = {
  spark: '刚冒出来',
  exploring: '展开中',
  parked: '先存着',
  done: '已落地',
};

const ideaStarterChips = [
  '刚冒出一个模糊念头，陪我聊聊理清楚',
  '我有个点子，帮我挑挑刺看靠不靠谱',
  '我先口述一下这个想法，帮我记成一条灵感',
];

export function IdeaDialogueSheet({
  existingIdea,
  date,
  close,
  onSavedIdea,
  openStudio,
}: {
  existingIdea?: DiaryIdea;
  date: string;
  close: () => void;
  onSavedIdea: (id: string) => void;
  openStudio: (tab?: 'personas' | 'rules' | 'memories') => void;
}) {
  const c = useRhythmActions();
  const personas = allDiaryPersonas(c.r);
  const draftSession = !existingIdea
    ? (c.r.diaryDraftSessions ?? []).find(s => s.id === 'draft-idea')
    : undefined;
  const writingRules = writingRulesOf(c.r);

  const [ephemeralPersonaId, setEphemeralPersonaId] = useState(
    existingIdea?.personaId ?? draftSession?.personaId ?? resolveDiaryPersona(c.r).id,
  );
  const activePersona = resolveDiaryPersona(
    c.r,
    existingIdea?.personaId ?? draftSession?.personaId ?? ephemeralPersonaId,
  );

  const messages: DiaryMessage[] = existingIdea?.chatHistory ?? draftSession?.messages ?? [];
  const currentDraft: DiaryDraftSession = draftSession ?? {
    id: 'draft-idea',
    kind: 'idea',
    date,
    personaId: activePersona.id,
    messages: [],
    capturedNotes: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const [input, setInput] = useState('');
  const [replyStage, setReplyStage] = useState('正在认真想一想');
  const [running, setRunning] = useState(false);
  const [partial, setPartial] = useState('');
  const [extractBusy, setExtractBusy] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [unsaved, setUnsaved] = useState<{
    id: string;
    content: string;
    save: () => Promise<void>;
  } | null>(null);
  const [ideaPreview, setIdeaPreview] = useState<{
    title: string;
    content: string;
    status: DiaryIdeaStatus;
    tagsText: string;
    charges: CallCharge[];
  } | null>(null);

  const chatController = useRef<AbortController | null>(null);
  const extractController = useRef<AbortController | null>(null);
  const activeReplyId = useRef('');
  const latestMessagesRef = useRef(messages);
  latestMessagesRef.current = messages;
  const latestDraftRef = useRef(currentDraft);
  latestDraftRef.current = currentDraft;

  useEffect(() => {
    return () => {
      chatController.current?.abort();
      extractController.current?.abort();
    };
  }, []);

  async function switchPersona(personaId: string) {
    setEphemeralPersonaId(personaId);
    await c.act(async () => {
      if (existingIdea) {
        await c.save(
          db =>
            saveIdea(
              db,
              {
                title: existingIdea.title,
                content: existingIdea.content,
                tags: existingIdea.tags,
                personaId,
              },
              existingIdea.id,
            ).db,
          '切换灵感对话性格',
        );
      } else if (draftSession) {
        await c.save(
          db =>
            upsertDraftSession(db, {
              ...draftSession,
              personaId,
              updatedAt: new Date().toISOString(),
            }),
          '切换灵感草稿性格',
        );
      } else {
        await c.change(r => {
          r.activePersonaId = personaId;
        }, '选择对话性格');
      }
    });
  }

  async function sendTurn(text: string) {
    if (chatController.current || unsaved || !text.trim()) return;
    if (c.app.demo) {
      c.setError('示例模式不发送对话到 AI');
      return;
    }
    if (!c.app.apiKey.trim()) {
      c.setError('请先在设置中填写 API Key');
      return;
    }
    const abort = new AbortController();
    chatController.current = abort;
    setReplyStage(c.app.aiConfig.provider === 'deepseek' ? '正在认真想一想' : '正在回复');
    setRunning(true);
    setPartial('');
    c.setError('');

    const userId = newId();
    const replyId = newId();
    activeReplyId.current = replyId;
    const persona = resolveDiaryPersona(c.r, activePersona.id);
    const personalRules = writingRules.usePersonalRules ? await readRules().catch(() => []) : [];
    const baseMessages = latestMessagesRef.current;
    const request = ideaDraftRequest({
      messages: baseMessages,
      existingIdea,
      recentIdeas: c.r.diaryIdeas ?? [],
      question: text,
      persona,
      writingRules,
      personalRules,
    });

    let output = '',
      lastSaved = '',
      lastCheckpoint = Date.now(),
      turnCharges: CallCharge[] = [],
      queue = Promise.resolve();

    const persistReply = (content: string, status: DiaryMessage['status']) =>
      c.app.editDatabase(db => {
        const replyMessage: DiaryMessage = {
          id: replyId,
          role: 'assistant',
          content,
          at: new Date().toISOString(),
          status,
          references: [],
          personaId: persona.id,
          personaName: persona.name,
          ...(turnCharges.length ? { charges: [...turnCharges] } : {}),
        };
        if (existingIdea) {
          const target = (db.rhythm?.diaryIdeas ?? []).find(i => i.id === existingIdea.id);
          if (!target || !target.chatHistory.some(m => m.id === userId))
            throw Error('灵感已删除，未写回回复');
          return saveIdea(
            db,
            {
              title: target.title,
              content: target.content,
              tags: target.tags,
              chatHistory: [...target.chatHistory.filter(m => m.id !== replyId), replyMessage],
            },
            target.id,
          ).db;
        }
        const current = (db.rhythm?.diaryDraftSessions ?? []).find(s => s.id === 'draft-idea');
        if (!current || !current.messages.some(m => m.id === userId))
          throw Error('灵感草稿已清空，未写回回复');
        return upsertDraftSession(db, {
          ...current,
          kind: 'idea',
          messages: [...current.messages.filter(m => m.id !== replyId), replyMessage],
          updatedAt: new Date().toISOString(),
        });
      }, '保存灵感对话回复');

    try {
      const now = new Date().toISOString();
      const userMessage: DiaryMessage = {
        id: userId,
        role: 'user',
        content: text.trim(),
        at: now,
        status: 'complete',
        references: [],
      };
      await c.app.editDatabase(db => {
        if (existingIdea) {
          const target = (db.rhythm?.diaryIdeas ?? []).find(i => i.id === existingIdea.id);
          if (!target) throw Error('灵感已不存在');
          return saveIdea(
            db,
            {
              title: target.title,
              content: target.content,
              tags: target.tags,
              personaId: persona.id,
              chatHistory: [...target.chatHistory, userMessage],
            },
            target.id,
          ).db;
        }
        return upsertDraftSession(db, {
          ...latestDraftRef.current,
          id: 'draft-idea',
          kind: 'idea',
          personaId: persona.id,
          messages: [...latestDraftRef.current.messages, userMessage],
          updatedAt: now,
        });
      }, '保存灵感提问');

      setInput('');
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
              .then(() => persistReply(value, 'interrupted'))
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
      await persistReply(output, 'complete');
    } catch (e) {
      await queue;
      let saved = true;
      try {
        if (output || turnCharges.length)
          await persistReply(output || '本轮未生成正文', 'interrupted');
      } catch {
        saved = false;
        const content = output || '本轮未生成正文';
        setUnsaved({
          id: replyId,
          content,
          save: async () => {
            await persistReply(content, 'interrupted');
          },
        });
      }
      c.setError(
        !saved
          ? '回复尚未保存，文字暂留在当前页面。'
          : abort.signal.aborted
            ? '本轮已停止'
            : e instanceof Error
              ? e.message
              : '对话未完成',
      );
    } finally {
      chatController.current = null;
      setRunning(false);
      setPartial('');
      activeReplyId.current = '';
    }
  }

  async function runExtractIdea() {
    if (extractController.current || extractBusy || running) return;
    const abort = new AbortController();
    extractController.current = abort;
    setExtractBusy(true);
    c.setError('');
    try {
      if (c.app.demo) throw Error('示例模式不发送对话到 AI');
      const personalRules = writingRules.usePersonalRules ? await readRules().catch(() => []) : [];
      const result = await extractIdeaFromDialogue({
        messages: latestMessagesRef.current,
        existingIdea,
        writingRules,
        personalRules,
        config: c.app.aiConfig,
        key: c.app.apiKey,
        signal: abort.signal,
        rates: c.app.rates,
      });
      setIdeaPreview({
        title: result.title,
        content: result.nextStep
          ? `${result.content}\n\n最小试探一步：${result.nextStep}`
          : result.content,
        status: existingIdea?.status ?? 'spark',
        tagsText: result.tags.join('，'),
        charges: [result.charge],
      });
    } catch (e) {
      if (!abort.signal.aborted) c.setError(e instanceof Error ? e.message : '灵感整理失败');
    } finally {
      extractController.current = null;
      setExtractBusy(false);
    }
  }

  async function savePreview() {
    if (!ideaPreview || !ideaPreview.title.trim() || !ideaPreview.content.trim()) return;
    const tags = [
      ...new Set(
        ideaPreview.tagsText
          .split(/[,，\n]/)
          .map(t => t.trim())
          .filter(Boolean),
      ),
    ];
    let savedId = '';
    await c.act(async () => {
      await c.save(
        db => {
          const result = saveIdea(
            db,
            {
              title: ideaPreview.title.trim(),
              content: ideaPreview.content.trim(),
              status: ideaPreview.status,
              tags,
              personaId: activePersona.id,
              sourceDate: existingIdea?.sourceDate ?? date,
              chatHistory: latestMessagesRef.current,
              charges: [...(existingIdea?.charges ?? []), ...ideaPreview.charges].slice(-100),
            },
            existingIdea?.id,
          );
          savedId = result.idea.id;
          return !existingIdea && draftSession
            ? removeDraftSession(result.db, draftSession.id)
            : result.db;
        },
        existingIdea ? '更新灵感记录' : '存入灵感盒',
      );
      setIdeaPreview(null);
      onSavedIdea(savedId);
    });
  }

  return (
    <Sheet
      title={existingIdea ? `碰撞灵感 · ${existingIdea.title}` : '突然有个 Idea · 和 AI 聊聊'}
      close={close}
      protectChanges
      saving={c.saving || running || extractBusy}
    >
      <DraftStatus dirty={!!input || !!ideaPreview || !!unsaved} />
      <div className="rhythm-form">
        <div className="dialogue-topbar">
          <div className="persona-strip" role="radiogroup" aria-label="选择灵感碰撞性格">
            {personas.map(p => (
              <button
                key={p.id}
                type="button"
                className={activePersona.id === p.id ? 'selected' : ''}
                disabled={running || c.saving}
                onClick={() => void switchPersona(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <button type="button" className="text-button" onClick={() => openStudio('personas')}>
            <SlidersHorizontal size={14} /> 性格/规则
          </button>
        </div>

        <p className="field-hint">
          专用于记录突然冒出的创意和点子，与晚上的生活日记分开保存、互不干扰。
        </p>

        {messages.length === 0 && !running && (
          <div className="dialogue-welcome">
            <article className="diary-message assistant">
              <small>{activePersona.name}</small>
              <div className="diary-content">
                刚想到什么点子了？不用先想成完整方案，哪怕只是一句念头直接丢给我就行。
              </div>
            </article>
            <div className="diary-prompts">
              {ideaStarterChips.map(chip => (
                <button
                  key={chip}
                  type="button"
                  disabled={c.app.demo}
                  onClick={() => void sendTurn(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages
          .filter(m => m.id !== unsaved?.id && (!running || m.id !== activeReplyId.current))
          .map(message => (
            <article className={`diary-message ${message.role}`} key={message.id}>
              <small>
                {message.role === 'user' ? '我' : message.personaName || activePersona.name}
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
              {partial || '正在接住你的点子…'}
            </div>
          </article>
        )}

        {unsaved && (
          <article className="diary-message assistant" data-unsaved-reply>
            <small>{activePersona.name} · 尚未保存</small>
            <div className="diary-content">{unsaved.content}</div>
            <button
              type="button"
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

        <div className="diary-compose">
          <textarea
            aria-label="灵感对话输入框"
            placeholder={`把突然冒出的点子丢给「${activePersona.name}」……`}
            rows={3}
            maxLength={diaryLimits.question}
            value={input}
            onChange={e => setInput(e.target.value)}
          />
          <div className="diary-compose-actions">
            <button
              type="button"
              className="primary-button"
              disabled={running || !!unsaved || !input.trim() || c.app.demo}
              onClick={() => void sendTurn(input)}
            >
              发送
            </button>
            {running && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => chatController.current?.abort()}
              >
                停止
              </button>
            )}
            {!existingIdea && (
              <button
                type="button"
                className="secondary-button"
                disabled={running || !draftSession}
                onClick={() => setResetConfirm(true)}
              >
                清空草稿
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          className="primary-button"
          disabled={extractBusy || running || c.app.demo || !messages.some(m => m.role === 'user')}
          onClick={() => void runExtractIdea()}
        >
          <Sparkles size={15} />
          {extractBusy
            ? '正在按你的语气提炼灵感…'
            : existingIdea
              ? '整理并更新这条灵感'
              : '整理并存入灵感盒'}
        </button>

        {ideaPreview && (
          <div className="compose-preview-card">
            <div className="studio-subpanel-head">
              <strong>灵感草稿预览 · 可先微调再存入</strong>
              <button type="button" className="text-button" onClick={() => setIdeaPreview(null)}>
                收起
              </button>
            </div>
            <label>
              灵感标题
              <input
                maxLength={100}
                value={ideaPreview.title}
                onChange={e => setIdeaPreview({ ...ideaPreview, title: e.target.value })}
              />
            </label>
            <ChoicePicker
              label="当前状态"
              value={ideaPreview.status}
              options={Object.entries(ideaStatusLabels).map(([id, label]) => ({ id, label }))}
              onChange={v => setIdeaPreview({ ...ideaPreview, status: v as DiaryIdeaStatus })}
            />
            <label>
              想法内容
              <textarea
                rows={6}
                maxLength={20000}
                value={ideaPreview.content}
                onChange={e => setIdeaPreview({ ...ideaPreview, content: e.target.value })}
              />
            </label>
            <label>
              标签（逗号分隔）
              <input
                value={ideaPreview.tagsText}
                maxLength={400}
                onChange={e => setIdeaPreview({ ...ideaPreview, tagsText: e.target.value })}
              />
            </label>
            <UsageDetails calls={ideaPreview.charges} />
            <button
              type="button"
              className="primary-button"
              disabled={c.saving || !ideaPreview.title.trim() || !ideaPreview.content.trim()}
              onClick={() => void savePreview()}
            >
              {existingIdea ? '保存更新' : '存入灵感盒'}
            </button>
          </div>
        )}
      </div>

      {resetConfirm && draftSession && (
        <Confirm
          title="清空这段灵感对话草稿？"
          close={() => setResetConfirm(false)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.save(db => removeDraftSession(db, draftSession.id), '清空灵感对话草稿');
              setResetConfirm(false);
              setIdeaPreview(null);
            })
          }
        >
          只清除未存入的草稿对话，已保存的灵感与日记均保留。
        </Confirm>
      )}
    </Sheet>
  );
}

export function IdeaEditorSheet({
  idea,
  date,
  close,
  onSaved,
}: {
  idea?: DiaryIdea;
  date: string;
  close: () => void;
  onSaved: (id: string) => void;
}) {
  const c = useRhythmActions();
  const [title, setTitle] = useState(idea?.title ?? '');
  const [content, setContent] = useState(idea?.content ?? '');
  const [status, setStatus] = useState<DiaryIdeaStatus>(idea?.status ?? 'spark');
  const [tagsText, setTagsText] = useState(idea?.tags.join('，') ?? '');
  return (
    <Sheet
      title={idea ? '编辑灵感' : '速记一条灵感'}
      close={close}
      protectChanges
      saving={c.saving}
    >
      <DraftForm
        className="rhythm-form"
        onSubmit={e => {
          e.preventDefault();
          const tags = [
            ...new Set(
              tagsText
                .split(/[,，\n]/)
                .map(t => t.trim())
                .filter(Boolean),
            ),
          ];
          let savedId = '';
          void c.act(async () => {
            await c.save(
              db => {
                const res = saveIdea(
                  db,
                  {
                    title,
                    content,
                    status,
                    tags,
                    sourceDate: idea?.sourceDate ?? date,
                  },
                  idea?.id,
                );
                savedId = res.idea.id;
                return res.db;
              },
              idea ? '更新灵感' : '速记灵感',
            );
            onSaved(savedId);
          });
        }}
      >
        <label>
          灵感标题
          <input
            aria-label="灵感标题"
            required
            maxLength={100}
            placeholder="用一句话概括这个点子…"
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
        </label>
        <ChoicePicker
          label="当前状态"
          value={status}
          options={Object.entries(ideaStatusLabels).map(([id, label]) => ({ id, label }))}
          onChange={v => setStatus(v as DiaryIdeaStatus)}
        />
        <label>
          想法内容
          <textarea
            aria-label="灵感内容"
            required
            rows={7}
            maxLength={20000}
            placeholder="为什么想做它、大概是什么画面或做法……"
            value={content}
            onChange={e => setContent(e.target.value)}
          />
        </label>
        <label>
          标签（逗号分隔）
          <input
            aria-label="灵感标签"
            maxLength={400}
            placeholder="例如：产品、副业、课程设计"
            value={tagsText}
            onChange={e => setTagsText(e.target.value)}
          />
        </label>
        <ErrorNotice error={c.error} />
        <button className="primary-button" disabled={c.saving}>
          保存灵感
        </button>
      </DraftForm>
    </Sheet>
  );
}

export function IdeaDetailSheet({
  idea,
  close,
  onEdit,
  onContinueChat,
}: {
  idea: DiaryIdea;
  close: () => void;
  onEdit: () => void;
  onContinueChat: () => void;
}) {
  const c = useRhythmActions();
  const [removing, setRemoving] = useState(false);

  async function setStatus(status: DiaryIdeaStatus) {
    await c.act(() =>
      c.save(
        db =>
          saveIdea(
            db,
            { title: idea.title, content: idea.content, tags: idea.tags, status },
            idea.id,
          ).db,
        '更新灵感状态',
      ),
    );
  }

  async function convertToTask() {
    await c.act(async () => {
      await c.save(
        db =>
          saveRecord(db, 'task', {
            title: idea.title,
            note: idea.content.slice(0, 1800),
            category: '灵感落地',
          }).db,
        '将灵感转为待办任务',
      );
      c.app.notify(`已将「${idea.title}」加入待办任务`);
    });
  }

  return (
    <Sheet title={idea.title} close={close} saving={c.saving}>
      <div className="rhythm-form">
        <div className="diary-detail-bar">
          <span className="idea-status-pill">{ideaStatusLabels[idea.status]}</span>
          <div className="diary-detail-actions">
            <button type="button" className="text-button" onClick={onEdit}>
              编辑
            </button>
            <button
              type="button"
              className="text-button danger-action"
              onClick={() => setRemoving(true)}
            >
              删除
            </button>
          </div>
        </div>

        <div className="idea-status-filter" role="group" aria-label="切换灵感状态">
          {(Object.entries(ideaStatusLabels) as [DiaryIdeaStatus, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={idea.status === id}
              className={idea.status === id ? 'selected' : ''}
              disabled={c.saving}
              onClick={() => void setStatus(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="diary-content">{idea.content}</div>

        {idea.tags.length > 0 && (
          <div className="diary-tags">
            {idea.tags.map(t => (
              <span key={t}>{t}</span>
            ))}
          </div>
        )}

        <p className="field-hint">
          创建于 {idea.createdAt.slice(0, 10)} · 更新于 {idea.updatedAt.slice(0, 10)}
        </p>

        <ErrorNotice error={c.error} />

        <div className="idea-detail-actions">
          <button type="button" className="primary-button" onClick={onContinueChat}>
            <MessageSquare size={15} /> 继续和 AI 碰撞
          </button>
          {c.app.modules.tasks && (
            <button
              type="button"
              className="secondary-button"
              disabled={c.saving}
              onClick={() => void convertToTask()}
            >
              <ListPlus size={15} /> 转为一条待办任务
            </button>
          )}
        </div>

        <UsageDetails
          calls={[
            ...(idea.charges ?? []),
            ...idea.chatHistory.flatMap(
              message => message.charges ?? (message.charge ? [message.charge] : []),
            ),
          ]}
        />

        {idea.chatHistory.length > 0 && (
          <details className="diary-snapshot">
            <summary>当时与 AI 的碰撞过程（{idea.chatHistory.length} 条消息）</summary>
            <div className="idea-chat-log">
              {idea.chatHistory.map(m => (
                <article className={`diary-message ${m.role}`} key={m.id}>
                  <small>{m.role === 'user' ? '我' : m.personaName || 'AI'}</small>
                  <div className="diary-content">{m.content}</div>
                </article>
              ))}
            </div>
          </details>
        )}
      </div>

      {removing && (
        <Confirm
          title={`删除灵感「${idea.title}」？`}
          close={() => setRemoving(false)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.save(db => removeIdea(db, idea.id), '删除灵感');
              close();
            })
          }
        >
          正文与关联对话将一起删除，可通过操作记录撤销。
        </Confirm>
      )}
    </Sheet>
  );
}
