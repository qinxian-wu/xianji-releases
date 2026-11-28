// Written for 0.4.7; intentionally not run before this batch's confirmation.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  attachmentInstructions,
  loadAttachment,
  prepareAttachmentRequest,
  pruneUnreferencedAttachments,
  storeAttachment,
} from './attachments';
import type { ChatAttachment } from './attachments';
import { createTransport } from './aiTransport';
import {
  conversationHistory,
  loadChatHistory,
  makeChatEntry,
  removeConversation,
  saveChatHistory,
} from './chatHistory';
import { runAgent } from './agent';
import { extractDrafts } from './assistantDrafts';
import { emptyDatabase, newId } from '../domain/domain';
import { makeIssueRecord } from './issueReports';

const memory = vi.hoisted(() => ({
  files: new Map<string, string>(),
  preferences: new Map<string, string>(),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: vi.fn(async ({ path, data }: { path: string; data: string }) => {
      memory.files.set(path, data);
      return { uri: path };
    }),
    readFile: vi.fn(async ({ path }: { path: string }) => {
      const data = memory.files.get(path);
      if (data === undefined) throw Error('missing');
      return { data };
    }),
    deleteFile: vi.fn(async ({ path }: { path: string }) => {
      memory.files.delete(path);
    }),
    readdir: vi.fn(async () => ({
      files: [...memory.files].map(([path, data]) => ({
        name: path.split('/').at(-1),
        size: new TextEncoder().encode(data).length,
      })),
    })),
  },
}));
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: memory.preferences.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => {
      memory.preferences.set(key, value);
    },
    remove: async ({ key }: { key: string }) => {
      memory.preferences.delete(key);
    },
  },
}));
vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core');
  return {
    ...actual,
    Capacitor: { ...actual.Capacitor, isNativePlatform: () => false, getPlatform: () => 'web' },
  };
});
const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
const doc = () =>
  storeAttachment(
    '课表.txt',
    100,
    'document',
    { text: '明天复习电路；应收110元尚未到账。', images: [] },
    '已读取正文',
  );
const picture = () =>
  storeAttachment(
    '账单.png',
    200,
    'image',
    { text: '', images: [{ label: '账单截图', url: 'data:image/png;base64,aGVsbG8=' }] },
    '已压缩',
  );
const done = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { content } }] });
function network(...responses: unknown[]) {
  const fetcher = vi.fn();
  for (const data of responses)
    fetcher.mockResolvedValueOnce({ status: 200, json: async () => data });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
function wire(fetcher: ReturnType<typeof network>, index = 0) {
  return JSON.parse(fetcher.mock.calls[index][1].body) as {
    messages: {
      role: string;
      content: string | { type: string; text?: string; image_url?: { url: string } }[];
      attachments?: unknown;
    }[];
    tools?: unknown;
  };
}
beforeEach(async () => {
  await loadChatHistory();
  memory.files.clear();
  memory.preferences.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('纯文字附件成为所有文本模型可读的消息，正文与附件权限分开', async () => {
  const item = await doc();
  const fetcher = network(done('看到未到账'));
  await createTransport({ provider: 'zhipu', model: 'glm-4.7-flash' })(
    { messages: [{ role: 'user', content: '仅解释内容', attachments: [item] }] },
    'synthetic',
  );
  const sent = wire(fetcher);
  expect(sent.messages[0].content).toBe(attachmentInstructions);
  expect(typeof sent.messages[1].content).toBe('string');
  expect(sent.messages[1].content).toContain('应收110元尚未到账');
  expect(sent.messages[1]).not.toHaveProperty('attachments');
  expect(JSON.stringify(sent)).not.toContain(item.id);
});
it('图片在实际网络边界转换为多模态内容，历史只保存小型引用', async () => {
  const item = await picture(),
    entry = makeChatEntry('user', '只解读账单', config, newId(), {
      attachments: [item],
      mode: 'chat',
    });
  await saveChatHistory([entry]);
  const restored = conversationHistory(await loadChatHistory());
  const fetcher = network(done('读图'));
  await createTransport(config)({ messages: restored }, 'synthetic');
  const content = wire(fetcher).messages[1].content;
  expect(Array.isArray(content)).toBe(true);
  expect(content).toContainEqual({
    type: 'image_url',
    image_url: { url: 'data:image/png;base64,aGVsbG8=' },
  });
  expect(restored[0].attachments).toEqual([item]);
  // History v2 keeps one document per conversation; none may contain image data.
  const saved = [...memory.preferences].filter(([key]) => key.startsWith('daylist.doc.chat/'));
  expect(saved.length).toBeGreaterThan(0);
  expect(saved.map(([, value]) => value).join('\n')).not.toContain('base64');
});
it('不支持图片的型号、缺失或损坏附件在联网前拦截', async () => {
  const item = await picture(),
    fetcher = network(done('不应发送'));
  await expect(
    createTransport({ provider: 'deepseek', model: 'deepseek-v4-pro' })(
      { messages: [{ role: 'user', content: '继续', attachments: [item] }] },
      'synthetic',
    ),
  ).rejects.toThrow('图片识别');
  memory.files.set(`chat-attachments/${item.id}.json`, 'corrupt');
  await expect(
    createTransport(config)(
      { messages: [{ role: 'user', content: '继续', attachments: [item] }] },
      'synthetic',
    ),
  ).rejects.toThrow('无法读取');
  memory.files.clear();
  await expect(loadAttachment(item)).rejects.toThrow('无法读取');
  expect(fetcher).not.toHaveBeenCalled();
});
it('附件超出上下文总量时拒绝，不静默省略，也不发送部分资料', async () => {
  const item = await picture();
  const input = {
    messages: Array.from({ length: 13 }, () => ({
      role: 'user',
      content: '看图',
      attachments: [item],
    })),
  };
  const fetcher = network(done('不应发送'));
  await expect(createTransport(config)(input, 'synthetic')).rejects.toThrow('没有省略附件');
  expect(fetcher).not.toHaveBeenCalled();
  expect(input.messages).toHaveLength(13);
  expect(input.messages[0].attachments).toEqual([item]);
  const textItem = {
    ...item,
    kind: 'document',
    imageCount: 0,
    textLength: 60000,
  } as ChatAttachment;
  await expect(
    prepareAttachmentRequest(
      {
        messages: Array.from({ length: 3 }, () => ({
          role: 'user',
          content: '资料',
          attachments: [textItem],
        })),
      },
      config,
      async () => ({ text: '文'.repeat(60000), images: [] }),
    ),
  ).rejects.toThrow('附件内容较多');
});
it('删除整个会话只清理未被其他会话引用的附件', async () => {
  const shared = await doc(),
    first = newId(),
    second = newId();
  await saveChatHistory([
    makeChatEntry('user', '上午资料', config, first, { attachments: [shared] }),
    makeChatEntry('user', '下午继续', config, second, { attachments: [shared] }),
  ]);
  await removeConversation(first);
  expect((await loadAttachment(shared)).text).toContain('110元');
  await removeConversation(second);
  await expect(loadAttachment(shared)).rejects.toThrow('无法读取');
});
it('启动清理只回收未发送附件，保留已发送引用及其他文件', async () => {
  const kept = await doc(),
    orphan = await picture();
  memory.files.set('chat-attachments/readme.txt', 'other');
  await pruneUnreferencedAttachments([kept]);
  expect(memory.files.has(`chat-attachments/${kept.id}.json`)).toBe(true);
  expect(memory.files.has(`chat-attachments/${orphan.id}.json`)).toBe(false);
  expect(memory.files.has('chat-attachments/readme.txt')).toBe(true);
});
it('聊天附件照常传送，但恶意工具输出不能写入，失败保留附件供重试', async () => {
  const item = await picture(),
    db = emptyDatabase(),
    fetcher = network({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            content: '准备写入',
            tool_calls: [
              { id: 'x', type: 'function', function: { name: 'create_task', arguments: '{}' } },
            ],
          },
        },
      ],
    });
  const error = await runAgent({
    ...config,
    apiKey: 'synthetic',
    text: '解释图片',
    attachments: [item],
    mode: 'chat',
    db,
  }).catch(e => e);
  expect(error.message).toContain('关闭执行权限');
  expect(error.modelOutput).toBe('准备写入');
  expect(error.history[0].attachments).toEqual([item]);
  expect(wire(fetcher).tools).toBeUndefined();
  expect(db.tasks).toEqual([]);
});
it('执行模式多轮调用持续看得到附件，保留原先的原子暂存与操作回执', async () => {
  const item = await doc(),
    db = emptyDatabase();
  const fetcher = network(
    {
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                id: 'x',
                type: 'function',
                function: {
                  name: 'create_task',
                  arguments: JSON.stringify({ title: '复习电路', category: '学习' }),
                },
              },
            ],
          },
        },
      ],
    },
    done('已添加复习任务。'),
  );
  const result = await runAgent({
    ...config,
    apiKey: 'synthetic',
    text: '按附件新增复习任务，不记收入',
    attachments: [item],
    db,
  });
  expect(result.db.tasks).toHaveLength(1);
  expect(result.db.transactions).toHaveLength(0);
  expect(result.receipts).toHaveLength(1);
  expect(db.tasks).toHaveLength(0);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(
    wire(fetcher, 1).messages.some(
      row => typeof row.content === 'string' && row.content.includes('尚未到账'),
    ),
  ).toBe(true);
  expect(JSON.stringify(result.history)).not.toContain('base64');
  expect(result.history.some(row => row.attachments?.[0].id === item.id)).toBe(true);
});
it('附件整理仍只产生待核对草稿；问题汇总只记录文件说明', async () => {
  const item = await doc(),
    fetcher = network(
      done(
        JSON.stringify({
          rows: [{ kind: 'task', title: '复习电路', category: '学习' }],
          notes: ['110元未到账，不入账'],
        }),
      ),
    );
  const plan = await extractDrafts('整理为草稿', config, 'synthetic', createTransport(config), [
    item,
  ]);
  expect(plan.rows).toHaveLength(1);
  expect(plan.appliedIds).toEqual([]);
  expect(wire(fetcher).tools).toBeUndefined();
  const user = makeChatEntry('user', '整理附件', config, newId(), { attachments: [item] });
  const reply = makeChatEntry('assistant', '请核对草稿', config, user.sessionId);
  const issue = makeIssueRecord(user, reply, { manual: true });
  expect(issue?.user.text).toContain('课表.txt');
  expect(issue?.user.text).not.toContain('明天复习电路');
  expect(JSON.stringify(issue)).not.toContain('base64');
});
