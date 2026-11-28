import { DraftRegistry } from './draftState';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useDialog } from './dialog';
import { useCloseGuard } from './closeGuard';

/**
 * Full-screen layer for larger destinations (settings, assistant). It shares the sheet
 * contract — `.sheet` stacking, Android back, unsaved-feedback guard — so nested sheets
 * close first. `.sheet-header` holds only the back button; extra actions sit beside it.
 */
export function Screen({
  title,
  subtitle,
  close,
  actions,
  children,
  className = '',
  saving = false,
  scrollBody = true,
}: {
  title: string;
  subtitle?: ReactNode;
  close: () => void;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  saving?: boolean;
  /** false: children lay out the body themselves (e.g. chat with a fixed composer). */
  scrollBody?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const guard = useCloseGuard(ref, close, { saving });
  useDialog(ref, guard.requestClose);
  const [scrolled, setScrolled] = useState(false);
  return (
    <DraftRegistry.Provider value={guard.registry}>
      <div className="screen-scrim">
        <section
          ref={ref}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`sheet screen ${className}`}
        >
          <div className={`screen-bar${scrolled ? ' scrolled' : ''}`}>
            <header className="sheet-header">
              <button
                className="icon-button"
                aria-label="关闭"
                disabled={saving}
                onClick={guard.requestClose}
              >
                <ChevronLeft size={24} />
              </button>
              <div className="screen-title">
                <h2>{title}</h2>
                {subtitle && <small>{subtitle}</small>}
              </div>
            </header>
            {actions && <div className="screen-actions">{actions}</div>}
          </div>
          {guard.panel}
          {scrollBody ? (
            <div
              className="screen-body"
              hidden={guard.confirm}
              onScroll={e => setScrolled(e.currentTarget.scrollTop > 4)}
            >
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
