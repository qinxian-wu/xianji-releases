import { z } from 'zod';

export const operationArea = z.enum([
  'rhythm',
  'diaries',
  'tasks',
  'events',
  'transactions',
  'projects',
  'sessions',
  'payments',
  'taskCategories',
  'eventCategories',
  'expenseCategories',
  'incomeCategories',
  'sources',
  'workouts',
  'exerciseCatalog',
  'focusSessions',
  'focusCategories',
  'focusTemplates',
]);
const value = z.union([z.record(z.string(), z.unknown()), z.string(), z.null()]);
export const changeSchema = z
  .object({
    area: operationArea,
    id: z.string().min(1),
    before: value,
    after: value,
    index: z.number().int().nonnegative(),
  })
  .strict();
export const operationSchema = z
  .object({
    id: z.string().uuid(),
    at: z.string().datetime(),
    label: z.string().max(300),
    state: z.enum(['applied', 'undone']),
    undoneAt: z.string().datetime().optional(),
    changes: z.array(changeSchema).max(150000),
    unavailable: z.string().optional(),
  })
  .strict();
export type Operation = z.infer<typeof operationSchema>;
export type Change = z.infer<typeof changeSchema>;
export type OperationArea = z.infer<typeof operationArea>;
