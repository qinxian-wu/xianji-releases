import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const stack: HTMLElement[] = [];
export const hasOpenDialogs = () => stack.length > 0;
export function isTopDialog(node: HTMLElement | null) {
  return stack.at(-1) === node;
}

/**
 * Shared modal behaviour for bottom sheets and full-screen layers: focus on open and
 * restore on close, Escape / Android back closes only the top layer, Tab stays inside,
 * and the page underneath does not scroll.
 */
export function useDialog(ref: RefObject<HTMLElement | null>, requestClose: () => void) {
  const close = useRef(requestClose);
  close.current = requestClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    if (!node) return;
    stack.push(node);
    stack.sort((a, b) =>
      a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    document.body.style.overflow = 'hidden';
    ref.current?.focus({ preventScroll: true });
    const nativeClose = () => {
      if (isTopDialog(ref.current)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('[data-choice-dialog]') || !isTopDialog(ref.current)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
      if (e.key === 'Tab') {
        const items = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], summary',
          ) ?? [],
        ).filter(item => item.getClientRects().length > 0);
        const first = items[0],
          last = items[items.length - 1];
        if (!first) {
          e.preventDefault();
          return;
        }
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last || document.activeElement === ref.current)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    window.addEventListener('daylist:close-sheet', nativeClose);
    return () => {
      // Scrolling returns only when no sheet or full-screen layer remains open.
      const index = stack.indexOf(node);
      if (index >= 0) stack.splice(index, 1);
      if (!stack.length) document.body.style.overflow = '';
      document.removeEventListener('keydown', key);
      window.removeEventListener('daylist:close-sheet', nativeClose);
      previous?.focus({ preventScroll: true });
    };
  }, [ref]);
}
