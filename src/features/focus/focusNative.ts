import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { z } from 'zod';
import type { Database } from '../../domain/domain';
import { newId } from '../../domain/domain';
import { loadModules } from '../../domain/modules';
import type { Modules } from '../../domain/modules';
import { currentFocus, focusEnd, focusStatus } from '../../domain/wellness';

export const focusConfigSchema = z.object({
  autoImmersive: z.boolean().default(false),
  sound: z.enum(['silent', 'system', 'bell', 'digital']).default('bell'),
  wakeScreen: z.boolean().default(false),
  /** Keep the screen on while the immersive clock is showing a running session. */
  keepScreenOn: z.boolean().default(true),
  music: z
    .enum(['none', 'meditation', 'dream', 'perspective', 'piano', 'ambient', 'rain'])
    .default('none')
    .transform(v =>
      v === 'piano' ? 'meditation' : v === 'ambient' ? 'perspective' : v === 'rain' ? 'dream' : v,
    ),
  volume: z.number().min(0).max(1).default(0.35),
  background: z.enum(['paper', 'night', 'forest', 'sunset', 'custom']).default('paper'),
  customImage: z
    .string()
    .regex(/^focus-background-[a-f0-9-]+\.jpg$/)
    .nullable()
    .default(null),
});
export type FocusConfig = z.infer<typeof focusConfigSchema>;
export const defaultFocusConfig: FocusConfig = focusConfigSchema.parse({});
const key = 'daylist.focus.config.v1';
export async function loadFocusConfig() {
  const { value } = await Preferences.get({ key });
  return value ? focusConfigSchema.parse(JSON.parse(value)) : { ...defaultFocusConfig };
}
export async function saveFocusConfig(config: FocusConfig) {
  await Preferences.set({ key, value: JSON.stringify(focusConfigSchema.parse(config)) });
}
export type FocusStatus = {
  notifications: boolean;
  exact: boolean;
  fullScreen: boolean;
  musicPlaying: boolean;
  musicError: string;
};
export const focusNativeAvailable = () => Capacitor.getPlatform() === 'android';
export const FocusNative = registerPlugin<{
  sync(options: {
    timer: { id: string; title: string; start: number; end: number; status: string } | null;
    config: FocusConfig;
  }): Promise<void>;
  getStatus(): Promise<FocusStatus>;
  requestNotifications(): Promise<FocusStatus>;
  openPermission(options: { kind: 'notifications' | 'exact' | 'fullScreen' }): Promise<void>;
  playMusic(options: { track: string; volume: number }): Promise<void>;
  stopMusic(): Promise<void>;
  setMusicVolume(options: { volume: number }): Promise<void>;
  takeOpen(): Promise<{ open: boolean }>;
  clearOpen(): Promise<void>;
  addListener(event: 'focusOpen', listener: () => void): Promise<PluginListenerHandle>;
}>('FocusTimer');
export async function syncFocus(db: Database, modules?: Modules) {
  if (!focusNativeAvailable()) return;
  const enabled = modules ?? (await loadModules()),
    config = await loadFocusConfig(),
    timer = enabled.focus ? currentFocus(db) : undefined;
  await FocusNative.sync({
    timer: timer
      ? {
          id: timer.id,
          title: timer.title,
          start: Date.parse(timer.segments[0].start),
          end: focusEnd(timer),
          status: focusStatus(timer),
        }
      : null,
    config,
  });
}
export const focusBackgrounds = [
  { id: 'paper', label: '晨山', style: 'url("/focus-backgrounds/mountains.jpg")' },
  { id: 'forest', label: '林间', style: 'url("/focus-backgrounds/forest.jpg")' },
  {
    id: 'sunset',
    label: '暮色',
    style: 'linear-gradient(#60321a44,#371d5266),url("/focus-backgrounds/mountains.jpg")',
  },
  {
    id: 'night',
    label: '静夜',
    style: 'linear-gradient(#061621bb,#061621cc),url("/focus-backgrounds/forest.jpg")',
  },
];
export const focusMusic = [
  { id: 'none', label: '不播放音乐', detail: '留一点安静', title: '', source: '' },
  {
    id: 'meditation',
    label: '静思钢琴',
    detail: '4:09 · Meditation Impromptu 02 · 钢琴',
    title: 'Meditation Impromptu 02',
    source: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100162',
  },
  {
    id: 'dream',
    label: '轻梦',
    detail: '3:34 · Dream Culture · 吉他与氛围',
    title: 'Dream Culture',
    source: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300046',
  },
  {
    id: 'perspective',
    label: '远空',
    detail: '5:45 · Infinite Perspective · 舒缓氛围',
    title: 'Infinite Perspective',
    source: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500024',
  },
] as const;
export async function importFocusBackground(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024)
    throw Error('请选择10MB以内的JPG、PNG或WebP图片');
  const url = URL.createObjectURL(file),
    img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(Error('图片读取失败'));
      img.src = url;
    });
    if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 60000000)
      throw Error('图片像素过大，请先缩小');
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)),
      canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('当前设备无法处理图片');
    ctx.fillStyle = '#eee';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.82);
    canvas.width = canvas.height = 1;
    if (data.length > 2500000) throw Error('背景图片压缩后仍然过大，请换一张');
    const path = `focus-background-${newId()}.jpg`;
    await Filesystem.writeFile({ path, directory: Directory.Data, data: data.split(',')[1] });
    return { path, data };
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function readFocusBackground(path: string) {
  if (!/^focus-background-[a-f0-9-]+\.jpg$/.test(path)) throw Error('背景路径无效');
  const { data } = await Filesystem.readFile({ path, directory: Directory.Data });
  return 'data:image/jpeg;base64,' + data;
}
export async function removeFocusBackground(path: string) {
  if (/^focus-background-[a-f0-9-]+\.jpg$/.test(path))
    await Filesystem.deleteFile({ path, directory: Directory.Data });
}
