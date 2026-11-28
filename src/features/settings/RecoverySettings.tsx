import { useEffect, useState } from 'react';
import type { Database } from '../../domain/domain';
import { listRecovery, readRecovery } from '../../data/recovery';
import type { RecoveryItem } from '../../data/recovery';

export function RecoverySettings({
  restore,
  disabled,
}: {
  restore: (db: Database) => Promise<void>;
  disabled: boolean;
}) {
  const [items, setItems] = useState<RecoveryItem[]>([]);
  const [selected, setSelected] = useState<{ item: RecoveryItem; db: Database } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void listRecovery()
      .then(setItems)
      .catch(() => setError('备份目录读取失败，原文件仍保留'));
  }, []);
  async function inspect(item: RecoveryItem) {
    setLoading(true);
    setError('');
    try {
      setSelected({ item, db: await readRecovery(item.id) });
    } catch {
      setError('这份备份无法恢复，请选择其他备份或导入已导出的文件');
    } finally {
      setLoading(false);
    }
  }
  return (
    <details className="recovery-settings disclosure">
      <summary>
        自动备份与恢复 <small>{items.length} 份</small>
      </summary>
      <p className="field-hint">
        每天首次修改前自动备份；删除、恢复与升级前额外保存，保留最近 12
        份。仅在本机，卸载或清除数据会一并删除；换机前请导出文件。
      </p>
      {items.map(item => (
        <button
          type="button"
          className="setting-action"
          key={item.id}
          disabled={disabled || loading}
          onClick={() => void inspect(item)}
        >
          <span>
            {item.reason}
            <small>
              {new Date(item.at).toLocaleString('zh-CN')} ·{' '}
              {item.tasks + item.events + item.transactions} 条公共记录 · {item.tutoringProjects}{' '}
              份辅导档案
            </small>
          </span>
        </button>
      ))}
      {!items.length && <p className="field-hint">开始修改已有记录后，将自动生成备份。</p>}
      {selected && (
        <div className="recovery-confirm">
          <strong>恢复前请核对</strong>
          <p>
            {selected.db.tasks.length} 项任务、{selected.db.events.length} 项日程、
            {selected.db.transactions.length} 笔收支、{selected.db.tutoring.projects.length}{' '}
            份辅导档案、{selected.db.tutoring.sessions.length} 项辅导、
            {selected.db.tutoring.payments.length} 笔辅导收款、{selected.db.workouts.length}{' '}
            次训练、{selected.db.exerciseCatalog.length} 个个人运动项目、
            {selected.db.focusSessions.length} 次专注、{selected.db.focusTemplates.length}{' '}
            个常用计时。将替换当前全部记录；当前内容会先另存备份。
          </p>
          <button
            className="primary-button"
            disabled={disabled || loading}
            onClick={() => {
              setLoading(true);
              setError('');
              void restore(selected.db)
                .then(() => {
                  setSelected(null);
                  return listRecovery().then(setItems);
                })
                .catch(() => setError('恢复失败，未完成替换，请重试'))
                .finally(() => setLoading(false));
            }}
          >
            确认替换当前记录
          </button>
          <button className="text-button" disabled={loading} onClick={() => setSelected(null)}>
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
