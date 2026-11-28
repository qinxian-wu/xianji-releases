import { expect, it, vi } from 'vitest';
import { databaseSchema, emptyDatabase, localDay, saveRecord } from '../domain/domain';
import { saveExerciseCatalog, saveWorkout } from '../domain/wellness';
import { executeTool, runAgent } from './agent';
import type { Transport } from './agent';
import { allModules, defaultModules } from '../domain/modules';
import { confirmDeletion, prepareDeletion } from '../domain/deletion';
import { recordOperation, reverseOperation } from '../domain/operations';
import { focusConfigSchema, focusMusic } from '../features/focus/focusNative';

it('旧库补20项常用目录；明确清空的目录在恢复时不重置', () => {
  const old = saveRecord(emptyDatabase(), 'task', { title: '保留旧任务' }).db;
  const { exerciseCatalog: _catalog, ...legacy } = old;
  const migrated = databaseSchema.parse(legacy);
  expect(migrated.exerciseCatalog).toHaveLength(20);
  expect(migrated.tasks).toEqual(old.tasks);
  expect(databaseSchema.parse({ ...migrated, exerciseCatalog: [] }).exerciseCatalog).toEqual([]);
  expect(databaseSchema.parse(JSON.parse(JSON.stringify(migrated)))).toEqual(migrated);
});
it('目录添加编辑不生成训练，同名拒绝；移除不影响已记训练', () => {
  const created = saveExerciseCatalog(emptyDatabase(), {
    name: '自定义呼吸训练',
    category: '其他运动',
    bodyPart: '放松',
  });
  const workout = saveWorkout(created.db, {
    title: '今日运动',
    date: localDay(),
    exercises: [{ name: created.record.name, category: created.record.category }],
  }).db;
  expect(created.db.workouts).toEqual([]);
  expect(() =>
    saveExerciseCatalog(created.db, { name: ' 自定义呼吸训练 ', category: '其他运动' }),
  ).toThrow('同名');
  const changed = saveExerciseCatalog(
    workout,
    { name: '呼吸与放松', category: '拉伸与活动度', bodyPart: '全身' },
    created.record.id,
  ).db;
  expect(changed.workouts).toEqual(workout.workouts);
  const removed = confirmDeletion(
    changed,
    prepareDeletion(changed, { items: [{ kind: 'exercise', id: created.record.id }] }),
    allModules,
  );
  expect(removed.workouts).toEqual(workout.workouts);
  expect(removed.exerciseCatalog).toHaveLength(20);
});
it('目录改名的单独撤销不回滚后来新增记录', () => {
  const db = emptyDatabase(),
    row = db.exerciseCatalog[0];
  const renamed = saveExerciseCatalog(
    db,
    { name: '轻松步行', category: row.category, bodyPart: row.bodyPart },
    row.id,
  ).db;
  const operation = recordOperation(db, renamed, '改名');
  const later = saveWorkout(operation.db, {
    title: '后来完成的慢跑',
    date: localDay(),
    exercises: [{ name: '慢跑', category: '有氧训练' }],
  }).db;
  const reversed = reverseOperation(later, operation.operation!.id);
  expect(reversed.exerciseCatalog).toEqual(db.exerciseCatalog);
  expect(reversed.workouts).toEqual(later.workouts);
  const conflict = saveExerciseCatalog(
    later,
    { name: '再次改名', category: row.category },
    row.id,
  ).db;
  expect(() => reverseOperation(conflict, operation.operation!.id)).toThrow('后来已被修改');
});
it('助手查询个人目录与参考目录分开，局部编辑保留部位', () => {
  const db = emptyDatabase();
  expect(
    (executeTool(db, 'query_exercises', {}).result as { records: unknown[] }).records,
  ).toHaveLength(20);
  expect(
    (executeTool(db, 'query_exercise_options', { search: '攀岩' }).result as { records: unknown[] })
      .records,
  ).toHaveLength(1);
  const created = executeTool(db, 'create_exercise', {
    name: '攀岩',
    category: '户外运动',
    bodyPart: '全身',
  });
  const id = created.db.exerciseCatalog.at(-1)!.id;
  const changed = executeTool(created.db, 'update_exercise', { id, changes: { name: '室内攀岩' } });
  expect(changed.db.exerciseCatalog.at(-1)).toMatchObject({
    name: '室内攀岩',
    bodyPart: '全身',
    category: '户外运动',
  });
  expect(changed.db.workouts).toEqual([]);
  expect(() =>
    executeTool(db, 'create_exercise', { name: '攀岩', category: '户外运动' }, defaultModules),
  ).toThrow('模块已关闭');
});
it('助手目录删除先查询并出确认卡，确认前不写入，关闭模块拒绝', async () => {
  const db = emptyDatabase(),
    id = db.exerciseCatalog[0].id;
  let turn = 0;
  const transport: Transport = vi.fn(async () => ({
    choices: [
      {
        finish_reason: turn < 2 ? 'tool_calls' : 'stop',
        message:
          turn++ === 0
            ? {
                tool_calls: [
                  {
                    id: 'q',
                    type: 'function',
                    function: { name: 'query_exercises', arguments: '{}' },
                  },
                ],
              }
            : turn === 2
              ? {
                  tool_calls: [
                    {
                      id: 'd',
                      type: 'function',
                      function: {
                        name: 'request_delete_records',
                        arguments: JSON.stringify({ items: [{ kind: 'exercise', id }] }),
                      },
                    },
                  ],
                }
              : { content: '请在确认卡中确认移出这个运动项目，历史训练保留。' },
      },
    ],
  }));
  const result = await runAgent({
    db,
    text: '从我的运动移除步行',
    apiKey: 'synthetic',
    provider: 'deepseek',
    model: 'deepseek-flash',
    modules: allModules,
    transport,
  });
  expect(result.db.exerciseCatalog).toEqual(db.exerciseCatalog);
  expect(result.deletionRequest?.items[0]).toMatchObject({ kind: 'exercise', id, title: '步行' });
  expect(() => confirmDeletion(result.db, result.deletionRequest!, defaultModules)).toThrow(
    '模块已关闭',
  );
  expect(
    confirmDeletion(result.db, result.deletionRequest!, allModules).exerciseCatalog,
  ).toHaveLength(19);
});
it('旧音乐偏好映射完整曲目，保持音量和背景；仅提供3首', () => {
  for (const [old, next] of [
    ['piano', 'meditation'],
    ['ambient', 'perspective'],
    ['rain', 'dream'],
  ])
    expect(
      focusConfigSchema.parse({ music: old, volume: 0.6, background: 'forest' }),
    ).toMatchObject({ music: next, volume: 0.6, background: 'forest' });
  expect(focusMusic.filter(t => t.id !== 'none')).toHaveLength(3);
});
