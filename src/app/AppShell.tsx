import { hasOpenDialogs } from '../ui/dialog';
import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { ClipboardList, Ellipsis, MessageCircle, Pause, Play, Plus, Square, X } from 'lucide-react';
import { focusStatus, formatFocus, focusSeconds } from '../domain/wellness';
import { useApp } from './AppContext';
import { useNavigation, tabLabels } from './NavigationContext';
import type { Tab } from './NavigationContext';
import { navIcons, navLayout } from './navItems';
import { ImportSheet, MoreSheet, QuickAddSheet, RecordEditorSheet } from './overlays';
import { useKeyboardInset } from './useKeyboardInset';
import { persistDatabase, loadOriginalDatabaseText } from '../data/storage';
import { exportRawBackup } from '../data/backup';
import { Reminders, remindersAvailable } from '../native/reminders';
import { RecoverySettings } from '../features/settings/RecoverySettings';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { AssistantScreen } from '../features/assistant/AssistantScreen';
import { useAssistantSession } from '../features/assistant/AssistantSession';
import { TodayPage } from '../features/today/TodayPage';
import { TasksPage } from '../features/tasks/TasksPage';
import { CalendarPage } from '../features/calendar/CalendarPage';
import { LedgerPage } from '../features/ledger/LedgerPage';
import { TutoringPage } from '../features/tutoring/TutoringPage';
import { FitnessPage } from '../features/fitness/FitnessPage';
import { FocusPage } from '../features/focus/FocusPage';
import { FocusImmersive } from '../features/focus/FocusExperience';
import { useFocus } from '../features/focus/FocusController';
import { useFocusNavigation } from '../features/focus/useFocusNavigation';
import { RhythmPage } from '../features/rhythm/RhythmPage';
import { DiaryPage } from '../features/diary/DiaryPage';
import { AnchorPopup } from '../features/rhythm/Anchors';

export function AppShell() {
  const app = useApp();
  const { realDb, modules, activeModules, loaded, fatal, busy, demo, notice } = app;
  const nav = useNavigation();
  const { tab, overlay } = nav;
  const session = useAssistantSession();
  const focus = useFocus();
  useKeyboardInset();

  // Notification taps: calendar day / today's tasks. Open editors are kept intact.
  useEffect(() => {
    if (!loaded || busy || session.attachmentBusy || demo || !remindersAvailable()) return;
    let active = true;
    const open = async () => {
      try {
        const { day } = await Reminders.takeCalendarOpen();
        if (!active || !day) return;
        if (modules.calendar) {
          nav.setCalendar({ day });
          nav.setTab('calendar');
          if (overlay?.type === 'record' || overlay?.type === 'import')
            app.notify('日程已定位，当前编辑内容保留；关闭编辑页后查看。');
          else nav.close();
        } else app.notify('日程模块已关闭，可在设置中重新开启；原记录仍保留。');
        await Reminders.clearCalendarOpen({ day });
      } catch {
        /* An older native bridge may not yet expose notification navigation. */
      }
    };
    void open();
    const listener = NativeApp.addListener('appStateChange', state => {
      if (state.isActive) void open();
    });
    const clicked = Reminders.addListener('calendarOpen', () => void open());
    return () => {
      active = false;
      void listener.then(handle => handle.remove());
      void clicked.then(handle => handle.remove());
    };
  }, [loaded, busy, session.attachmentBusy, demo, modules.calendar, overlay?.type]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loaded || busy || session.attachmentBusy || demo || !remindersAvailable()) return;
    let active = true;
    const open = async () => {
      try {
        const { day } = await Reminders.takeTaskOpen();
        if (!active || !day) return;
        if (modules.tasks) {
          nav.setTasks({ todayOnly: true, filter: 'todo', category: '', search: '' });
          nav.setTab('tasks');
          // Keep every open editor (including settings sub-sheets and chat drafts) intact.
          if (overlay) app.notify('今日待办已定位，当前窗口内容保留；关闭窗口后查看。');
        } else app.notify('任务模块已关闭，可在设置中重新开启；原记录仍保留。');
        await Reminders.clearTaskOpen({ day });
      } catch {
        /* Compatible with an older native bridge during development. */
      }
    };
    void open();
    const listener = NativeApp.addListener('appStateChange', state => {
      if (state.isActive) void open();
    });
    const clicked = Reminders.addListener('taskOpen', () => void open());
    return () => {
      active = false;
      void listener.then(handle => handle.remove());
      void clicked.then(handle => handle.remove());
    };
  }, [loaded, busy, session.attachmentBusy, demo, modules.tasks, overlay?.type]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusNavigation({
    db: realDb,
    enabled: modules.focus,
    loaded,
    blocked: busy || session.attachmentBusy || demo || (!!overlay && overlay.type !== 'assistant'),
    open: immersive => {
      nav.setTab('focus');
      if (immersive) {
        nav.close();
        focus.openImmersive();
      } else if (overlay) app.notify('专注页面已定位，当前窗口内容保留。');
    },
  });

  // Android back: picker, then the top sheet or screen, then overlay, then Today, then background.
  const back = useRef(() => {});
  back.current = () => {
    if (document.querySelector('[data-choice-dialog]')) {
      window.dispatchEvent(new Event('daylist:close-picker'));
      return;
    }
    if (hasOpenDialogs()) {
      window.dispatchEvent(new Event('daylist:close-sheet'));
      return;
    }
    if (overlay) nav.close();
    else if (tab === 'ledger' && (nav.ledger.category || nav.ledger.kind !== 'all'))
      nav.setLedger({ kind: 'all', category: '' });
    else if (tab !== 'today') nav.setTab('today');
    else void NativeApp.minimizeApp();
  };
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = NativeApp.addListener('backButton', () => back.current());
    return () => {
      void handle.then(listener => listener.remove());
    };
  }, []);

  if (fatal)
    return (
      <main className="startup">
        <ClipboardList size={36} />
        <h2>暂时无法读取记录</h2>
        <p>{fatal}</p>
        <button className="primary-button" onClick={() => location.reload()}>
          重新读取
        </button>
        <button
          className="text-button"
          onClick={() =>
            void loadOriginalDatabaseText()
              .then(raw => {
                if (raw) return exportRawBackup(raw);
              })
              .catch(() => app.notify('原始记录导出未完成，请重试；请勿卸载或清除数据。'))
          }
        >
          导出原始记录
        </button>
        <RecoverySettings
          disabled={false}
          restore={async data => {
            await persistDatabase(data, '恢复自动备份');
            location.reload();
          }}
        />
      </main>
    );
  if (!loaded)
    return (
      <main className="startup">
        <div className="brand-mark" aria-hidden="true">
          弦<i />
        </div>
        <p>正在打开弦记…</p>
      </main>
    );

  const layout = navLayout(activeModules, app.navPins);
  const inOverflow = layout.overflow.includes(tab);
  const showFocusBar =
    modules.focus &&
    !!focus.current &&
    tab !== 'focus' &&
    !focus.immersive &&
    overlay?.type !== 'assistant';
  const showAssistantBar = session.running && overlay?.type !== 'assistant';

  return (
    <div className="app-shell">
      <aside className="desktop-note">
        <div className="brand-mark" aria-hidden="true">
          弦<i />
        </div>
        <h1>弦记</h1>
        <p>
          事情再多，
          <br />
          也可以一件件来。
        </p>
        <small>任务、日程、记账，以及按需开启的辅导、健身和专注。</small>
      </aside>
      <div className={`phone-surface${activeModules.length ? '' : ' no-module-nav'}`}>
        {demo && (
          <div className="demo-bar">
            <span>示例体验 · 不写入个人记录</span>
            <button onClick={app.stopDemo} disabled={busy}>
              退出示例 <X size={13} />
            </button>
          </div>
        )}
        <header className="topbar">
          <button
            className="profile-button"
            onClick={() => nav.open({ type: 'settings' })}
            aria-label="打开设置"
          >
            我
          </button>
          <span className="topbar-brand" aria-hidden="true">
            弦记
            <span className="brand-dot" />
          </span>
          <div className="topbar-actions">
            {activeModules.length > 0 && (
              <button
                className="icon-button new-record-button"
                aria-label="新建记录"
                disabled={busy}
                onClick={() => nav.open({ type: 'quick' })}
              >
                <Plus size={22} />
              </button>
            )}
            <button className="assistant-button" onClick={() => nav.open({ type: 'assistant' })}>
              <MessageCircle size={17} />
              <span>助手</span>
            </button>
          </div>
        </header>
        <main className="main-content" aria-label={tabLabels[tab]} key={tab}>
          {tab === 'today' && <TodayPage />}
          {tab === 'tasks' && modules.tasks && <TasksPage />}
          {tab === 'calendar' && modules.calendar && <CalendarPage />}
          {tab === 'ledger' && modules.ledger && <LedgerPage />}
          {tab === 'tutoring' && modules.tutoring && <TutoringPage />}
          {tab === 'fitness' && modules.fitness && <FitnessPage />}
          {tab === 'focus' && modules.focus && <FocusPage />}
          {tab === 'rhythm' && modules.rhythm && <RhythmPage />}
          {tab === 'diary' && modules.diary && <DiaryPage />}
          <p className="page-end">日子有条理，心里有余地。</p>
        </main>
        <div className="floating-bars">
          {showAssistantBar && (
            <div className="assistant-running-bar" role="status">
              <span className="loading-dot" />
              <span>{session.progress || '助手正在处理…'}</span>
              <button type="button" onClick={() => nav.open({ type: 'assistant' })}>
                查看
              </button>
              <button type="button" onClick={session.stop}>
                停止
              </button>
            </div>
          )}
          {showFocusBar && focus.current && <FocusBar />}
        </div>
        {activeModules.length > 0 && (
          <nav className="bottom-nav module-nav" aria-label="主要导航">
            {layout.visible.map(item => (
              <NavButton
                key={item}
                tab={item}
                active={tab === item}
                onClick={() => nav.setTab(item)}
              />
            ))}
            {layout.overflow.length > 0 && (
              <button
                className={inOverflow ? 'active' : ''}
                aria-current={inOverflow ? 'page' : undefined}
                onClick={() => nav.open({ type: 'more' })}
              >
                <Ellipsis size={22} strokeWidth={inOverflow ? 2.4 : 1.8} />
                <span>更多</span>
              </button>
            )}
          </nav>
        )}
      </div>
      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button aria-label="关闭提示" onClick={app.clearNotice}>
            <X size={15} />
          </button>
        </div>
      )}
      {overlay?.type === 'quick' && <QuickAddSheet />}
      {overlay?.type === 'record' && (
        <RecordEditorSheet kind={overlay.kind} record={overlay.record} />
      )}
      {overlay?.type === 'more' && <MoreSheet tabs={layout.overflow} />}
      {overlay?.type === 'import' && <ImportSheet data={overlay.data} />}
      {overlay?.type === 'settings' && <SettingsScreen />}
      {overlay?.type === 'assistant' && <AssistantScreen />}
      {focus.immersive && modules.focus && <FocusImmersive />}
      <AnchorPopup />
    </div>
  );
}

function NavButton({ tab, active, onClick }: { tab: Tab; active: boolean; onClick: () => void }) {
  const Icon = navIcons[tab];
  return (
    <button
      className={active ? 'active' : ''}
      aria-current={active ? 'page' : undefined}
      aria-label={tab === 'today' ? '回到今天' : undefined}
      onClick={onClick}
    >
      <Icon size={22} strokeWidth={active ? 2.4 : 1.8} />
      <span>{tabLabels[tab]}</span>
    </button>
  );
}

function FocusBar() {
  const focus = useFocus();
  const current = focus.current!;
  const status = focusStatus(current, focus.now);
  const remaining = Math.max(0, current.targetSeconds - focusSeconds(current, focus.now));
  const detail =
    status === 'scheduled'
      ? `${new Date(current.segments[0].start).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} 开始`
      : status === 'paused'
        ? `已暂停 · 剩余 ${formatFocus(remaining)}`
        : `剩余 ${formatFocus(remaining)}`;
  return (
    <div className="focus-bar">
      <button
        type="button"
        className="focus-bar-main"
        onClick={focus.openImmersive}
        aria-label={`打开沉浸时钟：${current.title}`}
      >
        <i className={status === 'active' ? 'focus-pulse' : ''} aria-hidden="true" />
        <span>
          <strong>{current.title}</strong>
          <small className="num">{detail}</small>
        </span>
      </button>
      {status !== 'scheduled' && (
        <button
          type="button"
          className="focus-bar-control"
          disabled={focus.busy}
          aria-label={status === 'paused' ? '继续专注' : '暂停专注'}
          onClick={() =>
            void focus.act(() => focus.command(status === 'paused' ? 'resume' : 'pause'))
          }
        >
          {status === 'paused' ? (
            <Play size={18} fill="currentColor" />
          ) : (
            <Pause size={18} fill="currentColor" />
          )}
        </button>
      )}
      {status === 'scheduled' && (
        <button
          type="button"
          className="focus-bar-control"
          disabled={focus.busy}
          aria-label="取消预约"
          onClick={() => void focus.act(() => focus.command('cancel'))}
        >
          <Square size={16} />
        </button>
      )}
    </div>
  );
}
