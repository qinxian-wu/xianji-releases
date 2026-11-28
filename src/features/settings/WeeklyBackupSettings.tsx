import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { databaseSchema } from '../../domain/domain';
import type { Database } from '../../domain/domain';
type WeeklyItem = {
  id: string;
  at: number;
  reason: string;
  tasks: number;
  events: number;
  transactions: number;
  tutoringProjects: number;
};
type WeeklyStatus = {
  enabled: boolean;
  folderSelected: boolean;
  lastLocalAt: number;
  lastExternalAt: number;
  error: string;
  items: WeeklyItem[];
};
const backup = registerPlugin<{
  getStatus(): Promise<WeeklyStatus>;
  setEnabled(options: { enabled: boolean }): Promise<WeeklyStatus>;
  backupNow(): Promise<WeeklyStatus>;
  chooseFolder(): Promise<WeeklyStatus>;
  forgetFolder(): Promise<WeeklyStatus>;
  readBackup(options: { id: string }): Promise<{ raw: string }>;
}>('WeeklyBackup');
export function WeeklyBackupSettings({
  disabled,
  restore,
}: {
  disabled: boolean;
  restore: (db: Database) => Promise<void>;
}) {
  const [status, setStatus] = useState<WeeklyStatus | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [selected, setSelected] = useState<{ db: Database; item: WeeklyItem } | null>(null);
  const native = Capacitor.isNativePlatform();
  useEffect(() => {
    if (native)
      void backup
        .getStatus()
        .then(setStatus)
        .catch(() => setError('每周备份状态读取失败，请重新打开设置。'));
  }, [native]);
  async function act(work: () => Promise<WeeklyStatus>) {
    setBusy(true);
    setError('');
    try {
      setStatus(await work());
    } catch (e) {
      setError(e instanceof Error ? e.message : '备份操作未完成，请重试');
    } finally {
      setBusy(false);
    }
  }
  async function inspect(item: WeeklyItem) {
    setBusy(true);
    setError('');
    try {
      setSelected({
        item,
        db: databaseSchema.parse(JSON.parse((await backup.readBackup({ id: item.id })).raw)),
      });
    } catch {
      setError('这份备份无法读取或格式不正确，现有记录未修改。');
    } finally {
      setBusy(false);
    }
  }
  const locked = disabled || busy;
  return (
    <details className="weekly-backup-settings recovery-settings disclosure">
      <summary>
        每周备份 <small>{status?.enabled ? '已开启' : '设置与记录'}</small>
      </summary>
      <p className="field-hint">
        每 7 天自动备份，系统可能因省电延后；打开 App 时补做过期备份。本机单独保留最近 8
        份周备份，不占用原有 12 份恢复快照。
      </p>
      {!native && <p className="field-hint">定时后台备份在安卓 App 中提供。</p>}
      {status && (
        <>
          <button
            className="setting-action"
            type="button"
            disabled={locked}
            onClick={() => void act(() => backup.setEnabled({ enabled: !status.enabled }))}
          >
            <span>{status.enabled ? '关闭每周自动备份' : '开启每周自动备份'}</span>
          </button>
          <p className="field-hint">
            本机最近备份：
            {status.lastLocalAt
              ? new Date(status.lastLocalAt).toLocaleString('zh-CN')
              : '尚无，开始保存记录后自动生成'}
            <br />
            独立文件最近备份：
            {status.lastExternalAt
              ? new Date(status.lastExternalAt).toLocaleString('zh-CN')
              : '尚未保存'}
          </p>
          <button
            className="setting-action"
            type="button"
            disabled={locked}
            onClick={() => void act(() => backup.chooseFolder())}
          >
            <span>
              {status.folderSelected ? '更换独立备份文件夹' : '选择独立备份文件夹（推荐）'}
            </span>
          </button>
          <p className="field-hint">
            选一次文件夹，以后每周同时生成 JSON
            文件；本地文件可在卸载后保留，也可自行复制到电脑或网盘。外部文件不自动删除。备份含全部模块业务记录，不含
            API Key 或对话。未选文件夹时仅存 App 内，卸载会丢失。
          </p>
          {status.folderSelected && (
            <button
              className="text-button"
              type="button"
              disabled={locked}
              onClick={() => void act(() => backup.forgetFolder())}
            >
              停止备份到该文件夹（已有文件保留）
            </button>
          )}
          <button
            className="setting-action"
            type="button"
            disabled={locked}
            onClick={() => void act(() => backup.backupNow())}
          >
            <span>{busy ? '处理中…' : '立即备份一次'}</span>
          </button>
          {status.items.map(item => (
            <button
              key={item.id}
              className="setting-action"
              type="button"
              disabled={locked}
              onClick={() => void inspect(item)}
            >
              <span>
                {item.reason}
                <small>
                  {new Date(item.at).toLocaleString('zh-CN')} ·{' '}
                  {item.tasks + item.events + item.transactions} 条公共记录 ·{' '}
                  {item.tutoringProjects} 份辅导档案
                </small>
              </span>
            </button>
          ))}
          {status.error && (
            <p className="error-text" role="alert">
              {status.error}
            </p>
          )}
        </>
      )}
      {selected && (
        <div className="recovery-confirm">
          <strong>恢复周备份前请核对</strong>
          <p>
            {selected.db.tasks.length} 项任务、{selected.db.events.length} 项日程、
            {selected.db.transactions.length} 笔收支、{selected.db.tutoring.projects.length}{' '}
            份辅导档案、{selected.db.tutoring.sessions.length} 项辅导、
            {selected.db.tutoring.payments.length} 笔收款、{selected.db.workouts.length} 次训练、
            {selected.db.exerciseCatalog.length} 个个人运动项目、{selected.db.focusSessions.length}{' '}
            次专注、{selected.db.focusTemplates.length}{' '}
            个常用计时。将替换全部业务记录，当前内容先另存备份。
          </p>
          <button
            className="primary-button"
            disabled={locked}
            onClick={() => {
              setBusy(true);
              setError('');
              void restore(selected.db)
                .then(() => setSelected(null))
                .catch(() => setError('恢复未完成，未替换当前记录。'))
                .finally(() => setBusy(false));
            }}
          >
            确认恢复这份周备份
          </button>
          <button className="text-button" disabled={busy} onClick={() => setSelected(null)}>
            取消
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </details>
  );
}
