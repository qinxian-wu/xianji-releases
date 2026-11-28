import { useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, Coffee, Sparkles } from 'lucide-react';
import { version } from '../../../package.json';
import { databaseSchema } from '../../domain/domain';
import { useApp } from '../../app/AppContext';
import { useNavigation } from '../../app/NavigationContext';
import { exportBackup } from '../../data/backup';
import { Screen } from '../../ui/Screen';
import { useAssistantSession } from '../assistant/AssistantSession';
import { GuideSettings } from '../guide/GuideSettings';
import { DiaryStudioSheet } from '../diary/DiaryStudioSheet';
import { ModuleSettings } from './ModuleSettings';
import { AppearanceSettings } from './AppearanceSettings';
import { ReminderSettings } from './ReminderSettings';
import { AssistantSettings } from './AssistantSettings';
import { PersonalRuleSettings } from './PersonalRuleSettings';
import { HistorySettings } from './HistorySettings';
import { IssueReportsSettings } from './IssueReportsSettings';
import { CategorySettings } from './CategorySettings';
import { OperationHistorySettings } from './OperationHistorySettings';
import { RecoverySettings } from './RecoverySettings';
import { WeeklyBackupSettings } from './WeeklyBackupSettings';
import { AboutSettings } from './AboutSettings';
import './settings.css';
import { AnchorFrequency } from '../rhythm/Anchors';

type SettingsGroup = 'all' | 'nav' | 'ai' | 'data';

export function SettingsScreen() {
  const app = useApp();
  const { db, realDb, modules, busy, demo } = app;
  const nav = useNavigation();
  const session = useAssistantSession();
  const fileInput = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<SettingsGroup>('all');
  const [diaryStudio, setDiaryStudio] = useState(false);
  const show = (g: Exclude<SettingsGroup, 'all'>) => group === 'all' || group === g;
  const restore = (label: string) => async (data: typeof db) => {
    await app.mutate(async () => {
      await app.commit(data, label);
      app.emit({ type: 'reset-conversation' });
    });
  };
  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > 100000000) throw new Error('文件超过 100MB，请选择弦记导出的 JSON 备份');
      const data = databaseSchema.parse(JSON.parse(await file.text()));
      nav.open({ type: 'import', data });
    } catch {
      app.notify('备份格式不正确，未修改现有数据');
    }
    if (fileInput.current) fileInput.current.value = '';
  }
  return (
    <Screen title="设置" close={nav.close} className="settings-screen">
      <div className="settings-content">
        <div className="segmented settings-group-tabs" role="tablist" aria-label="设置分组">
          {(
            [
              ['all', '全部'],
              ['nav', '导航外观'],
              ['ai', 'AI 与性格'],
              ['data', '数据记录'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={group === id}
              className={group === id ? 'selected' : ''}
              onClick={() => setGroup(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {group === 'all' && <GuideSettings />}

        {show('nav') && (
          <>
            <section className="settings-group">
              <ModuleSettings
                modules={modules}
                busy={busy || demo}
                onChange={app.changeModules}
                pinned={app.navPins}
                onPinsChange={app.changeNavPins}
              />
            </section>

            <section className="settings-group">
              <AppearanceSettings />
              <AnchorFrequency />
            </section>

            <section className="settings-group">
              <ReminderSettings db={realDb} disabled={busy || demo} />
            </section>
          </>
        )}

        {show('ai') && (
          <section className="settings-group">
            <AssistantSettings
              config={app.aiConfig}
              apiKey={app.apiKey}
              busy={busy}
              rates={app.rates}
              onRatesChange={app.saveRates}
              onSave={async (config, key, remember) => {
                await app.saveAssistantSettings(config, key, remember);
                nav.close();
              }}
            />
            <div className="settings-stack">
              <button type="button" className="setting-action" onClick={() => setDiaryStudio(true)}>
                <Sparkles size={18} />
                <span>日记性格、成篇规则与表达记忆</span>
                <ChevronRight size={16} />
              </button>
              <PersonalRuleSettings disabled={busy || demo || session.running} />
              <HistorySettings busy={busy || session.running} onClear={session.newConversation} />
              <IssueReportsSettings disabled={busy} apiKey={app.apiKey} />
            </div>
          </section>
        )}

        {show('data') && (
          <section className="settings-group">
            <div className="setting-section-title">
              <h3>我的数据</h3>
            </div>
            <p className="settings-description">
              记录只保存在这台设备。换机或卸载前请先导出备份。备份包含全部模块的记录、分类和常用模板，不含
              Key、通用助手对话、背景图片和通知设置。生活节律、日记、快照及日记内 AI
              对话包含在数据备份中。
            </p>
            <div className="settings-stack">
              <CategorySettings
                modules={modules}
                db={db}
                busy={busy || demo}
                onSave={async data => {
                  await app.mutate(() => app.commit(data, '已保存分类'));
                }}
              />
              <OperationHistorySettings
                db={db}
                disabled={busy || demo}
                revert={id => app.undoOperation(id)}
              />
              <RecoverySettings disabled={busy || demo} restore={restore('恢复自动备份')} />
              <WeeklyBackupSettings disabled={busy || demo} restore={restore('恢复周备份')} />
            </div>
            <div className="settings-actions">
              <button
                className="setting-action"
                disabled={busy || demo}
                onClick={() => void exportBackup(db).catch(() => app.notify('导出未完成，请重试'))}
              >
                <ArrowDownToLine size={18} />
                <span>导出数据备份</span>
                <ChevronRight size={16} />
              </button>
              <button
                className="setting-action"
                disabled={busy || demo}
                onClick={() => fileInput.current?.click()}
              >
                <ArrowUpFromLine size={18} />
                <span>从备份恢复</span>
                <ChevronRight size={16} />
              </button>
              <input
                hidden
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                onChange={e => void importFile(e.target.files?.[0])}
              />
              <button
                className="setting-action"
                disabled={busy}
                onClick={() => {
                  if (demo) app.stopDemo();
                  else app.startDemo();
                  nav.close();
                }}
              >
                <Coffee size={18} />
                <span>{demo ? '退出示例体验' : '看看示例数据'}</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </section>
        )}

        <section className="settings-group">
          <AboutSettings />
          <p className="version-note">弦记 {version} · 开发者 琴弦</p>
        </section>
      </div>
      {diaryStudio && <DiaryStudioSheet close={() => setDiaryStudio(false)} />}
    </Screen>
  );
}
