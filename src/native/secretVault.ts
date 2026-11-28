import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ProviderId } from '../assistant/providers';
const vault = registerPlugin<{
  getKey(options: { provider: string }): Promise<{ key: string }>;
  setKey(options: { provider: string; key: string }): Promise<void>;
  removeKey(options: { provider: string }): Promise<void>;
}>('SecretVault');
export const canRememberKeys = () => Capacitor.isNativePlatform();
export async function loadRememberedKey(provider: ProviderId) {
  return canRememberKeys() ? (await vault.getKey({ provider })).key : '';
}
export async function persistRememberedKey(provider: ProviderId, key: string, remember: boolean) {
  if (!canRememberKeys()) {
    if (remember) throw new Error('加密保存 Key 仅在安卓 App 中提供');
    return;
  }
  if (remember && key.trim()) await vault.setKey({ provider, key: key.trim() });
  else await vault.removeKey({ provider });
}
