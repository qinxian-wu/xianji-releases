import { useState } from 'react';
import type { RefObject } from 'react';
import { useDraftRegistry } from './draftState';

/** Explicit form/feedback state shared by full-screen pages and sheets. */
export function useCloseGuard(
  ref: RefObject<HTMLElement | null>,
  close: () => void,
  { protectChanges = false, saving = false }: { protectChanges?: boolean; saving?: boolean },
) {
  const { registry, drafts } = useDraftRegistry(protectChanges);
  const [confirm, setConfirm] = useState(false);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [saveError, setSaveError] = useState('');
  const values = () => [...drafts.current.values()];
  const requestClose = () => {
    if (saving || savingFeedback || values().some(value => value.saving)) return;
    if (confirm) {
      setConfirm(false);
      return;
    }
    if (values().some(value => value.dirty)) {
      setConfirm(true);
      return;
    }
    close();
  };
  async function saveAndClose() {
    const changed = values().filter(value => value.dirty);
    if (!changed.length || changed.some(value => !value.save)) return;
    setSavingFeedback(true);
    setSaveError('');
    try {
      for (const value of changed) await value.save!();
      close();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      setSavingFeedback(false);
    }
  }
  const changed = values().filter(value => value.dirty);
  const canSave = changed.length > 0 && changed.every(value => !!value.save);
  const panel = confirm ? (
    <div className="discard-confirmation" data-discard-confirmation role="alert">
      <h3>还有内容没有保存</h3>
      <p>继续编辑可以保留刚才填写的内容；放弃后，已有记录保持原样。</p>
      {canSave && (
        <button
          type="button"
          className="primary-button"
          disabled={savingFeedback}
          onClick={() => void saveAndClose()}
        >
          {savingFeedback ? '正在保存…' : '保存并关闭'}
        </button>
      )}
      {saveError && (
        <p className="error-text" role="alert">
          {saveError}。内容仍在，未关闭页面。
        </p>
      )}
      <button
        type="button"
        className="primary-button"
        disabled={savingFeedback}
        data-continue-editing
        onClick={() => {
          setConfirm(false);
          setSaveError('');
          requestAnimationFrame(() => ref.current?.focus());
        }}
      >
        继续编辑
      </button>
      <button
        type="button"
        className="text-button discard-button"
        disabled={savingFeedback}
        onClick={close}
      >
        放弃更改
      </button>
    </div>
  ) : null;
  return { confirm, requestClose, panel, registry };
}
