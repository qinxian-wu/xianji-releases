import type { ApiMessage } from './agent';

export class ToolExecutionError extends Error {}

/** A failed turn has conversational context, but never a database to commit. */
export class AgentFailure extends Error {
  constructor(
    message: string,
    public history: ApiMessage[],
    public explanation = '',
    public modelOutput = '',
  ) {
    super(message);
    this.name = 'AgentFailure';
  }
}

export function failedTurnContext(reason: string, explanation = '') {
  return `本轮操作失败，所有暂存更改均已撤销，没有保存任何记录。原因：${reason}${explanation ? `\n助手说明：${explanation}` : ''}\n下一轮若要继续操作，必须重新查询实际记录，不能沿用本轮未保存的编号或假定已完成。`;
}
