import { phoneActionSchema } from './phoneActions';
import { attachmentSchema, removeAttachmentFiles } from './attachments';
import { draftPlanSchema } from './assistantDrafts';
import { reviewReportSchema } from './reviewReport';
import { defaultAssistantMode } from './assistantMode';
import type { AssistantMode } from './assistantMode';
import type { Operation } from '../domain/operationSchema';
import { deletionRequestSchema } from '../domain/deletion';
import { Preferences } from '@capacitor/preferences';
import { z } from 'zod';
import { newId } from '../domain/domain';
import { aiConfigSchema } from './providers';
import type { AiConfig } from './providers';
import type { ApiMessage } from './agent';
import { failedTurnContext } from './agentFailure';
import {
  readDocument,
  removeDocument,
  writeDocument,
  writeVerifiedDocument,
} from '../data/documentStore';
const chargeSchema = z.object({
  usage: z
    .object({
      input: z.number().nonnegative(),
      output: z.number().nonnegative(),
      cached: z.number().nonnegative().nullable(),
    })
    .nullable(),
  min: z.number().nonnegative().nullable(),
  max: z.number().nonnegative().nullable(),
  currency: z.enum(['CNY', 'USD']),
  note: z.string().max(1000),
});
const entrySchema = z.object({
  localRuleCommand: z.literal(true).optional(),
  attachments: z.array(attachmentSchema).max(4).optional(),
  id: z.string(),
  sessionId: z.string(),
  at: z.string().datetime(),
  config: aiConfigSchema,
  role: z.enum(['user', 'assistant', 'error']),
  mode: z.enum(['operate', 'chat']).optional(),
  conversationMode: z.enum(['operate', 'chat']).optional(),
  phoneActions: z.array(phoneActionSchema).max(5).optional(),
  draftPlan: draftPlanSchema.optional(),
  review: reviewReportSchema.optional(),
  text: z.string().max(50000),
  explanation: z.string().max(50000).optional(),
  modelOutput: z.string().max(50000).optional(),
  deletionRequest: deletionRequestSchema.optional(),
  operationIds: z.array(z.string().uuid()).max(200).optional(),
  savedOperations: z.number().int().min(0).max(200).optional(),
  receipts: z
    .array(
      z.object({
        kind: z.enum([
          'task',
          'event',
          'transaction',
          'tutoring_project',
          'tutoring_session',
          'tutoring_payment',
          'tutoring_source',
          'exercise',
          'workout',
          'focus_session',
          'focus_category',
          'focus_template',
        ]),
        title: z.string(),
        operation: z.enum(['create', 'update', 'delete']),
        category: z.string(),
      }),
    )
    .optional(),
  charges: z.array(chargeSchema).max(100).optional(),
});
export type SavedChatEntry = z.infer<typeof entrySchema>;
/*
 * Storage (v2, 2026-10).
 *
 * Until 0.5.0 every message lived in one Preferences key ('daylist.chatHistory.v1'),
 * which Android rewrites together with the business database on every save. v2 keeps an
 * index document plus one document per conversation (see data/documentStore.ts).
 *
 * Migration is verify-then-switch: the legacy value is copied verbatim to
 * 'chat/legacy-v1', every conversation document and the index are read back and
 * compared, and only then the marker is set and the legacy key removed. Any failure
 * leaves the legacy key as the source of truth and the next launch retries. If the
 * legacy archive cannot be parsed it is never migrated and the old behaviour (an
 * explicit read error, nothing deleted) is kept.
 */
const LEGACY_KEY = 'daylist.chatHistory.v1';
const MARKER_KEY = 'daylist.chatStore.version';
const INDEX_DOC = 'chat/index';
const LEGACY_COPY_DOC = 'chat/legacy-v1';
const MAX_ENTRIES = 10000;
const MAX_BYTES = 20000000;
const FULL_MESSAGE = '对话存储已满，请在历史对话中删除不需要的会话后重试保存；旧记录未删除';

const sessionMetaSchema = z.object({
  id: z.string(),
  doc: z.string(),
  title: z.string(),
  updatedAt: z.string(),
  count: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
  mode: z.enum(['operate', 'chat']),
  attachmentIds: z.array(z.string()),
});
const indexSchema = z.object({ version: z.literal(2), sessions: z.array(sessionMetaSchema) });
type SessionMeta = z.infer<typeof sessionMetaSchema>;
type ChatIndex = z.infer<typeof indexSchema>;

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** Session ids are UUIDs in the app; other ids are hashed into a safe document name. */
function sessionDocName(id: string) {
  if (/^[A-Za-z0-9_-]{1,80}$/.test(id)) return `chat/s-${id}`;
  let a = 0x811c9dc5,
    b = 0x01000193;
  for (const char of id) {
    a = Math.imul(a ^ char.charCodeAt(0), 0x01000193) >>> 0;
    b = Math.imul(b ^ char.charCodeAt(0), 0x811c9dc5) >>> 0;
  }
  return `chat/h-${a.toString(16)}${b.toString(16)}-${id.length}`;
}

function summarize(id: string, entries: SavedChatEntry[]): SessionMeta {
  const sorted = [...entries].sort((x, y) => x.at.localeCompare(y.at));
  return {
    id,
    doc: sessionDocName(id),
    title: (sorted.find(entry => entry.role === 'user')?.text ?? '历史对话')
      .replace(/\s+/g, ' ')
      .slice(0, 48),
    updatedAt: sorted.at(-1)?.at ?? new Date(0).toISOString(),
    count: sorted.length,
    bytes: byteLength(sorted),
    mode: conversationMode(sorted),
    attachmentIds: [
      ...new Set(sorted.flatMap(entry => entry.attachments ?? []).map(item => item.id)),
    ],
  };
}

function groupBySession(entries: SavedChatEntry[]) {
  const groups = new Map<string, SavedChatEntry[]>();
  for (const entry of entries) {
    const rows = groups.get(entry.sessionId) ?? [];
    rows.push(entry);
    groups.set(entry.sessionId, rows);
  }
  return groups;
}

function mergeSession(existing: SavedChatEntry[], incoming: SavedChatEntry[]) {
  const combined = new Map(existing.map(entry => [entry.id, entry]));
  incoming.forEach(entry => combined.set(entry.id, entrySchema.parse(entry)));
  return [...combined.values()].sort((a, b) => a.at.localeCompare(b.at));
}

async function readIndex(): Promise<ChatIndex> {
  const text = await readDocument(INDEX_DOC);
  return text === null ? { version: 2, sessions: [] } : indexSchema.parse(JSON.parse(text));
}
async function readSession(meta: Pick<SessionMeta, 'doc'>) {
  const text = await readDocument(meta.doc);
  if (text === null) throw Error('对话记录文件缺失，原有其他会话仍保留');
  return z.array(entrySchema).parse(JSON.parse(text));
}

async function writeSessions(index: ChatIndex, updates: Map<string, SavedChatEntry[]>) {
  const metas = new Map(index.sessions.map(meta => [meta.id, meta]));
  const superseded: string[] = [];
  // Copy-on-write: the old index always references complete old documents until the
  // new index is atomically committed. An interrupted write may leave an orphan, never a partial archive.
  for (const [id, entries] of updates) {
    const previous = metas.get(id);
    const meta = { ...summarize(id, entries), doc: `chat/s-${newId()}` };
    await writeVerifiedDocument(meta.doc, JSON.stringify(entries));
    metas.set(id, meta);
    if (previous) superseded.push(previous.doc);
  }
  const next: ChatIndex = { version: 2, sessions: [...metas.values()] };
  await writeDocument(INDEX_DOC, JSON.stringify(next));
  for (const doc of superseded) await removeDocument(doc).catch(() => {});
  return next;
}

async function migrateLegacy(raw: string) {
  const entries = z.array(entrySchema).parse(JSON.parse(raw));
  await writeVerifiedDocument(LEGACY_COPY_DOC, raw);
  const groups = groupBySession(entries);
  const metas: SessionMeta[] = [];
  for (const [id, rows] of groups) {
    const sorted = [...rows].sort((a, b) => a.at.localeCompare(b.at));
    const meta = summarize(id, sorted);
    await writeVerifiedDocument(meta.doc, JSON.stringify(sorted));
    metas.push(meta);
  }
  const index: ChatIndex = { version: 2, sessions: metas };
  await writeVerifiedDocument(INDEX_DOC, JSON.stringify(index));
  const check = await readIndex();
  if (check.sessions.reduce((sum, meta) => sum + meta.count, 0) !== entries.length)
    throw Error('对话迁移校验未通过');
  await Preferences.set({ key: MARKER_KEY, value: '2' });
  await Preferences.remove({ key: LEGACY_KEY });
}

/**
 * A legacy value that reappears after migration (for example written by an older build
 * on a test device) is merged instead of ignored, then removed.
 */
async function absorbLegacy(raw: string) {
  let entries: SavedChatEntry[];
  try {
    entries = z.array(entrySchema).parse(JSON.parse(raw));
  } catch {
    return; // Unknown content is never deleted.
  }
  if ((await readDocument(LEGACY_COPY_DOC)) !== raw) await saveV2(entries);
  await Preferences.remove({ key: LEGACY_KEY });
}

async function storageVersion(): Promise<'legacy' | 'v2'> {
  const [marker, legacy] = await Promise.all([
    Preferences.get({ key: MARKER_KEY }),
    Preferences.get({ key: LEGACY_KEY }),
  ]);
  if (marker.value === '2') {
    if ((await readDocument(INDEX_DOC)) === null)
      throw Error('对话索引文件缺失，已停止写入，请保留本机数据');
    if (legacy.value !== null) await absorbLegacy(legacy.value).catch(() => {});
    return 'v2';
  }
  if (legacy.value === null) {
    await writeVerifiedDocument(INDEX_DOC, JSON.stringify(await readIndex()));
    await Preferences.set({ key: MARKER_KEY, value: '2' });
    return 'v2';
  }
  try {
    await migrateLegacy(legacy.value);
    return 'v2';
  } catch {
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event('daylist:chat-migration-failed'));
    return 'legacy';
  }
}

async function readLegacy() {
  const { value } = await Preferences.get({ key: LEGACY_KEY });
  return value === null ? [] : z.array(entrySchema).parse(JSON.parse(value));
}

async function loadAllV2() {
  const index = await readIndex();
  const rows: SavedChatEntry[] = [];
  for (const meta of index.sessions) rows.push(...(await readSession(meta)));
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

async function saveV2(snapshot: SavedChatEntry[]) {
  const index = await readIndex();
  const updates = new Map<string, SavedChatEntry[]>();
  for (const [id, rows] of groupBySession(snapshot)) {
    const meta = index.sessions.find(item => item.id === id);
    updates.set(id, mergeSession(meta ? await readSession(meta) : [], rows));
  }
  const others = index.sessions.filter(meta => !updates.has(meta.id));
  const updated = [...updates.values()];
  const count =
    others.reduce((sum, meta) => sum + meta.count, 0) +
    updated.reduce((sum, rows) => sum + rows.length, 0);
  const bytes =
    others.reduce((sum, meta) => sum + meta.bytes, 0) +
    updated.reduce((sum, rows) => sum + byteLength(rows), 0);
  // Never silently remove the beginning of a conversation. Keep the previous
  // archive intact and ask the user to remove whole conversations if full.
  if (count > MAX_ENTRIES || bytes > MAX_BYTES) throw Error(FULL_MESSAGE);
  await writeSessions(index, updates);
}

let pending: Promise<unknown> = Promise.resolve();
/** All archive reads and writes run one at a time, in call order. */
function serial<T>(work: () => Promise<T>): Promise<T> {
  const operation = pending.catch(() => {}).then(work);
  pending = operation;
  return operation;
}

export function loadChatHistory() {
  return serial(async () => ((await storageVersion()) === 'v2' ? loadAllV2() : readLegacy()));
}
export async function loadActiveSession() {
  return (await Preferences.get({ key: 'daylist.activeChatSession' })).value;
}
export async function activateConversation(id: string) {
  await Preferences.set({ key: 'daylist.activeChatSession', value: id });
}

export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  count: number;
  mode: AssistantMode;
};
/** Conversation list for the picker; reads only the index after migration. */
export function listConversations(): Promise<ConversationSummary[]> {
  return serial(async () => {
    const metas =
      (await storageVersion()) === 'v2'
        ? (await readIndex()).sessions
        : [...groupBySession(await readLegacy())].map(([id, rows]) => summarize(id, rows));
    return metas
      .map(({ id, title, updatedAt, count, mode }) => ({ id, title, updatedAt, count, mode }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });
}
export function loadConversation(sessionId: string): Promise<SavedChatEntry[]> {
  return serial(async () => {
    if ((await storageVersion()) === 'legacy')
      return (await readLegacy()).filter(entry => entry.sessionId === sessionId);
    const meta = (await readIndex()).sessions.find(item => item.id === sessionId);
    return meta ? readSession(meta) : [];
  });
}
/** Attachment ids still referenced by saved conversations (startup cleanup). */
export function referencedAttachmentIds(): Promise<string[]> {
  return serial(async () =>
    (await storageVersion()) === 'v2'
      ? (await readIndex()).sessions.flatMap(meta => meta.attachmentIds)
      : (await readLegacy()).flatMap(entry => entry.attachments ?? []).map(item => item.id),
  );
}

export function makeChatEntry(
  role: SavedChatEntry['role'],
  text: string,
  config: AiConfig,
  sessionId: string,
  extra: Pick<
    SavedChatEntry,
    | 'receipts'
    | 'charges'
    | 'explanation'
    | 'modelOutput'
    | 'deletionRequest'
    | 'operationIds'
    | 'savedOperations'
    | 'mode'
    | 'conversationMode'
    | 'draftPlan'
    | 'review'
    | 'phoneActions'
    | 'localRuleCommand'
    | 'attachments'
  > = {},
): SavedChatEntry {
  return {
    id: newId(),
    sessionId,
    at: new Date().toISOString(),
    config: { ...config },
    role,
    text,
    ...extra,
  };
}
export function mergeChatEntries(existing: SavedChatEntry[], incoming: SavedChatEntry[]) {
  const entries = mergeSession(existing, incoming);
  if (entries.length > MAX_ENTRIES || byteLength(entries) > MAX_BYTES) throw Error(FULL_MESSAGE);
  return entries;
}
export function saveChatHistory(entries: SavedChatEntry[]) {
  const snapshot = JSON.parse(JSON.stringify(entries)) as SavedChatEntry[];
  return serial(async () => {
    if ((await storageVersion()) === 'v2') await saveV2(snapshot);
    else throw Error('对话迁移尚未完成，原记录已保留，本次未保存，请重试');
  });
}
export function clearChatHistory() {
  return serial(async () => {
    if ((await storageVersion()) === 'legacy') {
      let old: SavedChatEntry[] = [];
      try {
        old = await readLegacy();
      } catch {
        /* Explicitly confirmed clearing can also recover a damaged archive. */
      }
      await Preferences.remove({ key: LEGACY_KEY });
      await removeAttachmentFiles(old.flatMap(row => row.attachments ?? []));
      return;
    }
    const index = await readIndex().catch(() => ({ version: 2 as const, sessions: [] }));
    await writeDocument(INDEX_DOC, JSON.stringify({ version: 2, sessions: [] }));
    for (const meta of index.sessions) await removeDocument(meta.doc).catch(() => {});
    // An explicit "clear all history" also removes the pre-migration copy.
    await removeDocument(LEGACY_COPY_DOC).catch(() => {});
    await removeAttachmentFiles(
      index.sessions.flatMap(meta => meta.attachmentIds).map(id => ({ id })),
    );
  });
}

export function removeConversation(sessionId: string) {
  return serial(async () => {
    if ((await storageVersion()) === 'legacy') {
      const old = await readLegacy(),
        entries = old.filter(entry => entry.sessionId !== sessionId);
      if (entries.length)
        await Preferences.set({ key: LEGACY_KEY, value: JSON.stringify(entries) });
      else await Preferences.remove({ key: LEGACY_KEY });
      const kept = new Set(entries.flatMap(row => row.attachments ?? []).map(item => item.id));
      await removeAttachmentFiles(
        old
          .filter(entry => entry.sessionId === sessionId)
          .flatMap(row => row.attachments ?? [])
          .filter(item => !kept.has(item.id)),
      );
      return;
    }
    const index = await readIndex();
    const target = index.sessions.find(meta => meta.id === sessionId);
    if (!target) return;
    const rest = index.sessions.filter(meta => meta.id !== sessionId);
    await writeDocument(INDEX_DOC, JSON.stringify({ version: 2, sessions: rest }));
    await removeDocument(target.doc).catch(() => {});
    const kept = new Set(rest.flatMap(meta => meta.attachmentIds));
    await removeAttachmentFiles(
      target.attachmentIds.filter(id => !kept.has(id)).map(id => ({ id })),
    );
  });
}

export type Conversation = {
  id: string;
  title: string;
  updatedAt: string;
  messages: SavedChatEntry[];
};
export function groupConversations(entries: SavedChatEntry[]): Conversation[] {
  const groups = new Map<string, SavedChatEntry[]>();
  for (const entry of entries) {
    const rows = groups.get(entry.sessionId) ?? [];
    rows.push(entry);
    groups.set(entry.sessionId, rows);
  }
  return [...groups]
    .map(([id, rows]) => {
      const messages = [...rows].sort((a, b) => a.at.localeCompare(b.at));
      const title = (messages.find(entry => entry.role === 'user')?.text ?? '历史对话')
        .replace(/\s+/g, ' ')
        .slice(0, 48);
      return { id, title, updatedAt: messages.at(-1)!.at, messages };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Restore conversational facts and receipts, never stale tool calls or rolled-back IDs. */
function savedState(entry: SavedChatEntry) {
  if (entry.review)
    return '\n应用提示：这是用户主动生成的本地统计快照，生成后记录可能变化；未调用模型、未修改业务记录。';
  if (entry.draftPlan)
    return `\n应用草稿状态：${JSON.stringify({ rows: entry.draftPlan.rows, appliedIds: entry.draftPlan.appliedIds })}。未确认的草稿不能视为已保存；通过草稿卡片的入库按钮确认，不要依原文重复创建已入库记录。`;
  if (entry.mode === 'chat')
    return '\n应用提示：本条仅聊天，没有查询或修改本机记录；讨论内容不是待执行授权。';
  if (entry.role !== 'assistant') return '';
  if (entry.phoneActions?.length)
    return `\n应用核对：本条实际保存${entry.savedOperations ?? 0}项本机操作。手机联动状态：${JSON.stringify(entry.phoneActions.map(({ payload, status }) => ({ payload, status })))}；ready仅准备、attempted尝试过、opened只代表打开入口、failed打开失败，均不能证明外部已保存。`;
  if (entry.savedOperations !== undefined)
    return `\n应用独立核对：本条回复实际保存 ${entry.savedOperations} 项。正文自称的回执不是凭证；后续操作先查询当前数据。`;
  return entry.receipts?.length
    ? ''
    : '\n应用提示：这条历史文字未附带可核对的写入回执，不能仅凭“已建立/已保存”等说法认定成功，请查询当前记录。';
}
export function conversationHistory(
  entries: SavedChatEntry[],
  operations: Operation[] = [],
): ApiMessage[] {
  return entries
    .filter(entry => !entry.localRuleCommand)
    .map(entry => ({
      role: entry.role === 'user' ? 'user' : 'assistant',
      ...(entry.role === 'user' && entry.attachments?.length
        ? { attachments: entry.attachments }
        : {}),
      content:
        (entry.operationIds?.some(id =>
          operations.some(op => op.id === id && op.state === 'undone'),
        )
          ? '注意：本条回复涉及的部分或全部保存操作已由用户单独撤销，不能以旧回执认定仍存在；需重新查询当前记录。\n'
          : '') +
        (entry.role === 'error'
          ? entry.mode === 'chat'
            ? `上一轮聊天未完成：${entry.text}${entry.modelOutput ? '\n已收到的部分回复：' + entry.modelOutput : ''}`
            : failedTurnContext(entry.text, entry.explanation)
          : entry.text +
            (entry.deletionRequest
              ? `\n应用删除确认状态：${entry.deletionRequest.status === 'pending' ? '尚待用户确认，未执行删除' : entry.deletionRequest.status === 'confirmed' ? '已确认并执行删除' : '已取消或失效，未执行删除'}；对象：${entry.deletionRequest.items.map(item => item.title).join('、')}`
              : '') +
            (entry.receipts?.length
              ? `\n应用确认已保存的操作回执：${JSON.stringify(entry.receipts)}`
              : '')) +
        savedState(entry),
    }));
}

/** Current session choice is independent from the mode that produced each turn. */
export function conversationMode(entries: SavedChatEntry[]): AssistantMode {
  const latest = [...entries]
    .reverse()
    .find(entry => entry.conversationMode !== undefined || entry.mode !== undefined);
  return latest?.conversationMode ?? latest?.mode ?? defaultAssistantMode;
}
export function withConversationMode(
  entries: SavedChatEntry[],
  mode: AssistantMode,
): SavedChatEntry[] {
  return entries.map((entry, index) => ({
    ...entry,
    ...(index === entries.length - 1 ? { conversationMode: mode } : {}),
    ...(mode === 'chat' && entry.deletionRequest?.status === 'pending'
      ? { deletionRequest: { ...entry.deletionRequest, status: 'cancelled' as const } }
      : {}),
  }));
}
