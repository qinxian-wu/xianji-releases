import { useEffect, useState } from 'react';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { listConversations, removeConversation } from '../../assistant/chatHistory';
import type { ConversationSummary } from '../../assistant/chatHistory';
import { Sheet } from '../../ui/Sheet';
import { errorText } from '../../ui/feedback';

export function ConversationPicker({
  currentId,
  onSelect,
  onNew,
  onDeleted,
  close,
}: {
  currentId: string;
  onSelect: (sessionId: string) => Promise<void>;
  onNew: () => void;
  onDeleted: (id: string) => void;
  close: () => void;
}) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(50);
  const [deleting, setDeleting] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void listConversations()
      .then(rows => {
        if (active) setConversations(rows);
      })
      .catch(() => {
        if (active) setError('历史对话读取失败，原记录仍保留。请关闭后重试。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function remove(id: string) {
    if (deleting !== id) {
      setDeleting(id);
      return;
    }
    setSaving(true);
    setError('');
    try {
      await removeConversation(id);
      setConversations(old => old.filter(item => item.id !== id));
      setDeleting(null);
      onDeleted(id);
    } catch {
      setError('删除未完成，请重试。');
    } finally {
      setSaving(false);
    }
  }
  async function select(id: string) {
    if (id === currentId) {
      close();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSelect(id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <Sheet
      title="历史对话"
      close={() => {
        if (!saving) close();
      }}
      className="conversation-sheet"
    >
      <div className="conversation-content">
        <button type="button" className="conversation-new" onClick={onNew} disabled={saving}>
          <Plus size={18} />
          新建对话
        </button>
        <p className="field-hint">选择后接着聊，使用当前设置的模型；不会重复执行原来的操作。</p>
        {loading && (
          <p className="conversation-empty" role="status">
            正在读取…
          </p>
        )}
        {!loading && !error && !conversations.length && (
          <p className="conversation-empty">还没有历史对话，发出第一条消息后会自动保存。</p>
        )}
        {conversations.slice(0, limit).map(item => (
          <div className="conversation-row" key={item.id}>
            <button
              type="button"
              className="conversation-select"
              disabled={saving}
              aria-current={item.id === currentId ? 'true' : undefined}
              onClick={() => void select(item.id)}
            >
              <span>
                <strong>{item.title}</strong>
                <small>
                  {new Date(item.updatedAt).toLocaleString('zh-CN')} · {item.count} 条消息 ·{' '}
                  {item.mode === 'chat' ? '对话聊天' : '执行操作'}
                  {item.id === currentId ? ' · 当前会话' : ''}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
            {deleting === item.id ? (
              <div className="conversation-delete-confirm">
                <p>删除这条会话的全部消息和费用记录？任务、账目和辅导记录会保留。</p>
                <button type="button" disabled={saving} onClick={() => setDeleting(null)}>
                  取消
                </button>
                <button type="button" disabled={saving} onClick={() => void remove(item.id)}>
                  确认删除对话
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="conversation-delete"
                aria-label={`删除对话：${item.title}`}
                disabled={saving}
                onClick={() => setDeleting(item.id)}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ))}
        {conversations.length > limit && (
          <button type="button" className="setting-action" onClick={() => setLimit(limit + 50)}>
            显示更多对话
          </button>
        )}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
