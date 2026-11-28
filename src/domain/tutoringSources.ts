import { databaseSchema } from './domain';
import type { Database } from './domain';
import { recordOperation } from './operations';

export const tutoringSources = (db: Database) => [
  ...new Set([
    ...db.tutoring.sources,
    ...db.tutoring.projects.map(p => p.organization).filter(Boolean),
  ]),
];
function sourceName(value: string) {
  const name = value.trim();
  if (!name || name.length > 160) throw Error('来源名称需为1～160字');
  return name;
}
export function renameTutoringSource(db: Database, from: string, to: string): Database {
  from = sourceName(from);
  to = sourceName(to);
  if (!tutoringSources(db).includes(from)) throw Error('来源不存在，请重新查询');
  if (from === to) return db;
  const updatedAt = new Date().toISOString();
  return databaseSchema.parse({
    ...db,
    tutoring: {
      ...db.tutoring,
      sources: [...new Set(tutoringSources(db).map(name => (name === from ? to : name)))],
      projects: db.tutoring.projects.map(p =>
        p.organization === from ? { ...p, organization: to, updatedAt } : p,
      ),
    },
  });
}
export function removeTutoringSource(db: Database, name: string): Database {
  if (!tutoringSources(db).includes(name)) throw Error('来源不存在，请重新查询');
  if (db.tutoring.projects.some(p => p.organization === name))
    throw Error('此来源仍有关联档案，请先改名合并或修改档案来源；不会删除档案');
  return databaseSchema.parse({
    ...db,
    tutoring: { ...db.tutoring, sources: db.tutoring.sources.filter(value => value !== name) },
  });
}

/** User requested a one-time correction of the old built-in source name.
 * The marker and business change are persisted together; undo keeps the marker
 * so a deliberate later rename/undo is not silently reapplied at startup.
 */
export function migrateTutoringSourceName(db: Database): Database {
  if (db.tutoringSourceNameUpdated) return db;
  const marked = { ...db, tutoringSourceNameUpdated: true as const };
  if (!tutoringSources(db).includes('江南研学长')) return marked;
  return recordOperation(
    db,
    renameTutoringSource(marked, '江南研学长', '研学长'),
    '合并接单来源 · 江南研学长 → 研学长',
  ).db;
}
