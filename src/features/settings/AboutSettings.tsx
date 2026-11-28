import { useState } from 'react';
import { Copy } from 'lucide-react';
import { version } from '../../../package.json';
import { Capacitor, registerPlugin } from '@capacitor/core';

const contactQQ = '3325981408';
const clipboard = registerPlugin<{ writeText(options: { text: string }): Promise<void> }>(
  'DeviceClipboard',
);

export function AboutSettings() {
  const [status, setStatus] = useState('');
  async function copyContact() {
    try {
      if (Capacitor.isNativePlatform()) await clipboard.writeText({ text: contactQQ });
      else await navigator.clipboard.writeText(contactQQ);
      setStatus('QQ 号已复制，打开 QQ 搜索即可联系。');
    } catch {
      setStatus('未能复制，请长按上方号码复制。');
    }
  }
  return (
    <details className="about-settings disclosure">
      <summary>
        关于我们 <small>弦记 · {version}</small>
      </summary>
      <div className="about-content">
        <h3>弦记</h3>
        <p className="about-tagline">记录生活，安排每一天。</p>
        <dl>
          <div>
            <dt>开发者</dt>
            <dd>琴弦</dd>
          </div>
          <div>
            <dt>当前版本</dt>
            <dd>{version}</dd>
          </div>
          <div>
            <dt>联系 QQ</dt>
            <dd className="contact-qq">{contactQQ}</dd>
          </div>
        </dl>
        <p>有建议或遇到问题，欢迎通过 QQ 联系我。</p>
        <button type="button" className="about-copy" onClick={() => void copyContact()}>
          <Copy size={16} />
          复制 QQ 号
        </button>
        {status && (
          <p className="about-copy-status" role="status">
            {status}
          </p>
        )}
      </div>
    </details>
  );
}
