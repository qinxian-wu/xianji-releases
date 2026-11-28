import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { databaseSchema, emptyDatabase } from '../domain/domain';
import type { Database } from '../domain/domain';
import { aiConfigSchema, parseSavedAiConfig } from '../assistant/providers';
import type { AiConfig } from '../assistant/providers';
import { ratesSchema } from '../assistant/billing';
import type { RateOverrides } from '../assistant/billing';
import { syncReminders } from '../native/reminders';
import { preserveBeforeWrite } from './recovery';
import { migrateTutoringSourceName } from '../domain/tutoringSources';
import { version } from '../../package.json';
import { migrateRhythm } from '../domain/rhythm';

const DATA_KEY = 'daylist.database.v1';
// Only the JS write pipeline edits this key on Android. Browser tabs keep reading it afresh.
let nativeStored: string | null | undefined;
export async function loadDatabase(): Promise<Database> {
  const { value } = await Preferences.get({ key: DATA_KEY });
  nativeStored = value;
  const seen = await Preferences.get({ key: 'daylist.dataAppVersion' });
  if (value !== null && seen.value !== version) {
    try {
      await preserveBeforeWrite(value, '升级前备份', true);
      await Preferences.set({ key: 'daylist.dataAppVersion', value: version });
    } catch {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('daylist:backup-failed'));
    }
  }
  if (value === null) return migrateRhythm({ ...emptyDatabase(), tutoringSourceNameUpdated: true });
  const db = databaseSchema.parse(JSON.parse(value));
  const sourceMigrated = migrateTutoringSourceName(db);
  const migrated = migrateRhythm(sourceMigrated);
  if (migrated !== db) {
    await preserveBeforeWrite(
      value,
      sourceMigrated !== db ? '接单来源更名前备份' : '生活节律迁移前备份',
      true,
    );
    const migratedText = JSON.stringify(migrated);
    await Preferences.set({ key: DATA_KEY, value: migratedText });
    nativeStored = migratedText;
  }
  return migrated;
}
export async function loadOriginalDatabaseText() {
  return (await Preferences.get({ key: DATA_KEY })).value;
}
export async function persistDatabase(db: Database, reason = '修改记录') {
  const value = JSON.stringify(databaseSchema.parse(db));
  const previous =
    Capacitor.isNativePlatform() && nativeStored !== undefined
      ? { value: nativeStored }
      : await Preferences.get({ key: DATA_KEY });
  if (previous.value === value) return;
  await preserveBeforeWrite(previous.value, `${reason}前备份`, /删除|恢复|导入|撤销/.test(reason));
  await Preferences.set({ key: DATA_KEY, value });
  nativeStored = value;
  await syncReminders(db).catch(() => {
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event('daylist:reminder-sync-failed'));
  });
}
export async function loadAiConfig(): Promise<AiConfig> {
  const [saved, legacy] = await Promise.all([
    Preferences.get({ key: 'daylist.ai.v2' }),
    Preferences.get({ key: 'daylist.model' }),
  ]);
  return parseSavedAiConfig(saved.value, legacy.value);
}
export async function persistAiConfig(config: AiConfig) {
  await Preferences.set({
    key: 'daylist.ai.v2',
    value: JSON.stringify(aiConfigSchema.parse(config)),
  });
}
export async function loadRates(): Promise<RateOverrides> {
  const { value } = await Preferences.get({ key: 'daylist.rates.v1' });
  return value === null ? {} : ratesSchema.parse(JSON.parse(value));
}
export async function persistRates(rates: RateOverrides) {
  await Preferences.set({
    key: 'daylist.rates.v1',
    value: JSON.stringify(ratesSchema.parse(rates)),
  });
}
