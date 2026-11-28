import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../../app/AppContext';
import type { Database } from '../../domain/domain';
import { rhythmOf, updateRhythm } from '../../domain/rhythm';
import type { Rhythm } from '../../domain/rhythmSchema';
import { Sheet } from '../../ui/Sheet';

export function useRhythmActions() {
  const app = useApp(),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false),
    lock = useRef(false);
  async function act(work: () => Promise<unknown>) {
    if (lock.current) return false;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      await work();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作未完成，请重试');
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  const change = (edit: (r: Rhythm) => void, label: string) =>
    app.editDatabase(db => updateRhythm(db, edit), label);
  const save = (edit: (db: Database) => Database, label: string) => app.editDatabase(edit, label);
  return {
    app,
    r: rhythmOf(app.db),
    error,
    setError,
    saving: saving || app.busy,
    act,
    change,
    save,
  };
}
export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rhythm-card ${className}`}>
      <header>
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
export function Confirm({
  title,
  children,
  confirm,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  confirm: () => void;
  close: () => void;
  busy?: boolean;
}) {
  return (
    <Sheet title={title} close={close} saving={busy}>
      <div className="rhythm-form">
        <p>{children}</p>
        <button className="primary-button" disabled={busy} onClick={confirm}>
          确认
        </button>
        <button className="text-button" disabled={busy} onClick={close}>
          取消
        </button>
      </div>
    </Sheet>
  );
}
export function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <p className="error-text" role="alert">
      {error}
    </p>
  ) : null;
}
