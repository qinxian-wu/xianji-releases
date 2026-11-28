import { expect, it } from 'vitest';
import { emptyDatabase, databaseSchema } from './domain';
import { saveProject, saveSession, receivePayment } from './tutoring';
import { sessionInput } from './tutoringSchema';
const lesson = {
  projectId: 'synthetic-project',
  title: '上周课时',
  kind: 'lesson',
  start: null,
  end: null,
  due: '2026-10-05',
  status: 'done',
  actualMinutes: 150,
  expectedCents: 50000,
};
it('已完成课程只记录真实日期/分钟，不虚构起止；缺失必要字段或未来排课拒绝', () => {
  expect(sessionInput.parse(lesson)).toMatchObject({
    start: null,
    end: null,
    reminderAt: null,
    actualMinutes: 150,
  });
  for (const patch of [
    { due: null },
    { actualMinutes: null },
    { expectedCents: null },
    { status: 'planned' },
    { start: '2026-10-05T19:00' },
    { reminderAt: '2026-10-05T18:00' },
  ])
    expect(() => sessionInput.parse({ ...lesson, ...patch })).toThrow();
});
it('历史课时编辑和到账保持无时钟数据，备份序列化完整往返', () => {
  const p = saveProject(emptyDatabase(), {
    title: '测试档案',
    student: '合成同学',
    category: '课程辅导',
    billingMode: 'hourly',
    hourlyRateCents: 20000,
  });
  const s = saveSession(p.db, { ...lesson, projectId: p.record.id });
  const edited = saveSession(
    s.db,
    {
      ...lesson,
      projectId: p.record.id,
      hourlyRateCents: s.record.hourlyRateCents,
      note: '补充说明',
    },
    s.record.id,
  );
  expect(edited.record.start).toBeNull();
  expect(edited.record.due).toBe('2026-10-05');
  const paid = receivePayment(edited.db, {
    sessionId: s.record.id,
    amountCents: 50000,
    date: '2026-10-08',
  }).db;
  expect(databaseSchema.parse(JSON.parse(JSON.stringify(paid)))).toEqual(paid);
});
