import { useEffect, useRef } from 'react';
import { App as NativeApp } from '@capacitor/app';
import type { Database } from '../../domain/domain';
import { currentFocus, focusStatus } from '../../domain/wellness';
import { FocusNative, focusNativeAvailable, loadFocusConfig } from './focusNative';

/**
 * Opens the focus page when its notification is tapped, and the immersive layer for a
 * newly started session when the user enabled auto-immersive. Never interrupts an
 * open editor (`blocked`).
 */
export function useFocusNavigation({
  db,
  enabled,
  loaded,
  blocked,
  open,
}: {
  db: Database;
  enabled: boolean;
  loaded: boolean;
  blocked: boolean;
  open: (immersive: boolean) => void;
}) {
  const latest = useRef({ db, enabled, loaded, blocked, open }),
    seen = useRef(new Set<string>()),
    initialized = useRef(false),
    foreground = useRef(true);
  latest.current = { db, enabled, loaded, blocked, open };
  useEffect(() => {
    if (loaded && !initialized.current) {
      initialized.current = true;
      db.focusSessions
        .filter(s => focusStatus(s) === 'active')
        .forEach(s => seen.current.add(s.id));
    }
  }, [loaded, db]);
  useEffect(() => {
    let active = true,
      checking = false;
    const check = async (checkIntent = false) => {
      const state = latest.current;
      if (
        !active ||
        checking ||
        !state.loaded ||
        state.blocked ||
        !foreground.current ||
        document.visibilityState === 'hidden'
      )
        return;
      checking = true;
      try {
        const current = currentFocus(state.db);
        if (checkIntent && focusNativeAvailable()) {
          const pending = await FocusNative.takeOpen();
          if (pending.open) {
            if (latest.current.enabled) latest.current.open(false);
            await FocusNative.clearOpen();
          }
        }
        if (
          state.enabled &&
          current &&
          focusStatus(current) === 'active' &&
          !seen.current.has(current.id)
        ) {
          const config = await loadFocusConfig();
          if (!active || latest.current.blocked) return;
          seen.current.add(current.id);
          if (config.autoImmersive) latest.current.open(true);
        }
      } catch {
        /* The main app displays synchronization failures; navigation must not discard edits. */
      } finally {
        checking = false;
      }
    };
    void check(true);
    const interval = setInterval(() => void check(), 1000);
    const app = NativeApp.addListener('appStateChange', s => {
      foreground.current = s.isActive;
      if (s.isActive) void check(true);
    });
    const tap = focusNativeAvailable()
      ? FocusNative.addListener('focusOpen', () => void check(true))
      : undefined;
    return () => {
      active = false;
      clearInterval(interval);
      void app.then(h => h.remove());
      void tap?.then(h => h.remove());
    };
  }, []);
}
