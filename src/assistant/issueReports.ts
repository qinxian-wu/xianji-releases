import { readDocument, writeDocument, writeVerifiedDocument } from '../data/documentStore';
import { attachmentSummary } from './attachments';
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
import { z } from 'zod';
import { version } from '../../package.json';
import { newId } from '../domain/domain';
import type { SavedChatEntry } from './chatHistory';
import { moduleIds } from '../domain/modules';
import type { ModuleId } from '../domain/modules';

const messageSchema = z.object({
  id: z.string(),
  at: z.string().datetime(),
  text: z.string().max(50000),
});
const issueSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  recordedAt: z.string().datetime(),
  appVersion: z.string(),
  platform: z.string(),
  kind: z.enum(['error', 'unsupported', 'manual']),
  provider: z.string(),
  model: z.string(),
  enabledModules: z.array(z.enum([...moduleIds, 'focus'] as const)).optional(),
  assistantMode: z.enum(['operate', 'chat']).optional(),
  user: messageSchema,
  assistant: messageSchema.extend({
    role: z.enum(['assistant', 'error']),
    explanation: z.string().max(50000).optional(),
    modelOutput: z.string().max(50000).optional(),
  }),
  savedOperations: z.number().int().nonnegative(),
  deletionState: z.enum(['pending', 'confirmed', 'cancelled', 'expired']).optional(),
  note: z.string().max(3000).default(''),
});
const storeSchema = z.object({
  schemaVersion: z.literal(1),
  collectionId: z.string(),
  testerName: z.string().max(80),
  records: z.array(issueSchema),
});
export type IssueRecord = z.infer<typeof issueSchema>;
export type IssueStore = z.infer<typeof storeSchema>;
export const issueKindLabels: Record<IssueRecord['kind'], string> = {
  error: '操作未完成',
  unsupported: '可能缺少能力',
  manual: '手动反馈',
};
const key = 'daylist.issueReports.v1';
let pending: Promise<unknown> = Promise.resolve();

/** Feedback is a separate store; never serialize chat config, tool payloads or database snapshots. */
export function redactIssueText(text: string, secrets: string[] = []): string {
  let result = text;
  for (const secret of secrets
    .filter(value => value.length >= 4)
    .sort((a, b) => b.length - a.length))
    result = result.split(secret).join('[凭证已隐藏]');
  return result
    .replace(/\b(?:sk|ak)-[A-Za-z0-9_-]{12,}\b/gi, '[凭证已隐藏]')
    .replace(/\b[a-f0-9]{32}\.[A-Za-z0-9_-]{10,}\b/gi, '[凭证已隐藏]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+\/-]{8,}=*/gi, '$1[凭证已隐藏]')
    .replace(
      /((?:api[_ -]?key|access[_ -]?token|secret[_ -]?key|密钥)\s*["']?\s*[:=：]\s*["']?)[A-Za-z0-9._~+\/-]{8,}/gi,
      '$1[凭证已隐藏]',
    );
}

export function automaticIssueKind(entry: SavedChatEntry): IssueRecord['kind'] | null {
  if (entry.role === 'error' || entry.phoneActions?.some(action => action.status === 'failed'))
    return 'error';
  if (entry.role !== 'assistant' || entry.mode === 'chat') return null;
  // Only classify capability statements, not ordinary clarification or a pending deletion confirmation.
  const text = entry.text.replace(/[*_`]/g, '').replace(/^[ \t]*>.*$/gm, '');
  const claims = [
    /(?:我|当前|目前|暂时|暂|现有|本应用|此应用|系统).{0,24}(?:无法|不能|不支持|没法|做不到|未能).{0,16}(?:实现|支持|执行|操作|添加|创建|新建|修改|删除|写入|保存|记录|登记|完成|办理)/,
    /(?:不支持|尚不支持|暂不支持).{0,30}(?:操作|功能|接口|工具)/,
    /(?:没有|缺少|未提供|未开放|不具备|不包含|找不到|未看到|没有看到).{0,65}(?:接口|工具|能力|功能)/,
    /(?:无法|不能|没法).{0,24}(?:请|需要|只能|必须).{0,14}(?:手动|自行)/,
    /^(?:抱歉[，, ]*)?(?:无法|不能|没法|暂不支持).{0,16}(?:实现|执行|添加|创建|修改|删除|写入|保存|登记)/,
    /(?:unable to|cannot|can't|do not have|don't have|not supported).{0,70}(?:create|update|delete|save|record|tool|access|capability|function)/i,
  ];
  return text.split(/[。！？\n]/).some(sentence => {
    if (/(?:并非|不是|并不是)(?:我|当前|目前)?(?:无法|不能|不支持|没有)/.test(sentence))
      return false;
    if (
      /(?:还没|尚未|没有|等待|需要).{0,8}(?:确认|日期|时间|金额|姓名|单价|对象)/.test(sentence) &&
      !/(?:接口|工具|能力|功能)/.test(sentence)
    )
      return false;
    if (
      /(?:请|需要|还需).{0,6}(?:补充|提供|告诉|确认).{0,12}(?:日期|时间|金额|姓名|单价|对象)/.test(
        sentence,
      ) &&
      !/(?:接口|工具|能力|功能)/.test(sentence)
    )
      return false;
    return claims.some(pattern => pattern.test(sentence));
  })
    ? 'unsupported'
    : null;
}

export function precedingUser(
  entries: SavedChatEntry[],
  assistantId: string,
): SavedChatEntry | undefined {
  const index = entries.findIndex(entry => entry.id === assistantId);
  if (index < 0 || entries[index].role === 'user') return undefined;
  return entries
    .slice(0, index)
    .reverse()
    .find(entry => entry.role === 'user' && entry.sessionId === entries[index].sessionId);
}

export function makeIssueRecord(
  user: SavedChatEntry,
  assistant: SavedChatEntry,
  options: { manual?: boolean; secrets?: string[]; enabledModules?: ModuleId[] } = {},
): IssueRecord | null {
  if (user.role !== 'user' || assistant.role === 'user' || user.sessionId !== assistant.sessionId)
    throw Error('找不到这条回复对应的用户指令，请在原对话中记录问题');
  const kind = automaticIssueKind(assistant) ?? (options.manual ? 'manual' : null);
  if (!kind) return null;
  const clean = (text: string) => redactIssueText(text, options.secrets);
  return issueSchema.parse({
    id: assistant.id,
    sessionId: assistant.sessionId,
    recordedAt: new Date().toISOString(),
    appVersion: version,
    platform: Capacitor.getPlatform(),
    kind,
    provider: clean(assistant.config.provider),
    model: clean(assistant.config.model),
    enabledModules: options.enabledModules,
    assistantMode: assistant.mode,
    user: {
      id: user.id,
      at: user.at,
      text: clean(
        user.text +
          (user.attachments?.length
            ? '\n所选附件（问题导出不含原件）：' + attachmentSummary(user.attachments)
            : ''),
      ),
    },
    assistant: {
      id: assistant.id,
      at: assistant.at,
      role: assistant.role,
      text: clean(
        assistant.text +
          (assistant.phoneActions?.length
            ? '\n手机联动状态（不代表外部保存结果）：\n' +
              assistant.phoneActions
                .map(
                  action =>
                    `${action.payload.title} · ${action.status}${action.error ? ' · ' + action.error : ''}`,
                )
                .join('\n')
            : ''),
      ),
      explanation: assistant.explanation === undefined ? undefined : clean(assistant.explanation),
      modelOutput: assistant.modelOutput === undefined ? undefined : clean(assistant.modelOutput),
    },
    savedOperations: assistant.savedOperations ?? assistant.receipts?.length ?? 0,
    deletionState: assistant.deletionRequest?.status,
    note: '',
  });
}

const DOCUMENT = 'issues/store';
const LEGACY_COPY = 'issues/legacy-v1';
const MARKER = 'daylist.issueStore.version';
const emptyStore = (): IssueStore => ({
  schemaVersion: 1,
  collectionId: newId(),
  testerName: '',
  records: [],
});
function parseStore(raw: string) {
  return storeSchema.parse(JSON.parse(raw));
}
function checkSize(store: IssueStore) {
  const raw = JSON.stringify(store);
  if (store.records.length > 5000 || new TextEncoder().encode(raw).length > 20000000)
    throw Error('问题记录已满，请先导出并清理部分记录；原记录未删除');
  return raw;
}
async function readInternal(): Promise<IssueStore> {
  try {
    const [marker, legacy] = await Promise.all([
      Preferences.get({ key: MARKER }),
      Preferences.get({ key }),
    ]);
    const current = await readDocument(DOCUMENT);
    if (marker.value === '2') {
      if (current === null) throw Error('文件缺失');
      let store = parseStore(current);
      if (legacy.value !== null) {
        // A restored old key must never overwrite edited notes or resurrect the original archive.
        if ((await readDocument(LEGACY_COPY)) !== legacy.value) {
          const old = parseStore(legacy.value);
          const ids = new Set(store.records.map(row => row.id));
          store = {
            ...store,
            records: [...store.records, ...old.records.filter(row => !ids.has(row.id))],
          };
          await writeVerifiedDocument(`issues/import-${newId()}`, legacy.value);
          await writeVerifiedDocument(DOCUMENT, checkSize(store));
        }
        await Preferences.remove({ key });
      }
      return store;
    }
    const store =
      legacy.value === null
        ? current === null
          ? emptyStore()
          : parseStore(current)
        : parseStore(legacy.value);
    if (legacy.value !== null) await writeVerifiedDocument(LEGACY_COPY, legacy.value);
    await writeVerifiedDocument(DOCUMENT, JSON.stringify(store));
    // The old key is removed only after both original and new files are read back exactly.
    await Preferences.set({ key: MARKER, value: '2' });
    if (legacy.value !== null) await Preferences.remove({ key });
    return store;
  } catch {
    throw Error('问题记录读取或迁移失败，原内容已保留，未覆盖为空记录。请重新打开应用后重试');
  }
}
export function loadIssueReports(): Promise<IssueStore> {
  const operation = pending.catch(() => {}).then(readInternal);
  pending = operation;
  return operation;
}
function editStore(change: (store: IssueStore) => IssueStore): Promise<IssueStore> {
  const operation = pending
    .catch(() => {})
    .then(async () => {
      const next = storeSchema.parse(change(await readInternal()));
      await writeDocument(DOCUMENT, checkSize(next));
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('daylist:issues-changed'));
      return next;
    });
  pending = operation;
  return operation;
}
export function saveIssueReport(record: IssueRecord) {
  const snapshot = issueSchema.parse(record);
  return editStore(store =>
    store.records.some(row => row.id === snapshot.id)
      ? store
      : { ...store, records: [...store.records, snapshot] },
  );
}
export function saveTesterName(name: string, secrets: string[] = []) {
  return editStore(store => ({ ...store, testerName: redactIssueText(name.trim(), secrets) }));
}
/** One write for the whole visible draft; failures never leave half the notes saved. */
export function saveIssueEdits(
  name: string,
  notes: Record<string, string>,
  secrets: string[] = [],
) {
  return editStore(store => {
    for (const id of Object.keys(notes))
      if (!store.records.some(row => row.id === id))
        throw Error('一条正在编辑的问题已删除，未保存本次更改，请重新打开列表');
    return {
      ...store,
      testerName: redactIssueText(name.trim(), secrets),
      records: store.records.map(row =>
        Object.prototype.hasOwnProperty.call(notes, row.id)
          ? { ...row, note: redactIssueText(notes[row.id], secrets) }
          : row,
      ),
    };
  });
}
export function saveIssueNote(id: string, note: string, secrets: string[] = []) {
  return editStore(store => {
    if (!store.records.some(row => row.id === id))
      throw Error('这条问题记录已删除，请重新打开列表');
    return {
      ...store,
      records: store.records.map(row =>
        row.id === id ? { ...row, note: redactIssueText(note, secrets) } : row,
      ),
    };
  });
}
export function removeIssueReport(id: string) {
  return editStore(store => ({ ...store, records: store.records.filter(row => row.id !== id) }));
}

export function issueExport(store: IssueStore, format: 'txt' | 'json', secrets: string[] = []) {
  const checked = storeSchema.parse(store);
  if (!checked.records.length) throw Error('还没有可以导出的问题记录');
  // Defensive second redaction includes manually edited notes and nickname.
  const safe = JSON.parse(
    JSON.stringify(checked, (_key, value) =>
      typeof value === 'string' ? redactIssueText(value, secrets) : value,
    ),
  ) as IssueStore;
  const exportedAt = new Date().toISOString();
  const report = {
    ...safe,
    app: '弦记',
    exportAppVersion: version,
    exportedAt,
    scope:
      '仅问题问答及必要诊断信息；不读取业务数据库、连接设置或 API Key，问答中的常见凭证已作隐藏处理。问题记录独立于数据备份。',
    note: '包含对话中的个人内容，请检查后再分享。自动标记可能有遗漏或误判，不代表模型声明的能力限制已核实。',
  };
  const name = `弦记问题记录-${exportedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${safe.collectionId.slice(0, 8)}.${format}`;
  const data =
    format === 'json'
      ? JSON.stringify(report, null, 2)
      : [
          '弦记 · 问题记录汇总',
          `测试人员：${safe.testerName || '未填写'}`,
          `收集批次：${safe.collectionId}`,
          `导出时间：${exportedAt}`,
          `导出版本：${version}`,
          `共 ${safe.records.length} 条`,
          report.scope,
          report.note,
          ...safe.records.flatMap((row, index) => [
            '',
            `========== ${index + 1}. ${issueKindLabels[row.kind]} ==========`,
            `问题编号：${row.id}`,
            `会话编号：${row.sessionId}`,
            `收集时间：${row.recordedAt}`,
            `收集版本：${row.appVersion} · ${row.platform}`,
            `模型：${row.provider} / ${row.model}`,
            `开启模块：${row.enabledModules?.join(', ') ?? '历史记录未采集'}`,
            `对话功能：${row.assistantMode === 'chat' ? '对话聊天' : row.assistantMode === 'operate' ? '执行操作' : '历史记录未采集'}`,
            `已保存操作数：${row.savedOperations}`,
            `删除确认状态：${row.deletionState ?? '无'}`,
            '',
            `用户指令（${row.user.at}）：`,
            row.user.text,
            '',
            `助手回复（${row.assistant.at}）：`,
            row.assistant.text,
            ...(row.assistant.explanation ? ['', '失败说明：', row.assistant.explanation] : []),
            ...(row.assistant.modelOutput
              ? ['', '中断前的模型回复（不代表已保存）：', row.assistant.modelOutput]
              : []),
            '',
            `测试补充：${row.note || '未填写'}`,
          ]),
        ].join('\n');
  return { name, data, mime: format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' };
}
