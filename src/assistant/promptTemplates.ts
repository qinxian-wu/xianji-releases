import { Preferences } from '@capacitor/preferences';
import { z } from 'zod';
import { newId } from '../domain/domain';
const templateSchema = z.object({
  id: z.string(),
  title: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(4000),
});
export type PromptTemplate = z.infer<typeof templateSchema>;
const listSchema = z.array(templateSchema).max(50),
  key = 'daylist.promptTemplates.v1';
const defaults: PromptTemplate[] = [
  {
    id: 'lesson',
    title: '下课登记',
    text: '登记一笔已完成课时：档案【学生/课程】，日期【日期】，实际【分钟】分钟，本次应收【金额】元，【尚未到账/实际已到账金额】。长期单价保持不变。',
  },
  {
    id: 'plan',
    title: '梳理今日重点',
    text: '我今天要处理这些事：【事情清单】。请先帮我分出优先级并提出安排建议，暂时不要修改任何记录。',
  },
  {
    id: 'collection',
    title: '核对待收款',
    text: '查询我的已完成辅导中还有哪些待收款，按档案和接单来源汇总，列出相关事项、应收、已收和待收；只查询，不更改。',
  },
];
export async function loadPromptTemplates() {
  const { value } = await Preferences.get({ key });
  if (value === null) return defaults.map(row => ({ ...row }));
  try {
    return listSchema.parse(JSON.parse(value));
  } catch {
    throw Error('常用指令读取失败，原内容已保留，请关闭后重试');
  }
}
export async function savePromptTemplates(rows: PromptTemplate[]) {
  const parsed = listSchema.parse(rows);
  if (new Set(parsed.map(row => row.id)).size !== parsed.length) throw Error('指令编号重复');
  await Preferences.set({ key, value: JSON.stringify(parsed) });
  return parsed;
}
export const newPromptTemplate = (): PromptTemplate => ({ id: newId(), title: '', text: '' });
