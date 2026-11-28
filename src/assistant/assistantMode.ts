export type AssistantMode = 'operate' | 'chat';
// Preserve existing behaviour for older conversations and new conversations.
export const defaultAssistantMode: AssistantMode = 'operate';
export const assistantModeLabels: Record<AssistantMode, string> = {
  operate: '执行操作',
  chat: '对话聊天',
};
