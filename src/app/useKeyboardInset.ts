import { useEffect } from 'react';

/**
 * Keeps inputs above the on-screen keyboard. Android 15+ draws apps edge-to-edge, so the
 * WebView may no longer shrink when the keyboard opens. The overlap is published as
 * --keyboard-inset (used as bottom padding by sheets, screens and the chat composer),
 * and a newly focused field is scrolled into view once the keyboard has settled.
 */
export function useKeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const update = () => {
      if (!viewport) return;
      const overlap = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      root.style.setProperty('--keyboard-inset', `${Math.round(overlap > 60 ? overlap : 0)}px`);
    };
    const reveal = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        !target?.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea')
      )
        return;
      window.setTimeout(() => {
        if (document.activeElement !== target) return;
        const box = target.getBoundingClientRect();
        const visibleBottom = (viewport?.height ?? window.innerHeight) + (viewport?.offsetTop ?? 0);
        if (box.bottom > visibleBottom - 12 || box.top < 0)
          target.scrollIntoView({ block: 'center' });
      }, 320);
    };
    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    document.addEventListener('focusin', reveal);
    return () => {
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      document.removeEventListener('focusin', reveal);
      root.style.removeProperty('--keyboard-inset');
    };
  }, []);
}
