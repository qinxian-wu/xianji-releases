import { useDraftValue } from './draftState';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';

export type ChoiceOption = { id: string; label: string; subtitle?: string };
export function ChoicePicker({
  label,
  value,
  options,
  disabled,
  onChange,
  hideLabel = false,
}: {
  label: string;
  value: string;
  options: ChoiceOption[];
  disabled?: boolean;
  onChange: (id: string) => void;
  /** Compact filters keep the accessible name but show only the current value. */
  hideLabel?: boolean;
}) {
  useDraftValue(value);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    panel.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
      if (e.key === 'Tab') {
        const items = [...(panel.current?.querySelectorAll<HTMLElement>('button') ?? [])];
        if (e.shiftKey && document.activeElement === items[0]) {
          e.preventDefault();
          items[items.length - 1]?.focus();
        } else if (!e.shiftKey && document.activeElement === items[items.length - 1]) {
          e.preventDefault();
          items[0]?.focus();
        }
      }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
        const current = items.indexOf(document.activeElement as HTMLElement);
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : (current + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener('keydown', key, true);
    window.addEventListener('daylist:close-picker', close);
    return () => {
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('daylist:close-picker', close);
      trigger.current?.focus();
    };
  }, [open]);
  return (
    <div className="choice-field">
      <span className={hideLabel ? 'sr-only' : undefined}>
        {label === '选择模型' ? '模型' : label}
      </span>
      <button
        ref={trigger}
        type="button"
        className="choice-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-value={value}
        data-option-count={options.length}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span>{options.find(o => o.id === value)?.label || '请选择'}</span>
        <ChevronDown size={17} />
      </button>
      {open &&
        createPortal(
          <div
            className="choice-scrim"
            onClick={e => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              ref={panel}
              className="choice-panel"
              role="dialog"
              aria-modal="true"
              aria-label={label}
              data-choice-dialog
            >
              <div className="choice-handle" />
              <header>
                <div>
                  <h3>{label}</h3>
                  <p>
                    {label === '选择模型'
                      ? '完整型号 · 点选即可切换'
                      : label === '模型服务'
                        ? '选择你使用的服务平台'
                        : label === '外观模式'
                          ? '选择适合你的显示方式'
                          : label.includes('分类')
                            ? '没有记录的分类也可以选择'
                            : '点选即可切换'}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="关闭选择列表"
                  onClick={() => setOpen(false)}
                >
                  <X size={21} />
                </button>
              </header>
              <div role="listbox" id={id} aria-label={label} className="choice-list">
                {options.map(option => (
                  <button
                    type="button"
                    role="option"
                    key={option.id}
                    data-value={option.id}
                    aria-selected={option.id === value}
                    onClick={() => {
                      onChange(option.id);
                      setOpen(false);
                    }}
                  >
                    <span>
                      <strong>{option.label}</strong>
                      {option.subtitle && <small>{option.subtitle}</small>}
                    </span>
                    <span className="choice-check">
                      {option.id === value && <Check size={16} />}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
