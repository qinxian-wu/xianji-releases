import { DraftRegistry } from './draftState';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useDialog } from './dialog';
import { useCloseGuard } from './closeGuard';

/**
 * Bottom sheet for short tasks: editing a record, choosing, confirming.
 * With `protectChanges`, closing an edited form asks before discarding.
 */
export function Sheet({
  title,
  children,
  close,
  className = '',
  protectChanges = false,
  saving = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  className?: string;
  protectChanges?: boolean;
  saving?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const guard = useCloseGuard(ref, close, { protectChanges, saving });
  useDialog(ref, guard.requestClose);
  return (
    <DraftRegistry.Provider value={guard.registry}>
      <div
        className="scrim"
        onClick={e => {
          if (e.target === e.currentTarget) guard.requestClose();
        }}
      >
        <section
          ref={ref}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`sheet ${className}`}
        >
          <div className="sheet-handle" />
          <header className="sheet-header">
            <h2>{title}</h2>
            <button
              className="icon-button"
              disabled={saving}
              aria-label="关闭"
              onClick={guard.requestClose}
            >
              <X size={22} />
            </button>
          </header>
          {guard.panel}
          {protectChanges ? (
            <div hidden={guard.confirm} className="sheet-content">
              {children}
            </div>
          ) : (
            children
          )}
        </section>
      </div>
    </DraftRegistry.Provider>
  );
}
