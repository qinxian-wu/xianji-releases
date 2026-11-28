import { preparePhoneAction } from './phoneActions';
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
import { Preferences } from '@capacitor/preferences';
import { clearChatHistory, makeChatEntry, saveChatHistory } from './chatHistory';
import {
  automaticIssueKind,
  issueExport,
  loadIssueReports,
  makeIssueRecord,
  precedingUser,
  redactIssueText,
  removeIssueReport,
  saveIssueNote,
  saveIssueReport,
  saveTesterName,
  saveIssueEdits,
} from './issueReports';
const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
const pair = (reply = '当前没有创建课时事项的接口，无法直接新建课时事项。') =>
  [
    makeChatEntry('user', '登记两课时，首次55元，已经申请尚未到账', config, 'morning'),
    makeChatEntry('assistant', reply, config, 'morning'),
  ] as const;
beforeEach(() => {
  memory.clear();
  vi.clearAllMocks();
});

it('识别用户实际遇到的缺接口及能力不足回复，不依赖服务商', () => {
  for (const reply of [
    '当前可用工具里没有看到「创建课时事项（create_tutoring_session）」这一接口。',
    '这1000元需要登记收款工具，我当前可用列表里也没有该接口，因此无法写入。',
    '修改辅导档案字段我目前也没有修改档案接口，只能查询。',
    '当前不支持此辅导操作，本轮全部改动未保存。',
    'I cannot create sessions because the tool is missing.',
  ]) {
    const [, assistant] = pair(reply);
    expect(automaticIssueKind(assistant)).toBe('unsupported');
  }
});
it('正常追问、确认、成功、引用及否定能力限制不自动报错', () => {
  for (const reply of [
    '收款日期用今天，可以吗？',
    '需要确认删除对象，暂时无法执行删除。',
    '目前无法记录，请先补充上课时间。',
    '删除清单已准备，等待你确认后才会删除。',
    '任务已完成，不能重复记账。',
    '并不是我无法创建，工具现在可用。',
    '> 我没有创建课时的接口\n上述是旧回复，现在可以创建。',
  ])
    expect(automaticIssueKind(pair(reply)[1])).toBeNull();
  expect(automaticIssueKind(pair()[0])).toBeNull();
});
it('报错保留说明和中断前输出，普通回应可手动记录', () => {
  const [user] = pair();
  const error = makeChatEntry('error', '网络中断，本轮未保存', config, 'morning', {
    explanation: '请稍后重试',
    modelOutput: '准备创建两笔课时',
  });
  const report = makeIssueRecord(user, error)!;
  expect(report.kind).toBe('error');
  expect(report.assistant.explanation).toBe('请稍后重试');
  expect(report.assistant.modelOutput).toBe('准备创建两笔课时');
  const normal = pair('好的')[1];
  expect(makeIssueRecord(user, normal)).toBeNull();
  expect(makeIssueRecord(user, normal, { manual: true })?.kind).toBe('manual');
});
it('逐轮匹配当前会话最后一条指令，不串到其他会话', () => {
  const [user, reply] = pair();
  const other = makeChatEntry('user', '另一会话私密内容', config, 'afternoon');
  expect(precedingUser([user, other, reply], reply.id)?.id).toBe(user.id);
  expect(precedingUser([other, reply], reply.id)).toBeUndefined();
  expect(() => makeIssueRecord(other, reply)).toThrow('用户指令');
});
it('保存重试去重，并发收集与测试昵称保存不覆盖，删除聊天不删除问题', async () => {
  const [user, reply] = pair();
  const first = makeIssueRecord(user, reply)!;
  const second = makeIssueRecord(...pair())!;
  await saveChatHistory([user, reply]);
  await Promise.all([
    saveIssueReport(first),
    saveIssueReport(second),
    saveTesterName('测试员甲'),
    saveIssueReport(first),
  ]);
  await clearChatHistory();
  const store = await loadIssueReports();
  expect(store.records).toHaveLength(2);
  expect(store.testerName).toBe('测试员甲');
  await saveIssueNote(first.id, '应当自动登记110元待收');
  await saveIssueReport(first);
  expect((await loadIssueReports()).records[0].note).toContain('110');
  await removeIssueReport(first.id);
  expect((await loadIssueReports()).records.map(row => row.id)).toEqual([second.id]);
});
it('存储损坏或写入失败保留旧内容，后续可重试且不影响业务存储', async () => {
  const record = makeIssueRecord(...pair())!;
  memory.set('daylist.database.v1', 'business-data');
  memory.set('daylist.issueReports.v1', 'broken-original');
  await expect(saveIssueReport(record)).rejects.toThrow('原内容已保留');
  expect(memory.get('daylist.issueReports.v1')).toBe('broken-original');
  memory.delete('daylist.issueReports.v1');
  await saveIssueReport(record);
  const original = memory.get('daylist.doc.issues/store');
  vi.mocked(Preferences.set).mockRejectedValueOnce(Error('storage full'));
  const second = makeIssueRecord(...pair())!;
  await expect(saveIssueReport(second)).rejects.toThrow('storage full');
  expect(memory.get('daylist.doc.issues/store')).toBe(original);
  await saveIssueReport(second);
  expect((await loadIssueReports()).records).toHaveLength(2);
  expect(memory.get('daylist.database.v1')).toBe('business-data');
});
it('容量限制不会淘汰旧问题，超长问答不截断为看似完整的反馈', async () => {
  const record = makeIssueRecord(...pair())!;
  const store = {
    ...(await loadIssueReports()),
    records: Array.from({ length: 5000 }, (_, i) => ({ ...record, id: `old-${i}` })),
  };
  memory.set('daylist.doc.issues/store', JSON.stringify(store));
  await expect(saveIssueReport(record)).rejects.toThrow('原记录未删除');
  expect((await loadIssueReports()).records).toHaveLength(5000);
  const [user, reply] = pair();
  expect(() =>
    makeIssueRecord(user, { ...reply, text: 'x'.repeat(50001) }, { manual: true }),
  ).toThrow();
});
it('捕获与导出隐藏凭证，白名单字段不带工具快照、收费明细或业务资料', async () => {
  const synthetic = 'fixture-only-credential-value';
  const [user, reply] = pair();
  user.text += ` API Key=${synthetic}`;
  reply.explanation = `鉴权失败 ${synthetic}`;
  reply.modelOutput = 'sk-' + 'F'.repeat(30);
  reply.deletionRequest = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    status: 'pending',
    items: [{ id: 'task-a', kind: 'task', title: '标题', snapshot: 'private database snapshot' }],
  };
  reply.receipts = [
    { kind: 'task', operation: 'create', title: '不必要的业务标题', category: '工作' },
  ];
  const record = makeIssueRecord(user, reply, {
    secrets: [synthetic],
    enabledModules: ['tasks', 'tutoring'],
  })!;
  expect(record.savedOperations).toBe(1);
  expect(record.deletionState).toBe('pending');
  await saveIssueReport(record);
  await saveTesterName('测试员乙');
  await saveIssueNote(record.id, `secret_key=${synthetic}`, [synthetic]);
  const store = await loadIssueReports();
  for (const format of ['txt', 'json'] as const) {
    const file = issueExport(store, format, [synthetic]);
    expect(file.data).not.toContain(synthetic);
    expect(file.data).not.toContain('F'.repeat(30));
    expect(file.data).not.toContain('private database snapshot');
    expect(file.data).not.toContain('不必要的业务标题');
    expect(file.data).toContain('测试员乙');
    expect(file.data).toContain('凭证已隐藏');
    expect(file.name).toContain(store.collectionId.slice(0, 8));
  }
});
it('脱敏常见凭证但保留日期、金额、电话号码等复现信息', () => {
  const text =
    'Authorization: Bearer fixture-only-token, api_key: "fixture-only-key", ' +
    'a'.repeat(32) +
    '.' +
    'b'.repeat(16) +
    '，2026-10-10 110元 QQ 3325981408';
  const safe = redactIssueText(text);
  expect(safe).not.toContain('fixture-only');
  expect(safe).not.toContain('b'.repeat(16));
  expect(safe).toContain('2026-10-10 110元 QQ 3325981408');
});
it('导出完整长回复和稳定编号，附带收集/导出版本；空集合不能导出', async () => {
  const [user, reply] = pair('当前没有工具。\n' + '详细说明\n'.repeat(2500));
  await saveIssueReport(makeIssueRecord(user, reply)!);
  const store = await loadIssueReports();
  const json = JSON.parse(issueExport(store, 'json').data);
  expect(json.records[0].assistant.text).toBe(reply.text);
  expect(json.records[0].id).toBe(reply.id);
  expect(json.exportAppVersion).toBeTruthy();
  expect(json.records[0].appVersion).toBeTruthy();
  expect(() => issueExport({ ...store, records: [] }, 'txt')).toThrow('还没有');
});

it('保存全部将昵称与多条说明一次写入，失败不产生部分保存且可重试', async () => {
  const a = makeIssueRecord(...pair())!,
    b = makeIssueRecord(...pair())!;
  await saveIssueReport(a);
  await saveIssueReport(b);
  const original = memory.get('daylist.doc.issues/store');
  vi.mocked(Preferences.set).mockClear();
  vi.mocked(Preferences.set).mockRejectedValueOnce(Error('full'));
  await expect(saveIssueEdits('测试员', { [a.id]: '甲说明', [b.id]: '乙说明' })).rejects.toThrow(
    'full',
  );
  expect(memory.get('daylist.doc.issues/store')).toBe(original);
  vi.mocked(Preferences.set).mockClear();
  const next = await saveIssueEdits(' 测试员 ', { [a.id]: '甲说明', [b.id]: '乙说明' });
  expect(Preferences.set).toHaveBeenCalledTimes(1);
  expect(next.testerName).toBe('测试员');
  expect(next.records.map(r => r.note)).toEqual(['甲说明', '乙说明']);
});
it('保存全部校验被删记录，失败保留原昵称说明；凭证仍脱敏', async () => {
  const a = makeIssueRecord(...pair())!;
  await saveIssueReport(a);
  const original = memory.get('daylist.doc.issues/store');
  await expect(saveIssueEdits('新昵称', { missing: '不存在', [a.id]: '新说明' })).rejects.toThrow(
    '已删除',
  );
  expect(memory.get('daylist.doc.issues/store')).toBe(original);
  const secret = 'synthetic-private-value',
    next = await saveIssueEdits(secret, { [a.id]: secret }, [secret]);
  expect(JSON.stringify(next)).not.toContain(secret);
});
it('本地确认删除的实际计数进入问题记录，不依赖模型回执', () => {
  const [user, reply] = pair('已确认删除');
  reply.savedOperations = 2;
  expect(makeIssueRecord(user, reply, { manual: true })?.savedOperations).toBe(2);
  reply.savedOperations = 0;
  reply.text = '已建立辅导档案';
  expect(makeIssueRecord(user, reply, { manual: true })?.savedOperations).toBe(0);
});

it('主动关闭执行的聊天不误报能力不足，失败仍收集且导出模式', () => {
  const [user, assistant] = pair();
  const chat = { ...assistant, mode: 'chat' as const };
  expect(automaticIssueKind(chat)).toBeNull();
  expect(makeIssueRecord(user, chat)).toBeNull();
  expect(makeIssueRecord(user, chat, { manual: true })?.assistantMode).toBe('chat');
  expect(automaticIssueKind({ ...chat, role: 'error' })).toBe('error');
});

it('手机联动失败收集原问答与失败状态，打开入口不冒充保存', () => {
  const [user, assistant] = pair('已准备备忘录卡片');
  assistant.phoneActions = [
    {
      ...preparePhoneAction({ kind: 'note', title: '合成备忘', text: '合成文本' }),
      status: 'failed',
      error: '没有接收应用',
    },
  ];
  const record = makeIssueRecord(user, assistant)!;
  expect(record.kind).toBe('error');
  expect(record.assistant.text).toContain('没有接收应用');
  expect(record.assistant.text).toContain('不代表外部保存结果');
  expect(record.savedOperations).toBe(0);
});

it('问题记录迁移保留原文、昵称及全部说明，并在成功校验后移除旧键', async () => {
  const record = { ...makeIssueRecord(...pair())!, note: '保留我的说明' };
  const old = {
    schemaVersion: 1,
    collectionId: 'old-collection',
    testerName: '测试员',
    records: [record],
  };
  const raw = JSON.stringify(old);
  memory.set('daylist.issueReports.v1', raw);
  expect(await loadIssueReports()).toEqual(old);
  expect(memory.get('daylist.doc.issues/legacy-v1')).toBe(raw);
  expect(memory.get('daylist.issueStore.version')).toBe('2');
  expect(memory.has('daylist.issueReports.v1')).toBe(false);
});
it('问题记录迁移写失败保留旧键，不产生空成功记录；重试可恢复', async () => {
  const old = {
    schemaVersion: 1,
    collectionId: 'old',
    testerName: '',
    records: [makeIssueRecord(...pair())!],
  };
  const raw = JSON.stringify(old);
  memory.set('daylist.issueReports.v1', raw);
  vi.mocked(Preferences.set).mockRejectedValueOnce(Error('full'));
  await expect(loadIssueReports()).rejects.toThrow('原内容已保留');
  expect(memory.get('daylist.issueReports.v1')).toBe(raw);
  expect(memory.has('daylist.issueStore.version')).toBe(false);
  expect((await loadIssueReports()).records).toHaveLength(1);
});
it('已迁移的问题文件缺失时不静默初始化', async () => {
  await saveIssueReport(makeIssueRecord(...pair())!);
  memory.delete('daylist.doc.issues/store');
  await expect(loadIssueReports()).rejects.toThrow('未覆盖为空记录');
  expect(memory.has('daylist.doc.issues/store')).toBe(false);
});

it.each(['daylist.doc.issues/legacy-v1', 'daylist.doc.issues/store', 'daylist.issueStore.version'])(
  '问题迁移在%s中断不损坏原昵称和说明，恢复后可重试',
  async failKey => {
    const old = {
      schemaVersion: 1,
      collectionId: 'migration',
      testerName: '保留昵称',
      records: [{ ...makeIssueRecord(...pair())!, note: '保留说明' }],
    };
    const raw = JSON.stringify(old);
    memory.set('daylist.issueReports.v1', raw);
    const set = vi.mocked(Preferences.set).getMockImplementation()!;
    vi.mocked(Preferences.set).mockImplementation(async options => {
      if (options.key === failKey) throw Error('simulated disk failure');
      return set(options);
    });
    try {
      await expect(loadIssueReports()).rejects.toThrow('原内容已保留');
      expect(memory.get('daylist.issueReports.v1')).toBe(raw);
      expect(memory.has('daylist.issueStore.version')).toBe(false);
    } finally {
      vi.mocked(Preferences.set).mockImplementation(set);
    }
    expect(await loadIssueReports()).toEqual(old);
    expect(memory.get('daylist.doc.issues/legacy-v1')).toBe(raw);
  },
);
