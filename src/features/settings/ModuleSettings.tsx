import { Layers } from 'lucide-react';
import { useState } from 'react';
import { MAX_PINNED_TABS, navLayout } from '../../app/navItems';
import { tabLabels } from '../../app/NavigationContext';
import { moduleIds, moduleLabels } from '../../domain/modules';
import type { ModuleId, Modules } from '../../domain/modules';

const descriptions = {
  rhythm: '纸条、财务进度、一周节律与温和回血',
  diary: '本地日记、节律快照与 AI 记忆梳理',
  tasks: '待办清单、分类与重复任务',
  calendar: '时间安排、日历与日程提醒',
  ledger: '收支记录、分类与周期统计',
  tutoring: '辅导档案、排课、课时与收款',
  fitness: '运动库、训练计划、组次与统计',
  focus: '专注倒计时、学习分类与时间统计',
};
export function ModuleSettings({
  modules,
  busy,
  onChange,
  pinned = [],
  onPinsChange,
}: {
  modules: Modules;
  busy: boolean;
  onChange: (value: Modules) => Promise<void>;
  pinned?: ModuleId[];
  onPinsChange?: (next: ModuleId[]) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  const enabled = moduleIds.filter(id => modules[id]);
  const layout = navLayout(enabled, pinned);
  async function toggle(id: (typeof moduleIds)[number]) {
    setSaving(true);
    setError('');
    try {
      await onChange({ ...modules, [id]: !modules[id] });
    } catch {
      setError('模块设置未保存，请重试');
    } finally {
      setSaving(false);
    }
  }
  async function togglePin(id: ModuleId) {
    const clean = pinned.filter(x => modules[x]);
    const next = clean.includes(id)
      ? clean.filter(x => x !== id)
      : clean.length >= MAX_PINNED_TABS
        ? [...clean.slice(1), id]
        : [...clean, id];
    await savePins(next);
  }
  async function savePins(next: ModuleId[]) {
    if (!onPinsChange) return;
    setSaving(true);
    setError('');
    try {
      await onPinsChange(next);
    } catch {
      setError('底栏快捷位设置未保存，请重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="module-settings">
      <div className="setting-section-title">
        <Layers size={19} />
        <h3>功能模块</h3>
      </div>
      <p className="settings-description">
        按需开启，底部导航随之调整。关闭会隐藏入口并暂停该模块的助手操作与提醒，已有记录保留。
      </p>
      <div className="module-switches">
        {moduleIds.map(id => (
          <button
            key={id}
            type="button"
            role="switch"
            aria-checked={modules[id]}
            aria-label={`${moduleLabels[id]}模块`}
            disabled={busy || saving}
            onClick={() => void toggle(id)}
          >
            <span>
              <strong>{moduleLabels[id]}</strong>
              <small>{descriptions[id]}</small>
            </span>
            <span className="module-switch-track" aria-hidden="true">
              <i />
            </span>
          </button>
        ))}
      </div>
      {onPinsChange && enabled.length > 0 && (
        <div className="nav-pins-box">
          <div className="nav-pins-head">
            <strong>底栏常驻快捷位（最多置顶 {MAX_PINNED_TABS} 个）</strong>
            {pinned.length > 0 && (
              <button
                type="button"
                className="text-button"
                disabled={busy || saving}
                onClick={() => void savePins([])}
              >
                恢复默认
              </button>
            )}
          </div>
          <p className="field-hint">
            当前底栏：{layout.visible.map(t => tabLabels[t]).join(' · ')}
            {layout.overflow.length > 0 ? ' · 更多' : ''}
          </p>
          <div className="nav-pin-chips" role="group" aria-label="自定义底栏常驻模块">
            {enabled.map(id => {
              const isPinned = pinned.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isPinned}
                  className={isPinned ? 'is-pinned' : ''}
                  disabled={busy || saving}
                  onClick={() => void togglePin(id)}
                >
                  {tabLabels[id]}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <p className="field-hint">
        家教收款与账本保持关联：关闭记账时仍可登记辅导到账，重新开启后可查看完整收支。模块开关保存在本机。
      </p>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
