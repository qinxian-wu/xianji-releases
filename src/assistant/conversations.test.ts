import { Preferences } from '@capacitor/preferences';
import { beforeEach, expect, it, vi } from 'vitest';
const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: memory.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => {
      memory.set(key, value);
    }),
    remove: vi.fn(async ({ key }: { key: string }) => {
      memory.delete(key);
    }),
  },
}));
import {
  conversationMode,
  withConversationMode,
  conversationHistory,
  groupConversations,
  listConversations,
  loadChatHistory,
  loadConversation,
  makeChatEntry,
  mergeChatEntries,
  referencedAttachmentIds,
  removeConversation,
  saveChatHistory,
} from './chatHistory';
const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
beforeEach(() => memory.clear());
it('上午多轮与下午多轮各为完整会话，选择只恢复自己的上下文', async () => {
  const morning = [
    makeChatEntry('user', '上午安排', config, 'morning'),
    makeChatEntry('assistant', '缺少日期', config, 'morning'),
    makeChatEntry('user', '就是今天', config, 'morning'),
  ];
  const afternoon = [
    makeChatEntry('user', '下午记账', config, 'afternoon'),
    makeChatEntry('assistant', '已记录', config, 'afternoon'),
  ];
  await saveChatHistory([...morning, ...afternoon]);
  const groups = groupConversations(await loadChatHistory());
  expect(groups).toHaveLength(2);
  expect(groups.find(c => c.id === 'morning')?.messages).toHaveLength(3);
  const restored = conversationHistory(morning);
  expect(restored.map(m => m.content?.split('\n')[0])).toEqual([
    '上午安排',
    '缺少日期',
    '就是今天',
  ]);
  expect(restored[1].content).toContain('未附带可核对的写入回执');
  await removeConversation('morning');
  expect((await loadChatHistory()).map(m => m.sessionId)).toEqual(['afternoon', 'afternoon']);
});
it('旧存储直接分组，超过100条不截掉会话开头，保存重试不重复', async () => {
  const entry = makeChatEntry('user', '旧会话开头', config, 'old');
  memory.set('daylist.chatHistory.v1', JSON.stringify([entry]));
  const more = Array.from({ length: 120 }, (_, i) => ({
    ...makeChatEntry(i % 2 ? 'user' : 'assistant', `后续${i}`, config, 'old'),
    id: `message-${i}`,
  }));
  await saveChatHistory(more);
  await saveChatHistory(more);
  const saved = await loadChatHistory();
  expect(saved).toHaveLength(121);
  expect(groupConversations(saved)[0].title).toBe('旧会话开头');
});
it('恢复错误说明及真实回执，不重放失败工具，也不把模型中断前的成功表述当成已保存', () => {
  const error = makeChatEntry('error', '工具错误，未保存', config, 'old', {
    explanation: '请补上课时间',
    modelOutput: '我已经全部完成',
  });
  const saved = makeChatEntry('assistant', '任务已保存', config, 'old', {
    receipts: [{ kind: 'task', title: '周报', operation: 'create', category: '工作' }],
  });
  const history = conversationHistory([error, saved]);
  expect(history[0].content).toContain('请补上课时间');
  expect(history[0].content).not.toContain('我已经全部完成');
  expect(history[1].content).toContain('应用确认已保存');
  expect(history.every(m => !m.tool_calls && m.role !== 'tool')).toBe(true);
});
it('达到上限拒绝新保存但不静默删除已有会话', async () => {
  const old = makeChatEntry('user', '已保存内容', config, 'old');
  await saveChatHistory([old]);
  const tooMany = Array.from({ length: 10001 }, (_, i) => ({ ...old, id: `new-${i}` }));
  expect(() => mergeChatEntries([], tooMany)).toThrow('存储已满');
  await expect(saveChatHistory(tooMany)).rejects.toThrow('存储已满');
  expect(await loadChatHistory()).toEqual([old]);
});

it('会话各自保存功能选择，旧记录默认执行，切换取消待确认删除但保留历史模式', async () => {
  const legacy = makeChatEntry('user', '旧问答', config, 'old');
  expect(conversationMode([legacy])).toBe('operate');
  const { prepareDeletion } = await import('../domain/deletion');
  const { emptyDatabase, saveRecord } = await import('../domain/domain');
  const db = saveRecord(emptyDatabase(), 'task', { title: '待确认样本', category: '工作' }).db;
  const request = prepareDeletion(db, { items: [{ kind: 'task', id: db.tasks[0].id }] });
  const original = makeChatEntry('assistant', '等待删除确认', config, 'new', {
    mode: 'operate',
    deletionRequest: request,
  });
  const next = withConversationMode([original], 'chat');
  await saveChatHistory([legacy, ...next]);
  const restored = (await loadChatHistory()).filter(entry => entry.sessionId === 'new');
  expect(conversationMode(restored)).toBe('chat');
  expect(restored[0].mode).toBe('operate');
  expect(restored[0].deletionRequest?.status).toBe('cancelled');
  expect(original.deletionRequest?.status).toBe('pending');
  expect(withConversationMode(restored, 'operate')[0].deletionRequest?.status).toBe('cancelled');
});
it('聊天历史不声称执行失败或丢失部分回复', () => {
  const entry = makeChatEntry('error', '输出截断', config, 'chat', {
    mode: 'chat',
    modelOutput: '已输出段落',
  });
  const content = conversationHistory([entry])[0].content;
  expect(content).toContain('已输出段落');
  expect(content).not.toContain('暂存更改均已撤销');
});

it('旧版单键对话迁移为索引加分会话文件：原文另存、校验后才移除旧键', async () => {
  const morning = [
    makeChatEntry('user', '上午安排', config, 'morning'),
    makeChatEntry('assistant', '好的', config, 'morning'),
  ];
  const evening = [makeChatEntry('user', '晚上记账', config, 'evening')];
  const raw = JSON.stringify([...morning, ...evening]);
  memory.set('daylist.chatHistory.v1', raw);
  const listed = await listConversations();
  expect(listed.map(item => [item.id, item.count])).toEqual(
    expect.arrayContaining([
      ['morning', 2],
      ['evening', 1],
    ]),
  );
  expect(memory.has('daylist.chatHistory.v1')).toBe(false);
  expect(memory.get('daylist.chatStore.version')).toBe('2');
  expect(memory.get('daylist.doc.chat/legacy-v1')).toBe(raw);
  expect((await loadConversation('morning')).map(entry => entry.text)).toEqual([
    '上午安排',
    '好的',
  ]);
  expect(await loadChatHistory()).toHaveLength(3);
});
it('旧版对话无法解析时不迁移、不删除，读取时如实报错', async () => {
  memory.set('daylist.chatHistory.v1', '{damaged');
  await expect(loadChatHistory()).rejects.toThrow();
  expect(memory.get('daylist.chatHistory.v1')).toBe('{damaged');
  expect(memory.has('daylist.chatStore.version')).toBe(false);
});
it('迁移后旧键再次出现（旧版写入）时合并进新存储，不丢消息', async () => {
  await saveChatHistory([makeChatEntry('user', '新版消息', config, 'a')]);
  memory.set(
    'daylist.chatHistory.v1',
    JSON.stringify([makeChatEntry('user', '旧版写入', config, 'b')]),
  );
  const texts = (await loadChatHistory()).map(entry => entry.text);
  expect(texts).toEqual(expect.arrayContaining(['新版消息', '旧版写入']));
  expect(memory.has('daylist.chatHistory.v1')).toBe(false);
});
it('保存只改写对应会话；索引记录附件引用供启动清理使用', async () => {
  await saveChatHistory([makeChatEntry('user', '第一段', config, 'one')]);
  const firstDoc = JSON.parse(memory.get('daylist.doc.chat/index')!).sessions.find(
    (row: { id: string }) => row.id === 'one',
  ).doc;
  const before = memory.get(`daylist.doc.${firstDoc}`);
  await saveChatHistory([makeChatEntry('user', '第二段', config, 'two')]);
  expect(memory.get(`daylist.doc.${firstDoc}`)).toBe(before);
  expect(await referencedAttachmentIds()).toEqual([]);
  await removeConversation('one');
  expect((await listConversations()).map(item => item.id)).toEqual(['two']);
  expect(memory.has(`daylist.doc.${firstDoc}`)).toBe(false);
});

it('分会话写入在索引提交失败时仍读取旧内容，可重试', async () => {
  const first = makeChatEntry('user', '原消息', config, 'one');
  await saveChatHistory([first]);
  const originalSet = vi.mocked(Preferences.set).getMockImplementation()!;
  vi.mocked(Preferences.set).mockImplementation(async options => {
    if (options.key === 'daylist.doc.chat/index') throw Error('index full');
    return originalSet(options);
  });
  await expect(saveChatHistory([{ ...first, text: '修改后' }])).rejects.toThrow('index full');
  expect((await loadConversation('one'))[0].text).toBe('原消息');
  vi.mocked(Preferences.set).mockImplementation(originalSet);
  await saveChatHistory([{ ...first, text: '修改后' }]);
  expect((await loadConversation('one'))[0].text).toBe('修改后');
});
it('迁移标记存在但索引丢失时拒绝创建空档案', async () => {
  await saveChatHistory([makeChatEntry('user', '保留消息', config, 'one')]);
  memory.delete('daylist.doc.chat/index');
  await expect(loadChatHistory()).rejects.toThrow('索引文件缺失');
  await expect(saveChatHistory([makeChatEntry('user', '新消息', config, 'two')])).rejects.toThrow(
    '索引文件缺失',
  );
  expect(memory.has('daylist.doc.chat/index')).toBe(false);
});

it.each([
  'daylist.doc.chat/legacy-v1',
  'daylist.doc.chat/s-migrate',
  'daylist.doc.chat/index',
  'daylist.chatStore.version',
])('聊天迁移在%s写入中断，原档案仍可读且重试不重复', async failKey => {
  const old = makeChatEntry('user', '完整原始问答', config, 'migrate');
  const raw = JSON.stringify([old]);
  memory.set('daylist.chatHistory.v1', raw);
  const original = vi.mocked(Preferences.set).getMockImplementation()!;
  vi.mocked(Preferences.set).mockImplementation(async options => {
    if (options.key === failKey) throw Error('simulated disk failure');
    return original(options);
  });
  try {
    expect(await loadChatHistory()).toEqual([old]);
    await expect(
      saveChatHistory([makeChatEntry('user', '不得覆盖旧库', config, 'new')]),
    ).rejects.toThrow();
    expect(memory.get('daylist.chatHistory.v1')).toBe(raw);
    expect(memory.has('daylist.chatStore.version')).toBe(false);
  } finally {
    vi.mocked(Preferences.set).mockImplementation(original);
  }
  expect(await loadChatHistory()).toEqual([old]);
  expect(memory.get('daylist.doc.chat/legacy-v1')).toBe(raw);
  expect(memory.has('daylist.chatHistory.v1')).toBe(false);
});

it('聊天迁移读回不一致时不切换，删除旧键失败后可安全重启', async () => {
  const old = makeChatEntry('user', '保留原文', config, 'migrate');
  const raw = JSON.stringify([old]);
  memory.set('daylist.chatHistory.v1', raw);
  const get = vi.mocked(Preferences.get).getMockImplementation()!;
  vi.mocked(Preferences.get).mockImplementation(async options =>
    options.key === 'daylist.doc.chat/legacy-v1' ? { value: 'mismatch' } : get(options),
  );
  try {
    expect(await loadChatHistory()).toEqual([old]);
    expect(memory.has('daylist.chatStore.version')).toBe(false);
  } finally {
    vi.mocked(Preferences.get).mockImplementation(get);
  }
  vi.mocked(Preferences.remove).mockRejectedValueOnce(Error('interrupted after marker'));
  expect(await loadChatHistory()).toEqual([old]);
  expect(memory.get('daylist.chatHistory.v1')).toBe(raw);
  expect(await loadChatHistory()).toEqual([old]);
  expect(memory.has('daylist.chatHistory.v1')).toBe(false);
});
