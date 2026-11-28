import { costText, summarizeCharges } from '../../assistant/billing';
import type { CallCharge } from '../../assistant/billing';

export function UsageDetails({ calls }: { calls: CallCharge[] }) {
  if (!calls.length) return null;
  const summary = summarizeCharges(calls);
  return (
    <details
      className="usage-details"
      data-calls={summary.calls}
      data-cost-known={summary.priced > 0}
    >
      <summary>
        {costText(calls)}
        <span>{summary.calls} 次调用 · 查看用量</span>
      </summary>
      <div className="usage-breakdown">
        <span>输入 {summary.input.toLocaleString()} tokens</span>
        <span>输出 {summary.output.toLocaleString()} tokens</span>
        <span>
          缓存命中 {summary.cached.toLocaleString()}
          {summary.cacheUnknown ? '（部分未提供）' : ''}
        </span>
        <p>
          {summary.notes.join('；')}。
          {summary.cacheUnknown ? '未提供缓存明细的调用按命中至未命中给出范围。' : ''}
          {summary.missing > 0 ? `${summary.missing} 次调用未返回有效用量，可能已产生费用。` : ''}
        </p>
        <p>
          包含本条指令的所有模型调用，输入含上下文和工具结果，输出含平台计入的思考用量。优惠、赠金及实际扣费以平台账单为准。记录撤销不退还模型费用。
        </p>
      </div>
    </details>
  );
}
