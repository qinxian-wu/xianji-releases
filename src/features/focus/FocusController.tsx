import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Database } from '../../domain/domain';
import type { FocusSession } from '../../domain/wellnessSchema';
import { changeFocus, currentFocus, focusStatus } from '../../domain/wellness';
import { errorText } from '../../ui/feedback';
import { useApp } from '../../app/AppContext';
import {
  defaultFocusConfig,
  FocusNative,
  focusBackgrounds,
  focusNativeAvailable,
  importFocusBackground,
  loadFocusConfig,
  readFocusBackground,
  removeFocusBackground,
  saveFocusConfig,
  syncFocus,
} from './focusNative';
import type { FocusConfig, FocusStatus } from './focusNative';

export type FocusCommand = 'pause' | 'resume' | 'finish' | 'cancel';
export type FocusPrefill = { title: string; durationMinutes: number; note?: string };
export type MusicControls = {
  config: FocusConfig;
  disabled: boolean;
  canPlay: boolean;
  playing: boolean;
  select: (id: FocusConfig['music']) => void;
  volume: (value: number) => void;
  toggle: () => void;
};
export type BackgroundControls = {
  config: FocusConfig;
  image: string;
  disabled: boolean;
  select: (id: FocusConfig['background']) => void;
  /** Called by the hidden file input rendered next to each visible upload button. */
  importFile: (file: File) => void;
};

type FocusController = {
  now: number;
  current?: FocusSession;
  latest?: FocusSession;
  config: FocusConfig;
  configReady: boolean;
  image: string;
  status: FocusStatus | null;
  error: string;
  setError: (text: string) => void;
  busy: boolean;
  background: string;
  immersive: boolean;
  openImmersive: () => void;
  closeImmersive: () => void;
  /** Incremented to ask the focus page to open its "new session" editor. */
  editorRequest: number;
  prefill: FocusPrefill | null;
  requestEditor: () => void;
  openPrefilledEditor: (prefill: FocusPrefill) => void;
  clearPrefill: () => void;
  /** Runs one focus action at a time and shows its error inline. */
  act: (action: () => Promise<void>) => Promise<void>;
  save: (next: Database, label: string) => Promise<void>;
  command: (action: FocusCommand) => Promise<void>;
  saveConfig: (next: FocusConfig) => Promise<void>;
  refresh: () => void;
  music: MusicControls;
  appearance: BackgroundControls;
  removeCustomBackground: () => Promise<void>;
};

const FocusContext = createContext<FocusController | null>(null);
export function useFocus() {
  const value = useContext(FocusContext);
  if (!value) throw Error('FocusProvider missing');
  return value;
}
export const useOptionalFocus = () => useContext(FocusContext);

export const commandLabels: Record<FocusCommand, string> = {
  pause: '暂停',
  resume: '继续',
  finish: '提前结束',
  cancel: '取消',
};

export function FocusProvider({ children }: { children: ReactNode }) {
  const { db, modules, demo, busy, mutate, commit } = useApp();
  const [now, setNow] = useState(Date.now());
  const [config, setConfig] = useState<FocusConfig>(defaultFocusConfig);
  const [configReady, setConfigReady] = useState(false);
  const [image, setImage] = useState('');
  const [status, setStatus] = useState<FocusStatus | null>(null);
  const [error, setError] = useState('');
  const [localBusy, setLocalBusy] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [editorRequest, setEditorRequest] = useState(0);
  const [prefill, setPrefill] = useState<FocusPrefill | null>(null);
  const current = modules.focus ? currentFocus(db, now) : undefined;
  const latest = current ?? db.focusSessions[db.focusSessions.length - 1];
  const lock = busy || localBusy;

  const refresh = useCallback(() => {
    if (focusNativeAvailable())
      void FocusNative.getStatus()
        .then(setStatus)
        .catch(() => setError('无法读取专注提醒状态'));
  }, []);

  useEffect(() => {
    void loadFocusConfig()
      .then(async saved => {
        setConfig(saved);
        if (saved.customImage)
          try {
            setImage(await readFocusBackground(saved.customImage));
          } catch {
            setError('自定义背景读取失败，请重新选择图片');
          }
        setConfigReady(true);
      })
      .catch(() => setError('专注偏好读取失败，暂不覆盖已有设置'));
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refresh]);

  // The clock only ticks while something can change on screen: a running, paused or
  // scheduled session, or the immersive layer. Nothing is written to storage per tick.
  const ticking = !!current || immersive;
  useEffect(() => setNow(Date.now()), [db.focusSessions]);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  useEffect(() => {
    if (
      !focusNativeAvailable() ||
      !current ||
      focusStatus(current) !== 'active' ||
      config.music === 'none'
    )
      return;
    const timer = setInterval(refresh, 2500);
    return () => clearInterval(timer);
  }, [current?.id, current?.status, config.music, refresh]);
  useEffect(() => {
    if (!modules.focus) setImmersive(false);
  }, [modules.focus]);

  const act = useCallback(
    async (action: () => Promise<void>) => {
      if (lock) return;
      setLocalBusy(true);
      setError('');
      try {
        await action();
        refresh();
      } catch (e) {
        setError(errorText(e));
      } finally {
        setLocalBusy(false);
      }
    },
    [lock, refresh],
  );
  const save = useCallback(
    async (next: Database, label: string) => {
      await mutate(async () => {
        await commit(next, label);
      });
    },
    [mutate, commit],
  );
  const saveConfig = useCallback(
    async (next: FocusConfig) => {
      if (demo) throw Error('示例模式不更改本机专注偏好');
      await saveFocusConfig(next);
      setConfig(next);
      try {
        await syncFocus(db);
      } catch {
        setError('偏好已保存，系统提醒暂未同步，请重新打开应用重试');
      }
    },
    [demo, db],
  );
  const command = useCallback(
    async (action: FocusCommand) => {
      if (!current) return;
      await save(changeFocus(db, current.id, action).db, `专注 · ${commandLabels[action]}`);
      if (action !== 'resume') refresh();
    },
    [current, db, save, refresh],
  );

  const background =
    config.background === 'custom' && image
      ? `url("${image}")`
      : (focusBackgrounds.find(item => item.id === config.background)?.style ??
        focusBackgrounds[0].style);
  const canPlay =
    !demo && focusNativeAvailable() && !!current && focusStatus(current, now) === 'active';
  const music: MusicControls = {
    config,
    disabled: lock || !configReady || demo,
    canPlay,
    playing: canPlay && config.music !== 'none' && (status?.musicPlaying ?? false),
    select: id =>
      void act(async () => {
        const playing = focusNativeAvailable()
          ? (await FocusNative.getStatus()).musicPlaying
          : false;
        await saveConfig({ ...config, music: id });
        if (focusNativeAvailable()) {
          if (id === 'none') await FocusNative.stopMusic();
          else if (playing && canPlay)
            await FocusNative.playMusic({ track: id, volume: config.volume });
        }
      }),
    volume: value =>
      void act(async () => {
        await saveConfig({ ...config, volume: value });
        if (focusNativeAvailable()) await FocusNative.setMusicVolume({ volume: value });
      }),
    toggle: () =>
      void act(async () => {
        const actual = await FocusNative.getStatus();
        if (actual.musicPlaying) await FocusNative.stopMusic();
        else await FocusNative.playMusic({ track: config.music, volume: config.volume });
      }),
  };
  const appearance: BackgroundControls = {
    config,
    image,
    disabled: lock || !configReady || demo,
    select: id => void act(() => saveConfig({ ...config, background: id })),
    importFile: selected =>
      void act(async () => {
        const imported = await importFocusBackground(selected),
          old = config.customImage;
        try {
          await saveConfig({ ...config, background: 'custom', customImage: imported.path });
          setImage(imported.data);
        } catch (e) {
          await removeFocusBackground(imported.path).catch(() => {});
          throw e;
        }
        if (old) await removeFocusBackground(old).catch(() => {});
      }),
  };
  const removeCustomBackground = useCallback(async () => {
    await act(async () => {
      const old = config.customImage;
      if (!old) return;
      await saveConfig({ ...config, background: 'paper', customImage: null });
      setImage('');
      await removeFocusBackground(old).catch(() => {});
    });
  }, [act, config, saveConfig]);

  const value = useMemo<FocusController>(
    () => ({
      now,
      current,
      latest,
      config,
      configReady,
      image,
      status,
      error,
      setError,
      busy: lock,
      background,
      immersive,
      openImmersive: () => setImmersive(true),
      closeImmersive: () => setImmersive(false),
      editorRequest,
      prefill,
      requestEditor: () => {
        setPrefill(null);
        setEditorRequest(value => value + 1);
      },
      openPrefilledEditor: next => {
        setPrefill(next);
        setEditorRequest(value => value + 1);
      },
      clearPrefill: () => setPrefill(null),
      act,
      save,
      command,
      saveConfig,
      refresh,
      music,
      appearance,
      removeCustomBackground,
    }),
    // music/appearance are rebuilt from the listed state each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      now,
      current,
      latest,
      config,
      configReady,
      image,
      status,
      error,
      lock,
      background,
      immersive,
      editorRequest,
      prefill,
      act,
      save,
      command,
      saveConfig,
      refresh,
      removeCustomBackground,
    ],
  );
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}
