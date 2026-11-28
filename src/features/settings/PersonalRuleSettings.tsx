import { useEffect, useState } from 'react';
import { readRules, replaceRules } from '../../assistant/personalRules';
import { errorText } from '../../ui/feedback';

export function PersonalRuleSettings({ disabled }: { disabled: boolean }) {
  const [original, setOriginal] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    readRules()
      .then(rows => {
        if (active) {
          setOriginal(rows);
          setText(rows.join('\n'));
        }
      })
      .catch(e => {
        if (active) setStatus(errorText(e));
      });
    return () => {
      active = false;
    };
  }, []);
  async function save() {
    if (!original || saving || disabled) return;
    setSaving(true);
    try {
      const rows = await replaceRules(original, text.split('\n'));
      setOriginal(rows);
      setText(rows.join('\n'));
      setStatus('已保存，下一条消息生效。');
    } catch (e) {
      setStatus(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="disclosure">
      <summary>助手个人规则</summary>
      <p className="field-hint">
        每行一条，删去一行即可移除。规则保存在本机，使用助手（以及开启联动的日记对话/成篇）时会随请求发给所选模型。也可以在聊天里发送“记住：规则内容”。
      </p>
      <label>
        个人规则
        <textarea
          rows={5}
          value={text}
          disabled={disabled || saving || !original}
          placeholder="没说时间的待办直接建任务，不用问我是任务还是日程。"
          onChange={e => {
            setText(e.target.value);
            setStatus('');
          }}
        />
      </label>
      <button
        type="button"
        className="setting-action"
        disabled={disabled || saving || !original || text === original.join('\n')}
        onClick={() => void save()}
      >
        保存规则
      </button>
      {status && (
        <p className="field-hint" role="status">
          {status}
        </p>
      )}
    </details>
  );
}
