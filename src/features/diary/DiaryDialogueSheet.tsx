import { diaryLimits } from '../../domain/diaryLimits';
import { diaryLocalTime } from '../../domain/diaryTime';
import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, Sparkles } from 'lucide-react';
import { newId } from '../../domain/domain';
import { allDiaryPersonas, resolveDiaryPersona, writingRulesOf } from '../../domain/diaryPersonas';
import {
  dailySnapshot,
  markFragmentsUsed,
  removeDraftSession,
  saveDiary,
  saveIdea,
  upsertDraftSession,
} from '../../domain/rhythm';
import type { DiaryDraftSession, DiaryMessage } from '../../domain/rhythmSchema';
import {
  captureDialogueDetails,
  chatWithDiary,
  composeDiaryFromDialogue,
  dialogueDraftRequest,
  extractIdeaFromDialogue,
} from '../../assistant/diaryAi';
import { selectStyleSamples } from '../../assistant/diaryMemory';
import { readRules } from '../../assistant/personalRules';
import type { CallCharge } from '../../assistant/billing';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { Sheet } from '../../ui/Sheet';
import { DraftStatus } from '../../ui/draftState';
import { UsageDetails } from '../assistant/UsageDetails';
import { Confirm, ErrorNotice, useRhythmActions } from '../rhythm/shared';

const starterChips = [
  '今天有点累，随便聊聊几句',
  '记一件今天印象挺深的小事',
  '你直接采访我，每次问我一个短问题',
];

export function DiaryDialogueSheet({
  date,
  close,
  onSavedDiary,
  openStudio,
}: {
  date: string;
  close: () => void;
  onSavedDiary: (id: string) => void;
  openStudio: (tab?: 'personas' | 'rules' | 'memories') => void;
}) {
  const c = useRhythmActions();
  const personas = allDiaryPersonas(c.r);
  const existingSession = (c.r.diaryDraftSessions ?? []).find(
    s => s.date === date && s.kind !== 'idea',
  );
  const todayEntry = (c.app.db.diaries ?? []).find(d => d.date === date);
  const todayFragments = (c.r.diaryFragments ?? []).filter(f => f.date === date);
  const writingRules = writingRulesOf(c.r);

  const [ephemeralPersonaId, setEphemeralPersonaId] = useState(
    existingSession?.personaId ?? resolveDiaryPersona(c.r).id,
  );
  const activePersona = resolveDiaryPersona(c.r, existingSession?.personaId ?? ephemeralPersonaId);

  const session: DiaryDraftSession = existingSession ?? {
    id: `draft-${date}`,
    date,
    personaId: activePersona.id,
    messages: [],
    capturedNotes: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const [input, setInput] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [replyStage, setReplyStage] = useState('正在认真想一想');
  const [running, setRunning] = useState(false);
  const [partial, setPartial] = useState('');
  const [captureBusy, setCaptureBusy] = useState(false);
  const [composeBusy, setComposeBusy] = useState(false);
  const [ideaBusy, setIdeaBusy] = useState(false);
  const aiBusy = running || captureBusy || composeBusy || ideaBusy;
  const [resetConfirm, setResetConfirm] = useState(false);
  const [unsaved, setUnsaved] = useState<{
    id: string;
    content: string;
    save: () => Promise<void>;
  } | null>(null);
  const [draftPreview, setDraftPreview] = useState<{
    content: string;
    moodScore: number;
    tagsText: string;
    highlights: string[];
    charges: CallCharge[];
  } | null>(null);
  const [extractedIdea, setExtractedIdea] = useState<{
    title: string;
    content: string;
    tagsText: string;
    charge: CallCharge;
  } | null>(null);

  const chatController = useRef<AbortController | null>(null);
  const taskController = useRef<AbortController | null>(null);
  const activeReplyId = useRef('');
  const latestSessionRef = useRef(session);
  latestSessionRef.current = session;

  useEffect(() => {
    return () => {
      chatController.current?.abort();
      taskController.current?.abort();
    };
  }, []);

  async function switchPersona(personaId: string) {
    setEphemeralPersonaId(personaId);
    await c.act(async () => {
      if (existingSession) {
        await c.save(
          db =>
            upsertDraftSession(db, {
              ...existingSession,
              personaId,
              updatedAt: new Date().toISOString(),
            }),
          '切换日记对话性格',
        );
      } else {
        await c.change(r => {
          r.activePersonaId = personaId;
        }, '选择日记对话性格');
      }
    });
  }

  async function addManualCapturedNote() {
    const clean = manualNote.trim();
    if (!clean) return;
    await c.act(async () => {
      await c.save(
        db =>
          upsertDraftSession(db, {
            ...latestSessionRef.current,
            capturedNotes: [
              ...latestSessionRef.current.capturedNotes,
              { id: newId(), text: clean, at: new Date().toISOString() },
            ],
            updatedAt: new Date().toISOString(),
          }),
        '记录对话细节',
      );
      setManualNote('');
    });
  }

  async function removeCapturedNote(id: string) {
    if (!existingSession) return;
    await c.act(() =>
      c.save(
        db =>
          upsertDraftSession(db, {
            ...existingSession,
            capturedNotes: existingSession.capturedNotes.filter(n => n.id !== id),
            updatedAt: new Date().toISOString(),
          }),
        '删除已捕捉细节',
      ),
    );
  }

  async function sendTurn(text: string) {
    if (chatController.current || taskController.current || unsaved || !text.trim()) return;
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
    const baseSession = latestSessionRef.current;
    const persona = resolveDiaryPersona(c.r, baseSession.personaId);
    const personalRules = writingRules.usePersonalRules ? await readRules().catch(() => []) : [];
    const request = dialogueDraftRequest({
      session: baseSession,
      snapshot: dailySnapshot(c.app.db, date),
      diaries: c.app.db.diaries ?? [],
      fragments: todayFragments,
      question: text,
      hideMoney: c.r.diaryPrivacy,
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
        const current = (db.rhythm?.diaryDraftSessions ?? []).find(s => s.id === baseSession.id);
        if (!current || !current.messages.some(m => m.id === userId))
          throw Error('草稿对话已清空，未写回回复');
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
        return upsertDraftSession(db, {
          ...current,
          messages: [...current.messages.filter(m => m.id !== replyId), message],
          updatedAt: new Date().toISOString(),
        });
      }, '保存日记对话草稿回复');

    try {
      const now = new Date().toISOString();
      await c.app.editDatabase(
        db =>
          upsertDraftSession(db, {
            ...baseSession,
            personaId: persona.id,
            messages: [
              ...baseSession.messages,
              {
                id: userId,
                role: 'user',
                content: text.trim(),
                at: now,
                status: 'complete',
                references: [],
              },
            ],
            updatedAt: now,
          }),
        '保存日记对话提问',
      );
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

  async function runCaptureDetails() {
    if (taskController.current || captureBusy || running) return;
    const abort = new AbortController();
    taskController.current = abort;
    setCaptureBusy(true);
    c.setError('');
    try {
      if (c.app.demo) throw Error('示例模式不发送对话到 AI');
      const result = await captureDialogueDetails({
        messages: latestSessionRef.current.messages,
        existingNotes: latestSessionRef.current.capturedNotes,
        config: c.app.aiConfig,
        key: c.app.apiKey,
        signal: abort.signal,
        rates: c.app.rates,
      });
      await c.save(db => {
        const current = db.rhythm?.diaryDraftSessions?.find(s => s.id === session.id);
        if (!current) throw Error('草稿已清空，未写回细节');
        const existingSet = new Set(current.capturedNotes.map(n => n.text));
        const added = [...new Set(result.notes)]
          .filter(text => !existingSet.has(text))
          .map(text => ({ id: newId(), text, at: new Date().toISOString() }));
        return upsertDraftSession(db, {
          ...current,
          capturedNotes: [...current.capturedNotes, ...added],
          charges: [...(current.charges ?? []), result.charge].slice(-100),
          updatedAt: new Date().toISOString(),
        });
      }, '捕捉字里行间细节');
      if (!result.notes.length) c.app.notify('当前对话里的细节都已捕捉过了');
    } catch (e) {
      if (!abort.signal.aborted) c.setError(e instanceof Error ? e.message : '细节捕捉失败');
    } finally {
      taskController.current = null;
      setCaptureBusy(false);
    }
  }

  async function runCompose(appendMode: boolean) {
    if (taskController.current || composeBusy || running) return;
    const abort = new AbortController();
    taskController.current = abort;
    setComposeBusy(true);
    c.setError('');
    try {
      if (c.app.demo) throw Error('示例模式不发送对话到 AI');
      const personalRules = writingRules.usePersonalRules ? await readRules().catch(() => []) : [];
      const styleSamples = writingRules.useStyleSamples
        ? selectStyleSamples(c.app.db.diaries ?? [])
        : [];
      const result = await composeDiaryFromDialogue({
        date,
        snapshot: dailySnapshot(c.app.db, date),
        hideMoney: c.r.diaryPrivacy,
        messages: latestSessionRef.current.messages,
        capturedNotes: latestSessionRef.current.capturedNotes,
        fragments: todayFragments,
        writingRules,
        styleSamples,
        personalRules,
        existingDiaryContent: appendMode ? todayEntry?.content : undefined,
        config: c.app.aiConfig,
        key: c.app.apiKey,
        signal: abort.signal,
        rates: c.app.rates,
      });
      const turnCharges = latestSessionRef.current.messages.flatMap(
        m => m.charges ?? (m.charge ? [m.charge] : []),
      );
      setDraftPreview({
        content: result.content,
        moodScore: result.moodScore,
        tagsText: result.tags.join('，'),
        highlights: result.highlights,
        charges: [...turnCharges, ...(latestSessionRef.current.charges ?? []), result.charge],
      });
    } catch (e) {
      if (!abort.signal.aborted) c.setError(e instanceof Error ? e.message : '整理成篇失败');
    } finally {
      taskController.current = null;
      setComposeBusy(false);
    }
  }

  async function commitPreview(appendMode: boolean) {
    if (!draftPreview || !draftPreview.content.trim()) return;
    const parsedTags = [
      ...new Set(
        draftPreview.tagsText
          .split(/[,，\n]/)
          .map(t => t.trim())
          .filter(Boolean),
      ),
    ];
    let savedId = '';
    await c.act(async () => {
      await c.save(
        db => {
          const target = appendMode ? db.diaries?.find(d => d.date === date) : undefined;
          const mergedContent = target
            ? `${target.content.trim()}\n\n${draftPreview.content.trim()}`
            : draftPreview.content.trim();
          const mergedTags = target ? [...new Set([...target.tags, ...parsedTags])] : parsedTags;
          const fragmentIds = todayFragments.map(f => f.id);
          const result = saveDiary(
            db,
            {
              date,
              content: mergedContent,
              moodScore: draftPreview.moodScore,
              tags: mergedTags,
              mode: target ? 'mixed' : 'dialogue',
              personaId: activePersona.id,
              sourceFragments: target
                ? [...new Set([...(target.sourceFragments ?? []), ...fragmentIds])]
                : fragmentIds,
              charges: [...(target?.charges ?? []), ...draftPreview.charges].slice(-100),
            },
            target?.id,
          );
          savedId = result.entry.id;
          let nextDb = markFragmentsUsed(result.db, fragmentIds, result.entry.id);
          if (existingSession) nextDb = removeDraftSession(nextDb, existingSession.id);
          return nextDb;
        },
        appendMode ? '追加对话成篇到今日日记' : '保存对话成篇日记',
      );
      setDraftPreview(null);
      onSavedDiary(savedId);
    });
  }

  async function runExtractIdeaFromChat() {
    if (taskController.current || ideaBusy || running) return;
    const abort = new AbortController();
    taskController.current = abort;
    setIdeaBusy(true);
    c.setError('');
    try {
      if (c.app.demo) throw Error('示例模式不发送对话到 AI');
      const personalRules = writingRules.usePersonalRules ? await readRules().catch(() => []) : [];
      const res = await extractIdeaFromDialogue({
        messages: latestSessionRef.current.messages,
        capturedNotes: latestSessionRef.current.capturedNotes,
        writingRules,
        personalRules,
        config: c.app.aiConfig,
        key: c.app.apiKey,
        signal: abort.signal,
        rates: c.app.rates,
      });
      setExtractedIdea({
        title: res.title,
        content: res.nextStep ? `${res.content}\n\n最小试探一步：${res.nextStep}` : res.content,
        tagsText: res.tags.join('，'),
        charge: res.charge,
      });
    } catch (e) {
      if (!abort.signal.aborted) c.setError(e instanceof Error ? e.message : '灵感提取失败');
    } finally {
      taskController.current = null;
      setIdeaBusy(false);
    }
  }

  async function saveExtractedIdea() {
    if (!extractedIdea || !extractedIdea.title.trim() || !extractedIdea.content.trim()) return;
    const tags = [
      ...new Set(
        extractedIdea.tagsText
          .split(/[,，\n]/)
          .map(t => t.trim())
          .filter(Boolean),
      ),
    ];
    await c.act(async () => {
      await c.save(
        db =>
          saveIdea(db, {
            title: extractedIdea.title.trim(),
            content: extractedIdea.content.trim(),
            tags,
            status: 'spark',
            personaId: activePersona.id,
            sourceDate: date,
            charges: [extractedIdea.charge],
          }).db,
        '从日记对话提取并存入灵感盒',
      );
      setExtractedIdea(null);
      c.app.notify(`已将「${extractedIdea.title.trim()}」单独存入灵感盒`);
    });
  }

  return (
    <Sheet
      title={`和 AI 聊今天 · ${date}`}
      close={close}
      protectChanges
      saving={c.saving || running || composeBusy || captureBusy || ideaBusy}
    >
      <DraftStatus
        dirty={!!input || !!manualNote || !!draftPreview || !!extractedIdea || !!unsaved}
      />
      <div className="rhythm-form">
        <div className="dialogue-topbar">
          <div className="persona-strip" role="radiogroup" aria-label="选择日记对话性格">
            {personas.map(p => (
              <button
                key={p.id}
                type="button"
                className={activePersona.id === p.id ? 'selected' : ''}
                disabled={aiBusy || c.saving}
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

        {todayFragments.length > 0 && (
          <div className="dialogue-fragments-banner">
            <small>今日随手记碎片（已自动带入对话线索）：</small>
            <div className="diary-tags">
              {todayFragments.map(f => (
                <span key={f.id}>
                  {diaryLocalTime(f.at)} {f.text}
                </span>
              ))}
            </div>
          </div>
        )}

        {session.messages.length === 0 && !running && (
          <div className="dialogue-welcome">
            <article className="diary-message assistant">
              <small>{activePersona.name}</small>
              <div className="diary-content">
                {activePersona.firstMessage || '今天过得怎么样？从最先浮上心头的一件小事说起就好。'}
              </div>
            </article>
            <div className="diary-prompts">
              {starterChips.map(chip => (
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

        {session.messages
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
              {partial || '正在接住你的话…'}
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

        <details className="captured-notes-tray" open={session.capturedNotes.length > 0}>
          <summary>字里行间已捕捉细节（{session.capturedNotes.length} 条）</summary>
          <div className="captured-notes-body">
            <div className="diary-fragment-chips">
              {session.capturedNotes.map(note => (
                <span className="fragment-chip" key={note.id}>
                  <span>{note.text}</span>
                  <button
                    type="button"
                    aria-label={`移除细节 ${note.text}`}
                    disabled={c.saving}
                    onClick={() => void removeCapturedNote(note.id)}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="diary-fragment-input">
              <input
                aria-label="手动补记一条细节"
                maxLength={diaryLimits.capturedNote}
                placeholder="手动补一条想留进日记的原话或细节…"
                value={manualNote}
                onChange={e => setManualNote(e.target.value)}
              />
              <button
                type="button"
                className="secondary-button"
                disabled={c.saving || !manualNote.trim()}
                onClick={() => void addManualCapturedNote()}
              >
                记下
              </button>
            </div>
            <button
              type="button"
              className="secondary-button"
              disabled={aiBusy || c.app.demo || !session.messages.some(m => m.role === 'user')}
              onClick={() => void runCaptureDetails()}
            >
              <Sparkles size={14} /> {captureBusy ? '正在捕捉细节…' : '从对话中捕捉新细节'}
            </button>
          </div>
        </details>

        <ErrorNotice error={c.error} />
        <UsageDetails calls={session.charges ?? []} />

        <div className="diary-compose">
          <label className="rhythm-check">
            <input
              type="checkbox"
              checked={c.r.diaryPrivacy}
              disabled={aiBusy || c.saving}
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
          <textarea
            aria-label="对话写日记输入框"
            placeholder={`跟「${activePersona.name}」随便说说今天发生了什么（支持语音转文字直接说大白话）…`}
            rows={3}
            maxLength={diaryLimits.question}
            value={input}
            onChange={e => setInput(e.target.value)}
          />
          <div className="diary-compose-actions">
            <button
              type="button"
              className="primary-button"
              disabled={aiBusy || !!unsaved || !input.trim() || c.app.demo}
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
            <button
              type="button"
              className="secondary-button"
              disabled={aiBusy || !existingSession}
              onClick={() => setResetConfirm(true)}
            >
              清空草稿
            </button>
          </div>
        </div>

        <div className="dialogue-compose-cta">
          <button
            type="button"
            className="primary-button"
            disabled={aiBusy || c.app.demo}
            onClick={() => void runCompose(false)}
          >
            {composeBusy ? '正在按你的语气整理成篇…' : '用我的语气整理成今日日记'}
          </button>
          {todayEntry && (
            <button
              type="button"
              className="secondary-button"
              disabled={aiBusy || c.app.demo}
              onClick={() => void runCompose(true)}
            >
              生成一段追加到已有日记
            </button>
          )}
          <button
            type="button"
            className="text-button"
            disabled={aiBusy || c.app.demo}
            onClick={() => void runExtractIdeaFromChat()}
          >
            {ideaBusy ? '正在分离提取灵感…' : '把刚聊到的 Idea 单独存进灵感盒'}
          </button>
        </div>

        {extractedIdea && (
          <div className="compose-preview-card">
            <div className="studio-subpanel-head">
              <strong>分离提取灵感 · 不影响今日日记草稿</strong>
              <button type="button" className="text-button" onClick={() => setExtractedIdea(null)}>
                收起
              </button>
            </div>
            <label>
              灵感标题
              <input
                maxLength={100}
                value={extractedIdea.title}
                onChange={e => setExtractedIdea({ ...extractedIdea, title: e.target.value })}
              />
            </label>
            <label>
              想法内容
              <textarea
                rows={4}
                maxLength={20000}
                value={extractedIdea.content}
                onChange={e => setExtractedIdea({ ...extractedIdea, content: e.target.value })}
              />
            </label>
            <label>
              标签（逗号分隔）
              <input
                maxLength={400}
                value={extractedIdea.tagsText}
                onChange={e => setExtractedIdea({ ...extractedIdea, tagsText: e.target.value })}
              />
            </label>
            <UsageDetails calls={[extractedIdea.charge]} />
            <button
              type="button"
              className="primary-button"
              disabled={c.saving || !extractedIdea.title.trim() || !extractedIdea.content.trim()}
              onClick={() => void saveExtractedIdea()}
            >
              单独存入灵感盒
            </button>
          </div>
        )}

        {draftPreview && (
          <div className="compose-preview-card">
            <div className="studio-subpanel-head">
              <strong>成篇草稿预览 · 可先微调再保存</strong>
              <button type="button" className="text-button" onClick={() => setDraftPreview(null)}>
                收起预览
              </button>
            </div>
            {draftPreview.highlights.length > 0 && (
              <div className="diary-tags">
                {draftPreview.highlights.map(h => (
                  <span key={h}>{h}</span>
                ))}
              </div>
            )}
            <ChoicePicker
              label="心情评分"
              value={String(draftPreview.moodScore)}
              options={[
                { id: '1', label: '1 · 很低落' },
                { id: '2', label: '2 · 有些疲惫' },
                { id: '3', label: '3 · 平平稳稳' },
                { id: '4', label: '4 · 还不错' },
                { id: '5', label: '5 · 很舒心' },
              ]}
              onChange={v => setDraftPreview({ ...draftPreview, moodScore: Number(v) })}
            />
            <label>
              日记正文草稿
              <textarea
                rows={9}
                maxLength={diaryLimits.content}
                value={draftPreview.content}
                onChange={e => setDraftPreview({ ...draftPreview, content: e.target.value })}
              />
            </label>
            <label>
              标签（用逗号分隔）
              <input
                value={draftPreview.tagsText}
                maxLength={600}
                onChange={e => setDraftPreview({ ...draftPreview, tagsText: e.target.value })}
              />
            </label>
            <UsageDetails calls={draftPreview.charges} />
            <div className="studio-actions-row">
              <button
                type="button"
                className="primary-button"
                disabled={c.saving || !draftPreview.content.trim()}
                onClick={() => void commitPreview(false)}
              >
                保存为新日记
              </button>
              {todayEntry && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={c.saving || !draftPreview.content.trim()}
                  onClick={() => void commitPreview(true)}
                >
                  追加到今日日记
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {resetConfirm && existingSession && (
        <Confirm
          title="清空这段日记对话草稿？"
          close={() => setResetConfirm(false)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.save(db => removeDraftSession(db, existingSession.id), '清空日记对话草稿');
              setResetConfirm(false);
              setDraftPreview(null);
            })
          }
        >
          只清除本次对话草稿与捕捉细节，今日随手记碎片和已保存的日记不受影响。
        </Confirm>
      )}
    </Sheet>
  );
}
