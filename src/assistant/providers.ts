import { z } from 'zod';

export type ProviderId = 'zhipu' | 'deepseek' | 'qwen' | 'minimax' | 'mimo' | 'kimi' | 'doubao';
type Provider = {
  name: string;
  label: string;
  defaultModel: string;
  models: { id: string; label: string; description?: string }[];
  endpoint: string;
  devEndpoint: string;
  keyUrl: string;
  note: string;
};
export const providers: Record<ProviderId, Provider> = {
  zhipu: {
    name: '智谱',
    label: '智谱 · 免费模型',
    defaultModel: 'glm-4.7-flash',
    models: [{ id: 'glm-4.7-flash', label: 'GLM-4.7-Flash · 免费' }],
    endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    devEndpoint: '/zhipu/api/paas/v4/chat/completions',
    keyUrl: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    note: '官方目前提供免费调用，需要个人 Key，繁忙时可能限流。此入口固定免费模型。',
  },
  deepseek: {
    name: 'DeepSeek',
    label: 'DeepSeek',
    defaultModel: 'deepseek-flash',
    models: [
      {
        id: 'deepseek-flash',
        label: 'DeepSeek V4.1 Flash',
        description:
          'V4.1 系列 Flash。2026-10-10 官方模型目录核对：deepseek-flash 对应 DeepSeek-V4.1-Flash；平台后续升级时可能更新此别名。',
      },
      {
        id: 'deepseek-v4-pro',
        label: 'DeepSeek V4 Pro · 0813',
        description:
          'V4 系列 Pro，官方价格页标注版本 0813。2026-10-10 官方模型目录仍列为 DeepSeek-V4-Pro；官方公告已确认继续提供 Pro 服务。',
      },
    ],
    endpoint: 'https://api.deepseek.com/chat/completions',
    devEndpoint: '/deepseek/chat/completions',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    note: '按平台额度或余额计费。上方完整型号与接口 ID 对应，模型升级和定价以官方为准。',
  },
  qwen: {
    name: '千问',
    label: '千问 · 阿里云百炼',
    defaultModel: 'qwen-plus',
    models: [
      {
        id: 'qwen-plus',
        label: '千问 Plus · 2025-12-01（别名）',
        description:
          '按 2026-10-10 百炼北京地域文档，当前能力等同于 qwen-plus-2025-12-01。调用的 qwen-plus 是可更新的别名，不锁定日期版本。',
      },
      {
        id: 'qwen-flash',
        label: '千问 Flash · 2025-07-28（别名）',
        description:
          '按 2026-10-10 百炼北京地域文档，当前能力等同于 qwen-flash-2025-07-28。此别名不等于千问 3.8 Flash。',
      },
      { id: 'qwen3.8-flash', label: '千问 3.8 Flash' },
      { id: 'qwen3.8-max', label: '千问 3.8 Max' },
    ],
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    devEndpoint: '/qwen/compatible-mode/v1/chat/completions',
    keyUrl: 'https://bailian.console.aliyun.com/',
    note: '使用百炼中国内地（北京）地域的 API Key。额度、模型开通及费用以百炼账户为准。',
  },
  minimax: {
    name: 'MiniMax',
    label: 'MiniMax',
    defaultModel: 'MiniMax-M2.7',
    models: [
      { id: 'MiniMax-M2.7', label: 'MiniMax M2.7' },
      { id: 'MiniMax-M2.7-highspeed', label: 'MiniMax M2.7 极速版' },
      { id: 'MiniMax-M3', label: 'MiniMax M3' },
    ],
    endpoint: 'https://api.minimax.cn/v1/chat/completions',
    devEndpoint: '/minimax/v1/chat/completions',
    keyUrl: 'https://platform.minimax.cn/',
    note: '使用 MiniMax 国内开放平台的 API Key。模型权限和费用以平台为准。',
  },
  mimo: {
    name: '小米 MiMo',
    label: '小米 MiMo',
    defaultModel: 'mimo-v2.6-flash',
    models: [
      { id: 'mimo-v2.6-flash', label: 'MiMo V2.6 Flash' },
      { id: 'mimo-v2.6-pro', label: 'MiMo V2.6 Pro' },
      {
        id: 'mimo-v2.5',
        label: 'MiMo V2.5 · 即将下线',
        description: '官方计划于 2026-10-21 10:00（北京时间）下线，建议选择 V2.6 Flash。',
      },
      {
        id: 'mimo-v2.5-pro',
        label: 'MiMo V2.5 Pro · 即将下线',
        description: '官方计划于 2026-10-21 10:00（北京时间）下线，建议选择 V2.6 Pro。',
      },
    ],
    endpoint: 'https://api.xiaomimimo.com/v1/chat/completions',
    devEndpoint: '/mimo/v1/chat/completions',
    keyUrl: 'https://platform.xiaomimimo.com/',
    note: '使用小米 MiMo 开放平台的 API Key，额度与费用以平台为准。',
  },
  kimi: {
    name: 'Kimi',
    label: 'Kimi · 月之暗面',
    defaultModel: 'kimi-k2.6',
    models: [
      { id: 'kimi-k2.6', label: 'Kimi K2.6' },
      { id: 'kimi-k3', label: 'Kimi K3' },
    ],
    endpoint: 'https://api.moonshot.cn/v1/chat/completions',
    devEndpoint: '/kimi/v1/chat/completions',
    keyUrl: 'https://platform.kimi.com/',
    note: '使用 Kimi 国内开放平台的 API Key，额度与费用以平台为准。',
  },
  doubao: {
    name: '豆包',
    label: '豆包 · 火山方舟',
    defaultModel: 'doubao-seed-2-1-lite-260915',
    models: [
      { id: 'doubao-seed-2-1-lite-260915', label: '豆包 Seed 2.1 Lite · 260915' },
      { id: 'doubao-seed-2-1-pro-260915', label: '豆包 Seed 2.1 Pro · 260915' },
      { id: 'doubao-seed-2-1-turbo-260628', label: '豆包 Seed 2.1 Turbo · 260628' },
    ],
    endpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
    devEndpoint: '/doubao/api/v3/chat/completions',
    keyUrl: 'https://console.volcengine.com/ark/',
    note: '使用火山方舟北京地域 Key，先在平台开通模型；也可自填推理接入点 ID（ep- 开头）。',
  },
};
export const providerIds = Object.keys(providers) as ProviderId[];
export function modelLabel(provider: ProviderId, model: string) {
  return providers[provider].models.find(item => item.id === model)?.label || model;
}
export const aiConfigSchema = z
  .object({
    provider: z.enum(['zhipu', 'deepseek', 'qwen', 'minimax', 'mimo', 'kimi', 'doubao']),
    model: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/),
  })
  .refine(
    v => v.provider !== 'zhipu' || v.model === 'glm-4.7-flash',
    '免费入口仅支持 GLM-4.7-Flash',
  );
export type AiConfig = z.infer<typeof aiConfigSchema>;
export const defaultAiConfig: AiConfig = { provider: 'zhipu', model: 'glm-4.7-flash' };
export function parseSavedAiConfig(saved: string | null, legacyModel: string | null): AiConfig {
  if (saved) {
    try {
      return aiConfigSchema.parse(JSON.parse(saved));
    } catch {
      return { ...defaultAiConfig };
    }
  }
  const legacy = aiConfigSchema.safeParse({ provider: 'deepseek', model: legacyModel });
  return legacy.success ? legacy.data : { ...defaultAiConfig };
}
// Only pass the selected provider's documented switches.
export function providerBody(
  config: AiConfig,
  body: Record<string, unknown>,
  options?: { diaryReasoning?: boolean },
): Record<string, unknown> {
  const {
    thinking: _thinking,
    enable_thinking: _enable,
    reasoning_split: _split,
    reasoning_effort: _effort,
    ...base
  } = body;
  const request = { ...base, model: config.model };
  if (config.provider === 'deepseek' && options?.diaryReasoning)
    return { ...request, thinking: { type: 'enabled' }, reasoning_effort: 'high' };
  if (config.provider === 'qwen') return { ...request, enable_thinking: false };
  if (config.provider === 'minimax') return { ...request, reasoning_split: true, max_tokens: 8192 };
  if (config.provider === 'kimi' && config.model.startsWith('kimi-k3'))
    return { ...request, reasoning_effort: 'low', max_tokens: 8192 };
  return { ...request, thinking: { type: 'disabled' } };
}
