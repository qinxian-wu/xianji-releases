import { DraftForm } from '../../ui/draftState';
import { useState } from 'react';
import type { Database } from '../../domain/domain';
import { Sheet } from '../../ui/Sheet';
import { errorText } from '../../ui/feedback';
import {
  removeTutoringSource,
  renameTutoringSource,
  tutoringSources,
} from '../../domain/tutoringSources';

export function TutoringSourcesSettings({
  db,
  busy,
  onSave,
}: {
  db: Database;
  busy: boolean;
  onSave: (next: Database, label: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null),
    [draft, setDraft] = useState(''),
    [removing, setRemoving] = useState(''),
    [error, setError] = useState('');
  const names = tutoringSources(db);
  const used = (name: string) => db.tutoring.projects.filter(p => p.organization === name).length;
  const merging = editing !== null && draft.trim() !== editing && names.includes(draft.trim());
  async function save() {
    try {
      if (editing === null) return;
      await onSave(
        renameTutoringSource(db, editing, draft),
        `${merging ? '已合并' : '已修改'}接单来源 · ${editing} → ${draft.trim()}`,
      );
      setEditing(null);
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function remove(name: string) {
    try {
      await onSave(removeTutoringSource(db, name), `已删除接单来源 · ${name}`);
      setRemoving('');
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <details className="tutoring-source-settings disclosure">
      <summary>
        管理接单来源 <small>改名、合并或删除</small>
      </summary>
      <p className="field-hint">
        改名会同步关联档案；改成已有名称会合并来源。课时、收款和账目保持。有关联档案的来源需先合并，不能直接删除。
      </p>
      {names.map(name => (
        <div className="tutoring-source-row" key={name}>
          <span>
            {name}
            <small>{used(name)} 份档案</small>
          </span>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => {
              setEditing(name);
              setDraft(name);
              setError('');
            }}
          >
            编辑
          </button>
          <button
            type="button"
            className="text-button"
            disabled={busy || used(name) > 0}
            onClick={() => {
              setRemoving(name);
              setError('');
            }}
          >
            删除
          </button>
          {removing === name && (
            <div>
              <p>仅删除未使用的来源「{name}」？</p>
              <button type="button" disabled={busy} onClick={() => void remove(name)}>
                确认删除来源
              </button>
              <button type="button" disabled={busy} onClick={() => setRemoving('')}>
                取消
              </button>
            </div>
          )}
        </div>
      ))}
      {error && editing === null && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {editing !== null && (
        <Sheet title="编辑接单来源" protectChanges saving={busy} close={() => setEditing(null)}>
          <DraftForm
            className="record-form"
            onSubmit={e => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              来源名称
              <input
                aria-label="来源名称"
                name="sourceName"
                value={draft}
                maxLength={160}
                required
                disabled={busy}
                onChange={e => setDraft(e.target.value)}
              />
            </label>
            <p className="field-hint">
              {merging
                ? `将「${editing}」并入「${draft.trim()}」，同步 ${used(editing)} 份档案。`
                : `同步修改 ${used(editing)} 份档案的来源。`}
              已有课时和收款保留；保存后可在操作记录单独撤销。
            </p>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className="primary-button"
              disabled={busy || !draft.trim() || draft.trim() === editing}
            >
              {merging ? '保存并合并来源' : '保存来源名称'}
            </button>
          </DraftForm>
        </Sheet>
      )}
    </details>
  );
}
