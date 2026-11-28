import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AssistantMessage, displayMarkdown, messageUrl } from './AssistantMessage';

const render = (text: string) => renderToStaticMarkup(<AssistantMessage text={text} />);

describe('assistant reply presentation', () => {
  it('renders structure, Chinese emphasis, nested lists and ordinary line breaks', () => {
    const html = render(
      '# 今日安排\n\n**重点**和*备注*\n第二行\n\n1. 工作\n   - 周报\n\n> 记得休息',
    );
    for (const tag of [
      '<h1>',
      '<strong>重点</strong>',
      '<em>备注</em>',
      '<br/>',
      '<ol>',
      '<ul>',
      '<blockquote>',
    ])
      expect(html).toContain(tag);
    expect(render('午餐 28 元\n地铁 6 元')).toContain('午餐 28 元<br/>\n地铁 6 元');
  });
  it('renders GFM tables, checklists and code without turning them into business actions', () => {
    const html = render(
      '| 类别 | 金额 |\n| --- | ---: |\n| 餐饮 | 28 |\n\n- [x] 已完成\n- [ ] 待处理\n\n~~取消~~ `task_id`\n\n```json\n{"title":"**不是加粗**"}\n```',
    );
    expect(html).toContain('<table>');
    expect(html).toContain('text-align:right');
    expect(html).toContain('type="checkbox" disabled="" checked=""');
    expect(html).toContain('<del>取消</del>');
    expect(html).toContain('language-json');
    expect(html).toContain('**不是加粗**');
    expect(html).not.toContain('<strong>不是加粗');
  });
  it('accepts explicit whole-response Markdown fences without rewriting code or raw text', () => {
    expect(displayMarkdown('```markdown\n## 周计划\n\n**完成**\n```')).toBe(
      '## 周计划\n\n**完成**',
    );
    expect(displayMarkdown('~~~~md\n```js\nconst x=1\n```\n~~~~')).toContain('```js');
    for (const source of [
      '```json\n{"a":1}\n```',
      '```\n# 字面标题\n```',
      '```markdown\n# 一\n```\n中间文字\n```',
      '路径 C:\\new\\tasks',
      '```markdown\n没有闭合',
    ])
      expect(displayMarkdown(source)).toBe(source);
    expect(render('```markdown\n## 周计划\n```')).toContain('<h2>周计划</h2>');
  });
  it('does not execute raw HTML, load model images or allow unsafe navigation', () => {
    const html = render(
      '<script>alert(1)</script>\n\n<img src="https://invalid.test/tracker" onerror="alert(1)">\n\n![说明](https://invalid.test/image)\n\n[危险](javascript:alert) [文件](file:///secret) [协议](intent://open) [安全](https://example.com/help)',
    );
    expect(html).not.toMatch(/<(script|img|iframe)\b/);
    expect(html).not.toMatch(/href="(javascript|file|intent):/);
    expect(html).toContain('[图片：说明]');
    expect(html).toContain(
      'href="https://example.com/help" target="_blank" rel="noopener noreferrer"',
    );
  });
  it('keeps only absolute HTTP links and local footnote links', () => {
    for (const url of [
      '/local',
      '//evil.test',
      'javascript:alert(1)',
      'data:text/html,test',
      'https://user:pass@example.com/',
      'http://',
      'mailto:a@b.com',
    ])
      expect(messageUrl(url)).toBe('');
    expect(messageUrl('https://example.com/path')).toBe('https://example.com/path');
    expect(messageUrl('#note-r1-fn')).toBe('#note-r1-fn');
    const html = render('备注[^1]\n\n[^1]: 补充');
    expect(html).toContain('参考');
    expect(html).toContain('href="#note-');
  });
  it('retains readable content for partial Markdown and allows original source inspection', () => {
    const html = render('**还没闭合\n\n```txt\n123 < 456\n末行');
    expect(html).toContain('**还没闭合');
    expect(html).toContain('123 &lt; 456');
    expect(html).toContain('末行');
    expect(html).toContain('查看原文');
  });
});
