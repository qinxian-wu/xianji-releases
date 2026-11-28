import { expect, it } from 'vitest';
import { agentTools } from './agent';
import { resultRecordIds, toolPolicies, toolReferences, toolReadAreas } from './toolRegistry';
import { allModules, toolEnabled } from '../domain/modules';
it('模型公开定义与工具权限表完全对应，未知工具默认禁止', () => {
  expect(agentTools.map(t => t.function.name).sort()).toEqual(Object.keys(toolPolicies).sort());
  expect(toolEnabled('unknown_focus_tool', allModules)).toBe(false);
  for (const [name, policy] of Object.entries(toolPolicies))
    if (policy.module)
      expect(toolEnabled(name, { ...allModules, [policy.module]: false })).toBe(false);
});
it('依赖工具和可选关联编号必须先查询', () => {
  expect(toolReferences('create_tutoring_session', { projectId: 'p' })).toEqual([
    { kind: 'tutoring_project', id: 'p' },
  ]);
  expect(toolReferences('create_focus_session', { taskId: null })).toEqual([]);
  expect(toolReferences('update_event', { id: 'e', changes: { taskId: 't' } })).toEqual([
    { kind: 'event', id: 'e' },
    { kind: 'task', id: 't' },
  ]);
  expect(toolReadAreas('create_focus_session', { taskId: 't' })).toContain('tasks');
});
it('来源名称和实体编号使用相同新鲜编号合同', () => {
  expect(resultRecordIds('query_tutoring_sources', {}, { sources: ['自接单'] })).toEqual([
    'tutoring_source:自接单',
  ]);
  expect(resultRecordIds('query_records', { kind: 'task' }, { records: [{ id: 't' }] })).toEqual([
    'task:t',
  ]);
  expect(resultRecordIds('create_tutoring_payment', {}, { record: { id: 'p' } })).toEqual([
    'tutoring_payment:p',
  ]);
});
