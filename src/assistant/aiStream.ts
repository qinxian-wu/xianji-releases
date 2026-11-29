import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { aiConfigSchema, providers, providerBody } from './providers';
import type { AiConfig } from './providers';
import { chargeCall, readUsage } from './billing';
import type { CallCharge, RateOverrides, TokenUsage } from './billing';
import { newId } from '../domain/domain';

const native = registerPlugin<{
  start(options: { id: string; url: string; key: string; body: string }): Promise<void>;
  cancel(options: { id: string }): Promise<void>;
  addListener(
    event: 'chunk',
    listener: (event: { id: string; line: string }) => void,
  ): Promise<PluginListenerHandle>;
}>('AiStream');

/** Parses arbitrarily split SSE lines. Tool calls and reasoning are never executed or displayed. */
export class ChatStreamParser {
  private buffer = '';
  text = '';
  finished = false;
  usage: TokenUsage | null = null;
  private reason = '';
  constructor(private onText: (text: string) => void) {}
  push(chunk: string) {
    this.buffer += chunk;
    if (this.buffer.length > 200000) throw Error('模型数据超出上限');
    let end: number;
    while ((end = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, end).trimEnd();
      this.buffer = this.buffer.slice(end + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') {
        this.finished = true;
        continue;
      }
      if (!data) continue;
      const value = JSON.parse(data);
      if (value.error) throw Error('模型服务返回错误，请检查额度或稍后重试');
      const parsedUsage = readUsage(value);
      if (parsedUsage) this.usage = parsedUsage;
      const choice = value.choices?.[0];
      if (choice?.delta?.tool_calls?.length) throw Error('日记对话不允许执行工具操作');
      if (choice?.finish_reason) this.reason = choice.finish_reason;
      const token = choice?.delta?.content;
      if (typeof token === 'string') {
        this.text += token;
        if (this.text.length > 48000) throw Error('回复达到长度上限，已保留收到的内容');
        this.onText(this.text.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, ''));
      }
    }
  }
  finish() {
    if (this.buffer) this.push('\n');
    if (this.reason && this.reason !== 'stop') throw Error('回复未完整结束，已保留收到的内容');
    if (!this.finished && this.reason !== 'stop') throw Error('连接中断，已保留收到的内容');
    const text = this.text.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
    if (!text) throw Error('模型没有返回正文，请重试');
    return text;
  }
}

export async function streamChat(
  config: AiConfig,
  key: string,
  messages: { role: string; content: string }[],
  signal: AbortSignal,
  onText: (text: string) => void,
  options?: {
    rates?: RateOverrides;
    onCharge?: (charge: CallCharge) => void;
    diaryReasoning?: boolean;
  },
) {
  const validated = aiConfigSchema.parse(config),
    service = providers[validated.provider];
  if (!key.trim()) throw Error(`请先在现有助手设置中填写${service.name} API Key`);
  if (signal.aborted) throw Error('本次请求已停止');
  const reasoning = validated.provider === 'deepseek' && options?.diaryReasoning;
  const streamPayload: Record<string, unknown> = {
    messages,
    stream: true,
    max_tokens: reasoning ? 16000 : 4000,
  };
  if (['deepseek', 'qwen', 'kimi'].includes(validated.provider)) {
    streamPayload.stream_options = { include_usage: true };
  }
  const body = JSON.stringify(providerBody(validated, streamPayload, options));
  const parser = new ChatStreamParser(onText);
  const start = Date.now();
  let requested = false;
  try {
    if (Capacitor.getPlatform() === 'android') {
      const id = newId();
      let failure: unknown;
      const listener = await native.addListener('chunk', e => {
        if (e.id !== id || signal.aborted || failure) return;
        try {
          parser.push(`${e.line}\n`);
        } catch (error) {
          failure = error;
          void native.cancel({ id });
        }
      });
      const cancel = () => {
        void native.cancel({ id });
      };
      signal.addEventListener('abort', cancel, { once: true });
      try {
        if (signal.aborted) throw Error('本次请求已停止');
        requested = true;
        await native.start({ id, url: service.endpoint, key: key.trim(), body });
        if (failure) throw failure;
      } finally {
        signal.removeEventListener('abort', cancel);
        await listener.remove();
      }
    } else {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal.addEventListener('abort', cancel, { once: true });
      const timer = setTimeout(cancel, reasoning ? 300000 : 120000);
      try {
        if (signal.aborted) throw Error('本次请求已停止');
        requested = true;
        const response = await fetch(import.meta.env.DEV ? service.devEndpoint : service.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.trim()}` },
          body,
          signal: controller.signal,
        });
        if (!response.ok)
          throw Error(`模型服务请求失败（${response.status}），请检查 Key、额度或稍后重试`);
        if (!response.body) throw Error('当前环境不支持流式响应');
        const reader = response.body.getReader(),
          decoder = new TextDecoder();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            parser.push(decoder.decode(value, { stream: true }));
          }
          parser.push(decoder.decode());
        } finally {
          await reader.cancel().catch(() => {});
        }
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
      }
    }
    if (signal.aborted) throw Error('本次请求已停止');
    return parser.finish();
  } finally {
    if (requested && options?.onCharge) {
      options.onCharge(
        chargeCall(
          parser.usage
            ? {
                usage: {
                  prompt_tokens: parser.usage.input,
                  completion_tokens: parser.usage.output,
                  ...(parser.usage.cached !== null
                    ? { prompt_cache_hit_tokens: parser.usage.cached }
                    : {}),
                },
              }
            : null,
          validated,
          options.rates ?? {},
          start,
          Date.now(),
        ),
      );
    }
  }
}
