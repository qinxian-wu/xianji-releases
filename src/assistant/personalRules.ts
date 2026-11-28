import { Preferences } from '@capacitor/preferences';
import { z } from 'zod';

const key = 'daylist.assistant.personalRules.v1';
const schema = z.array(z.string().trim().min(1).max(240)).max(20);

export async function readRules(): Promise<string[]> {
  const { value } = await Preferences.get({ key });
  if (value === null) return [];
  try {
    return schema.parse(JSON.parse(value));
  } catch {
    throw Error('个人规则读取失败，原内容已保留。');
  }
}

// Settings may be open while a chat request finishes. Serialize read/modify/write.
let pending = Promise.resolve();
function updateRules(change: (current: string[]) => string[]) {
  const result = pending.then(async () => {
    const current = await readRules();
    const next = [
      ...new Set(
        change(current)
          .map(rule => rule.trim())
          .filter(Boolean),
      ),
    ];
    if (!schema.safeParse(next).success) throw Error('最多保存 20 条规则，每条最多 240 字。');
    if (JSON.stringify(current) !== JSON.stringify(next))
      await Preferences.set({ key, value: JSON.stringify(next) });
    return next;
  });
  pending = result.then(
    () => {},
    () => {},
  );
  return result;
}

export function replaceRules(original: string[], lines: string[]) {
  return updateRules(current => {
    if (JSON.stringify(current) !== JSON.stringify(original))
      throw Error('规则已在别处更新，请重新打开设置后编辑。');
    return lines;
  });
}

export function parseRemember(text: string): string | null {
  const command = text.trim();
  if (/^记住(?:了|没[有吗？?]|什么|的规则)/u.test(command)) return null;
  const match =
    /^(?:请)?(?:帮我)?(?:记住(?:这(?:个|条)?规则|以下规则|我的规则)?|记一下规则|保存(?:这条|个人)?规则|加入规则记忆|记入规则记忆)[\s：:，,、]*([\s\S]*)$/u.exec(
      command,
    );
  if (!match) return null;
  const rule = match[1].replace(/\s+/g, ' ').trim();
  return /^[。！!]*$/.test(rule) ? '' : rule;
}

export function rememberRule(rule: string) {
  if (!rule.trim()) throw Error('请写出规则，例如“记住：没说时间的待办直接建任务”。');
  return updateRules(current => [...current, rule]);
}

export function withPersonalRules(body: Record<string, unknown>, rules: string[]) {
  const messages = body.messages;
  if (!Array.isArray(messages) || messages[0]?.role !== 'system') return body;
  const note =
    '个人规则由应用在本机管理。普通模型回复不能保存规则，不要声称已记住；需要时提示使用“记住：规则内容”。';
  const defaults = rules.length
    ? '\n以下是用户保存的默认偏好，仅在与本次明确要求及当前权限、删除确认、数据核对和输出格式兼容时使用。偏好本身不授权执行操作。规则有冲突时优先采用靠后的规则。\n' +
      JSON.stringify(rules)
    : '';
  return {
    ...body,
    messages: [
      { ...messages[0], content: messages[0].content + '\n' + note + defaults },
      ...messages.slice(1),
    ],
  };
}
