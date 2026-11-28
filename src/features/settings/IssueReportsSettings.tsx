import { useDraftStatus } from '../../ui/draftState';
import { useEffect, useRef, useState } from 'react';
import { exportTextFile, saveTextDocument } from '../../data/backup';
import { errorText } from '../../ui/feedback';
import {
  issueExport,
  issueKindLabels,
  loadIssueReports,
  removeIssueReport,
  saveIssueNote,
  saveTesterName,
  saveIssueEdits,
} from '../../assistant/issueReports';
import type { IssueRecord, IssueStore } from '../../assistant/issueReports';
import './issueReports.css';

export function IssueReportsSettings({
  disabled = false,
  apiKey = '',
  open = false,
}: {
  disabled?: boolean;
  apiKey?: string;
  open?: boolean;
}) {
  const [store, setStore] = useState<IssueStore | null>(null);
  const [tester, setTester] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [status, setStatus] = useState('');
  const [limit, setLimit] = useState(30);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const lock = useRef(false);
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    let active = true;
    void loadIssueReports()
      .then(value => {
        if (active) {
          setStore(value);
          setTester(value.testerName);
        }
      })
      .catch(e => {
        if (active) setError(errorText(e));
      });
    const refresh = () => {
      void loadIssueReports()
        .then(value => {
          if (active) setStore(value);
        })
        .catch(e => {
          if (active) setError(errorText(e));
        });
    };
    window.addEventListener('daylist:issues-changed', refresh);
    return () => {
      active = false;
      window.removeEventListener('daylist:issues-changed', refresh);
    };
  }, []);
  const locked = disabled || busy || !store;
  const dirtyNotes = !!store?.records.some(
    row => notes[row.id] !== undefined && notes[row.id] !== row.note,
  );
  const dirty = dirtyNotes || (!!store && tester !== store.testerName);
  async function act(work: () => Promise<void>) {
    if (disabled || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function saveAll() {
    if (disabled || lock.current || !store) throw Error('当前无法保存，请稍后重试');
    lock.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const edits = Object.fromEntries(
        Object.entries(notes).filter(
          ([id, note]) => store.records.find(row => row.id === id)?.note !== note,
        ),
      );
      const next = await saveIssueEdits(tester, edits, [apiKey]);
      setStore(next);
      setTester(next.testerName);
      setNotes({});
      setStatus('所有更改已保存');
    } catch (e) {
      setError(errorText(e));
      throw e;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useDraftStatus({ dirty, saving: busy, save: saveAll });
  async function exportAll(format: 'txt' | 'json', share = false) {
    await act(async () => {
      // Save the visible nickname before exporting, so a newly typed tester isn't lost.
      const current = await saveTesterName(tester, [apiKey]);
      setStore(current);
      setTester(current.testerName);
      const file = issueExport(current, format, [apiKey]);
      if (share) {
        try {
          await exportTextFile(file.data, file.name, file.mime, '导出弦记问题记录');
          setStatus('分享操作已结束，问题记录仍保留在本机。');
        } catch (e) {
          if (errorText(e).toLowerCase().includes('cancel'))
            setStatus('已取消分享，问题记录仍保留。');
          else throw e;
        }
      } else {
        const saved = await saveTextDocument(file.data, file.name, file.mime);
        setStatus(saved ? '文件已导出，问题记录仍保留在本机。' : '已取消导出，问题记录仍保留。');
      }
    });
  }
  return (
    <details
      ref={root}
      className="issue-settings disclosure"
      open={open || undefined}
      data-unsaved-feedback={dirty}
      data-feedback-saving={busy}
      data-feedback-saveable="true"
    >
      <summary>
        问题记录 <small>{store ? `${store.records.length} 条` : '读取中'}</small>
      </summary>
      <div className="issue-save-bar">
        <span role="status">
          {!store
            ? '正在读取记录…'
            : busy
              ? '正在处理…'
              : dirty
                ? '有未保存的更改'
                : '更改已保存到本机'}
        </span>
        <button
          type="button"
          className="primary-button"
          disabled={locked || !dirty}
          onClick={() => void saveAll().catch(() => {})}
        >
          保存全部更改
        </button>
      </div>
      <p className="field-hint">
        自动收集助手报错或明确表示无法办理的一轮问答，也可在回复下点击「记录问题」。自动识别可能遗漏或误判。问题记录独立保存在本机，删除原对话不影响这里。
      </p>
      <label>
        测试人员昵称（可选）
        <input
          aria-label="测试人员昵称"
          value={tester}
          maxLength={80}
          disabled={locked}
          placeholder="例如：测试员小林"
          onChange={event => setTester(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="text-button"
        disabled={locked || tester === store?.testerName}
        onClick={() =>
          void act(async () => {
            const next = await saveTesterName(tester, [apiKey]);
            setStore(next);
            setTester(next.testerName);
            setStatus('测试人员昵称已保存');
          })
        }
      >
        保存昵称
      </button>
      <div className="issue-export-actions">
        <button
          type="button"
          className="setting-action"
          disabled={locked || dirtyNotes || !store?.records.length}
          onClick={() => void exportAll('txt')}
        >
          导出汇总（文本）
        </button>
        <button
          type="button"
          className="setting-action"
          disabled={locked || dirtyNotes || !store?.records.length}
          onClick={() => void exportAll('json')}
        >
          导出 JSON
        </button>
      </div>
      <button
        type="button"
        className="text-button"
        disabled={locked || dirtyNotes || !store?.records.length}
        onClick={() => void exportAll('txt', true)}
      >
        分享汇总
      </button>
      {dirtyNotes && <p className="field-hint">有说明尚未保存，请保存后再导出。</p>}
      <p className="field-hint">
        导出包含指令、回复、版本、模型、时间和已保存操作数量，不含连接设置和业务数据库。常见凭证会隐藏；问答可能含个人内容，请检查后分享。不会自动上传。昵称用于本机整份汇总，文件带独立编号，方便多位测试人员收集。
      </p>
      {store?.records.length === 0 && (
        <p className="issue-empty">
          还没有问题记录。发现助手没有完成需求时，可以在那条回复下手动记录。
        </p>
      )}
      {store?.records
        .slice()
        .reverse()
        .slice(0, limit)
        .map(record => (
          <IssueItem
            key={record.id}
            record={record}
            note={notes[record.id] ?? record.note}
            changeNote={note => setNotes(old => ({ ...old, [record.id]: note }))}
            disabled={locked}
            save={note =>
              act(async () => {
                const next = await saveIssueNote(record.id, note, [apiKey]);
                setStore(next);
                setNotes(old => {
                  const copy = { ...old };
                  delete copy[record.id];
                  return copy;
                });
                setStatus('补充说明已保存');
              })
            }
            remove={() =>
              act(async () => {
                setStore(await removeIssueReport(record.id));
                setNotes(old => {
                  const copy = { ...old };
                  delete copy[record.id];
                  return copy;
                });
                setStatus('已删除这条问题记录，原聊天和业务数据未改变');
              })
            }
          />
        ))}
      {store && store.records.length > limit && (
        <button type="button" className="text-button" onClick={() => setLimit(limit + 30)}>
          显示更多问题
        </button>
      )}
      <p className="field-hint">
        此汇总用于反馈问题，不能当作业务数据备份；卸载应用前请先导出。导出后不会自动清空。
      </p>
      {status && (
        <p className="field-hint" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}

function IssueItem({
  record,
  note,
  changeNote,
  disabled,
  save,
  remove,
}: {
  record: IssueRecord;
  note: string;
  changeNote: (note: string) => void;
  disabled: boolean;
  save: (note: string) => Promise<void>;
  remove: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false),
    [expanded, setExpanded] = useState(false);
  return (
    <details
      className="issue-item"
      onToggle={event => {
        setExpanded(event.currentTarget.open);
        if (!event.currentTarget.open) setConfirm(false);
      }}
    >
      <summary>
        {issueKindLabels[record.kind]} · {new Date(record.user.at).toLocaleString('zh-CN')}
        <span>{record.user.text.slice(0, 70)}</span>
      </summary>
      {expanded && (
        <>
          <p className="field-hint">
            {record.provider} / {record.model}
            <br />
            收集时版本 {record.appVersion} · {record.platform} · 已保存操作 {record.savedOperations}{' '}
            项
          </p>
          <strong>我的指令</strong>
          <div className="issue-text">{record.user.text}</div>
          <strong>助手回复</strong>
          <div className="issue-text">{record.assistant.text}</div>
          {record.assistant.explanation && (
            <>
              <strong>失败说明</strong>
              <div className="issue-text">{record.assistant.explanation}</div>
            </>
          )}
          {record.assistant.modelOutput && (
            <details>
              <summary>中断前的模型回复（不代表已保存）</summary>
              <div className="issue-text">{record.assistant.modelOutput}</div>
            </details>
          )}
          <label>
            补充说明
            <textarea
              aria-label="问题补充说明"
              value={note}
              maxLength={3000}
              rows={3}
              disabled={disabled}
              placeholder="期望它做什么、实际哪里不对…"
              onChange={event => changeNote(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="text-button"
            disabled={disabled || note === record.note}
            onClick={() => void save(note)}
          >
            保存说明
          </button>
          {note !== record.note && (
            <p className="field-hint">说明尚未保存，请先点击「保存说明」再导出。</p>
          )}
          <div className="issue-delete">
            <button
              type="button"
              className="text-button"
              disabled={disabled}
              onClick={() => {
                if (confirm) void remove();
                else setConfirm(true);
              }}
            >
              {confirm ? '确认删除这条问题记录' : '删除问题记录'}
            </button>
            {confirm && (
              <button
                type="button"
                className="text-button"
                disabled={disabled}
                onClick={() => setConfirm(false)}
              >
                取消
              </button>
            )}
          </div>
        </>
      )}
    </details>
  );
}
