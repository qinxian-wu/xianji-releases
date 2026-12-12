import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CalendarClock, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Sheet } from './Sheet';
import './recordActions.css';

// The visible button is also keyboard accessible. Long press is a shortcut,
// never the only way to find actions; scrolling cancels it.
export function RecordActions({
  title,
  children,
  edit,
  plan,
  remove,
  disabled = false,
  removeHint = '删除后可在设置的操作记录中找回。',
  editLabel = '编辑',
  removeLabel = '删除',
}: {
  title: string;
  children: ReactNode;
  edit?: () => void;
  plan?: () => void;
  remove: () => Promise<void>;
  disabled?: boolean;
  removeHint?: string;
  editLabel?: string;
  removeLabel?: string;
}) {
  const [open, setOpen] = useState(false),
    [confirm, setConfirm] = useState(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    origin = useRef({ x: 0, y: 0 }),
    pressed = useRef(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  const show = () => {
    setConfirm(false);
    setError('');
    setOpen(true);
  };
  return (
    <div className="record-actions-wrap">
      <div
        className="record-actions-content"
        onPointerDown={e => {
          pressed.current = false;
          if (disabled || e.button !== 0) return;
          origin.current = { x: e.clientX, y: e.clientY };
          clear();
          timer.current = setTimeout(() => {
            pressed.current = true;
            show();
          }, 600);
        }}
        onPointerMove={e => {
          if (Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > 10) clear();
        }}
        onPointerUp={clear}
        onPointerCancel={clear}
        onPointerLeave={clear}
        onContextMenu={e => {
          e.preventDefault();
          clear();
          if (!disabled) show();
        }}
        onClickCapture={e => {
          if (pressed.current) {
            e.preventDefault();
            e.stopPropagation();
            pressed.current = false;
          }
        }}
      >
        {children}
      </div>
      <button
        type="button"
        className="record-more"
        aria-label={`更多操作：${title}`}
        disabled={disabled}
        onClick={show}
      >
        <MoreHorizontal size={20} />
      </button>
      {open && (
        <Sheet
          title={title}
          saving={working}
          close={() => setOpen(false)}
          className="record-action-sheet"
        >
          <div className="record-action-menu">
            {confirm ? (
              <>
                <p>
                  确定{removeLabel}「{title}」？
                </p>
                <p className="field-hint">{removeHint}</p>
                <button
                  className="delete-button"
                  disabled={disabled || working}
                  onClick={async () => {
                    setWorking(true);
                    setError('');
                    try {
                      await remove();
                      setOpen(false);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : '未能删除，请重试');
                    } finally {
                      setWorking(false);
                    }
                  }}
                >
                  确认{removeLabel}
                </button>
                <button
                  className="setting-action"
                  disabled={working}
                  onClick={() => setConfirm(false)}
                >
                  保留这条记录
                </button>
              </>
            ) : (
              <>
                {plan && (
                  <button
                    className="setting-action"
                    disabled={disabled}
                    onClick={() => {
                      setOpen(false);
                      plan();
                    }}
                  >
                    <CalendarClock size={18} /> 找空档安排
                  </button>
                )}
                {edit && (
                  <button
                    className="setting-action"
                    disabled={disabled}
                    onClick={() => {
                      setOpen(false);
                      edit();
                    }}
                  >
                    <Pencil size={18} />
                    {editLabel}
                  </button>
                )}
                <button
                  className="setting-action danger-action"
                  disabled={disabled}
                  onClick={() => setConfirm(true)}
                >
                  <Trash2 size={18} />
                  {removeLabel}
                </button>
              </>
            )}
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}
