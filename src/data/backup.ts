import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { localDay } from '../domain/domain';
import type { Database } from '../domain/domain';
const documentExport = registerPlugin<{
  saveFile(options: {
    name: string;
    data: string;
    mime: string;
    encoding?: 'base64';
  }): Promise<{ saved: boolean }>;
}>('DocumentExport');

export async function savePngDocument(dataUrl: string, name: string) {
  if (!dataUrl.startsWith('data:image/png;base64,')) throw Error('图片格式不正确');
  const data = dataUrl.slice('data:image/png;base64,'.length);
  if (Capacitor.isNativePlatform())
    return (await documentExport.saveFile({ data, name, mime: 'image/png', encoding: 'base64' }))
      .saved;
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export async function saveTextDocument(data: string, name: string, mime: string) {
  if (Capacitor.isNativePlatform())
    return (await documentExport.saveFile({ data, name, mime: mime.split(';')[0] })).saved;
  await exportTextFile(data, name, mime, '导出弦记问题记录');
  return true;
}

export async function exportBackup(db: Database) {
  const name = `弦记备份-${localDay()}.json`;
  const data = JSON.stringify(db, null, 2);
  return exportRawBackup(data, name);
}
export async function exportRawBackup(data: string, name = `弦记原始记录-${localDay()}.json`) {
  return exportTextFile(data, name, 'application/json', '保存弦记备份', '导出备份');
}
export async function exportTextFile(
  data: string,
  name: string,
  mime: string,
  title: string,
  dialogTitle = title,
) {
  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      path: name,
      data,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title, files: [file.uri], dialogTitle });
  } else {
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
