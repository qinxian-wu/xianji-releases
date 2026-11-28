import { databaseSchema } from './domain';
import type { Database } from './domain';
export const taskCategories = ['工作', '学习', '生活', '健康', '财务', '其他'] as const;
export const eventCategories = [
  '工作',
  '学习',
  '运动',
  '社交',
  '出行',
  '就医',
  '生活',
  '其他',
] as const;
export const expenseCategories = [
  '餐饮',
  '交通',
  '购物',
  '居住',
  '生活',
  '娱乐',
  '医疗',
  '学习',
  '人情',
  '其他',
] as const;
export const incomeCategories = ['工资', '奖金', '兼职', '理财', '退款', '其他'] as const;
export function categoriesIn(records: { category: string }[]): string[] {
  return [...new Set(records.map(record => record.category))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN'),
  );
}

export function addCategory(
  db: Database,
  kind: 'task' | 'event' | 'expense' | 'income',
  name: string,
) {
  const label = name.trim();
  if (!label || label.length > 30) throw new Error('分类名称需为 1～30 个字');
  return databaseSchema.parse({
    ...db,
    categoryCatalog: {
      ...db.categoryCatalog,
      [kind]: [...new Set([...db.categoryCatalog[kind], label])],
    },
  });
}
