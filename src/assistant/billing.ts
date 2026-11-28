import { z } from 'zod';
import type { AiConfig } from './providers';
import type { Transport } from './aiTransport';

const unitPrice = z.number().finite().min(0).max(1000000);
export const rateSchema = z.object({
  currency: z.enum(['CNY', 'USD']),
  input: unitPrice,
  cached: unitPrice,
  output: unitPrice,
});
export type Rate = z.infer<typeof rateSchema>;
export const ratesSchema = z.record(z.string().max(120), rateSchema);
export type RateOverrides = Record<string, Rate>;
export const rateKey = (config: AiConfig) => `${config.provider}/${config.model}`;
export const PRICE_DATE = '2026-10-10';
export const priceSources = {
  zhipu: 'https://docs.bigmodel.cn/cn/guide/models/free/glm-4.7-flash',
  deepseek: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
  qwen: 'https://help.aliyun.com/zh/model-studio/model-pricing',
  mimo: 'https://mimo.mi.com/docs/pricing',
  kimi: 'https://platform.kimi.com/',
  minimax: 'https://platform.minimax.cn/',
  doubao: 'https://docs.volcengine.com/docs/ark/model-pricing?lang=zh',
};
const cny = (input: number, cached: number, output: number): Rate => ({
  currency: 'CNY',
  input,
  cached,
  output,
});
type Tariff = { rates: Rate[]; note: string };
// Only verified domestic, standard text prices. No guessing for custom model IDs.
export function tariff(
  config: AiConfig,
  overrides: RateOverrides = {},
  prompt = 0,
  start = Date.now(),
  end = start,
): Tariff | null {
  const override = overrides[rateKey(config)];
  if (override) return { rates: [rateSchema.parse(override)], note: '自定义单价' };
  const { provider, model } = config;
  if (provider === 'zhipu' && model === 'glm-4.7-flash')
    return { rates: [cny(0, 0, 0)], note: '官方免费模型' };
  if (provider === 'deepseek' && ['deepseek-flash', 'deepseek-v4-pro'].includes(model)) {
    const low = model === 'deepseek-flash' ? cny(1, 0.02, 4) : cny(4.5, 0.15, 13.5);
    const possiblePeak = (time: number) => {
      const beijing = new Date(time + 8 * 3600000);
      const day = beijing.getUTCDay(),
        hour = beijing.getUTCHours();
      return day >= 1 && day <= 5 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18));
    };
    // Holiday status is not inferred. A weekday peak window gets a range.
    const peak = possiblePeak(start) || possiblePeak(end) || end - start >= 3600000;
    return {
      rates: peak
        ? [low, { ...low, input: low.input * 2, cached: low.cached * 2, output: low.output * 2 }]
        : [low],
      note: peak ? '峰谷范围（法定节假日以平台为准）' : '北京时间空闲时段',
    };
  }
  if (provider === 'qwen') {
    const tier = prompt <= 128000 ? 0 : prompt <= 256000 ? 1 : 2;
    const rates: Record<string, Rate[]> = {
      'qwen-plus': [cny(0.8, 0.16, 2), cny(2.4, 0.48, 20), cny(4.8, 0.96, 48)],
      'qwen-flash': [cny(0.15, 0.03, 1.5), cny(0.6, 0.12, 6), cny(1.2, 0.24, 12)],
      'qwen3.8-flash': [cny(0.8, 0.1, 2.7)],
      'qwen3.8-max': [cny(12, 1.5, 36)],
    };
    const items = rates[model];
    if (items && prompt <= 1000000)
      return {
        rates: [items[Math.min(tier, items.length - 1)]],
        note: '百炼北京 · 非思考 · 按每次输入长度选档',
      };
  }
  if (provider === 'mimo') {
    if (['mimo-v2.5', 'mimo-v2.6-flash'].includes(model))
      return { rates: [cny(1, 0.02, 2)], note: '国内按量价格' };
    if (['mimo-v2.5-pro', 'mimo-v2.6-pro'].includes(model))
      return { rates: [cny(3, 0.025, 6)], note: '国内按量价格' };
  }
  if (provider === 'kimi') {
    if (model === 'kimi-k2.6') return { rates: [cny(6.5, 1.1, 27)], note: '国内标准价格' };
    if (model === 'kimi-k3') return { rates: [cny(20, 2, 100)], note: '国内标准价格' };
  }
  return null;
}

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const usageSchema = z.object({
  prompt_tokens: count,
  completion_tokens: count,
  prompt_cache_hit_tokens: count.optional(),
  prompt_cache_miss_tokens: count.optional(),
  prompt_tokens_details: z.object({ cached_tokens: count.optional() }).nullish(),
});
export type TokenUsage = { input: number; output: number; cached: number | null };
export function readUsage(response: unknown): TokenUsage | null {
  const parsed = usageSchema.safeParse((response as { usage?: unknown } | null)?.usage);
  if (!parsed.success) return null;
  const u = parsed.data;
  const cached =
    u.prompt_cache_hit_tokens ??
    u.prompt_tokens_details?.cached_tokens ??
    (u.prompt_cache_miss_tokens === undefined
      ? null
      : u.prompt_tokens - u.prompt_cache_miss_tokens);
  if (cached !== null && (cached < 0 || cached > u.prompt_tokens)) return null;
  if (
    u.prompt_cache_hit_tokens !== undefined &&
    u.prompt_cache_miss_tokens !== undefined &&
    u.prompt_cache_hit_tokens + u.prompt_cache_miss_tokens !== u.prompt_tokens
  )
    return null;
  return { input: u.prompt_tokens, output: u.completion_tokens, cached };
}
export type CallCharge = {
  usage: TokenUsage | null;
  min: number | null;
  max: number | null;
  currency: Rate['currency'];
  note: string;
};
export function chargeCall(
  response: unknown,
  config: AiConfig,
  overrides: RateOverrides,
  start: number,
  end = start,
): CallCharge {
  const usage = readUsage(response);
  const pricing = tariff(config, overrides, usage?.input, start, end);
  const base = {
    usage,
    currency: pricing?.rates[0].currency ?? 'CNY',
    note: pricing?.note ?? '未设置单价',
  } as const;
  if (!usage || !pricing) return { ...base, min: null, max: null };
  const values = pricing.rates.flatMap(rate =>
    (usage.cached === null ? [0, usage.input] : [usage.cached]).map(
      cached =>
        ((usage.input - cached) * rate.input + cached * rate.cached + usage.output * rate.output) /
        1000000,
    ),
  );
  return { ...base, min: Math.min(...values), max: Math.max(...values) };
}
export function meterTransport(
  transport: Transport,
  config: AiConfig,
  overrides: RateOverrides,
  onCharge: (charge: CallCharge) => void,
): Transport {
  return async (body, key) => {
    const start = Date.now();
    let response: unknown;
    try {
      response = await transport(body, key);
    } catch (error) {
      onCharge(chargeCall(null, config, overrides, start, Date.now()));
      throw error;
    }
    onCharge(chargeCall(response, config, overrides, start, Date.now()));
    return response;
  };
}
export function summarizeCharges(calls: CallCharge[]) {
  return {
    calls: calls.length,
    input: calls.reduce((n, c) => n + (c.usage?.input ?? 0), 0),
    output: calls.reduce((n, c) => n + (c.usage?.output ?? 0), 0),
    cached: calls.reduce((n, c) => n + (c.usage?.cached ?? 0), 0),
    cacheUnknown: calls.some(c => c.usage?.cached === null),
    missing: calls.filter(c => !c.usage).length,
    unpriced: calls.filter(c => c.usage && c.min === null).length,
    priced: calls.filter(c => c.min !== null).length,
    min: calls.reduce((n, c) => n + (c.min ?? 0), 0),
    max: calls.reduce((n, c) => n + (c.max ?? 0), 0),
    currency: calls[0]?.currency ?? 'CNY',
    notes: [...new Set(calls.map(c => c.note))],
  };
}
export function costText(calls: CallCharge[]) {
  const s = summarizeCharges(calls);
  if (!s.calls) return '未发起模型调用';
  if (!s.priced) return s.missing === s.calls ? '用量未返回 · 费用未知' : '未设置单价 · 费用未知';
  const prefix = s.currency === 'USD' ? '$' : '¥';
  const amount = (n: number) => (n > 0 && n < 0.000001 ? '<0.000001' : n.toFixed(6));
  return `${s.missing || s.unpriced ? '已知部分估算' : '费用估算'} ${prefix}${amount(s.min)}${Math.abs(s.max - s.min) > 1e-12 ? `～${prefix}${amount(s.max)}` : ''}`;
}
