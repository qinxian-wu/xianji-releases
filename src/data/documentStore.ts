import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

/**
 * Named JSON documents kept outside the shared Preferences file.
 *
 * On Android each document is an AtomicFile under files/documents (see
 * DocumentStorePlugin.java): a write either fully replaces the previous version or
 * leaves it untouched. In the browser (development and unit tests) documents fall back
 * to Preferences keys with a distinct prefix.
 */
const NativeDocuments = registerPlugin<{
  read(options: { name: string }): Promise<{ text: string | null }>;
  write(options: { name: string; text: string }): Promise<void>;
  remove(options: { name: string }): Promise<void>;
}>('DocumentStore');

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}(\/[A-Za-z0-9][A-Za-z0-9_-]{0,95}){0,2}$/;
const fallbackKey = (name: string) => `daylist.doc.${name}`;

function checked(name: string) {
  if (!NAME.test(name)) throw Error('本机文件名称无效');
  return name;
}

export async function readDocument(name: string): Promise<string | null> {
  checked(name);
  if (Capacitor.isNativePlatform()) return (await NativeDocuments.read({ name })).text ?? null;
  return (await Preferences.get({ key: fallbackKey(name) })).value;
}

export async function writeDocument(name: string, text: string): Promise<void> {
  checked(name);
  if (Capacitor.isNativePlatform()) await NativeDocuments.write({ name, text });
  else await Preferences.set({ key: fallbackKey(name), value: text });
}

export async function removeDocument(name: string): Promise<void> {
  checked(name);
  if (Capacitor.isNativePlatform()) await NativeDocuments.remove({ name });
  else await Preferences.remove({ key: fallbackKey(name) });
}

/** Write, then read back and compare, so a migration never trusts an unverified copy. */
export async function writeVerifiedDocument(name: string, text: string): Promise<void> {
  await writeDocument(name, text);
  if ((await readDocument(name)) !== text) throw Error('本机文件写入后校验不一致');
}
