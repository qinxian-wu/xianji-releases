import { toolPolicies, toolPolicy } from '../assistant/toolRegistry';
import { Preferences } from '@capacitor/preferences';
import { z } from 'zod';

export const moduleIds = [
  'tasks',
  'calendar',
  'ledger',
  'tutoring',
  'fitness',
  'focus',
  'rhythm',
  'diary',
] as const;
export type ModuleId = (typeof moduleIds)[number];
export const moduleLabels: Record<ModuleId, string> = {
  tasks: '任务',
  calendar: '日程',
  ledger: '记账',
  tutoring: '家教辅导',
  fitness: '健身',
  focus: '专注',
  rhythm: '生活节律',
  diary: '日记',
};
export const moduleSchema = z
  .object({
    tasks: z.boolean(),
    calendar: z.boolean(),
    ledger: z.boolean(),
    tutoring: z.boolean(),
    fitness: z.boolean().default(false),
    focus: z.boolean().default(false),
    rhythm: z.boolean().optional(),
    diary: z.boolean().optional(),
  })
  .strict();
export type Modules = z.infer<typeof moduleSchema>;
export const defaultModules: Modules = {
  rhythm: true,
  diary: true,
  tasks: true,
  calendar: true,
  ledger: true,
  tutoring: false,
  fitness: false,
  focus: false,
};
export const allModules: Modules = {
  rhythm: true,
  diary: true,
  tasks: true,
  calendar: true,
  ledger: true,
  tutoring: true,
  fitness: true,
  focus: true,
};
export const enabledModules = (modules: Modules) => moduleIds.filter(id => modules[id]);
export const kindModule = (kind: string): ModuleId | undefined =>
  (
    ({
      task: 'tasks',
      event: 'calendar',
      transaction: 'ledger',
      expense: 'ledger',
      income: 'ledger',
      tutoring_project: 'tutoring',
      tutoring_session: 'tutoring',
      tutoring_payment: 'tutoring',
      tutoring_source: 'tutoring',
      exercise: 'fitness',
      workout: 'fitness',
      focus_session: 'focus',
      focus_category: 'focus',
      focus_template: 'focus',
    }) as Record<string, ModuleId>
  )[kind];
const key = 'daylist.modules.v1';
export async function loadModules(): Promise<Modules> {
  const { value } = await Preferences.get({ key });
  return value === null
    ? { ...defaultModules }
    : moduleSchema.parse({ ...defaultModules, ...JSON.parse(value) });
}
export async function persistModules(value: Modules) {
  await Preferences.set({ key, value: JSON.stringify(moduleSchema.parse(value)) });
}

export function toolModule(name: string): ModuleId | undefined {
  return Object.prototype.hasOwnProperty.call(toolPolicies, name)
    ? toolPolicies[name].module
    : undefined;
}
export function toolEnabled(name: string, modules: Modules) {
  if (!Object.prototype.hasOwnProperty.call(toolPolicies, name)) return false;
  if (name === 'prepare_phone_action') return true;
  if (['query_records', 'query_categories', 'add_category'].includes(name))
    return modules.tasks || modules.calendar || modules.ledger;
  const id = toolModule(name);
  return id ? modules[id] : enabledModules(modules).length > 0;
}
export function assertToolEnabled(name: string, args: unknown, modules: Modules) {
  toolPolicy(name);
  let id = toolModule(name);
  if (name === 'request_delete_records') {
    const items = (args as { items?: { kind: string }[] } | null)?.items;
    if (Array.isArray(items))
      for (const item of items) {
        const target = kindModule(item.kind);
        if (target && !modules[target])
          throw new Error(`「${moduleLabels[target]}」模块已关闭，请先开启再删除`);
      }
  }
  if (name === 'query_records' || name === 'add_category')
    id = kindModule((args as { kind?: string } | null)?.kind ?? '');
  if (id && !modules[id])
    throw new Error(`「${moduleLabels[id]}」模块已关闭，请先在设置的功能模块中开启`);
  if (!toolEnabled(name, modules)) throw new Error('当前没有可用的业务模块，请先在设置中开启');
}

// Explicit module names are checked locally before handing an instruction to a model.
// This prevents a model from rerouting a disabled business operation into another table.
export function requestedDisabledModule(text: string, modules: Modules): ModuleId | undefined {
  const names: Record<ModuleId, RegExp> = {
    rhythm: /生活节律|醒目纸条|回血打卡/,
    diary: /日记/,
    tasks: /任务|待办清单/,
    calendar: /日程/,
    ledger: /记账|账单|账本/,
    fitness: /健身|训练记录|运动库|我的运动|运动目录/,
    focus: /专注计时|倒计时|番茄钟|定时任务/,
    tutoring: /家教|辅导档案|辅导事项|辅导课程|辅导收入|课时|排课|学费/,
  };
  const request = text
    .split(/[，。；;,\n]/)
    .filter(part => !/^\s*(不要|不用|不必|无需|不需要|别)/.test(part))
    .join('，');
  return moduleIds.find(
    id =>
      !modules[id] &&
      names[id].test(id === 'tasks' ? request.replace(/定时任务/g, '专注') : request),
  );
}
