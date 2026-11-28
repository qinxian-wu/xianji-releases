import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { useApp } from '../../app/AppContext';
import { completeMeditation, rhythmOf, updateRhythm } from '../../domain/rhythm';
import { newId } from '../../domain/domain';
import type { Rhythm } from '../../domain/rhythmSchema';
import { FocusNative } from '../focus/focusNative';

type Status = {
  id?: string;
  status?: string;
  endsAt?: number;
  remainingMs?: number;
  exact?: boolean;
};
const bridge = registerPlugin<{
  sync(options: { session: Rhythm['meditation']['session']; vibrate: boolean }): Promise<Status>;
  status(): Promise<Status>;
  keepAwake(options: { enabled: boolean }): Promise<void>;
  preview(): Promise<void>;
}>('Meditation');
const native = () => Capacitor.getPlatform() === 'android';
export async function previewBowl() {
  if (native()) return bridge.preview();
  const audio = new AudioContext();
  const now = audio.currentTime;
  for (const [frequency, volume] of [
    [220, 0.16],
    [440, 0.07],
    [660, 0.025],
  ]) {
    const oscillator = audio.createOscillator(),
      gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 4);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(now + 4.1);
  }
  setTimeout(() => {
    void audio.close();
  }, 4300);
}
type Controller = {
  remaining: number;
  active: boolean;
  exact: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  error: string;
};
const Context = createContext<Controller | null>(null);
export const useMeditation = () => useContext(Context)!;
export function MeditationProvider({ children }: { children: ReactNode }) {
  const app = useApp(),
    r = rhythmOf(app.db),
    session = r.meditation.session;
  const [remaining, setRemaining] = useState(0),
    [exact, setExact] = useState(true),
    [error, setError] = useState('');
  const processing = useRef(false),
    browserPlayed = useRef('');
  const active = session?.status === 'active';
  const latest = useRef(app);
  latest.current = app;
  useEffect(() => {
    if (!app.loaded || app.demo) return;
    let disposed = false;
    const poll = async () => {
      if (processing.current) return;
      processing.current = true;
      try {
        let left = active && session ? Math.max(0, session.endsAt - Date.now()) : 0;
        let done = active && session && left === 0;
        if (native()) {
          const status = await bridge.status();
          if (disposed) return;
          setExact(status.exact !== false);
          if (status.id === session?.id) {
            left = status.remainingMs ?? left;
            done = active && status.status === 'done';
          }
        }
        if (disposed) return;
        setRemaining(Math.ceil(left / 1000));
        if (done && session) {
          if (!native() && browserPlayed.current !== session.id) {
            browserPlayed.current = session.id;
            void previewBowl().catch(() => {});
          }
          await latest.current.editDatabase(
            db => completeMeditation(db, session.id, session.endsAt),
            '冥想完成，温和打卡',
          );
        }
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : '冥想状态读取失败');
      } finally {
        processing.current = false;
      }
    };
    if (native())
      void bridge
        .sync({ session, vibrate: r.meditation.vibrate })
        .then(() => {
          if (!disposed) void poll();
        })
        .catch(() => setError('系统计时未同步，请重新打开应用重试'));
    else void poll();
    const timer = active ? setInterval(() => void poll(), 500) : undefined;
    const visible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [app.loaded, app.demo, session?.id, session?.status, r.meditation.vibrate]);
  useEffect(() => {
    if (!native()) return;
    void bridge
      .keepAwake({ enabled: !!active && r.meditation.keepAwake && !app.demo })
      .catch(() => setError('屏幕常亮未能设置'));
    return () => {
      void bridge.keepAwake({ enabled: false });
    };
  }, [active, r.meditation.keepAwake, app.demo]);
  async function start() {
    if (app.demo) throw Error('示例模式不启动系统冥想计时');
    setError('');
    if (native()) {
      const permissions = await FocusNative.requestNotifications();
      if (!permissions.notifications)
        setError(
          '通知尚未开启，后台结束提示可能无法响铃；计时和完成打卡仍会保留。可在结束提醒设置中开启。',
        );
    }
    const id = newId(),
      startedAt = Date.now();
    await app.editDatabase(
      db =>
        updateRhythm(db, next => {
          if (next.meditation.session?.status === 'active') throw Error('已有冥想正在进行');
          next.meditation.session = {
            id,
            startedAt,
            endsAt: startedAt + next.meditation.minutes * 60000,
            status: 'active',
          };
        }),
      '开始冥想',
    );
  }
  async function stop() {
    await app.editDatabase(
      db =>
        updateRhythm(db, next => {
          if (next.meditation.session?.status === 'active')
            next.meditation.session.status = 'cancelled';
        }),
      '结束冥想',
    );
  }
  return (
    <Context.Provider value={{ remaining, active: !!active, exact, start, stop, error }}>
      {children}
    </Context.Provider>
  );
}
