import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { z } from 'zod';
import { databaseSchema, localDay, newId } from '../domain/domain';

const indexKey = 'daylist.recovery.v1';
const itemSchema = z.object({
  id: z.string().uuid(),
  at: z.string(),
  reason: z.string(),
  tasks: z.number(),
  events: z.number(),
  transactions: z.number(),
  tutoringProjects: z.number().default(0),
  tutoringSessions: z.number().default(0),
  tutoringPayments: z.number().default(0),
});
export type RecoveryItem = z.infer<typeof itemSchema>;
/**
 * Retention: the 12 newest everyday snapshots (daily, delete, undo, restore) plus the 3
 * newest upgrade/migration snapshots. Before 0.6 all reasons shared one list of 12, so a
 * dozen routine deletions after an update evicted the pre-upgrade copy.
 */
export const REGULAR_KEEP = 12;
export const PINNED_KEEP = 3;
export const isPinnedRecovery = (reason: string) => /升级前|迁移前|更名前/.test(reason);
export function retainRecovery(items: RecoveryItem[]) {
  const regular = items.filter(item => !isPinnedRecovery(item.reason)).slice(0, REGULAR_KEEP);
  const pinned = items.filter(item => isPinnedRecovery(item.reason)).slice(0, PINNED_KEEP);
  const keep = new Set([...regular, ...pinned]);
  return {
    kept: items.filter(item => keep.has(item)),
    evicted: items.filter(item => !keep.has(item)),
  };
}
export async function listRecovery(): Promise<RecoveryItem[]> {
  const { value } = await Preferences.get({ key: indexKey });
  return value === null ? [] : z.array(itemSchema).max(40).parse(JSON.parse(value));
}
async function writePayload(id: string, raw: string) {
  if (Capacitor.isNativePlatform())
    await Filesystem.writeFile({
      directory: Directory.Data,
      path: `recovery/${id}.json`,
      data: raw,
      encoding: Encoding.UTF8,
      recursive: true,
    });
  else await Preferences.set({ key: `daylist.recovery.${id}`, value: raw });
}
async function deletePayload(id: string) {
  if (Capacitor.isNativePlatform())
    await Filesystem.deleteFile({ directory: Directory.Data, path: `recovery/${id}.json` });
  else await Preferences.remove({ key: `daylist.recovery.${id}` });
}
export async function readRecovery(id: string) {
  if (!(await listRecovery()).some(item => item.id === id)) throw new Error('备份不存在');
  const raw = Capacitor.isNativePlatform()
    ? (
        await Filesystem.readFile({
          directory: Directory.Data,
          path: `recovery/${id}.json`,
          encoding: Encoding.UTF8,
        })
      ).data
    : (await Preferences.get({ key: `daylist.recovery.${id}` })).value;
  if (typeof raw !== 'string') throw new Error('备份文件无法读取');
  return databaseSchema.parse(JSON.parse(raw));
}
export async function preserveBeforeWrite(raw: string | null, reason: string, force = false) {
  if (raw === null) return;
  const list = await listRecovery();
  if (
    !force &&
    list.some(item => item.reason === '每日自动备份' && localDay(new Date(item.at)) === localDay())
  )
    return;
  let counts = {
    tasks: 0,
    events: 0,
    transactions: 0,
    tutoringProjects: 0,
    tutoringSessions: 0,
    tutoringPayments: 0,
  };
  try {
    const db = databaseSchema.parse(JSON.parse(raw));
    counts = {
      tasks: db.tasks.length,
      events: db.events.length,
      transactions: db.transactions.length,
      tutoringProjects: db.tutoring.projects.length,
      tutoringSessions: db.tutoring.sessions.length,
      tutoringPayments: db.tutoring.payments.length,
    };
  } catch {
    /* Preserve unreadable originals too; never overwrite them silently. */
  }
  const item: RecoveryItem = {
    id: newId(),
    at: new Date().toISOString(),
    reason: force ? reason : '每日自动备份',
    ...counts,
  };
  await writePayload(item.id, raw);
  const { kept, evicted } = retainRecovery([item, ...list]);
  await Preferences.set({ key: indexKey, value: JSON.stringify(kept) });
  for (const old of evicted) await deletePayload(old.id).catch(() => {});
}
