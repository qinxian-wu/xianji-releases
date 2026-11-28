import { expect, it } from 'vitest';
import { emptyDatabase } from '../domain/domain';
import { saveDiary } from '../domain/rhythm';
import { diaryContext, MAX_DIARY_CONTEXT, snapshotForAi } from './diaryMemory';
import { ChatStreamParser } from './aiStream';
import { diaryRequest } from './diaryAi';
const make = (date: string, content: string, tags = ['散步']) =>
  saveDiary(emptyDatabase(), { date, content, tags, moodScore: 3 }).entry;
it('金额隐私仅输出进度及负荷，不输出快照具体财务字段', () => {
  const entry = make('2026-11-28', '合成文本');
  expect(snapshotForAi(entry, true)).not.toHaveProperty('netCents');
  expect(snapshotForAi(entry, true)).not.toHaveProperty('balanceCents');
  expect(snapshotForAi(entry, false)).toHaveProperty('netCents');
});
it('三层召回选最近原文、中期摘要与最早相关事件，排除未来记录', () => {
  const current = make('2026-11-28', '最近散步以后好多了');
  const short = make('2026-11-27', '近七天正文'),
    mid = make('2026-11-05', '不应完整发送的中期正文');
  mid.aiSummary = '中期摘要';
  const long = make('2026-08-01', '当时通过散步放松'),
    unrelated = make('2026-07-01', '合成不相关', ['交通']),
    future = make('2026-12-01', '未来记录');
  const context = diaryContext(
    current,
    [short, mid, long, unrelated, future],
    '以前散步有帮助吗',
    true,
  );
  expect(context.text).toContain('近七天正文');
  expect(context.text).toContain('中期摘要');
  expect(context.text).toContain('当时通过散步放松');
  expect(context.text).not.toContain('不应完整发送的中期正文');
  expect(context.text).not.toContain('未来记录');
  expect(context.references).toHaveLength(3);
});
it('大量长篇历史也遵守固定字符预算，相关历史最多5篇，告知截取', () => {
  const current = make('2026-11-28', '散步'.repeat(20000));
  const history = Array.from({ length: 100 }, (_, i) =>
    make(`2026-07-${String((i % 28) + 1).padStart(2, '0')}`, '散步'.repeat(10000)),
  );
  const context = diaryContext(current, history, '散步', true);
  expect(context.text.length).toBeLessThanOrEqual(MAX_DIARY_CONTEXT);
  expect(context.references).toHaveLength(5);
  expect(context.truncated).toBe(true);
});
it('对话没有工具，历史有预算且不携带未完成回复', () => {
  const current = make('2026-11-28', '合成正文');
  current.chatHistory = [
    {
      id: 'h',
      role: 'assistant',
      content: '未完成内容',
      status: 'interrupted',
      at: '',
      references: [],
    },
  ];
  const request = diaryRequest(current, [], '现在如何', true);
  expect(JSON.stringify(request.messages)).not.toContain('未完成内容');
  expect(request.messages.at(-1)?.content).toBe('现在如何');
});
it('SSE任意分块正常合并中文，忽略推理字段，完整结束', () => {
  let output = '';
  const parser = new ChatStreamParser(text => {
    output = text;
  });
  const data =
    'data: {"choices":[{"delta":{"reasoning_content":"hidden"}}]}\n\ndata: {"choices":[{"delta":{"content":"你"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n';
  for (const char of data) parser.push(char);
  expect(parser.finish()).toBe('你好');
  expect(output).toBe('你好');
});
it('SSE断线、超长结束和工具调用都失败而不伪装完整成功', () => {
  const partial = new ChatStreamParser(() => {});
  partial.push('data: {"choices":[{"delta":{"content":"部分"}}]}\n');
  expect(() => partial.finish()).toThrow('中断');
  expect(partial.text).toBe('部分');
  const limited = new ChatStreamParser(() => {});
  limited.push('data: {"choices":[{"delta":{"content":"部分"},"finish_reason":"length"}]}\n');
  expect(() => limited.finish()).toThrow('完整');
  const tools = new ChatStreamParser(() => {});
  expect(() => tools.push('data: {"choices":[{"delta":{"tool_calls":[{}]}}]}\n')).toThrow('工具');
});
