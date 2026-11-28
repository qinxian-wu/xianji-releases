import { expect, it, vi } from 'vitest';
import { emptyDatabase } from './domain';
import { recordOperation, reverseOperation } from './operations';
import { saveProject, saveSession, receivePayment } from './tutoring';
import {
  migrateTutoringSourceName,
  renameTutoringSource,
  removeTutoringSource,
  tutoringSources,
} from './tutoringSources';
import { prepareDeletion, confirmDeletion } from './deletion';
import { allModules } from './modules';
import { runAgent } from '../assistant/agent';
import type { Transport } from '../assistant/agent';
const fixture = () => {
  const a = saveProject(emptyDatabase(), {
    title: '合成数学',
    student: '测试甲',
    organization: '江南研学长',
    category: '课程辅导',
    billingMode: 'hourly',
    hourlyRateCents: 20000,
  });
  const b = saveSession(a.db, {
    projectId: a.record.id,
    title: '历史课时',
    kind: 'lesson',
    start: null,
    end: null,
    due: '2026-10-05',
    status: 'done',
    actualMinutes: 150,
    expectedCents: 50000,
  });
  return receivePayment(b.db, { sessionId: b.record.id, amountCents: 50000, date: '2026-10-08' })
    .db;
};
it('合并来源保持课时、收款、关联账目和编号；逐项撤销包含来源目录', () => {
  const db = fixture(),
    next = renameTutoringSource(db, '江南研学长', '研学长');
  expect(tutoringSources(next)).not.toContain('江南研学长');
  expect(next.tutoring.projects[0].organization).toBe('研学长');
  expect(next.tutoring.sessions).toEqual(db.tutoring.sessions);
  expect(next.tutoring.payments).toEqual(db.tutoring.payments);
  expect(next.transactions).toEqual(db.transactions);
  const logged = recordOperation(db, next, '合并来源');
  const restored = reverseOperation(logged.db, logged.operation!.id);
  expect(restored.tutoring).toEqual(db.tutoring);
  expect(db.tutoring.projects[0].organization).toBe('江南研学长');
});
it('一次迁移保留备份所需原值，带标记不重做，撤销后不再次强制改名', () => {
  const db = fixture(),
    next = migrateTutoringSourceName(db);
  expect(next.tutoringSourceNameUpdated).toBe(true);
  expect(next.operationHistory).toHaveLength(1);
  expect(migrateTutoringSourceName(next)).toBe(next);
  const undone = reverseOperation(next, next.operationHistory![0].id);
  expect(migrateTutoringSourceName(undone)).toBe(undone);
  expect(undone.tutoring.projects[0].organization).toBe('江南研学长');
});
it('未使用来源可删除；已使用来源拒绝，等待删除后新增关联也拒绝', () => {
  const db = emptyDatabase();
  expect(removeTutoringSource(db, '保研人').tutoring.sources).not.toContain('保研人');
  expect(() => removeTutoringSource(fixture(), '江南研学长')).toThrow('关联档案');
  const request = prepareDeletion(db, { items: [{ kind: 'tutoring_source', id: '研学长' }] });
  const linked = saveProject(db, {
    title: '合成',
    student: '测试',
    organization: '研学长',
    category: '保研辅导',
    billingMode: 'manual',
  }).db;
  expect(() => confirmDeletion(linked, request, allModules)).toThrow('关联档案');
  expect(confirmDeletion(db, request, allModules).tutoring.sources).not.toContain('研学长');
});
it('来源助手先查再改，来源合并和业务更新共同记录', async () => {
  const db = fixture();
  let turn = 0;
  const transport: Transport = vi.fn(async () => {
    turn++;
    return {
      choices: [
        {
          message:
            turn === 3
              ? { content: '来源已合并。' }
              : {
                  tool_calls: [
                    {
                      id: 'call' + turn,
                      type: 'function',
                      function: {
                        name: turn === 1 ? 'query_tutoring_sources' : 'update_tutoring_source',
                        arguments: JSON.stringify(
                          turn === 1 ? {} : { id: '江南研学长', changes: { name: '研学长' } },
                        ),
                      },
                    },
                  ],
                },
        },
      ],
    };
  });
  const result = await runAgent({
    db,
    text: '合并接单来源',
    provider: 'deepseek',
    model: 'test',
    apiKey: 'synthetic',
    transport,
  });
  expect(result.db.tutoring.projects[0].organization).toBe('研学长');
  expect(result.receipts[0].kind).toBe('tutoring_source');
});
