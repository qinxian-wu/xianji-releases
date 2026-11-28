import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { errorText } from '../../ui/feedback';
import { money, newId } from '../../domain/domain';
import { confirmDeletionWithHistory } from '../../domain/deletionHistory';
import { runAgent } from '../../assistant/agent';
import type { ApiMessage, Transport } from '../../assistant/agent';
import { AgentFailure, failedTurnContext } from '../../assistant/agentFailure';
import { createTransport } from '../../assistant/aiTransport';
import { meterTransport } from '../../assistant/billing';
import {
  parseRemember,
  readRules,
  rememberRule,
  withPersonalRules,
} from '../../assistant/personalRules';
import type { CallCharge } from '../../assistant/billing';
import { defaultAssistantMode } from '../../assistant/assistantMode';
import type { AssistantMode } from '../../assistant/assistantMode';
import { applyDraftRows, extractDrafts } from '../../assistant/assistantDrafts';
import type { DraftRow } from '../../assistant/assistantDrafts';
import type { ReviewReport } from '../../assistant/reviewReport';
import { openPhoneAction, phoneActionsAvailable } from '../../assistant/phoneActions';
import type { PhoneAction } from '../../assistant/phoneActions';
import { prepareAttachmentRequest, removeAttachmentFiles } from '../../assistant/attachments';
import type { ChatAttachment } from '../../assistant/attachments';
import {
  activateConversation,
  conversationHistory,
  conversationMode,
  loadConversation,
  makeChatEntry,
  saveChatHistory,
  withConversationMode,
} from '../../assistant/chatHistory';
import type { SavedChatEntry } from '../../assistant/chatHistory';
import {
  loadIssueReports,
  makeIssueRecord,
  precedingUser,
  saveIssueReport,
} from '../../assistant/issueReports';
import type { IssueRecord } from '../../assistant/issueReports';

export type ChatEntry = SavedChatEntry;
const STOPPED = '已停止这次请求';

type Session = {
  messages: ChatEntry[];
  draft: string;
  setDraft: (text: string) => void;
  attachments: ChatAttachment[];
  setAttachments: (items: ChatAttachment[]) => void;
  replaceAttachments: (items: ChatAttachment[]) => void;
  attachmentBusy: boolean;
  setAttachmentBusy: (busy: boolean) => void;
  attachmentError: string;
  setAttachmentError: (text: string) => void;
  composeTask: 'message' | 'draft';
  setComposeTask: (task: 'message' | 'draft') => void;
  chatMode: AssistantMode;
  modeError: string;
  progress: string;
  running: boolean;
  historyError: string;
  retryHistorySave: () => void;
  issueIds: Set<string>;
  issueError: string;
  issueBusy: boolean;
  pendingIssueCount: number;
  issuesOpen: boolean;
  setIssuesOpen: (open: boolean) => void;
  sessionId: string;
  newConversation: () => void;
  startNewChat: () => Promise<void>;
  resumeChat: (sessionId: string) => Promise<void>;
  changeChatMode: (next: AssistantMode) => Promise<boolean>;
  send: () => Promise<void>;
  stop: () => void;
  resolveDeletion: (entryId: string, confirmed: boolean) => Promise<void>;
  launchPhoneAction: (entryId: string, actionId: string) => Promise<void>;
  addReview: (report: ReviewReport) => void;
  interpretReview: (report: ReviewReport) => Promise<void>;
  updateDraftPlan: (entryId: string, rows: DraftRow[]) => Promise<void>;
  applySavedDraft: (entryId: string, rows: DraftRow[], allowConflicts: boolean) => Promise<void>;
  reportMessage: (message: ChatEntry) => Promise<void>;
  retryIssues: () => Promise<void>;
  editFailed: (index: number) => void;
};

const SessionContext = createContext<Session | null>(null);
export function useAssistantSession() {
  const value = useContext(SessionContext);
  if (!value) throw Error('AssistantSessionProvider missing');
  return value;
}

/**
 * The conversation outlives the assistant screen: closing it keeps the current
 * messages, draft and pending attachments, exactly like the 0.5 bottom sheet did.
 */
export function AssistantSessionProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const { db, modules, activeModules, demo, aiConfig, apiKey, rates, loaded, busy } = app;
  const { open } = useNavigation();
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentError, setAttachmentError] = useState('');
  const [composeTask, setComposeTask] = useState<'message' | 'draft'>('message');
  const [chatMode, setChatMode] = useState<AssistantMode>(defaultAssistantMode);
  const [modeError, setModeError] = useState('');
  const [progress, setProgress] = useState('');
  const [running, setRunning] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [issueIds, setIssueIds] = useState<Set<string>>(new Set());
  const [issueError, setIssueError] = useState('');
  const [issueBusy, setIssueBusy] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(() => newId());
  const pendingIssues = useRef(new Map<string, IssueRecord>());
  const history = useRef<ApiMessage[]>([]);
  const sessionId = useRef(sessionKey);
  const abort = useRef<AbortController | null>(null);
  const requestActive = useRef(false);
  const committing = useRef(false);
  const live = useRef({ messages, attachments, db });
  live.current = { messages, attachments, db };

  const replaceAttachments = useCallback((next: ChatAttachment[]) => {
    const { messages: current, attachments: pending } = live.current;
    const saved = new Set(current.flatMap(row => row.attachments ?? []).map(item => item.id));
    void removeAttachmentFiles(
      pending.filter(item => !next.some(value => value.id === item.id) && !saved.has(item.id)),
    );
    setAttachments(next);
    setAttachmentError('');
  }, []);

  const newConversation = useCallback(() => {
    abort.current?.abort();
    replaceAttachments([]);
    setComposeTask('message');
    const id = newId();
    sessionId.current = id;
    setSessionKey(id);
    history.current = [];
    setChatMode(defaultAssistantMode);
    setModeError('');
    setMessages([]);
    setDraft('');
    setHistoryError('');
    void activateConversation(id).catch(() => app.notify('新对话状态未能保存'));
  }, [app, replaceAttachments]);

  // React to app-wide changes without App owning the chat.
  useEffect(
    () =>
      app.subscribe(event => {
        if (event.type === 'reset-conversation') newConversation();
        if (event.type === 'operations-undone')
          history.current = conversationHistory(live.current.messages, event.db.operationHistory);
      }),
    [app, newConversation],
  );

  useEffect(() => {
    let active = true;
    if (loaded && messages.length)
      void saveChatHistory(messages)
        .then(() => {
          if (active) setHistoryError('');
        })
        .catch(e => {
          if (active) setHistoryError(errorText(e));
        });
    return () => {
      active = false;
    };
  }, [messages, loaded]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadIssueReports()
        .then(store => {
          if (active) setIssueIds(new Set(store.records.map(row => row.id)));
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener('daylist:issues-changed', refresh);
    return () => {
      active = false;
      window.removeEventListener('daylist:issues-changed', refresh);
    };
  }, []);

  const saveBeforeSwitch = useCallback(async () => {
    const current = live.current.messages;
    if (!current.length) return true;
    try {
      await saveChatHistory(current);
      setHistoryError('');
      return true;
    } catch (e) {
      setHistoryError(errorText(e));
      app.notify('当前对话尚未保存，请先重试保存或清理旧会话');
      return false;
    }
  }, [app]);

  const locked = () => requestActive.current || busy || attachmentBusy || app.isLocked();

  async function startNewChat() {
    if (locked()) return;
    await app.mutate(async () => {
      if (await saveBeforeSwitch()) newConversation();
    });
  }

  async function resumeChat(id: string) {
    if (locked() || id === sessionId.current) return;
    await app.mutate(async () => {
      if (!(await saveBeforeSwitch())) return;
      const entries = await loadConversation(id);
      if (!entries.length) throw Error('这段对话已不在本机，可能已被删除');
      replaceAttachments([]);
      sessionId.current = id;
      setSessionKey(id);
      history.current = conversationHistory(entries, live.current.db.operationHistory);
      setComposeTask('message');
      setChatMode(conversationMode(entries));
      setModeError('');
      setMessages(entries);
      setDraft('');
      setHistoryError('');
      void activateConversation(id).catch(() => app.notify('会话状态未能保存'));
    });
  }

  async function changeChatMode(next: AssistantMode) {
    if (next === chatMode) return true;
    if (requestActive.current || busy || app.isLocked()) return false;
    let changed = false;
    await app.mutate(async () => {
      const updated = withConversationMode(live.current.messages, next);
      try {
        // Persist the selection and cancelled deletion cards together before
        // exposing a new execution state. Failure leaves the old mode intact.
        if (updated.length) await saveChatHistory(updated);
        setMessages(updated);
        setChatMode(next);
        setModeError('');
        changed = true;
        history.current = conversationHistory(updated, live.current.db.operationHistory);
      } catch (e) {
        setModeError(`对话功能切换未保存：${errorText(e)}。请重试，当前模式未改变。`);
      }
    });
    return changed;
  }

  async function storeIssue(record: IssueRecord) {
    pendingIssues.current.set(record.id, record);
    try {
      const next = await saveIssueReport(record);
      pendingIssues.current.delete(record.id);
      setIssueIds(new Set(next.records.map(row => row.id)));
      if (!pendingIssues.current.size) setIssueError('');
    } catch (e) {
      setIssueError(`问题记录尚未保存：${errorText(e)}。原问答仍在对话中，可重试收集。`);
    }
  }
  async function captureIssue(user: ChatEntry, reply: ChatEntry, manual = false) {
    // Isolated from the business transaction: feedback storage failure must never
    // turn a successful database commit into an apparent rolled-back operation.
    try {
      const record = makeIssueRecord(user, reply, {
        manual,
        secrets: [apiKey],
        enabledModules: manual ? undefined : activeModules,
      });
      if (record) await storeIssue(record);
    } catch {
      setIssueError('这轮问答暂时无法加入问题记录，原聊天仍保留，请重试。');
    }
  }
  async function reportMessage(message: ChatEntry) {
    if (busy || issueBusy) return;
    if (issueIds.has(message.id)) {
      setIssuesOpen(true);
      return;
    }
    const user = precedingUser(messages, message.id);
    if (!user) {
      setIssueError('没有找到对应的用户指令，请在完整历史对话中记录问题。');
      return;
    }
    setIssueBusy(true);
    try {
      await captureIssue(user, message, true);
    } finally {
      setIssueBusy(false);
    }
  }
  async function retryIssues() {
    if (issueBusy || busy) return;
    setIssueBusy(true);
    try {
      for (const record of [...pendingIssues.current.values()]) await storeIssue(record);
    } finally {
      setIssueBusy(false);
    }
  }

  function stop() {
    if (!committing.current) abort.current?.abort();
  }

  async function send() {
    if ((!draft.trim() && !attachments.length) || locked()) return;
    const rule = composeTask === 'message' && !attachments.length ? parseRemember(draft) : null;
    if (
      rule === null &&
      composeTask === 'message' &&
      chatMode === 'operate' &&
      !activeModules.length &&
      !phoneActionsAvailable()
    ) {
      open({ type: 'settings' });
      app.notify('先开启需要的功能模块');
      return;
    }
    if (demo) {
      app.notify('请先退出示例，再使用在线助手');
      return;
    }
    const deletion = [...messages]
      .reverse()
      .find(entry => entry.deletionRequest?.status === 'pending');
    if (
      !attachments.length &&
      composeTask === 'message' &&
      chatMode === 'operate' &&
      deletion &&
      ['确认删除', '取消删除'].includes(draft.trim())
    ) {
      const confirmed = draft.trim() === '确认删除';
      setDraft('');
      await resolveDeletion(deletion.id, confirmed);
      return;
    }
    if (!apiKey && rule === null) {
      open({ type: 'settings' });
      app.notify('先填写 API Key，即可连接助手');
      return;
    }
    const text =
      draft.trim() ||
      (composeTask === 'draft'
        ? '请从附件提取可核对的资料草稿，先不要写入任何记录。'
        : '请帮我解读这些附件，先不要修改任何记录。');
    const selectedAttachments = attachments.length ? [...attachments] : undefined;
    const turnMode = composeTask === 'draft' ? 'chat' : chatMode;
    const task = composeTask;
    void activateConversation(sessionId.current).catch(() => {});
    const userEntry = makeChatEntry('user', text, aiConfig, sessionId.current, {
      mode: turnMode,
      conversationMode: chatMode,
      attachments: selectedAttachments,
      ...(rule !== null ? { localRuleCommand: true } : {}),
    });
    const turnId = sessionId.current;
    const turnHistory = [...history.current];
    const controller = new AbortController();
    let receivedReply = '';
    requestActive.current = true;
    abort.current = controller;
    setRunning(true);
    const publish = async (reply: ChatEntry) => {
      const next = [
        ...[...messages, userEntry].map(entry =>
          reply.deletionRequest && entry.deletionRequest?.status === 'pending'
            ? {
                ...entry,
                deletionRequest: { ...entry.deletionRequest, status: 'cancelled' as const },
              }
            : entry,
        ),
        reply,
      ];
      // Keep the request busy until the reply is durable. An effect alone can be interrupted
      // by an immediate Activity recreation after the UI says the request is complete.
      await saveChatHistory(next).catch(e => setHistoryError(errorText(e)));
      if (sessionId.current === turnId) {
        setMessages(next);
      }
    };
    try {
      await (async () => {
        if (rule !== null) {
          try {
            committing.current = true;
            await rememberRule(rule);
            await publish(
              makeChatEntry('assistant', '个人规则已保存到本机：' + rule, aiConfig, turnId, {
                mode: chatMode,
                conversationMode: chatMode,
                localRuleCommand: true,
              }),
            );
            if (sessionId.current === turnId) {
              setDraft('');
              setAttachmentError('');
            }
          } catch (e) {
            setAttachmentError(errorText(e));
          }
          return;
        }
        // Keep the composer intact if local attachment/history storage fails. No API
        // request or business mutation is attempted before the sent turn is durable.
        let rules: string[];
        try {
          setProgress('正在准备消息…');
          rules = await readRules();
          await prepareAttachmentRequest(
            {
              messages: [
                ...(task === 'draft' ? [] : turnHistory),
                { role: 'user', content: text, attachments: selectedAttachments },
              ],
            },
            aiConfig,
          );
          await saveChatHistory([...messages, userEntry]);
        } catch (e) {
          setAttachmentError(`尚未发送：${errorText(e)}`);
          setProgress('');
          return;
        }
        if (sessionId.current === turnId) {
          setDraft('');
          setAttachments([]);
          setAttachmentError('');
          setMessages(old => [...old, userEntry]);
        }
        const charges: CallCharge[] = [];
        const stopped = new Promise<never>((_, reject) =>
          controller.signal.addEventListener('abort', () => reject(new Error(STOPPED)), {
            once: true,
          }),
        );
        stopped.catch(() => {});
        const metered = meterTransport(
          createTransport(aiConfig, controller.signal),
          aiConfig,
          rates,
          charge => charges.push(charge),
        );
        // Stopping abandons the pending response; nothing from this turn is committed.
        const transport: Transport = (body, key) =>
          controller.signal.aborted
            ? Promise.reject(new Error(STOPPED))
            : Promise.race([metered(withPersonalRules(body, rules), key), stopped]);
        try {
          if (controller.signal.aborted) throw new Error(STOPPED);
          if (task === 'draft') {
            setProgress('正在整理资料草稿…');
            const plan = await extractDrafts(
              text,
              aiConfig,
              apiKey,
              transport,
              selectedAttachments,
            );
            if (controller.signal.aborted) throw new Error(STOPPED);
            const reply = makeChatEntry(
              'assistant',
              plan.rows.length
                ? `已整理 ${plan.rows.length} 条草稿，请逐项核对后入库。当前没有写入业务记录。`
                : '本次没有提取到可直接新增的草稿，请查看说明并补充资料。',
              aiConfig,
              turnId,
              { mode: 'chat', conversationMode: chatMode, charges: [...charges], draftPlan: plan },
            );
            await publish(reply);
            if (sessionId.current === turnId) {
              history.current = conversationHistory(
                [...messages, userEntry, reply],
                live.current.db.operationHistory,
              );
              setComposeTask('message');
            }
            return;
          }
          const result = await runAgent({
            db,
            text,
            requestedAt: Date.parse(userEntry.at),
            attachments: selectedAttachments,
            apiKey,
            modules,
            mode: chatMode,
            ...aiConfig,
            history: turnHistory,
            onProgress: setProgress,
            transport,
          });
          if (controller.signal.aborted) throw new Error(STOPPED);
          receivedReply = result.reply;
          committing.current = true;
          if (result.receipts.length) setProgress('正在保存操作…');
          const operationIds = result.receipts.length
            ? await app.commitAssistant(db, result.db, result.readAreas ?? [], controller.signal)
            : [];
          if (sessionId.current === turnId) history.current = result.history;
          const reply = makeChatEntry(
            'assistant',
            result.deletionRequest
              ? `删除清单已准备，等待你确认后才会删除。\n\n${result.reply}`
              : result.reply,
            aiConfig,
            turnId,
            {
              mode: chatMode,
              conversationMode: chatMode,
              receipts: result.receipts,
              charges: [...charges],
              deletionRequest: result.deletionRequest,
              phoneActions: result.phoneActions,
              operationIds,
              ...(chatMode === 'operate' ? { savedOperations: result.receipts.length } : {}),
            },
          );
          await publish(reply);
          await captureIssue(userEntry, reply);
        } catch (e) {
          const cancelled = controller.signal.aborted;
          const reason = cancelled
            ? turnMode === 'chat'
              ? '已停止这次回复。已发出的请求可能仍按服务计费。'
              : '已停止，本轮没有保存任何记录更改。已发出的请求可能仍按服务计费。'
            : errorText(e);
          if (sessionId.current === turnId)
            history.current =
              !cancelled && e instanceof AgentFailure && e.history.length
                ? e.history
                : [
                    ...history.current,
                    { role: 'user', content: text, attachments: selectedAttachments },
                    {
                      role: 'assistant',
                      content:
                        turnMode === 'chat'
                          ? `上轮聊天或草稿整理未完成：${reason}`
                          : failedTurnContext(reason),
                    },
                  ];
          const reply = makeChatEntry(
            'error',
            `${reason}${turnMode === 'chat' || cancelled || reason.includes('未保存') ? '' : '\n本轮没有保存任何记录更改。'}`,
            aiConfig,
            turnId,
            {
              mode: turnMode,
              conversationMode: chatMode,
              charges: [...charges],
              ...(receivedReply ? { modelOutput: receivedReply } : {}),
              ...(!cancelled && e instanceof AgentFailure
                ? { explanation: e.explanation, modelOutput: e.modelOutput }
                : {}),
            },
          );
          await publish(reply);
          // A stop the user asked for is not a product problem; do not collect it.
          if (!cancelled) await captureIssue(userEntry, reply);
        }
      })();
    } finally {
      requestActive.current = false;
      committing.current = false;
      abort.current = null;
      setRunning(false);
      setProgress('');
    }
  }

  async function launchPhoneAction(entryId: string, actionId: string) {
    if (requestActive.current || chatMode !== 'operate' || busy || app.isLocked() || demo)
      throw Error('请先开启执行操作，并等待当前处理完成');
    await app.mutate(async () => {
      const entry = messages.find(row => row.id === entryId),
        action = entry?.phoneActions?.find(row => row.id === actionId);
      if (!action) throw Error('联动卡片不存在，请重新生成');
      if (action.payload.kind === 'calendar' && !modules.calendar)
        throw Error('日程模块已关闭，请先在设置开启');
      const attempted: PhoneAction = {
        ...action,
        status: 'attempted',
        lastAttempt: new Date().toISOString(),
        error: undefined,
      };
      const update = (value: PhoneAction) =>
        messages.map(row =>
          row.id === entryId
            ? {
                ...row,
                phoneActions: row.phoneActions?.map(item => (item.id === actionId ? value : item)),
              }
            : row,
        );
      // Record the attempt before leaving the app. Process death cannot turn a
      // possibly completed external handoff back into an untouched ready card.
      const pending = update(attempted);
      await saveChatHistory(pending);
      setMessages(pending);
      history.current = conversationHistory(pending, db.operationHistory);
      let finished: PhoneAction;
      try {
        await openPhoneAction(action.payload);
        finished = { ...attempted, status: 'opened' };
      } catch (e) {
        finished = { ...attempted, status: 'failed', error: errorText(e).slice(0, 1000) };
      }
      const next = update(finished);
      setMessages(next);
      history.current = conversationHistory(next, db.operationHistory);
      try {
        await saveChatHistory(next);
      } catch (e) {
        setHistoryError(errorText(e));
        throw Error('已尝试打开手机应用，但结果状态尚未保存。请先检查目标应用，避免重复创建。');
      }
      if (finished.status === 'failed') {
        const user = precedingUser(next, entryId),
          reply = next.find(row => row.id === entryId);
        if (user && reply) await captureIssue(user, reply);
      }
    });
  }

  async function resolveDeletion(entryId: string, confirmed: boolean) {
    if (
      requestActive.current ||
      busy ||
      app.isLocked() ||
      demo ||
      (confirmed && chatMode !== 'operate')
    )
      return;
    const entry = messages.find(message => message.id === entryId);
    const request = entry?.deletionRequest;
    if (!request || request.status !== 'pending') return;
    await app.mutate(async () => {
      let status: 'confirmed' | 'cancelled' | 'expired' = confirmed ? 'confirmed' : 'cancelled';
      let reply = '已取消删除，记录保持不变。';
      let failed = false;
      let operationIds: string[] = [];
      try {
        if (confirmed) {
          const next = confirmDeletionWithHistory(db, request, modules);
          operationIds = await app.commit(next, `已删除 ${request.items.length} 项记录`, true);
          reply = `已删除 ${request.items.length} 项记录：${request.items.map(item => item.title).join('、')}。删除前已保存本机备份，可在本轮操作中逐项撤销。`;
        }
      } catch (e) {
        status = 'expired';
        failed = true;
        reply = `${errorText(e)}。本次未完成删除，请重新查询并发起确认。`;
      }
      const userEntry = makeChatEntry(
        'user',
        confirmed ? '确认删除' : '取消删除',
        aiConfig,
        sessionId.current,
        { mode: chatMode, conversationMode: chatMode },
      );
      const assistantEntry = makeChatEntry(
        failed ? 'error' : 'assistant',
        reply,
        aiConfig,
        sessionId.current,
        {
          mode: chatMode,
          conversationMode: chatMode,
          operationIds,
          savedOperations: confirmed && !failed ? request.items.length : 0,
        },
      );
      const nextMessages = [
        ...messages.map(message =>
          message.id === entryId
            ? { ...message, deletionRequest: { ...request, status } }
            : message,
        ),
        userEntry,
        assistantEntry,
      ];
      history.current = conversationHistory(nextMessages, db.operationHistory);
      setMessages(nextMessages);
      if (failed) await captureIssue(userEntry, assistantEntry);
    });
  }

  function addReview(report: ReviewReport) {
    if (requestActive.current || busy || app.isLocked()) return;
    const next = [
      ...messages,
      makeChatEntry(
        'user',
        `生成${report.start} ${report.period === 'day' ? '当天' : '所在周'}的复盘图`,
        aiConfig,
        sessionId.current,
        { mode: 'chat', conversationMode: chatMode },
      ),
      makeChatEntry('assistant', report.summary, aiConfig, sessionId.current, {
        mode: 'chat',
        conversationMode: chatMode,
        review: report,
      }),
    ];
    setMessages(next);
    history.current = conversationHistory(next, db.operationHistory);
  }

  async function interpretReview(report: ReviewReport) {
    // Show exactly what will be sent. Switching to chat removes all write tools.
    if (requestActive.current || busy || app.isLocked()) return;
    if (!(await changeChatMode('chat'))) return;
    setComposeTask('message');
    setDraft(
      `请根据以下本地统计做简短复盘，找出重点并给出建议。不要编造未统计的事实，也不要修改记录。\n${report.summary}\n支出分类：${report.expense.map(row => row.label + ' ' + money(row.value) + '元').join('；')}\n日程分类：${report.time.map(row => row.label + ' ' + row.value + '分钟').join('；')}`,
    );
  }

  async function updateDraftPlan(entryId: string, rows: DraftRow[]) {
    await app.mutate(async () => {
      const entry = messages.find(row => row.id === entryId);
      if (!entry?.draftPlan) throw Error('草稿不存在，请重新打开对话');
      if (
        rows.length !== entry.draftPlan.rows.length ||
        rows.some(row => !entry.draftPlan!.rows.some(old => old.id === row.id))
      )
        throw Error('草稿编号发生变化，请重新打开');
      const next = messages.map(row =>
        row.id === entryId ? { ...row, draftPlan: { ...entry.draftPlan!, rows } } : row,
      );
      await saveChatHistory(next);
      setMessages(next);
      history.current = conversationHistory(next, db.operationHistory);
    });
  }

  async function applySavedDraft(entryId: string, rows: DraftRow[], allowConflicts: boolean) {
    if (chatMode !== 'operate' || demo) throw Error('请先开启本对话的执行权限，并退出示例模式');
    await app.mutate(async () => {
      const entry = messages.find(row => row.id === entryId);
      if (!entry?.draftPlan) throw Error('草稿不存在');
      if (
        rows.some(
          row =>
            !entry.draftPlan!.rows.some(saved => JSON.stringify(saved) === JSON.stringify(row)),
        )
      )
        throw Error('草稿已经改变，请重新核对');
      await saveChatHistory(messages);
      const result = applyDraftRows(db, rows, modules, allowConflicts);
      const ids = result.receipts.length
        ? await app.commit(result.db, `已从草稿保存 ${result.receipts.length} 项操作`, true)
        : [];
      const next = messages.map(row =>
        row.id === entryId
          ? {
              ...row,
              draftPlan: {
                ...entry.draftPlan!,
                appliedIds: [
                  ...new Set([...entry.draftPlan!.appliedIds, ...rows.map(item => item.id)]),
                ],
              },
            }
          : row,
      );
      const reply = makeChatEntry(
        'assistant',
        result.receipts.length
          ? `已将核对后的 ${result.receipts.length} 条草稿入库。`
          : '所选草稿已保存过，没有重复添加。',
        aiConfig,
        sessionId.current,
        {
          mode: 'operate',
          conversationMode: chatMode,
          receipts: result.receipts,
          savedOperations: result.receipts.length,
          operationIds: ids,
        },
      );
      setMessages([...next, reply]);
      history.current = conversationHistory([...next, reply], result.db.operationHistory);
    });
  }

  function editFailed(index: number) {
    const original = [...messages.slice(0, index)].reverse().find(entry => entry.role === 'user');
    if (!original) return;
    replaceAttachments(original.attachments ?? []);
    setDraft(original.text);
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>('.chat-composer textarea')?.focus(),
    );
  }

  const value: Session = {
    messages,
    draft,
    setDraft,
    attachments,
    setAttachments,
    replaceAttachments,
    attachmentBusy,
    setAttachmentBusy,
    attachmentError,
    setAttachmentError,
    composeTask,
    setComposeTask,
    chatMode,
    modeError,
    progress,
    running,
    historyError,
    retryHistorySave: () =>
      void saveChatHistory(messages)
        .then(() => setHistoryError(''))
        .catch(e => setHistoryError(errorText(e))),
    issueIds,
    issueError,
    issueBusy,
    pendingIssueCount: pendingIssues.current.size,
    issuesOpen,
    setIssuesOpen,
    sessionId: sessionKey,
    newConversation,
    startNewChat,
    resumeChat,
    changeChatMode,
    send,
    stop,
    resolveDeletion,
    launchPhoneAction,
    addReview,
    interpretReview,
    updateDraftPlan,
    applySavedDraft,
    reportMessage,
    retryIssues,
    editFailed,
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
