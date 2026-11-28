import { memo, useId, useState } from 'react';
import Markdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import './assistantMessage.css';

// Only unwrap an explicitly labelled, whole-response Markdown fence. Code and
// JSON fences, literal backslashes and the stored message stay untouched.
export function displayMarkdown(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n');
  const opening = /^ {0,3}(`{3,}|~{3,})(?:markdown|md)\s*$/i.exec(lines[0]);
  if (!opening) return text;
  const closing = new RegExp(`^ {0,3}${opening[1][0]}{${opening[1].length},}\\s*$`);
  if (!closing.test(lines.at(-1) || '') || lines.slice(1, -1).some(line => closing.test(line)))
    return text;
  return lines.slice(1, -1).join('\n');
}

// Replies are untrusted display content, never WebView navigation commands.
export function messageUrl(url: string) {
  if (/^#[\w:.-]+$/.test(url)) return url;
  if (!/^https?:\/\//i.test(url)) return '';
  try {
    const parsed = new URL(url);
    return parsed.username || parsed.password ? '' : parsed.href;
  } catch {
    return '';
  }
}

const components: Components = {
  a: ({ href, children }) =>
    href ? (
      <a href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Never fetch model-provided image URLs automatically (including tracking URLs).
  img: ({ alt }) => <span className="message-image-label">[图片{alt ? `：${alt}` : ''}]</span>,
  table: ({ children }) => (
    <div className="message-table-scroll" role="region" aria-label="表格，可左右滑动" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
  pre: ({ children }) => (
    <pre tabIndex={0} aria-label="代码，可左右滑动">
      {children}
    </pre>
  ),
};
const plugins = [remarkGfm, remarkBreaks];

export const AssistantMessage = memo(function AssistantMessage({ text }: { text: string }) {
  const [source, setSource] = useState(false);
  const id = useId();
  return (
    <div className="assistant-message">
      <div id={id} className={source ? 'message-source' : 'message-markdown'}>
        {source ? (
          text
        ) : (
          <Markdown
            remarkPlugins={plugins}
            components={components}
            urlTransform={messageUrl}
            remarkRehypeOptions={{
              clobberPrefix: `note-${id}-`,
              footnoteLabel: '参考',
              footnoteBackLabel: '返回正文',
            }}
          >
            {displayMarkdown(text)}
          </Markdown>
        )}
      </div>
      <button
        className="message-source-toggle"
        type="button"
        aria-controls={id}
        aria-pressed={source}
        onClick={() => setSource(!source)}
      >
        {source ? '返回排版' : '查看原文'}
      </button>
    </div>
  );
});
