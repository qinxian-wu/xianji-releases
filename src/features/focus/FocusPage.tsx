import { DraftForm } from '../../ui/draftState';
import { useEffect, useMemo, useState } from 'react';
import { Expand, Pause, Play, Plus } from 'lucide-react';
import { databaseSchema, localDay } from '../../domain/domain';
import type { Database } from '../../domain/domain';
import type { FocusTemplate } from '../../domain/wellnessSchema';
import {
  createFocus,
  focusSeconds,
  focusStatus,
  focusSummary,
  formatFocus,
  renameFocusCategory,
  saveFocusTemplate,
} from '../../domain/wellness';
import { ledgerRange } from '../../domain/ledger';
import type { LedgerPeriod } from '../../domain/ledger';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { Sheet } from '../../ui/Sheet';
import { DistributionCard } from '../../ui/DistributionCard';
import { PeriodPicker } from '../../ui/PeriodPicker';
import { PageHeader } from '../../ui/PageHeader';
import { InfoTip } from '../../ui/InfoTip';
import { RecordActions } from '../../ui/RecordActions';
import { errorText } from '../../ui/feedback';
import { useRecordCommands } from '../records/useRecordCommands';
import { useAssistantSession } from '../assistant/AssistantSession';
import { FocusBackgroundControls, FocusMusicControls } from './FocusExperience';
import { useFocus } from './FocusController';
import type { FocusPrefill } from './FocusController';
import { FocusNative, focusNativeAvailable, syncFocus } from './focusNative';
import type { FocusConfig } from './focusNative';
import '../fitness/wellness.css';

const statusLabels = {
  active: '专注中',
  paused: '已暂停',
  scheduled: '等待开始',
  done: '已结束',
  cancelled: '已取消',
};
const views = [
  ['timer', '计时'],
  ['stats', '统计'],
  ['templates', '常用'],
  ['settings', '偏好'],
] as const;

export function FocusPage() {
  const { db, modules, demo } = useApp();
  const nav = useNavigation();
  const session = useAssistantSession();
  const commands = useRecordCommands();
  const focus = useFocus();
  const { now, current, latest, config, configReady, status } = focus;
  const lock = focus.busy;
  const [view, setView] = useState<(typeof views)[number][0]>('timer');
  const [editor, setEditor] = useState<{
    mode: 'session' | 'template';
    template?: FocusTemplate;
    prefill?: FocusPrefill;
  } | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [day, setDay] = useState(localDay());
  const [period, setPeriod] = useState<LedgerPeriod>('week');
  const [newCategory, setNewCategory] = useState('');
  const [rename, setRename] = useState<{ old: string; name: string } | null>(null);
  const [deleteId, setDeleteId] = useState('');
  useEffect(() => {
    if (focus.editorRequest) {
      setView('timer');
      setEditor({ mode: 'session', prefill: focus.prefill ?? undefined });
      if (focus.prefill) focus.clearPrefill();
    }
  }, [focus.editorRequest]);
  const range = ledgerRange(day, period);
  const statsTick = view === 'stats' ? Math.floor(now / 1000) : Math.floor(now / 60000);
  const summary = useMemo(
    () => focusSummary(db, range.start, range.end, now),
    [db.focusSessions, db.tasks, range.start, range.end, statsTick],
  );
  const history = useMemo(
    () =>
      [...db.focusSessions]
        .filter(s => {
          const started = localDay(new Date(s.segments[0].start));
          return (
            focusSeconds(
              s,
              now,
              +new Date(range.start + 'T00:00'),
              +new Date(range.end + 'T23:59:59.999'),
            ) > 0 ||
            (started >= range.start && started <= range.end)
          );
        })
        .reverse(),
    [db.focusSessions, range.start, range.end, statsTick],
  );
  const shown = db.focusSessions.find(s => s.id === detail);
  const save = (next: Database, label: string) => focus.save(next, label);
  const saveConfig = (next: FocusConfig) => focus.act(() => focus.saveConfig(next));
  const currentStatus = current ? focusStatus(current, now) : undefined;
  const todayMinutes = useMemo(
    () => Math.round(focusSummary(db, localDay(), localDay(), now).seconds / 60),
    [db.focusSessions, db.tasks, Math.floor(now / 60000)],
  );

  return (
    <>
      <PageHeader
        title="专注"
        subtitle={
          current
            ? `${statusLabels[currentStatus!]} · ${current.title}`
            : `今天已专注 ${todayMinutes} 分钟`
        }
      />
      <div className="segmented page-tabs" role="tablist" aria-label="专注页面">
        {views.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={view === id}
            className={view === id ? 'selected' : ''}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {focus.error && (
        <p className="error-text" role="alert">
          {focus.error}
        </p>
      )}

      {view === 'timer' && (
        <>
          <div className="focus-clock-card">
            <span className="label-pill">
              {latest ? statusLabels[focusStatus(latest, now)] : '留一段时间给自己'}
            </span>
            <h2>{latest?.title ?? '准备开始专注'}</h2>
            <div className="focus-clock">
              <svg viewBox="0 0 240 240" aria-hidden="true">
                <circle
                  cx="120"
                  cy="120"
                  r="108"
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="6"
                />
                <circle
                  cx="120"
                  cy="120"
                  r="108"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="6"
                  strokeOpacity={latest && focusSeconds(latest, now) > 0 ? 1 : 0}
                  pathLength="100"
                  strokeDasharray={`${latest ? Math.min(100, (focusSeconds(latest, now) / latest.targetSeconds) * 100) : 0} 100`}
                  strokeLinecap="round"
                  transform="rotate(-90 120 120)"
                />
              </svg>
              <div>
                <strong className="num">
                  {latest
                    ? formatFocus(Math.max(0, latest.targetSeconds - focusSeconds(latest, now)))
                    : '00:25:00'}
                </strong>
                <small>
                  {latest
                    ? `${latest.category} · 已计时 ${formatFocus(focusSeconds(latest, now))}`
                    : '选择一件事，开始就好'}
                </small>
              </div>
            </div>
            {latest && focusStatus(latest, now) === 'scheduled' && (
              <p className="field-hint">
                预约开始：{new Date(latest.segments[0].start).toLocaleString('zh-CN')}
              </p>
            )}
            <div className="focus-controls">
              {current ? (
                <>
                  {currentStatus === 'active' && (
                    <button
                      className="black-button"
                      disabled={lock}
                      onClick={() => void focus.act(() => focus.command('pause'))}
                    >
                      <Pause size={16} fill="currentColor" />
                      暂停
                    </button>
                  )}
                  {currentStatus === 'paused' && (
                    <button
                      className="black-button"
                      disabled={lock}
                      onClick={() => void focus.act(() => focus.command('resume'))}
                    >
                      <Play size={16} fill="currentColor" />
                      继续
                    </button>
                  )}
                  {currentStatus !== 'scheduled' && (
                    <button
                      className="secondary-button"
                      disabled={lock}
                      onClick={() => void focus.act(() => focus.command('finish'))}
                    >
                      提前结束
                    </button>
                  )}
                  <button
                    className="secondary-button"
                    disabled={lock}
                    onClick={() => void focus.act(() => focus.command('cancel'))}
                  >
                    {currentStatus === 'scheduled' ? '取消预约' : '停止并保留记录'}
                  </button>
                </>
              ) : (
                <button
                  className="primary-button add-inline focus-start"
                  disabled={lock}
                  onClick={() => setEditor({ mode: 'session' })}
                >
                  <Plus size={18} />
                  新建专注
                </button>
              )}
              <button className="text-button" onClick={focus.openImmersive}>
                <Expand size={16} />
                沉浸时钟
              </button>
            </div>
            {current && currentStatus === 'active' && config.music !== 'none' && (
              <button
                className="text-button"
                disabled={lock || demo || !focusNativeAvailable()}
                onClick={() => focus.music.toggle()}
              >
                {status?.musicPlaying ? '停止背景音乐' : '播放背景音乐'}
              </button>
            )}
          </div>
          <div className="focus-timer-notes">
            <button
              className="text-button"
              disabled={lock}
              onClick={() => {
                session.setDraft('帮我开始一个专注计时：');
                nav.open({ type: 'assistant' });
              }}
            >
              让助手按内容自动分类并开始
            </button>
            <InfoTip>
              可立即开始或预约。暂停不计入时长；到时保留记录，不会自动把关联任务标为完成。提醒需要系统通知权限。
            </InfoTip>
          </div>
          {status && !status.notifications && (
            <p className="warning">
              系统通知尚未允许，请到「偏好」开启；目前只有页面里的时钟可见。
            </p>
          )}
          {status && !status.exact && (
            <p className="field-hint">精确提醒未开启，到时提醒可能延迟；可在偏好中授权。</p>
          )}
        </>
      )}

      {view === 'stats' && (
        <>
          <PeriodPicker day={day} period={period} onDay={setDay} onPeriod={setPeriod} />
          <div className="wellness-metrics">
            <div>
              <strong>{(summary.seconds / 60).toFixed(1)}</strong>
              <span>实际计时分钟</span>
            </div>
            <div>
              <strong>{summary.completed}</strong>
              <span>本期结束次数</span>
            </div>
            <div>
              <strong>{summary.rows.length}</strong>
              <span>有计时的记录</span>
            </div>
          </div>
          <DistributionCard
            title="专注分类分布"
            rows={summary.categories}
            format={n => (n / 60).toFixed(1) + ' 分钟'}
            scope="按实际计时统计，扣除暂停，跨日只计本期部分；提前结束和取消前的时长保留。"
          />
          <DistributionCard
            title="任务专注时长"
            rows={summary.tasks}
            format={n => (n / 60).toFixed(1) + ' 分钟'}
            scope="有关联任务按任务归集，否则按专注名称；不代表任务已完成。"
          />
          <div className="section-heading">
            <h2>
              专注记录 <span>{history.length}</span>
            </h2>
          </div>
          <div className="record-list">
            {history.map(s => (
              <RecordActions
                key={s.id}
                title={s.title}
                disabled={lock}
                editLabel="查看记录"
                edit={() => {
                  setDetail(s.id);
                  setDeleteId('');
                }}
                remove={() => commands.remove('focus_session', s.id, '删除专注记录')}
                removeHint="删除这条计时及其统计时长；其他专注记录不受影响。"
              >
                <button
                  className="wellness-record"
                  onClick={() => {
                    setDetail(s.id);
                    setDeleteId('');
                  }}
                >
                  <span>
                    <strong>{s.title}</strong>
                    <small>
                      {localDay(new Date(s.segments[0].start))} · {s.category} · 实际{' '}
                      {formatFocus(focusSeconds(s, now))} / 计划 {formatFocus(s.targetSeconds)}
                    </small>
                  </span>
                  <b>{statusLabels[focusStatus(s, now)]}</b>
                </button>
              </RecordActions>
            ))}
          </div>
          {!history.length && <p className="wellness-empty">本期暂无专注记录</p>}
        </>
      )}

      {view === 'templates' && (
        <>
          <button
            className="primary-button"
            disabled={lock}
            onClick={() => setEditor({ mode: 'template' })}
          >
            新建常用计时
          </button>
          <p className="field-hint">每次从模板开始都会生成一条新记录，不覆盖以前的计时。</p>
          <div className="record-list">
            {db.focusTemplates.map(t => (
              <div className="focus-template" key={t.id}>
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {t.category} · {t.durationMinutes} 分钟
                  </small>
                </span>
                <div className="focus-history-actions">
                  <button
                    className="black-button"
                    disabled={lock || !!current}
                    onClick={() =>
                      void focus.act(async () => {
                        await save(
                          createFocus(db, {
                            title: t.title,
                            category: t.category,
                            durationMinutes: t.durationMinutes,
                            note: t.note,
                          }).db,
                          '从模板开始专注',
                        );
                        setView('timer');
                      })
                    }
                  >
                    开始
                  </button>
                  <button
                    className="text-button"
                    disabled={lock}
                    onClick={() => setEditor({ mode: 'template', template: t })}
                  >
                    编辑
                  </button>
                </div>
              </div>
            ))}
          </div>
          {!db.focusTemplates.length && (
            <p className="wellness-empty">
              如「背单词 50 分钟」「做套卷 90 分钟」，保存后下次一点即开始。
            </p>
          )}
        </>
      )}

      {view === 'settings' && (
        <div className="focus-options">
          <h3>专注体验</h3>
          <label className="checkbox-setting">
            <input
              type="checkbox"
              aria-label="开始专注后自动进入沉浸界面"
              checked={config.autoImmersive}
              disabled={lock || !configReady || demo}
              onChange={e => void saveConfig({ ...config, autoImmersive: e.target.checked })}
            />
            开始专注后自动进入沉浸界面
          </label>
          <p className="field-hint">
            默认关闭。只在应用打开时开始专注才会自动进入；后台预约只发通知。
          </p>
          <label className="checkbox-setting">
            <input
              type="checkbox"
              aria-label="沉浸时保持屏幕常亮"
              checked={config.keepScreenOn}
              disabled={lock || !configReady || demo}
              onChange={e => void saveConfig({ ...config, keepScreenOn: e.target.checked })}
            />
            沉浸时保持屏幕常亮
          </label>
          <p className="field-hint">
            沉浸界面全屏显示，隐藏状态栏和导航栏，从屏幕边缘滑动可临时呼出。计时进行中保持亮屏，暂停或退出后恢复系统息屏。
          </p>
          <FocusBackgroundControls {...focus.appearance} />
          {config.customImage && (
            <button
              className="text-button"
              disabled={lock || !configReady || demo}
              onClick={() => void focus.removeCustomBackground()}
            >
              移除我的背景图片
            </button>
          )}
          <ChoicePicker
            label="结束提示音"
            value={config.sound}
            disabled={lock || !configReady || demo}
            options={[
              { id: 'silent', label: '无声音' },
              { id: 'bell', label: '轻铃' },
              { id: 'digital', label: '电子提示' },
              { id: 'system', label: '系统默认提示音' },
            ]}
            onChange={v => void saveConfig({ ...config, sound: v as FocusConfig['sound'] })}
          />
          <p className="field-hint">
            专注提醒都不振动；系统音量、勿扰模式或通知设置可能影响实际声音。
          </p>
          <label className="checkbox-setting">
            <input
              type="checkbox"
              aria-label="到时尝试亮屏显示结束卡"
              checked={config.wakeScreen}
              disabled={lock || !configReady || demo}
              onChange={e => void saveConfig({ ...config, wakeScreen: e.target.checked })}
            />
            到时尝试亮屏显示结束卡
          </label>
          <p className="field-hint">
            需系统允许全屏提醒，不会解锁手机；机型和省电设置可能限制亮屏。
          </p>
          <h3>背景音乐</h3>
          <FocusMusicControls {...focus.music} />
          <p className="field-hint">
            息屏可继续播放；切歌不打断计时，调音量不从头播放。暂停、结束、来电或拔出耳机会停止。
          </p>
          {focusNativeAvailable() && (
            <>
              <h3>系统提醒权限</h3>
              <p className="field-hint">
                通知 {status?.notifications ? '已允许' : '未允许'} · 精确提醒{' '}
                {status?.exact ? '已允许' : '未允许'} · 全屏提醒{' '}
                {status?.fullScreen ? '已允许' : '未允许'}
              </p>
              <button
                className="setting-action"
                disabled={lock || demo}
                onClick={() =>
                  void focus.act(async () => {
                    await FocusNative.requestNotifications();
                    await syncFocus(db, modules);
                  })
                }
              >
                开启专注通知
              </button>
              {(['notifications', 'exact', 'fullScreen'] as const).map(kind => (
                <button
                  className="setting-action"
                  key={kind}
                  disabled={lock || demo}
                  onClick={() => void focus.act(() => FocusNative.openPermission({ kind }))}
                >
                  {
                    {
                      notifications: '系统通知设置',
                      exact: '允许精确计时提醒',
                      fullScreen: '允许亮屏/全屏提醒',
                    }[kind]
                  }
                </button>
              ))}
              {status?.musicError && <p className="error-text">{status.musicError}</p>}
            </>
          )}
          <h3>学习分类</h3>
          <div className="focus-category-edit">
            <input
              aria-label="新专注分类"
              placeholder="新增一个分类"
              value={newCategory}
              maxLength={30}
              onChange={e => setNewCategory(e.target.value)}
            />
            <button
              className="black-button"
              disabled={lock || !newCategory.trim()}
              onClick={() =>
                void focus.act(async () => {
                  await save(
                    databaseSchema.parse({
                      ...db,
                      focusCategories: [...new Set([...db.focusCategories, newCategory.trim()])],
                    }),
                    '新增专注分类',
                  );
                  setNewCategory('');
                })
              }
            >
              添加
            </button>
          </div>
          <div className="record-list">
            {db.focusCategories.map(c => (
              <button
                className="wellness-record"
                key={c}
                onClick={() => {
                  setRename({ old: c, name: c });
                  setDeleteId('');
                }}
              >
                <span>
                  <strong>{c}</strong>
                </span>
                <small>编辑 / 合并</small>
              </button>
            ))}
          </div>
        </div>
      )}

      {editor && (
        <Sheet
          title={editor.mode === 'template' ? '常用计时模板' : '新建专注'}
          protectChanges
          saving={lock}
          close={() => setEditor(null)}
        >
          {focus.error && (
            <p role="alert" className="error-text">
              {focus.error}
            </p>
          )}
          <FocusForm
            tasksEnabled={modules.tasks}
            db={db}
            template={editor.template}
            prefill={editor.prefill}
            mode={editor.mode}
            busy={lock}
            save={async input => {
              await focus.act(async () => {
                if (editor.mode === 'template')
                  await save(saveFocusTemplate(db, input, editor.template?.id).db, '保存专注模板');
                else {
                  await save(createFocus(db, input).db, '开始专注');
                  setView('timer');
                }
                setEditor(null);
              });
            }}
            remove={
              editor.template
                ? async () => {
                    await focus.act(async () => {
                      await commands.remove('focus_template', editor.template!.id, '删除专注模板');
                      setEditor(null);
                    });
                  }
                : undefined
            }
          />
        </Sheet>
      )}
      {shown && (
        <Sheet title="专注记录" close={() => setDetail(null)}>
          <div className="settings-content focus-record-detail">
            <h2>{shown.title}</h2>
            <p>
              {shown.category} · {statusLabels[focusStatus(shown, now)]}
              <br />
              实际 {formatFocus(focusSeconds(shown, now))} / 计划 {formatFocus(shown.targetSeconds)}
            </p>
            {shown.note && <p>{shown.note}</p>}
            {shown.segments.map((s, i) => (
              <p key={i} className="field-hint">
                {new Date(s.start).toLocaleString('zh-CN')} 至{' '}
                {new Date(
                  Math.max(Date.parse(s.start), Math.min(Date.parse(s.end), now)),
                ).toLocaleString('zh-CN')}
                {Date.parse(s.start) > now ? '（预约，尚未计时）' : ''}
              </p>
            ))}
            <button
              className="delete-button"
              disabled={lock}
              onClick={() => {
                if (deleteId !== shown.id) {
                  setDeleteId(shown.id);
                  return;
                }
                void focus.act(async () => {
                  await commands.remove('focus_session', shown.id, '删除专注记录');
                  setDetail(null);
                });
              }}
            >
              {deleteId === shown.id ? '确认删除记录及其统计时长' : '删除这条专注记录'}
            </button>
          </div>
        </Sheet>
      )}
      {rename && (
        <Sheet title="编辑专注分类" protectChanges saving={lock} close={() => setRename(null)}>
          <DraftForm
            className="record-form"
            onSubmit={e => {
              e.preventDefault();
              void focus.act(async () => {
                await save(renameFocusCategory(db, rename.old, rename.name), '更名专注分类');
                setRename(null);
              });
            }}
          >
            <label>
              分类名称
              <input
                value={rename.name}
                required
                maxLength={30}
                onChange={e => setRename({ ...rename, name: e.target.value })}
              />
            </label>
            <p className="field-hint">
              改成已有名称会合并，并更新全部计时与模板。有记录的分类不能直接删除。
            </p>
            <button className="primary-button" disabled={lock}>
              保存分类
            </button>
            {db.focusCategories.length > 1 &&
              ![...db.focusSessions, ...db.focusTemplates].some(s => s.category === rename.old) && (
                <button
                  type="button"
                  className="delete-button"
                  disabled={lock}
                  onClick={() => {
                    if (deleteId !== rename.old) {
                      setDeleteId(rename.old);
                      return;
                    }
                    void focus.act(async () => {
                      await commands.remove('focus_category', rename.old, '删除专注分类');
                      setRename(null);
                    });
                  }}
                >
                  {deleteId === rename.old ? '确认删除这个空分类' : '删除空分类'}
                </button>
              )}
            {focus.error && <p className="error-text">{focus.error}</p>}
          </DraftForm>
        </Sheet>
      )}
    </>
  );
}

function FocusForm({
  db,
  template,
  prefill,
  mode,
  busy,
  save,
  remove,
  tasksEnabled,
}: {
  tasksEnabled: boolean;
  db: Database;
  template?: FocusTemplate;
  prefill?: FocusPrefill;
  mode: 'session' | 'template';
  busy: boolean;
  save: (input: unknown) => Promise<void>;
  remove?: () => Promise<void>;
}) {
  const [category, setCategory] = useState(template?.category ?? db.focusCategories[0]),
    [taskId, setTaskId] = useState(''),
    [confirm, setConfirm] = useState(false),
    [error, setError] = useState('');
  return (
    <DraftForm
      className="record-form"
      onSubmit={async e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError('');
        try {
          const input = {
            title: String(f.get('title') ?? ''),
            category,
            durationMinutes: Number(f.get('duration')),
            note: String(f.get('note') ?? ''),
          };
          await save(
            mode === 'template'
              ? input
              : {
                  ...input,
                  startAt: f.get('start') ? new Date(String(f.get('start'))).toISOString() : null,
                  taskId: taskId || null,
                },
          );
        } catch (e) {
          setError(errorText(e));
        }
      }}
    >
      <label>
        专注名称
        <input
          name="title"
          aria-label="专注名称"
          required
          maxLength={160}
          placeholder="例如：背单词"
          defaultValue={prefill?.title ?? template?.title ?? ''}
        />
      </label>
      <label>
        计划时长（分钟）
        <input
          name="duration"
          aria-label="专注分钟"
          type="number"
          min="0.1"
          step="0.1"
          max="1440"
          required
          defaultValue={prefill?.durationMinutes ?? template?.durationMinutes ?? 25}
        />
      </label>
      <ChoicePicker
        label="专注分类"
        value={category}
        onChange={setCategory}
        options={db.focusCategories.map(c => ({ id: c, label: c }))}
      />
      {mode === 'session' && (
        <>
          <label>
            预约开始时间（选填）
            <input name="start" aria-label="专注开始时间" type="datetime-local" />
            <small className="field-hint">留空则立即开始。</small>
          </label>
          {tasksEnabled && (
            <ChoicePicker
              label="关联已有任务（选填）"
              value={taskId}
              onChange={setTaskId}
              options={[
                { id: '', label: '不关联' },
                ...db.tasks.map(t => ({ id: t.id, label: t.title })),
              ]}
            />
          )}
        </>
      )}
      <label>
        备注
        <textarea
          name="note"
          maxLength={2000}
          defaultValue={prefill?.note ?? template?.note ?? ''}
        />
      </label>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        {mode === 'template' ? '保存常用计时' : '开始 / 预约专注'}
      </button>
      {remove && (
        <button
          type="button"
          className="delete-button"
          disabled={busy}
          onClick={async () => {
            if (!confirm) {
              setConfirm(true);
              return;
            }
            await remove();
          }}
        >
          {confirm ? '确认删除此模板（历史不变）' : '删除模板'}
        </button>
      )}
    </DraftForm>
  );
}
