import { useState, useSyncExternalStore } from 'react';
import { Moon } from 'lucide-react';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { getThemeMode, saveThemeMode, subscribeTheme } from '../../app/appearance';
import type { ThemeMode } from '../../app/appearance';

export function AppearanceSettings() {
  const mode = useSyncExternalStore(subscribeTheme, getThemeMode);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function change(value: string) {
    setSaving(true);
    setError('');
    try {
      await saveThemeMode(value as ThemeMode);
    } catch {
      setError('外观设置未完全应用，请重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="appearance-settings">
      <div className="setting-section-title">
        <Moon size={19} />
        <h3>外观</h3>
      </div>
      <ChoicePicker
        label="外观模式"
        value={mode}
        disabled={saving}
        onChange={value => void change(value)}
        options={[
          { id: 'system', label: '跟随系统', subtitle: '随手机的深色模式自动切换' },
          { id: 'light', label: '浅色', subtitle: '明亮、清爽' },
          { id: 'dark', label: '深色', subtitle: '夜间使用更柔和' },
        ]}
      />
      <p className="appearance-hint">选择后立即生效，重启和更新后保留。</p>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
