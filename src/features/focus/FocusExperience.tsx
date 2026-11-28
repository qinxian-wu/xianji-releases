import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Headphones,
  Image,
  Pause,
  Play,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { focusSeconds, focusStatus, formatFocus } from '../../domain/wellness';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { setImmersiveChrome } from '../../app/appearance';
import { useDialog } from '../../ui/dialog';
import { focusBackgrounds, focusMusic } from './focusNative';
import { useFocus } from './FocusController';
import type { BackgroundControls, MusicControls } from './FocusController';
import './focusExperience.css';

export function FocusMusicControls({
  config,
  disabled,
  canPlay,
  playing,
  select,
  volume,
  toggle,
}: MusicControls) {
  const [level, setLevel] = useState(config.volume);
  useEffect(() => setLevel(config.volume), [config.volume]);
  const commit = (value: string) => {
    const next = Number(value);
    if (next !== config.volume) volume(next);
  };
  return (
    <div className="focus-music-panel">
      <div className="focus-track-list" role="group" aria-label="专注背景音乐">
        {focusMusic.map(track => (
          <button
            type="button"
            key={track.id}
            aria-pressed={config.music === track.id}
            disabled={disabled}
            onClick={() => select(track.id)}
          >
            <span className="focus-track-icon">
              <Headphones size={18} />
            </span>
            <span>
              <strong>{track.label}</strong>
              <small>{track.detail}</small>
            </span>
            {config.music === track.id && <Check size={17} />}
          </button>
        ))}
      </div>
      <div className="focus-audio-controls">
        <button
          type="button"
          disabled={disabled || !canPlay || config.music === 'none'}
          onClick={toggle}
        >
          {playing ? <Pause size={17} /> : <Play size={17} />} {playing ? '停止音乐' : '播放音乐'}
        </button>
        <label>
          <Volume2 size={17} />
          <span className="sr-only">音乐音量</span>
          <input
            aria-label="音乐音量"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={level}
            disabled={disabled}
            onChange={e => setLevel(Number(e.target.value))}
            onPointerUp={e => commit(e.currentTarget.value)}
            onKeyUp={e => commit(e.currentTarget.value)}
            onBlur={e => commit(e.currentTarget.value)}
          />
          <output className="num">{Math.round(level * 100)}%</output>
        </label>
      </div>
      {!canPlay && <p className="field-hint">开始或继续专注后可以播放。</p>}
      <p className="music-credit">
        3 首完整曲目 · 离线循环 · Kevin MacLeod{' '}
        {focusMusic
          .filter(track => track.id !== 'none')
          .map(track => (
            <a key={track.id} href={track.source} target="_blank" rel="noreferrer">
              {track.title}{' '}
            </a>
          ))}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
      </p>
    </div>
  );
}

export function FocusBackgroundControls({
  config,
  image,
  disabled,
  select,
  importFile,
}: BackgroundControls) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="focus-scene-panel">
      <div className="focus-scene-grid">
        {focusBackgrounds.map(item => (
          <button
            type="button"
            aria-label={'背景' + item.label}
            aria-pressed={config.background === item.id}
            key={item.id}
            disabled={disabled}
            style={{ backgroundImage: item.style }}
            onClick={() => select(item.id as typeof config.background)}
          >
            <span>{item.label}</span>
            {config.background === item.id && <Check size={16} />}
          </button>
        ))}
        {config.customImage && image && (
          <button
            type="button"
            aria-label="背景我的图片"
            aria-pressed={config.background === 'custom'}
            disabled={disabled}
            style={{ backgroundImage: `url("${image}")` }}
            onClick={() => select('custom')}
          >
            <span>我的图片</span>
            {config.background === 'custom' && <Check size={16} />}
          </button>
        )}
      </div>
      <button
        type="button"
        className="focus-upload"
        disabled={disabled}
        onClick={() => file.current?.click()}
      >
        <Image size={18} />
        从相册选择背景
      </button>
      <input
        hidden
        ref={file}
        type="file"
        accept="image/*"
        aria-label="选择专注背景图片"
        onChange={e => {
          const selected = e.target.files?.[0];
          e.target.value = '';
          if (selected) importFile(selected);
        }}
      />
      <p className="field-hint">
        照片只保存在本机，自动压缩，不发送给 AI；业务备份不包含背景图片。
      </p>
    </div>
  );
}

const statusTitles = {
  active: '正在专注',
  paused: '休息一下',
  scheduled: '预约专注',
  done: '专注已结束',
  cancelled: '计时已停止',
  idle: '专注时刻',
};

/**
 * Full-screen focus clock. Leaving it never stops the timer; music and background
 * change in place. Android back closes an open panel first, then the layer.
 */
export function FocusImmersive() {
  const focus = useFocus();
  const nav = useNavigation();
  const { modules } = useApp();
  const ref = useRef<HTMLElement>(null);
  const [panel, setPanel] = useState<'music' | 'background' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const latest = focus.latest;
  const status = latest ? focusStatus(latest, focus.now) : 'idle';
  const elapsed = latest ? focusSeconds(latest, focus.now) : 0;
  const target = latest?.targetSeconds ?? 1500;
  const remaining = latest ? Math.max(0, target - elapsed) : 1500;
  const progress = Math.min(100, (elapsed / Math.max(1, target)) * 100);
  const active = status === 'active' || status === 'paused';
  const track = focusMusic.find(item => item.id === focus.config.music);
  const requestClose = () => {
    if (panel) setPanel(null);
    else focus.closeImmersive();
  };
  useDialog(ref, requestClose);
  // True full screen: hide the status and navigation bars while the clock is open, and keep
  // the screen awake only while a session is actually running (if the user allows it).
  const keepAwake = focus.config.keepScreenOn && status === 'active';
  useEffect(() => {
    void setImmersiveChrome(true, keepAwake).catch(() => {});
  }, [keepAwake]);
  useEffect(
    () => () => {
      void setImmersiveChrome(false).catch(() => {});
    },
    [],
  );
  useEffect(() => setConfirm(false), [status, latest?.title]);
  useEffect(() => {
    if (panel)
      ref.current?.querySelector<HTMLButtonElement>('.focus-stage-panel header button')?.focus();
  }, [panel]);
  const run = (action: 'pause' | 'resume' | 'finish' | 'cancel') =>
    void focus.act(() => focus.command(action));
  return (
    <div className="focus-immersive-layer">
      <section
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="沉浸时钟"
        className="sheet focus-immersive-sheet"
      >
        <div className="focus-stage" style={{ backgroundImage: focus.background }}>
          <header className="focus-stage-header">
            <button type="button" aria-label="退出沉浸时钟" onClick={focus.closeImmersive}>
              <ChevronDown size={24} />
            </button>
            <span className="focus-status-pill">
              <i className={status === 'active' ? 'focus-pulse' : ''} />
              {statusTitles[status]}
            </span>
            <span className="focus-header-spacer" aria-hidden="true" />
          </header>
          <main className="focus-stage-time">
            <p>{latest?.category || '留一点时间给自己'}</p>
            <h2>{latest?.title || '此刻，只做一件事'}</h2>
            <div className="focus-digits" aria-label={'剩余 ' + formatFocus(remaining)}>
              {formatFocus(remaining)}
            </div>
            <div
              className="focus-stage-progress"
              role="progressbar"
              aria-label="本次专注进度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
            >
              <span style={{ width: `${progress}%` }} />
            </div>
            <small>
              {status === 'scheduled'
                ? `将于 ${new Date(latest!.segments[0].start).toLocaleString('zh-CN')} 开始`
                : `已专注 ${formatFocus(elapsed)} · 目标 ${Math.round(target / 60)} 分钟`}
            </small>
          </main>
          <div className="focus-stage-bottom">
            {(focus.error || focus.status?.musicError) && (
              <p className="focus-stage-error" role="alert">
                {focus.error || focus.status?.musicError}
              </p>
            )}
            {confirm ? (
              <div className="focus-finish-confirm">
                <p>结束这次专注？已计时长会保留在统计中。</p>
                <button
                  type="button"
                  disabled={focus.busy}
                  onClick={() => {
                    setConfirm(false);
                    run('finish');
                  }}
                >
                  结束并保留记录
                </button>
                <button type="button" onClick={() => setConfirm(false)}>
                  继续专注
                </button>
              </div>
            ) : (
              <div className="focus-stage-controls">
                {active ? (
                  <>
                    <button
                      type="button"
                      className="focus-stop"
                      disabled={focus.busy}
                      onClick={() => setConfirm(true)}
                    >
                      <Square size={16} />
                      <span>结束</span>
                    </button>
                    <button
                      type="button"
                      className="focus-primary-control"
                      disabled={focus.busy}
                      onClick={() => run(status === 'paused' ? 'resume' : 'pause')}
                    >
                      {status === 'paused' ? (
                        <Play size={24} fill="currentColor" />
                      ) : (
                        <Pause size={24} fill="currentColor" />
                      )}
                      <span>{status === 'paused' ? '继续专注' : '暂停'}</span>
                    </button>
                  </>
                ) : status === 'scheduled' ? (
                  <button
                    type="button"
                    className="focus-primary-control"
                    disabled={focus.busy}
                    onClick={() => run('cancel')}
                  >
                    取消预约
                  </button>
                ) : (
                  <button
                    type="button"
                    className="focus-primary-control"
                    disabled={focus.busy || !modules.focus}
                    onClick={() => {
                      focus.closeImmersive();
                      nav.setTab('focus');
                      focus.requestEditor();
                    }}
                  >
                    <Play size={22} fill="currentColor" />
                    <span>开始专注</span>
                  </button>
                )}
              </div>
            )}
            <div className="focus-stage-tools">
              <button
                type="button"
                aria-expanded={panel === 'music'}
                onClick={() => setPanel(panel === 'music' ? null : 'music')}
              >
                <Headphones size={18} />
                <span>{focus.music.playing ? track?.label : '背景音乐'}</span>
                {focus.music.playing && <i className="focus-music-dot" />}
              </button>
              <button
                type="button"
                aria-expanded={panel === 'background'}
                onClick={() => setPanel(panel === 'background' ? null : 'background')}
              >
                <Image size={18} />
                <span>更换背景</span>
              </button>
            </div>
            <p className="focus-stage-footnote">退出界面后，计时仍继续</p>
          </div>
          {panel && (
            <div className="focus-stage-panel">
              <header>
                <h3>{panel === 'music' ? '给专注一点声音' : '选择一处风景'}</h3>
                <button type="button" aria-label="收起专注选项" onClick={() => setPanel(null)}>
                  <X size={20} />
                </button>
              </header>
              {panel === 'music' ? (
                <FocusMusicControls {...focus.music} />
              ) : (
                <FocusBackgroundControls {...focus.appearance} />
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
