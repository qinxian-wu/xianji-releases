import { AssistantMessage } from './AssistantMessage';
import type { SavedChatEntry } from '../../assistant/chatHistory';

export function MessageBody({ entry }: { entry: SavedChatEntry }) {
  // The app's own check of what was saved. When the reply carries a receipt card that already
  // lists every saved item, the line only repeats it; it stays for "nothing saved", pending
  // deletions and phone cards, where it tells the user something the card does not.
  const verified =
    entry.mode !== 'chat' &&
    entry.savedOperations !== undefined &&
    (!entry.savedOperations ||
      !entry.receipts?.length ||
      entry.deletionRequest?.status === 'pending' ||
      !!entry.phoneActions?.length);
  if (entry.role === 'assistant')
    return (
      <>
        <AssistantMessage text={entry.text} />
        {verified && (
          <p className="execution-state" data-saved-operations={entry.savedOperations}>
            应用核对：
            {entry.savedOperations
              ? `本轮已保存 ${entry.savedOperations} 项操作`
              : '本轮没有保存记录更改'}
            {entry.deletionRequest?.status === 'pending' ? '；删除清单尚待确认' : ''}
            {entry.phoneActions?.length
              ? '；手机联动请点下方卡片，外部保存结果须在目标应用核对'
              : ''}
          </p>
        )}
      </>
    );
  if (entry.role === 'user') return <>{entry.text}</>;
  return (
    <div className="failed-message">
      <p className="failure-reason">{entry.text}</p>
      {entry.explanation && (
        <div className="failure-explanation">
          <strong>助手说明</strong>
          <AssistantMessage text={entry.explanation} />
        </div>
      )}
      {entry.modelOutput && (
        <details className="failure-output">
          <summary>
            {entry.mode === 'chat' ? '已收到的部分回复' : '已收到的模型回复（本轮未保存）'}
          </summary>
          <p>
            {entry.mode === 'chat'
              ? '以下是聊天中断前收到的内容，可以继续提问。'
              : '以下是操作中断前的回复，其中的执行计划或成功表述不代表已经保存。'}
          </p>
          <AssistantMessage text={entry.modelOutput} />
        </details>
      )}
    </div>
  );
}
