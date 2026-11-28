import { expect, it, vi } from 'vitest';
import { phoneActionInput, preparePhoneAction, validatePhonePayload } from './phoneActions';
import { calendarCardItems, reminderItems } from '../native/reminders';
import { emptyDatabase, saveRecord } from '../domain/domain';
import { allModules } from '../domain/modules';
import { executeTool, runAgent } from './agent';
import type { Transport } from './agent';
import { conversationHistory, makeChatEntry, mergeChatEntries } from './chatHistory';
import { executionProblem } from './executionHandoff';

const alarm = { kind: 'alarm' as const, title: '起床', hour: 7, minute: 30, days: [] };
const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
const done = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { content } }] });
const call = (action: unknown, id = 'phone') => ({
  choices: [
    {
      finish_reason: 'tool_calls',
      message: {
        tool_calls: [
          {
            id,
            type: 'function',
            function: { name: 'prepare_phone_action', arguments: JSON.stringify({ action }) },
          },
        ],
      },
    },
  ],
});
it('纯文字冒充已生成联动卡时补办真实工具，反复冒充则解释失败而不留下假卡', async () => {
  const opts = {
    ...config,
    db: emptyDatabase(),
    text: '请准备每天7点半的手机闹钟入口',
    apiKey: 'synthetic',
    phoneAvailable: true,
  };
  const fake = '已生成手机联动卡片，请点击后在时钟应用中确认保存。';
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(done(fake))
    .mockResolvedValueOnce(call({ ...alarm, days: [1, 2, 3, 4, 5, 6, 7] }))
    .mockResolvedValueOnce(done('已准备闹钟卡片，请自行点击核对。'));
  const result = await runAgent({ ...opts, transport });
  expect(result.phoneActions).toHaveLength(1);
  expect(result.phoneActions[0].payload).toMatchObject({ kind: 'alarm', hour: 7, minute: 30 });
  expect(transport).toHaveBeenCalledTimes(3);
  expect(transport.mock.calls[0][0].tool_choice).toBeUndefined();
  expect(transport.mock.calls[1][0].tool_choice).toEqual({
    type: 'function',
    function: { name: 'prepare_phone_action' },
  });
  expect(transport.mock.calls[1][0].tools).toHaveLength(1);
  expect(transport.mock.calls[2][0].tool_choice).toBeUndefined();
  const repeated = vi.fn<Transport>().mockResolvedValue(done(fake));
  await expect(runAgent({ ...opts, transport: repeated })).rejects.toThrow(
    '没有prepare_phone_action',
  );
  expect(repeated).toHaveBeenCalledTimes(2);
});
it('补办联动卡限定单个工具，不允许模型借机写业务记录', async () => {
  const db = emptyDatabase();
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(done('已准备手机闹钟卡片。'))
    .mockResolvedValueOnce({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                id: 'wrong',
                type: 'function',
                function: {
                  name: 'create_task',
                  arguments: JSON.stringify({ title: '不应创建', category: '工作' }),
                },
              },
            ],
          },
        },
      ],
    });
  await expect(
    runAgent({
      ...config,
      db,
      text: '请准备7点半手机闹钟入口',
      apiKey: 'synthetic',
      phoneAvailable: true,
      transport,
    }),
  ).rejects.toThrow('不能新增或修改');
  expect(db.tasks).toEqual([]);
});
it('拒绝非法时间、任意外部链接和缺失备忘录正文', () => {
  expect(() => phoneActionInput.parse({ ...alarm, hour: 24 })).toThrow();
  expect(() => phoneActionInput.parse({ ...alarm, url: 'intent://arbitrary' })).toThrow();
  expect(() => phoneActionInput.parse({ kind: 'note', title: '空文', text: '' })).toThrow();
  expect(() =>
    phoneActionInput.parse({
      kind: 'calendar',
      title: '倒序',
      start: '2026-10-12T09:00',
      end: '2026-10-12T08:00',
    }),
  ).toThrow();
});
it('指定日期的闹钟必须正好是下一次该时刻，过期重试也重新核对', () => {
  const now = new Date('2026-10-11T09:00');
  expect(validatePhonePayload({ ...alarm, date: '2026-10-12' }, now).kind).toBe('alarm');
  expect(() => validatePhonePayload({ ...alarm, date: '2026-10-13' }, now)).toThrow('指定日期');
  expect(() =>
    validatePhonePayload({ ...alarm, date: '2026-10-12' }, new Date('2026-10-12T08:00')),
  ).toThrow();
  expect(() => validatePhonePayload({ ...alarm, date: '2026-10-12', days: [2] }, now)).toThrow();
  expect(() =>
    validatePhonePayload({ ...alarm, date: '2026-10-12' }, new Date('2026-10-11T06:00')),
  ).toThrow();
});
it('准备联动不写业务、不调用原生，平台与关闭模块不能绕过', () => {
  const db = emptyDatabase(),
    result = executeTool(db, 'prepare_phone_action', { action: alarm }, allModules, true);
  expect(result.db).toBe(db);
  expect(result.receipt).toBeUndefined();
  expect(result.phoneAction?.status).toBe('ready');
  expect(result.result).toMatchObject({ saved: false, opened: false });
  expect(() =>
    executeTool(db, 'prepare_phone_action', { action: alarm }, allModules, false),
  ).toThrow('平台');
  expect(() =>
    executeTool(
      db,
      'prepare_phone_action',
      {
        action: {
          kind: 'calendar',
          title: '日历',
          start: '2026-10-11T09:00',
          end: '2026-10-11T10:00',
        },
      },
      { ...allModules, calendar: false },
      true,
    ),
  ).toThrow('关闭');
});
it('助手一轮直接生成卡片，普通聊天与无能力平台不会暴露联动工具', async () => {
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call(alarm))
    .mockResolvedValueOnce(done('已准备闹钟卡片，点击打开后核对。'));
  const result = await runAgent({
    ...config,
    db: emptyDatabase(),
    text: '帮我定7点半的闹钟',
    apiKey: 'synthetic',
    phoneAvailable: true,
    transport,
  });
  expect(result.phoneActions).toHaveLength(1);
  expect(result.receipts).toHaveLength(0);
  expect(result.db.tasks).toHaveLength(0);
  expect(transport).toHaveBeenCalledTimes(2);
  const plain = vi.fn<Transport>().mockResolvedValue(done('请打开执行操作。'));
  await runAgent({
    ...config,
    db: emptyDatabase(),
    text: '闹钟怎么用',
    apiKey: 'synthetic',
    phoneAvailable: true,
    mode: 'chat',
    transport: plain,
  });
  expect(plain.mock.calls[0][0]).not.toHaveProperty('tools');
  const web = vi.fn<Transport>().mockResolvedValue(done('这里没有手机联动入口。'));
  await runAgent({
    ...config,
    db: emptyDatabase(),
    text: '你好',
    apiKey: 'synthetic',
    phoneAvailable: false,
    transport: web,
  });
  expect(JSON.stringify(web.mock.calls[0][0].tools)).not.toContain('prepare_phone_action');
});
it('拒绝重复联动；模型失败不会留下可执行卡片或本机记录', async () => {
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce(call(alarm, 'a'))
    .mockResolvedValueOnce(call(alarm, 'b'))
    .mockResolvedValue(done('准备失败，没有打开应用。'));
  const db = emptyDatabase();
  await expect(
    runAgent({
      ...config,
      db,
      text: '设置一个闹钟',
      apiKey: 'synthetic',
      phoneAvailable: true,
      transport,
    }),
  ).rejects.toThrow('重复准备');
  expect(db.tasks).toEqual([]);
});
it('外部成功说法不能借用本机日程写入回执，卡片也不算外部保存', () => {
  expect(
    executionProblem(
      '已添加系统日历日程',
      [{ kind: 'event', operation: 'create', title: '工作', category: '工作' }],
      '添加系统日历',
      true,
    ),
  ).toContain('外部应用');
  expect(
    executionProblem(
      '已添加购买闹钟的任务',
      [{ kind: 'task', operation: 'create', title: '购买闹钟', category: '生活' }],
      '添加购买闹钟的任务',
    ),
  ).toBeNull();
  expect(executionProblem('已经设置好闹钟', [], '设置闹钟', true)).toContain('外部应用');
  expect(
    executionProblem('卡片已准备，请打开系统日历完成保存。', [], '添加系统日历', true),
  ).toBeNull();
});
it('历史保留联动尝试状态，不能把打开入口恢复成已保存', () => {
  const action = { ...preparePhoneAction(alarm), status: 'attempted' as const };
  const entry = makeChatEntry('assistant', '已准备卡片', config, 'session', {
    phoneActions: [action],
    savedOperations: 0,
  });
  const roundtrip = mergeChatEntries([], JSON.parse(JSON.stringify([entry])));
  expect(roundtrip[0].phoneActions?.[0].status).toBe('attempted');
  expect(conversationHistory(roundtrip)[0].content).toContain('不能证明外部已保存');
});
it('日程卡不依赖提醒时间，关闭模块即清空投影且不传备注', () => {
  let db = saveRecord(emptyDatabase(), 'event', {
    title: '日程',
    start: '2026-10-11T09:00',
    end: '2026-10-11T10:00',
    note: '不显示的备注',
  }).db;
  db = saveRecord(db, 'task', { title: '任务', reminderAt: '2026-10-11T08:00' }).db;
  expect(calendarCardItems(db)).toHaveLength(1);
  expect(JSON.stringify(calendarCardItems(db))).not.toContain('备注');
  expect(reminderItems(db)).toHaveLength(1);
  expect(calendarCardItems(db, { ...allModules, calendar: false })).toEqual([]);
  expect(db.events).toHaveLength(1);
});
