import { useState } from 'react';
import type { Database } from '../../domain/domain';
import { changeTitle, operationLabels } from '../../domain/operations';

export function OperationHistorySettings({
  db,
  disabled,
  revert,
  ids,
  expanded = false,
}: {
  db: Database;
  disabled: boolean;
  revert: (id: string) => Promise<void>;
  ids?: string[];
  expanded?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null),
    [error, setError] = useState(''),
    [limit, setLimit] = useState(20);
  const operations = (db.operationHistory ?? []).filter(item => !ids || ids.includes(item.id));
  return (
    <details className="operation-settings disclosure" open={expanded || undefined}>
      <summary>
        操作记录与单独撤销 <small>{operations.length} 次</small>
      </summary>
      <p className="field-hint">
        选中一次操作单独撤销，保留之后的无关记录。关联课时、收款与账目一起处理；目标后来被修改或产生新关联时会提示冲突。最近
        200 次、最多 3MB，从本版本开始记录；不含聊天、Key 或设备设置。
      </p>
      {operations.slice(0, limit).map(item => (
        <details className="operation-item" key={item.id} data-operation-id={item.id}>
          <summary>
            <strong>{item.label}</strong>
            <span className="operation-targets">
              {[...new Set(item.changes.map(changeTitle))].slice(0, 3).join('、')}
            </span>
            <small>
              {new Date(item.at).toLocaleString('zh-CN')} ·{' '}
              {item.state === 'undone'
                ? '已撤销'
                : item.unavailable
                  ? '仅保留摘要'
                  : `${item.changes.length} 处记录变化`}
            </small>
          </summary>
          {item.changes.map(change => (
            <p key={`${change.area}:${change.id}`}>
              {change.before === null ? '新增' : change.after === null ? '删除' : '修改'}
              {operationLabels[change.area]} · {changeTitle(change)}
            </p>
          ))}
          {item.unavailable && <p className="field-hint">{item.unavailable}</p>}
          {item.state === 'applied' &&
            !item.unavailable &&
            (selected === item.id ? (
              <div className="operation-confirm">
                <p>只撤销上面这次操作。后续无关记录保留；如存在冲突，将不作更改。</p>
                <button
                  className="primary-button"
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    setError('');
                    void revert(item.id)
                      .then(() => setSelected(null))
                      .catch(e =>
                        setError(e instanceof Error ? e.message : '撤销未能保存，请重试'),
                      );
                  }}
                >
                  确认仅撤销这次操作
                </button>
                <button
                  className="text-button"
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelected(null)}
                >
                  取消撤销
                </button>
              </div>
            ) : (
              <button
                className="text-button"
                type="button"
                disabled={disabled}
                onClick={() => {
                  setSelected(item.id);
                  setError('');
                }}
              >
                撤销此次操作
              </button>
            ))}
        </details>
      ))}
      {!operations.length && (
        <p className="field-hint">
          还没有本版本记录的操作。旧版历史无法补出可靠的逐项差异；恢复旧备份仍会替换全部记录。
        </p>
      )}
      {operations.length > limit && (
        <button className="text-button" type="button" onClick={() => setLimit(limit + 20)}>
          显示更多操作
        </button>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
