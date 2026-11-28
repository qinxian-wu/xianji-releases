import { expect, it, vi } from 'vitest';
import { runAgent } from './agent';
import type { Transport, ApiMessage } from './agent';
import { emptyDatabase, saveRecord } from '../domain/domain';
import { AgentFailure } from './agentFailure';
import { allModules } from '../domain/modules';
import { appGuideText } from '../features/guide/appGuide';

const opts = {
  provider: 'deepseek' as const,
  model: 'deepseek-flash',
  apiKey: 'synthetic',
  mode: 'chat' as const,
  text: '帮我规划今天',
};
const done = (content: string, finish_reason = 'stop') => ({
  choices: [{ finish_reason, message: { content } }],
});
it('聊天走无工具请求，不上传业务库，保留 Markdown 与当前模型', async () => {
  const db = saveRecord(emptyDatabase(), 'task', {
    title: '本机专用未分享样本',
    category: '工作',
  }).db;
  const transport = vi.fn<Transport>().mockResolvedValue(done('## 计划\n\n先列出重点。'));
  const result = await runAgent({ ...opts, db, transport });
  const body = transport.mock.calls[0][0];
  expect(body.model).toBe(opts.model);
  expect(body).not.toHaveProperty('tools');
  expect(body).not.toHaveProperty('tool_choice');
  expect(JSON.stringify(body)).not.toContain('本机专用未分享样本');
  expect(JSON.stringify(body)).toContain(appGuideText.split('\n')[0]);
  expect(result.reply).toBe('## 计划\n\n先列出重点。');
  expect(result.db).toBe(db);
  expect(result.receipts).toEqual([]);
  expect(result.deletionRequest).toBeUndefined();
});
it('全部模块关闭仍正常聊天和询问指南，删除用语不触发补卡', async () => {
  const transport = vi.fn<Transport>().mockResolvedValue(done('可以在设置开启家教辅导。'));
  const result = await runAgent({
    ...opts,
    text: '辅导模块怎么用，如何删除档案？',
    db: emptyDatabase(),
    modules: {
      tasks: false,
      calendar: false,
      ledger: false,
      tutoring: false,
      fitness: false,
      focus: false,
    },
    transport,
  });
  expect(result.reply).toContain('设置');
  expect(transport).toHaveBeenCalledTimes(1);
  expect(result.deletionRequest).toBeUndefined();
});
it('模型无视权限返回工具请求时拒绝执行并保留原输出', async () => {
  const db = emptyDatabase(),
    transport = vi.fn<Transport>().mockResolvedValue({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            content: '准备建立任务',
            tool_calls: [
              {
                id: 'x',
                type: 'function',
                function: { name: 'create_task', arguments: '{"title":"不应写入"}' },
              },
            ],
          },
        },
      ],
    });
  const error = await runAgent({ ...opts, db, transport }).catch(e => e);
  expect(error).toBeInstanceOf(AgentFailure);
  expect(error.message).toContain('关闭执行权限');
  expect(error.modelOutput).toBe('准备建立任务');
  expect(db.tasks).toEqual([]);
  expect(transport).toHaveBeenCalledTimes(1);
});
it('切换为聊天剔除系统和工具协议，保持用户问答', async () => {
  const history: ApiMessage[] = [
    { role: 'system', content: '旧执行权限' },
    { role: 'user', content: '之前的问题' },
    {
      role: 'assistant',
      content: '此前回复',
      tool_calls: [
        { id: 'x', type: 'function', function: { name: 'query_records', arguments: '{}' } },
      ],
    },
    { role: 'tool', content: '业务查询快照', tool_call_id: 'x' },
  ];
  const transport = vi.fn<Transport>().mockResolvedValue(done('接着聊'));
  await runAgent({ ...opts, history, db: emptyDatabase(), transport });
  const sent = transport.mock.calls[0][0].messages as ApiMessage[];
  expect(sent.filter(message => message.role === 'system')).toHaveLength(1);
  expect(sent.some(message => message.role === 'tool' || message.tool_calls)).toBe(false);
  expect(sent.map(message => message.content).join()).toContain('之前的问题');
  expect(JSON.stringify(sent)).not.toContain('业务查询快照');
});
it('聊天成功用语不进入执行修复循环；确认删除也只是聊天', async () => {
  const transport = vi.fn<Transport>().mockResolvedValue(done('举例：已建立辅导档案。'));
  const result = await runAgent({ ...opts, text: '确认删除', db: emptyDatabase(), transport });
  expect(result.reply).toContain('举例');
  expect(result.receipts).toEqual([]);
  expect(transport).toHaveBeenCalledTimes(1);
});
it('截断和网络错误保留上下文，空正文明确报错', async () => {
  const transport = vi.fn<Transport>().mockResolvedValue(done('还没写完的内容', 'length'));
  const error = await runAgent({ ...opts, db: emptyDatabase(), transport }).catch(e => e);
  expect(error.modelOutput).toBe('还没写完的内容');
  expect(error.history.at(-1).content).toContain('还没写完');
  await expect(
    runAgent({
      ...opts,
      db: emptyDatabase(),
      transport: vi.fn<Transport>().mockResolvedValue(done('')),
    }),
  ).rejects.toThrow('正文');
  const offline = await runAgent({
    ...opts,
    db: emptyDatabase(),
    transport: vi.fn<Transport>().mockRejectedValue(Error('离线')),
  }).catch(e => e);
  expect(offline.history.at(-2).content).toBe(opts.text);
});
it('执行模式仍提供原工具目录并完成真实暂存操作', async () => {
  const transport = vi
    .fn<Transport>()
    .mockResolvedValueOnce({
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
                  arguments: JSON.stringify({ title: '模式回归任务', category: '工作' }),
                },
              },
            ],
          },
        },
      ],
    })
    .mockResolvedValueOnce(done('任务已添加。'));
  const result = await runAgent({
    ...opts,
    mode: 'operate',
    text: '新增模式回归任务',
    modules: allModules,
    db: emptyDatabase(),
    transport,
  });
  expect(result.db.tasks[0].title).toBe('模式回归任务');
  expect(result.receipts).toHaveLength(1);
  expect(transport.mock.calls[0][0].tools).toBeDefined();
});
