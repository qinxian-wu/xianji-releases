import { useState } from 'react';
import { Check, Undo2 } from 'lucide-react';
import type { Operation } from '../../domain/operationSchema';
import { changeTitle } from '../../domain/operations';

export function ChatOperations({
  ids,
  operations = [],
  disabled,
  revert,
  heading = true,
}: {
  ids: string[];
  operations?: Operation[];
  disabled: boolean;
  revert: (id: string) => Promise<void>;
  /** Off when embedded under a reply's result card, which already explains the list. */
  heading?: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ id: string; text: string } | null>(null);
  return (
    <div className="chat-operations" aria-label="本轮操作与撤销">
      {heading && (
        <p className="chat-operations-heading">
          本轮操作 <small>逐笔撤销，其他记录保留</small>
        </p>
      )}
      {ids.map(id => {
        const operation = operations.find(item => item.id === id);
        if (!operation)
          return (
            <p key={id} className="field-hint">
              这笔操作的撤销记录已不在本机保留范围。
            </p>
          );
        return (
          <div key={id} className="chat-operation" data-operation-id={id}>
            <div className="chat-operation-row">
              <span>
                <strong>{operation.label}</strong>
                <small>
                  {[...new Set(operation.changes.map(changeTitle))].slice(0, 3).join('、')}
                </small>
              </span>
              {operation.state === 'undone' ? (
                <span className="chat-operation-done">
                  <Check size={14} />
                  已撤销
                </span>
              ) : (
                !operation.unavailable && (
                  <button
                    className="text-button"
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setSelected(id);
                      setFailure(null);
                    }}
                  >
                    <Undo2 size={14} />
                    撤销
                  </button>
                )
              )}
            </div>
            {operation.unavailable && <p className="field-hint">{operation.unavailable}</p>}
            {selected === id && operation.state === 'applied' && !operation.unavailable && (
              <div className="chat-operation-confirm">
                <p>仅撤销这笔操作及其关联记录；如与后续修改冲突，会保留现状并说明。</p>
                <div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setFailure(null);
                      void revert(id)
                        .then(() => setSelected(null))
                        .catch(error =>
                          setFailure({
                            id,
                            text: error instanceof Error ? error.message : '撤销未能保存，请重试',
                          }),
                        );
                    }}
                  >
                    确认撤销
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setSelected(null);
                      setFailure(null);
                    }}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            {failure?.id === id && (
              <p className="error-text" role="alert">
                {failure.text}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
