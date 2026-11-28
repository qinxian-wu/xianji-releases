import { Capacitor, registerPlugin } from '@capacitor/core';
import { z } from 'zod';
import { newId, schemas, daySchema, localDay } from '../domain/domain';

export const phoneActionsAvailable = () => Capacitor.getPlatform() === 'android';
export const phoneActionInput = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('alarm'),
      date: daySchema.nullable().default(null),
      title: schemas.task.shape.title,
      hour: z.number().int().min(0).max(23),
      minute: z.number().int().min(0).max(59),
      days: z.array(z.number().int().min(1).max(7)).max(7).default([]),
    })
    .strict(),
  z
    .object({
      kind: z.literal('calendar'),
      title: schemas.event.shape.title,
      start: schemas.event.shape.start,
      end: schemas.event.shape.end,
      note: z.string().max(2000).default(''),
    })
    .strict()
    .refine(row => row.end > row.start, '结束时间须晚于开始时间'),
  z
    .object({
      kind: z.literal('note'),
      title: schemas.task.shape.title,
      text: z.string().trim().min(1).max(4000),
    })
    .strict(),
]);
export const phoneActionSchema = z.object({
  id: z.string().uuid(),
  payload: phoneActionInput,
  status: z.enum(['ready', 'attempted', 'opened', 'failed']).default('ready'),
  createdAt: z.string().datetime(),
  lastAttempt: z.string().datetime().optional(),
  error: z.string().max(1000).optional(),
});
export type PhoneAction = z.infer<typeof phoneActionSchema>;
export type PhonePayload = z.infer<typeof phoneActionInput>;
export const phoneLabels = { alarm: '系统闹钟', calendar: '系统日历', note: '备忘录 / 文字分享' };
export function validatePhonePayload(input: unknown, now = new Date()): PhonePayload {
  const payload = phoneActionInput.parse(input);
  if (payload.kind === 'alarm' && payload.date) {
    const next = new Date(now);
    next.setHours(payload.hour, payload.minute, 0, 0);
    if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
    if (payload.days.length || payload.date !== localDay(next))
      throw Error(
        '系统闹钟只支持下一次该时刻或每周重复；这个指定日期不能交给通用闹钟，请改用日程提醒或系统日历',
      );
  }
  return payload;
}
export function preparePhoneAction(input: unknown): PhoneAction {
  return {
    id: newId(),
    payload: validatePhonePayload(input),
    status: 'ready',
    createdAt: new Date().toISOString(),
  };
}
const PhoneActions = registerPlugin<{
  open(options: { action: PhonePayload }): Promise<{ opened: boolean }>;
}>('PhoneActions');
export async function openPhoneAction(payload: PhonePayload) {
  if (!phoneActionsAvailable()) throw Error('手机联动请在安卓版弦记中使用');
  const result = await PhoneActions.open({ action: validatePhonePayload(payload) });
  if (!result.opened) throw Error('未能打开目标应用');
}
export function phoneDescription(payload: PhonePayload) {
  if (payload.kind === 'calendar')
    return `${payload.start.replace('T', ' ')} 至 ${payload.end.replace('T', ' ')}${payload.note ? '\n' + payload.note : ''}`;
  if (payload.kind === 'note') return payload.text;
  return `${String(payload.hour).padStart(2, '0')}:${String(payload.minute).padStart(2, '0')} · ${payload.days.length ? payload.days.map(day => ['', '周日', '周一', '周二', '周三', '周四', '周五', '周六'][day]).join('、') : payload.date ? payload.date + '（下次响铃）' : '下一次到这个时刻（不指定日期）'}`;
}
export const phoneActionPrompt =
  '手机联动：prepare_phone_action只生成可点击卡片，不会打开外部应用，也不代表已设置闹钟、写入系统日历或保存备忘录。用户点卡片后交给手机应用处理，最终保存结果无法读取，不能伪造成功。闹钟只支持下一次指定时分或每周重复(days:1周日至7周六)，指定日期必须传date（未指定则null），应用核对是否正好是下一次响铃日期；不支持其他指定日期，不能把几天后的日期丢掉改成明天。指定未来日期的提醒可使用弦记日程reminderAt，或者系统日历；说明区别，不擅自换成闹钟。备忘录是文字分享，用户选支持接收的应用；不自动发给任何联系人。系统日历是一次性副本，之后编辑/删除/撤销不会双向同步。生成卡片不需要先口头确认；直接提供卡片，用户点卡片即可。只在用户明确要求手机应用联动时调用，普通弦记记录仍用原业务工具。';
