import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export type ThemeMode = 'system' | 'light' | 'dark';
const NativeAppearance = registerPlugin<{
  getSystemTheme(): Promise<{ dark: boolean }>;
  apply(options: { dark: boolean }): Promise<void>;
  setImmersive(options: { enabled: boolean; keepAwake: boolean }): Promise<void>;
  addListener(
    event: 'systemThemeChanged',
    callback: (state: { dark: boolean }) => void,
  ): Promise<PluginListenerHandle>;
}>('Appearance');
const listeners = new Set<() => void>();
let mode: ThemeMode = 'system';
let systemDark = false;
export const getThemeMode = () => mode;
export const subscribeTheme = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const resolveTheme = (choice: ThemeMode, dark: boolean) =>
  choice === 'dark' || (choice === 'system' && dark) ? 'dark' : 'light';

async function applyTheme() {
  const resolved = resolveTheme(mode, systemDark);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', resolved === 'dark' ? '#141519' : '#ffffff');
  listeners.forEach(listener => listener());
  if (Capacitor.isNativePlatform()) {
    await SystemBars.setStyle({
      style: resolved === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    });
    await NativeAppearance.apply({ dark: resolved === 'dark' });
  }
}

export async function initializeAppearance() {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  systemDark = media.matches;
  try {
    const saved = await Preferences.get({ key: 'daylist.appearance.v1' });
    if (saved.value === 'light' || saved.value === 'dark' || saved.value === 'system')
      mode = saved.value;
  } catch {
    /* Appearance failure must not prevent access to the user's records. */
  }
  const changed = (dark: boolean) => {
    systemDark = dark;
    void applyTheme().catch(() => {});
  };
  if (Capacitor.isNativePlatform()) {
    try {
      await NativeAppearance.addListener('systemThemeChanged', event => changed(event.dark));
      systemDark = (await NativeAppearance.getSystemTheme()).dark;
    } catch {
      /* Browser media query remains the fallback. */
    }
  } else media.addEventListener('change', event => changed(event.matches));
  await applyTheme().catch(() => {});
}

/**
 * Immersive focus clock: hides the status and navigation bars and can keep the screen awake.
 * Leaving restores the bars and their theme colours. No-op outside the Android app.
 */
export async function setImmersiveChrome(enabled: boolean, keepAwake = false) {
  if (!Capacitor.isNativePlatform()) return;
  await NativeAppearance.setImmersive({ enabled, keepAwake });
  if (!enabled) await applyTheme();
}

export async function saveThemeMode(next: ThemeMode) {
  await Preferences.set({ key: 'daylist.appearance.v1', value: next });
  mode = next;
  await applyTheme();
}
