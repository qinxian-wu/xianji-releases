import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, ImagePlus, Paperclip, Plus, X } from 'lucide-react';
import {
  attachmentModelError,
  FILE_ACCEPT,
  IMAGE_ACCEPT,
  loadAttachment,
  MAX_ATTACHMENTS,
  removeAttachmentFiles,
  supportsImages,
} from '../../assistant/attachments';
import type { AttachmentPayload, ChatAttachment } from '../../assistant/attachments';
import type { AiConfig } from '../../assistant/providers';
import { importAttachment } from '../../assistant/attachmentImport';
import { Sheet } from '../../ui/Sheet';
import './attachments.css';

function AttachmentItem({
  item,
  remove,
  disabled,
}: {
  item: ChatAttachment;
  remove?: () => void;
  disabled?: boolean;
}) {
  const [payload, setPayload] = useState<AttachmentPayload | null>(null),
    [error, setError] = useState(''),
    [open, setOpen] = useState(false);
  const chip = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!chip.current) return;
    const observer = new IntersectionObserver(
      entries => setVisible(entries.some(entry => entry.isIntersecting)),
      { rootMargin: '100px' },
    );
    observer.observe(chip.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    if (open || visible)
      void loadAttachment(item)
        .then(data => {
          if (active) {
            setPayload(data);
            setError('');
          }
        })
        .catch(e => {
          if (active) setError(e instanceof Error ? e.message : '附件无法读取');
        });
    else setPayload(null);
    return () => {
      active = false;
    };
  }, [item.id, open, visible]);
  return (
    <>
      <div ref={chip} className="attachment-chip">
        <button
          type="button"
          className="attachment-preview-button"
          onClick={() => setOpen(true)}
          aria-label={`预览附件：${item.name}`}
        >
          {payload?.images[0] ? (
            <img src={payload.images[0].url} alt="附件缩略图" />
          ) : (
            <FileText size={22} />
          )}
          <span>
            <strong>{item.name}</strong>
            <small>
              {error
                ? '读取失败 · 点此查看'
                : `${Math.ceil(item.size / 1024)} KB · ${item.imageCount ? `${item.imageCount}张图` : `${item.textLength}字`}`}
            </small>
          </span>
        </button>
        {remove && (
          <button
            type="button"
            className="attachment-remove"
            aria-label={`移除附件：${item.name}`}
            onClick={remove}
            disabled={disabled}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && (
        <Sheet title="附件预览" close={() => setOpen(false)} className="attachment-preview-sheet">
          <div className="attachment-preview-content">
            <h3>{item.name}</h3>
            <p className="field-hint">{item.note}。这里显示的是将交给模型的内容，请核对。</p>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            {!payload && !error && <p role="status">正在读取…</p>}
            {payload?.images.map((image, index) => (
              <figure key={index}>
                <img src={image.url} alt={image.label} />
                <figcaption>{image.label}</figcaption>
              </figure>
            ))}
            {payload?.text && <pre>{payload.text}</pre>}
          </div>
        </Sheet>
      )}
    </>
  );
}
export function AttachmentList({
  items,
  remove,
  disabled = false,
}: {
  items: ChatAttachment[];
  remove?: (id: string) => void;
  disabled?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div className="attachment-list" aria-label={remove ? '待发送附件' : '消息附件'}>
      {items.map(item => (
        <AttachmentItem
          key={item.id}
          item={item}
          remove={remove ? () => remove(item.id) : undefined}
          disabled={disabled}
        />
      ))}
    </div>
  );
}
export function AttachmentPicker({
  items,
  onChange,
  config,
  disabled,
  onBusy,
  onError,
}: {
  items: ChatAttachment[];
  onChange: (items: ChatAttachment[]) => void;
  config: AiConfig;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onError: (error: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const images = useRef<HTMLInputElement>(null),
    files = useRef<HTMLInputElement>(null),
    lock = useRef(false);
  async function selected(list: FileList | null) {
    if (!list?.length || disabled || lock.current) return;
    const selected = Array.from(list);
    if (items.length + selected.length > MAX_ATTACHMENTS) {
      onError('一次最多选择4个附件，请分批发送');
      return;
    }
    lock.current = true;
    onBusy(true);
    onError('');
    const created: ChatAttachment[] = [];
    try {
      for (const file of selected) created.push(await importAttachment(file));
      const next = [...items, ...created];
      onChange(next);
      onError(attachmentModelError(next, config));
    } catch (error) {
      await removeAttachmentFiles(created);
      onError(error instanceof Error ? error.message : '附件读取失败，请重新选择');
    } finally {
      lock.current = false;
      onBusy(false);
    }
  }
  return (
    <div className="attachment-picker">
      <button
        type="button"
        className="attachment-add"
        aria-label="添加图片或附件"
        aria-haspopup="dialog"
        disabled={disabled || items.length >= MAX_ATTACHMENTS}
        onClick={() => setOpen(true)}
      >
        <Plus size={22} />
      </button>
      <input
        ref={images}
        hidden
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        aria-label="选择图片文件"
        onChange={e => {
          const selectedFiles = e.target.files;
          void selected(selectedFiles);
          e.target.value = '';
        }}
      />
      <input
        ref={files}
        hidden
        type="file"
        accept={FILE_ACCEPT}
        multiple
        aria-label="选择文档文件"
        onChange={e => {
          const selectedFiles = e.target.files;
          void selected(selectedFiles);
          e.target.value = '';
        }}
      />
      {open &&
        createPortal(
          <Sheet title="添加附件" close={() => setOpen(false)} className="attachment-menu">
            <div className="attachment-menu-content">
              <button
                type="button"
                className="attachment-option"
                disabled={!supportsImages(config)}
                onClick={() => {
                  setOpen(false);
                  images.current?.click();
                }}
              >
                <ImagePlus size={25} />
                <span>
                  <strong>图片</strong>
                  <small>相册图片或截图 · JPG / PNG / WebP / GIF</small>
                </span>
              </button>
              <button
                type="button"
                className="attachment-option"
                onClick={() => {
                  setOpen(false);
                  files.current?.click();
                }}
              >
                <Paperclip size={25} />
                <span>
                  <strong>文件</strong>
                  <small>PDF、Word（DOCX）、TXT、Markdown、CSV、JSON</small>
                </span>
              </button>
              <p className="field-hint">
                每次最多4个，每个不超过10MB。选择后可预览、移除；点击发送才会将读取的内容交给当前AI服务，按该服务用量计费。
              </p>
              {!supportsImages(config) && (
                <p className="field-hint">
                  当前型号可接收文件文字。图片或扫描PDF请先在设置选择 DeepSeek V4.1 Flash 或千问 3.8
                  Flash / Max。
                </p>
              )}
              <p className="field-hint">
                PDF最多12页，其中扫描页最多8页；Word读取正文文字。较长文档请拆分，复杂表格和小字请核对。附件随已发送对话保存在本机，业务JSON备份不包含附件。
              </p>
            </div>
          </Sheet>,
          document.body,
        )}
    </div>
  );
}
