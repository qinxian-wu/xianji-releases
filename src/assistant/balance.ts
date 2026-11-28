import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { z } from 'zod';

const amount = z
  .string()
  .max(40)
  .regex(/^-?\d+(\.\d+)?$/)
  .refine(v => Number.isFinite(Number(v)));
export const balanceSchema = z.object({
  is_available: z.boolean(),
  balance_infos: z
    .array(
      z.object({
        currency: z.enum(['CNY', 'USD']),
        total_balance: amount,
        granted_balance: amount,
        topped_up_balance: amount,
      }),
    )
    .min(1)
    .max(4),
});
export type Balance = z.infer<typeof balanceSchema>;
export async function getDeepSeekBalance(key: string): Promise<Balance> {
  if (!key.trim()) throw new Error('先填写 DeepSeek API Key');
  const headers = { Authorization: `Bearer ${key.trim()}` };
  let status: number, data: unknown;
  try {
    if (Capacitor.isNativePlatform()) {
      const result = await CapacitorHttp.get({
        url: 'https://api.deepseek.com/user/balance',
        headers,
        connectTimeout: 15000,
        readTimeout: 20000,
      });
      status = result.status;
      data = result.data;
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const result = await fetch(
          import.meta.env.DEV ? '/deepseek/user/balance' : 'https://api.deepseek.com/user/balance',
          { headers, signal: controller.signal },
        );
        status = result.status;
        data = await result.json().catch(() => null);
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    throw new Error('余额查询超时或网络不可用，请重试');
  }
  if (status === 401) throw new Error('DeepSeek API Key 无效，请检查');
  if (status < 200 || status >= 300) throw new Error(`余额查询失败（${status}），请稍后重试`);
  const parsed = balanceSchema.safeParse(data);
  if (!parsed.success) throw new Error('余额接口未返回有效数据，请到平台查看');
  return parsed.data;
}
