import { useEffect, useState } from 'react';
import { ChoicePicker } from '../../ui/ChoicePicker';
import type { CalendarCardMode, TaskCardMode } from '../../native/reminders';
import { Bell } from 'lucide-react';
import type { Database } from '../../domain/domain';
import { Reminders, remindersAvailable, syncReminders } from '../../native/reminders';
import type { ReminderStatus } from '../../native/reminders';
export function ReminderSettings({ db, disabled = false }: { db: Database; disabled?: boolean }) {
  const [status, setStatus] = useState<ReminderStatus>({ granted: false, enabled: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const refresh = () => {
      if (remindersAvailable())
        void Reminders.getStatus()
          .then(setStatus)
          .catch(() => setError('通知状态读取失败'));
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  async function toggle() {
    if (disabled || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await (status.enabled ? Reminders.disable() : Reminders.enable());
      setStatus(next);
      if (next.enabled) await syncReminders(db);
      else if (!status.enabled) setError('尚未允许通知，请在系统设置中开启');
    } catch {
      setError('提醒设置未完成，请重试');
    } finally {
      setBusy(false);
    }
  }
  async function changeCards(mode: CalendarCardMode) {
    if (disabled || busy) return;
    setBusy(true);
    setError('');
    try {
      await syncReminders(db);
      setStatus(await Reminders.calendarMode({ mode }));
    } catch {
      setError('日程通知卡未完成设置，请重试');
    } finally {
      setBusy(false);
    }
  }
  async function changeTasks(mode: TaskCardMode) {
    if (disabled || busy) return;
    setBusy(true);
    setError('');
    try {
      await syncReminders(db);
      setStatus(await Reminders.taskMode({ mode }));
    } catch {
      setError('任务通知卡未完成设置，请重试');
    } finally {
      setBusy(false);
    }
  }
  async function restoreTasks() {
    if (disabled || busy) return;
    setBusy(true);
    setError('');
    try {
      await syncReminders(db);
      setStatus(await Reminders.restoreTaskCard());
    } catch {
      setError('无法重新显示任务通知卡，请重试');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <div className="setting-section-title">
        <Bell size={19} />
        <h3>通知与到期提醒</h3>
      </div>
      <p className="settings-description">
        在任务或日程编辑页填写提醒时间。允许通知后，即使关闭应用也由系统调度；省电模式可能延迟。重启手机会重新安排未到期提醒，强行停止应用后须重新打开。
      </p>
      <button
        type="button"
        className="setting-action"
        disabled={busy || disabled || !remindersAvailable()}
        onClick={() => void toggle()}
      >
        <span>{status.enabled ? '关闭本机提醒' : '开启本机提醒'}</span>
      </button>
      {remindersAvailable() && (
        <button
          type="button"
          className="text-button"
          disabled={disabled || busy}
          onClick={() =>
            void Reminders.openSettings().catch(() => setError('无法打开系统通知设置'))
          }
        >
          系统通知设置
        </button>
      )}
      {remindersAvailable() && (
        <div className="calendar-card-settings">
          <ChoicePicker
            label="日程通知卡"
            value={status.calendarMode ?? 'off'}
            disabled={busy || disabled}
            onChange={value => void changeCards(value as CalendarCardMode)}
            options={[
              { id: 'off', label: '关闭通知卡' },
              {
                id: 'today',
                label: '今天未结束的日程',
                subtitle: '当天显示，跨天进行中的日程也包含',
              },
              {
                id: 'always',
                label: '创建后显示接下来的日程',
                subtitle: '合并为一张卡，展开显示前4项',
              },
            ]}
          />
          <p className="field-hint">
            需开启本机提醒并允许通知。通知卡静音保留，点击查看日程；结束、修改、删除或关闭日程模块后更新。「收起」仅隐藏当前卡片，新日程或时段变化时会再次显示；系统省电可能延迟更新。Android
            14及以上还可手动划走。锁屏内容由系统隐私设置决定。
          </p>
          {status.calendarMode && status.calendarMode !== 'off' && (
            <>
              <button
                type="button"
                className="text-button"
                disabled={busy || disabled || !status.enabled}
                onClick={() =>
                  void Reminders.restoreCalendarCard()
                    .then(setStatus)
                    .catch(() => setError('无法重新显示通知卡'))
                }
              >
                重新显示已收起的日程卡
              </button>
              {!status.enabled && (
                <p className="field-hint">先点击上方「开启本机提醒」，才能显示通知卡。</p>
              )}
              {status.enabled && status.cardsGranted === false && (
                <p className="error-text">日程通知卡通道或通知权限已关闭，请打开系统通知设置。</p>
              )}
            </>
          )}
        </div>
      )}
      {remindersAvailable() && (
        <div className="calendar-card-settings task-card-settings">
          <ChoicePicker
            label="任务通知卡"
            value={status.taskMode ?? 'off'}
            disabled={busy || disabled}
            onChange={value => void changeTasks(value as TaskCardMode)}
            options={[
              { id: 'off', label: '关闭通知卡' },
              {
                id: 'today',
                label: '今天截止的待办',
                subtitle: '未完成任务合并一张卡，重要任务优先显示',
              },
            ]}
          />
          <p className="field-hint">
            显示截止日期为今天、尚未完成的任务，无需另设提醒时间；无日期、已过期和未来任务不在今日卡中。与日程卡独立，可同时开启。展开显示前4项，点击查看今日待办；完成、改期、删除或关闭任务模块后更新，全部完成后收起。
          </p>
          {status.taskMode === 'today' && (
            <>
              <button
                type="button"
                className="text-button"
                disabled={busy || disabled || !status.enabled}
                onClick={() => void restoreTasks()}
              >
                重新显示已收起的任务卡
              </button>
              {!status.enabled && (
                <p className="field-hint">先点击上方「开启本机提醒」，并在功能模块中开启任务。</p>
              )}
              {status.enabled && status.taskCardsGranted === false && (
                <p className="error-text">任务通知卡通道或通知权限已关闭，请打开系统通知设置。</p>
              )}
            </>
          )}
          <p className="field-hint">
            「收起」不删除任务；今日任务变化或跨天后会更新，无关记录保存不重复弹出。卡片静音显示，系统省电可能延迟；强行停止应用后需重新打开。锁屏内容由系统隐私设置决定。
          </p>
        </div>
      )}
      {status.enabled && !status.granted && (
        <p className="error-text">系统通知权限或提醒通道已关闭，请在系统设置中开启。</p>
      )}
      {!remindersAvailable() && <p className="field-hint">通知功能在安卓 App 中使用。</p>}
      {disabled && (
        <p className="field-hint">请先退出示例或等待当前操作完成，再调整提醒；已有提醒保持不变。</p>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
