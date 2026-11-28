import { unzipSync, strFromU8 } from 'fflate';
import { storeAttachment } from './attachments';
import type { AttachmentPayload } from './attachments';

const MAX_SOURCE = 10 * 1024 * 1024;
function checkText(text: string) {
  if (!text.trim()) throw Error('未提取到文字，请选择图片或有正文的文件');
  if (text.length > 60000) throw Error('文件文字超过6万字，请拆分后上传；没有截断读取');
  return text;
}
function jpeg(canvas: HTMLCanvasElement) {
  for (const quality of [0.88, 0.76, 0.64]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= 1600000) return url;
  }
  throw Error('图片细节过多，请裁剪需要识别的部分后重试');
}
async function imagePayload(file: File): Promise<AttachmentPayload> {
  const source = URL.createObjectURL(file),
    image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(Error('图片无法解码，请使用 JPG、PNG、WebP 或 GIF'));
      image.src = source;
    });
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth * image.naturalHeight > 40000000
    )
      throw Error('图片尺寸过大，请裁剪或缩小后重试');
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw Error('当前设备无法处理图片');
    try {
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return {
        text: '',
        images: [{ label: '所选图片（已压缩，细小文字请核对）', url: jpeg(canvas) }],
      };
    } finally {
      canvas.width = canvas.height = 1;
    }
  } finally {
    image.src = '';
    URL.revokeObjectURL(source);
  }
}
function decodeText(bytes: Uint8Array) {
  let value: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    value = new TextDecoder('utf-16le', { fatal: true }).decode(bytes);
  else if (bytes[0] === 0xfe && bytes[1] === 0xff)
    value = new TextDecoder('utf-16be', { fatal: true }).decode(bytes);
  else {
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      value = new TextDecoder('gb18030', { fatal: true }).decode(bytes);
    }
  }
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value))
    throw Error('文件不像可读文本，请选择原始 TXT、CSV、Markdown 或 JSON');
  return checkText(value.replace(/^\uFEFF/, ''));
}
function docxText(bytes: Uint8Array) {
  let count = 0;
  const files = unzipSync(bytes, {
    filter: item => {
      if (++count > 2000) throw Error('Word文档结构过大，请导出正文为TXT后上传');
      if (item.name !== 'word/document.xml') return false;
      if (item.originalSize > 4 * 1024 * 1024) throw Error('Word正文过大，请拆分后上传');
      return true;
    },
  });
  const raw = files['word/document.xml'];
  if (!raw) throw Error('不是可读取的DOCX文件；旧版DOC请另存为DOCX');
  const xml = strFromU8(raw);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('文档格式不受支持，请另存为TXT');
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.querySelector('parsererror')) throw Error('Word正文已损坏，请重新导出');
  function text(node: Element): string {
    if (node.localName === 't') return node.textContent ?? '';
    if (['tab', 'br', 'cr'].includes(node.localName)) return node.localName === 'tab' ? '\t' : '\n';
    const content = Array.from(node.children).map(text).join('');
    return (
      content + (node.localName === 'tc' ? '\t' : ['p', 'tr'].includes(node.localName) ? '\n' : '')
    );
  }
  return checkText(text(document.documentElement).trim());
}
async function pdfPayload(bytes: Uint8Array): Promise<AttachmentPayload> {
  // Android WebView may lack newer runtime APIs even after syntax transpilation.
  await import('./pdfRuntime');
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // Use Vite's worker pipeline so the worker also follows the WebView JS target.
  const worker = await import('./pdfWorker.ts?worker&url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const assets = new URL('pdf-assets/', document.baseURI).href;
  const loading = pdfjs.getDocument({
    data: bytes,
    useSystemFonts: true,
    disableFontFace: true,
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/',
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void loading.destroy();
  }, 45000);
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 12) throw Error('PDF最多支持12页，请先拆分需要处理的部分');
    const payload: AttachmentPayload = { text: '', images: [] };
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number),
        content = await page.getTextContent();
      const text = content.items
        .map(item => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .trim();
      if (text.length >= 30) payload.text += `\n第${number}页：\n${text}\n`;
      else {
        if (payload.images.length >= 8) throw Error('扫描页超过8页，请拆分PDF或选择需要的页面图片');
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(2, 1800 / Math.max(original.width, original.height)),
        });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        try {
          await page.render({ canvas, viewport, background: '#fff' }).promise;
          payload.images.push({
            label: `PDF第${number}页（扫描图，识别结果请核对）`,
            url: jpeg(canvas),
          });
        } finally {
          canvas.width = canvas.height = 1;
        }
      }
      page.cleanup();
      if (payload.text.length > 60000) throw Error('PDF正文超过6万字，请拆分后上传；没有截断读取');
    }
    return payload;
  } catch (error) {
    if (timedOut) throw Error('PDF读取超时，请拆分较小文件后重试');
    if (error instanceof Error && error.name === 'PasswordException')
      throw Error('PDF已加密，请先在本机解除密码后再上传');
    if (
      error instanceof Error &&
      /^(PDF最多支持|扫描页超过|PDF正文超过|图片细节过多)/.test(error.message)
    )
      throw error;
    throw Error('PDF无法读取，可能已损坏或当前系统WebView不支持；请尝试另存PDF、文字或页面截图');
  } finally {
    clearTimeout(timer);
    await loading.destroy();
  }
}
export async function importAttachment(file: File) {
  if (!file.size || file.size > MAX_SOURCE) throw Error('单个附件需为非空文件且不超过10MB');
  const ext = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  if (
    ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ||
    /^image\/(jpeg|png|webp|gif)$/.test(file.type)
  )
    return storeAttachment(
      file.name,
      file.size,
      'image',
      await imagePayload(file),
      ext === 'gif' || file.type === 'image/gif'
        ? '静态预览，动画仅取一帧'
        : '已压缩图片，可预览核对',
    );
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === 'pdf')
    return storeAttachment(
      file.name,
      file.size,
      'document',
      await pdfPayload(bytes),
      '文字页仅提取正文（不含图表），少文字页转图；图表请另传截图',
    );
  if (ext === 'docx')
    return storeAttachment(
      file.name,
      file.size,
      'document',
      { text: docxText(bytes), images: [] },
      '已提取Word正文文字，不含嵌入图片、页眉和批注',
    );
  if (['txt', 'md', 'csv', 'json'].includes(ext))
    return storeAttachment(
      file.name,
      file.size,
      'document',
      { text: decodeText(bytes), images: [] },
      '已读取文本内容，排版以原文件为准',
    );
  throw Error('暂支持图片、PDF、DOCX、TXT、Markdown、CSV和JSON；其他格式请先转换');
}
