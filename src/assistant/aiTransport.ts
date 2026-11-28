import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { aiConfigSchema, providers, providerBody } from './providers';
import type { AiConfig } from './providers';
import { loadAttachment, prepareAttachmentRequest } from './attachments';
import type { AttachmentPayload } from './attachments';

export type Transport = (body: Record<string, unknown>, key: string) => Promise<unknown>;

export function createTransport(config: AiConfig, signal?: AbortSignal): Transport {
  const validated = aiConfigSchema.parse(config);
  const service = providers[validated.provider];
  const files = new Map<string, Promise<AttachmentPayload>>();
  const checkCancelled = () => {
    if (signal?.aborted) throw Error('本次请求已停止');
  };
  const send: Transport = async (body, key) => {
    checkCancelled();
    if (!key.trim()) throw new Error(`请先在设置中填写${service.name} API Key`);
    // Bind the model to the validated provider; the free option cannot choose a paid model.
    const prepared = await prepareAttachmentRequest(body, validated, item => {
      if (!files.has(item.id)) files.set(item.id, loadAttachment(item));
      return files.get(item.id)!;
    });
    checkCancelled();
    const requestBody = providerBody(validated, prepared);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key.trim()}` };
    let data: unknown;
    let status: number;
    try {
      if (Capacitor.isNativePlatform()) {
        const response = await CapacitorHttp.post({
          url: service.endpoint,
          headers,
          data: requestBody,
          connectTimeout: 20000,
          readTimeout: 60000,
        });
        data = response.data;
        status = response.status;
      } else {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal?.addEventListener('abort', cancel, { once: true });
        const timer = setTimeout(() => controller.abort(), 60000);
        try {
          const response = await fetch(
            import.meta.env.DEV ? service.devEndpoint : service.endpoint,
            {
              method: 'POST',
              headers,
              body: JSON.stringify(requestBody),
              signal: controller.signal,
            },
          );
          status = response.status;
          data = await response.json().catch(() => null);
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener('abort', cancel);
        }
      }
    } catch {
      throw new Error(`连接${service.name}失败或超时，请检查网络后重试。`);
    }
    if (status < 200 || status >= 300) {
      const serviceCode = String(
        (data as { error?: { code?: unknown } } | null)?.error?.code ?? '',
      );
      if (validated.provider === 'zhipu' && status === 429 && serviceCode === '1305')
        throw new Error(`${service.name}免费模型当前繁忙，请稍后重试（1305）`);
      const messages: Record<number, string> = {
        400: '请求未被接受，请检查模型设置或在服务平台查看账户状态',
        401: `${service.name} API Key 无效，请在设置中检查`,
        402: `${service.name}账户余额或额度不足，请在服务平台检查`,
        403: `${service.name}账户暂无访问权限，请在服务平台检查开通状态`,
        429: `${service.name}当前限流或可用额度不足，请稍后重试`,
      };
      throw new Error(messages[status] || `${service.name}暂时无法响应（${status}），请稍后再试`);
    }
    const businessError = (data as { base_resp?: { status_code?: number } } | null)?.base_resp
      ?.status_code;
    if (businessError)
      throw new Error(`${service.name}请求失败（${businessError}），请检查 Key、模型权限和余额`);
    return data;
  };
  return async (body, key) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await send(body, key);
      } catch (error) {
        checkCancelled();
        if (attempt >= 2 || !(error instanceof Error) || !error.message.includes('（1305）'))
          throw error;
        await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1500));
      }
    }
  };
}
