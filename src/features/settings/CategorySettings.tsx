import { defaultModules, kindModule } from '../../domain/modules';
import type { Modules } from '../../domain/modules';
import { useEffect, useState } from 'react';
import { addCategory } from '../../domain/categories';
import type { Database } from '../../domain/domain';
import { ChoicePicker } from '../../ui/ChoicePicker';
export type CategoryKind = 'task' | 'event' | 'expense' | 'income';
export function CategorySettings({
  db,
  busy,
  onSave,
  modules = defaultModules,
}: {
  modules?: Modules;
  db: Database;
  busy: boolean;
  onSave: (db: Database) => Promise<void>;
}) {
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const choices = (
    [
      { id: 'expense', label: '支出' },
      { id: 'income', label: '收入' },
      { id: 'task', label: '任务' },
      { id: 'event', label: '日程' },
    ] as const
  ).filter(c => modules[kindModule(c.id)!]);
  useEffect(() => {
    if (!choices.some(c => c.id === kind) && choices.length) setKind(choices[0].id);
  }, [modules, kind]);
  if (!choices.length) return null;
  async function save() {
    setSaving(true);
    setStatus('');
    try {
      await onSave(addCategory(db, kind, name));
      setName('');
      setStatus('分类已保存，没有记录也可以选择');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="category-settings disclosure">
      <summary>添加自定义分类</summary>
      <ChoicePicker
        label="分类用途"
        value={kind}
        disabled={busy || saving}
        onChange={value => setKind(value as CategoryKind)}
        options={choices}
      />
      <label>
        分类名称
        <input
          aria-label="新分类名称"
          value={name}
          maxLength={30}
          onChange={e => setName(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="setting-action"
        disabled={busy || saving || !name.trim()}
        onClick={() => void save()}
      >
        保存分类
      </button>
      {status && (
        <p role="status" className="field-hint">
          {status}
        </p>
      )}
    </details>
  );
}
