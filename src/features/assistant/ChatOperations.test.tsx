import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatOperations } from './ChatOperations';
import { MessageBody } from './MessageBody';
import { emptyDatabase, saveRecord } from '../../domain/domain';
import { recordOperation, reverseOperation } from '../../domain/operations';
import { makeChatEntry } from '../../assistant/chatHistory';

it('逐笔显示撤销，已撤销和已淘汰记录有区别，不生成全局浮层', () => {
  const before = emptyDatabase();
  const first = recordOperation(
    before,
    saveRecord(before, 'task', { title: '第一笔', category: '工作' }).db,
    '第一笔',
  ).db;
  const second = recordOperation(
    first,
    saveRecord(first, 'task', { title: '第二笔', category: '工作' }).db,
    '第二笔',
  ).db;
  const earlier = first.operationHistory![0].id,
    next = reverseOperation(second, earlier);
  const html = renderToStaticMarkup(
    <ChatOperations
      ids={[earlier, second.operationHistory![0].id, 'missing']}
      operations={next.operationHistory}
      disabled={false}
      revert={async () => {}}
    />,
  );
  expect(html).toContain('第一笔');
  expect(html).toContain('第二笔');
  expect(html).toContain('已撤销');
  expect(html).toContain('已不在本机保留范围');
  expect(html).not.toContain('toast');
  expect(next.tasks.map(task => task.title)).toEqual(['第二笔']);
});
it('聊天回复不带业务回执，聊天失败保留收到的文字', () => {
  const config = { provider: 'deepseek' as const, model: 'deepseek-flash' };
  const reply = makeChatEntry('assistant', '## 普通回答', config, 'chat', {
    mode: 'chat',
    savedOperations: 0,
  });
  expect(renderToStaticMarkup(<MessageBody entry={reply} />)).not.toContain('应用核对');
  const failed = makeChatEntry('error', '回复中断', config, 'chat', {
    mode: 'chat',
    modelOutput: '部分回答',
  });
  const html = renderToStaticMarkup(<MessageBody entry={failed} />);
  expect(html).toContain('部分回答');
  expect(html).not.toContain('执行计划或成功表述');
});
