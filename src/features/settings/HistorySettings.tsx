import { MessageBody } from '../assistant/MessageBody';
import { useEffect, useState } from 'react';
import { clearChatHistory, loadChatHistory } from '../../assistant/chatHistory';
import type { SavedChatEntry } from '../../assistant/chatHistory';
import { localDay } from '../../domain/domain';
import { modelLabel } from '../../assistant/providers';
import { costText } from '../../assistant/billing';
import { UsageDetails } from '../assistant/UsageDetails';
export function HistorySettings({ busy, onClear }: { busy: boolean; onClear: () => void }) {
  const [entries, setEntries] = useState<SavedChatEntry[]>([]);
  const [month, setMonth] = useState(localDay().slice(0, 7));
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void loadChatHistory()
      .then(setEntries)
      .catch(() => setError('历史读取失败，原数据仍保留'));
  }, []);
  const [limit, setLimit] = useState(50);
  const filtered = entries.filter(entry => localDay(new Date(entry.at)).startsWith(month));
  const calls = filtered.flatMap(entry => entry.charges || []);
  async function clear() {
    if (!confirm) {
      setConfirm(true);
      return;
    }
    setSaving(true);
    try {
      await clearChatHistory();
      onClear();
      setEntries([]);
      setConfirm(false);
    } catch {
      setError('清空未完成，请重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="history-settings disclosure">
      <summary>
        助手历史与费用 <small>{entries.length} 条消息</small>
      </summary>
      <p className="field-hint">
        完整会话保存在本机，开始新对话不会清空历史；达到存储上限时会提示清理，不自动删除旧问答。可在助手的「历史对话」中继续聊天。以下是已保存指令的估算费用，不是平台总账单。
      </p>
      <label>
        查看月份
        <input
          type="month"
          aria-label="助手历史月份"
          value={month}
          onChange={e => {
            if (e.target.value) setMonth(e.target.value);
          }}
        />
      </label>
      {(['CNY', 'USD'] as const).map(currency => (
        <p key={currency} className="history-total">
          {currency} ·{' '}
          {calls.some(c => c.currency === currency)
            ? costText(calls.filter(c => c.currency === currency))
            : '暂无调用记录'}
        </p>
      ))}
      {[...filtered]
        .reverse()
        .slice(0, limit)
        .map(entry => (
          <HistoryEntry key={entry.id} entry={entry} />
        ))}
      {filtered.length > limit && (
        <button type="button" className="setting-action" onClick={() => setLimit(limit + 50)}>
          显示更多消息
        </button>
      )}
      {!filtered.length && <p className="field-hint">这个月还没有保存的消息。</p>}
      <button
        type="button"
        className="setting-action"
        disabled={busy || saving}
        onClick={() => void clear()}
      >
        <span>{confirm ? '确认清空？再次点击删除全部历史' : '清空已保存的助手历史'}</span>
      </button>
      {confirm && (
        <button type="button" className="text-button" onClick={() => setConfirm(false)}>
          取消
        </button>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}

function HistoryEntry({ entry }: { entry: SavedChatEntry }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="history-entry" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        {entry.role === 'user' ? '我' : entry.role === 'error' ? '未完成' : '助手'} ·{' '}
        {new Date(entry.at).toLocaleString('zh-CN')}
        <span>{entry.text.slice(0, 50)}</span>
      </summary>
      {open && (
        <>
          <p className="field-hint">{modelLabel(entry.config.provider, entry.config.model)}</p>
          <div className="history-text">
            <MessageBody entry={entry} />
          </div>
          {entry.charges && <UsageDetails calls={entry.charges} />}
        </>
      )}
    </details>
  );
}
