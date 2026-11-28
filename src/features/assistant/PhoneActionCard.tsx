import { useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { phoneActionsAvailable, phoneDescription, phoneLabels } from '../../assistant/phoneActions';
import type { PhoneAction } from '../../assistant/phoneActions';
import './phoneActions.css';

export function PhoneActionCard({
  action,
  disabled,
  open,
}: {
  action: PhoneAction;
  disabled: boolean;
  open: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false);
  async function launch() {
    if (disabled || lock.current) return;
    if (action.status !== 'ready' && !retry) {
      setRetry(true);
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await open();
      setRetry(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '未能打开，请重试');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="phone-action-card" aria-label="手机联动卡片">
      <header>
        <Smartphone size={17} />
        <strong>{phoneLabels[action.payload.kind]}</strong>
        <small>
          {action.status === 'ready'
            ? '待打开'
            : action.status === 'opened'
              ? '已打开入口'
              : action.status === 'failed'
                ? '打开失败'
                : '曾尝试打开'}
        </small>
      </header>
      <b>{action.payload.title}</b>
      <p className="phone-action-detail">{phoneDescription(action.payload)}</p>
      <p className="field-hint">
        {action.payload.kind === 'alarm'
          ? '进入手机时钟核对并完成设置；此入口不支持指定某月某日。'
          : action.payload.kind === 'calendar'
            ? '打开系统日历的新增页，由你保存。它是独立副本，后续修改、删除或撤销不会双向同步。'
            : '打开文字分享列表，选择能接收文字的备忘录应用；若列表中没有，可选择其他应用。'}{' '}
        弦记无法核实外部是否保存成功。
      </p>
      {retry && <p className="warning">此前已经尝试过。再次打开可能重复创建，请先检查目标应用。</p>}
      <div className="phone-action-buttons">
        <button
          type="button"
          className="text-button"
          disabled={busy || disabled || !phoneActionsAvailable()}
          onClick={() => void launch()}
        >
          {busy
            ? '正在打开…'
            : retry
              ? '仍然再次打开'
              : action.status === 'ready'
                ? action.payload.kind === 'note'
                  ? '选择接收应用'
                  : '打开' + phoneLabels[action.payload.kind]
                : '再次打开'}
        </button>
        {retry && (
          <button
            type="button"
            disabled={busy}
            className="text-button"
            onClick={() => setRetry(false)}
          >
            取消
          </button>
        )}
      </div>
      {!phoneActionsAvailable() && <p className="field-hint">请在安卓版使用手机联动。</p>}
      {(error || action.error) && (
        <p className="error-text" role="alert">
          {error || action.error}
        </p>
      )}
    </section>
  );
}
