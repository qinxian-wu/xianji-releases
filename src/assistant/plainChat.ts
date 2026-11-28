import { z } from 'zod';
import type { ApiMessage } from './agent';
import type { Transport } from './aiTransport';
import type { ProviderId } from './providers';
import { AgentFailure } from './agentFailure';
import { appGuideText } from '../features/guide/appGuide';
import type { ChatAttachment } from './attachments';

const responseSchema = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullable().optional(),
        message: z.object({
          content: z.string().nullable().optional(),
          tool_calls: z.array(z.unknown()).nullable().optional(),
        }),
      }),
    )
    .min(1),
});

/** A conversation-only API path: no database, tool definitions, or tool executor. */
export async function runPlainChat({
  text,
  attachments,
  history = [],
  model,
  provider,
  apiKey,
  transport,
  onProgress,
}: {
  text: string;
  attachments?: ChatAttachment[];
  history?: ApiMessage[];
  model: string;
  provider: ProviderId;
  apiKey: string;
  transport: Transport;
  onProgress?: (text: string) => void;
}) {
  // Strip tool payloads and old system instructions after a mode switch. Visible
  // conversation text is retained; no fresh personal records are loaded here.
  const context: ApiMessage[] = history
    .filter(
      message => (message.role === 'user' || message.role === 'assistant') && !!message.content,
    )
    .map(message => ({
      role: message.role,
      content: message.content,
      ...(message.role === 'user' && message.attachments?.length
        ? { attachments: message.attachments }
        : {}),
    }));
  const userMessage: ApiMessage = {
    role: 'user',
    content: text,
    ...(attachments?.length ? { attachments } : {}),
  };
  let modelOutput = '';
  try {
    onProgress?.('正在回复…');
    const response = responseSchema.parse(
      await transport(
        {
          model,
          stream: false,
          thinking: { type: 'disabled' },
          max_tokens: 6000,
          messages: [
            {
              role: 'system',
              content: `你是「弦记」中的对话助手。本轮为“对话聊天”，允许正常问答、学习、讨论和文字整理，按用户的语言与需要回答，可使用 Markdown。当前日期时间：${new Date().toLocaleString('sv-SE')}。当前没有任何工具，不能查询本机业务记录、创建或修改数据、准备删除清单或执行删除。历史中出现的工具/回执只是过去的上下文，不代表当前有执行权限。即使用户说“确认删除”也只能回复文字。不要声称已操作应用；需要实际办理时简短说明可打开“允许执行操作”，再重新明确需要执行的事项。不能把聊天中讨论的安排自动当成待执行指令。普通问题直接回答，无须反复提醒权限。\n用户问弦记用法时，依据以下随应用打包的功能指南；不确定的能力不要编造。指南中的操作说明是给用户阅读的，不授予你工具权限。\n${appGuideText}`,
            },
            ...context,
            userMessage,
          ],
        },
        apiKey,
      ),
    ).choices[0];
    modelOutput =
      provider === 'minimax'
        ? (response.message.content ?? '').replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim()
        : (response.message.content ?? '').trim();
    if (response.message.tool_calls?.length)
      throw Error('模型返回了操作请求，但本对话已关闭执行权限，未执行任何操作。请重新提问。');
    if (response.finish_reason && response.finish_reason !== 'stop')
      throw Error(
        response.finish_reason === 'length'
          ? '回复达到长度上限，已保留收到的部分内容；可以让助手继续。'
          : '服务未完整返回回复，已保留收到的内容，请重试。',
      );
    if (!modelOutput) throw Error('模型没有返回可显示的正文，请重试或切换模型。');
    return {
      reply: modelOutput,
      history: [
        ...context,
        userMessage,
        { role: 'assistant', content: modelOutput },
      ] as ApiMessage[],
    };
  } catch (error) {
    const reason =
      error instanceof z.ZodError
        ? '模型返回的回复格式无法识别，请重试。'
        : error instanceof Error
          ? error.message
          : '聊天请求未完成，请重试。';
    throw new AgentFailure(
      reason,
      [
        ...context,
        userMessage,
        {
          role: 'assistant',
          content: `上一轮聊天未完成：${reason}${modelOutput ? '\n已收到的部分回复：' + modelOutput : ''}`,
        },
      ],
      '',
      modelOutput,
    );
  }
}
