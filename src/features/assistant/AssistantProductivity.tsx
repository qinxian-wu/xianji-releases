import { DraftForm } from '../../ui/draftState';
import { useEffect, useState } from 'react';
import { Bookmark, ChartNoAxesCombined, FileText } from 'lucide-react';
import { Sheet } from '../../ui/Sheet';
import { localDay, money, parseYuan, tableNames } from '../../domain/domain';
import type { Database } from '../../domain/domain';
import type { Modules } from '../../domain/modules';
import { kindModule, moduleLabels } from '../../domain/modules';
import { draftError } from '../../assistant/assistantDrafts';
import type { DraftPlan, DraftRow } from '../../assistant/assistantDrafts';
import {
  makeReviewReport,
  reviewPng,
  reviewSvg,
  reviewModuleIds as moduleIds,
} from '../../assistant/reviewReport';
import type { ReviewReport } from '../../assistant/reviewReport';
import { savePngDocument } from '../../data/backup';
import {
  loadPromptTemplates,
  newPromptTemplate,
  savePromptTemplates,
} from '../../assistant/promptTemplates';
import type { PromptTemplate } from '../../assistant/promptTemplates';
import './productivity.css';

export function AssistantProductivity({
  db,
  modules,
  disabled,
  onReport,
  onDraft,
  onTemplate,
}: {
  db: Database;
  modules: Modules;
  disabled: boolean;
  onReport: (report: ReviewReport) => void;
  onDraft: () => void;
  onTemplate: (text: string) => void;
}) {
  const [panel, setPanel] = useState<'review' | 'templates' | null>(null),
    [day, setDay] = useState(localDay),
    [period, setPeriod] = useState<'day' | 'week'>('day');
  const [error, setError] = useState(''),
    [scope, setScope] = useState<Modules>(modules);
  return (
    <>
      <div className="assistant-toolbox" aria-label="助手效率工具">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setError('');
            setScope({ ...modules });
            setPanel('review');
          }}
        >
          <ChartNoAxesCombined size={14} />
          复盘图
        </button>
        <button type="button" disabled={disabled} onClick={onDraft}>
          <FileText size={14} />
          整理草稿
        </button>
        <button type="button" disabled={disabled} onClick={() => setPanel('templates')}>
          <Bookmark size={14} />
          常用指令
        </button>
      </div>
      {panel === 'review' && (
        <Sheet title="生成复盘图" close={() => setPanel(null)}>
          <div className="productivity-panel">
            <p>
              选择这次要复盘的模块，在本机生成图表，不调用 AI、不产生 API
              费用。报告保存到当前对话，可另行让助手解读。
            </p>
            <fieldset className="review-scope">
              <legend>复盘范围</legend>
              <div className="review-scope-actions">
                <button type="button" onClick={() => setScope({ ...modules })}>
                  全部已开启模块
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setScope(Object.fromEntries(moduleIds.map(id => [id, false])) as Modules)
                  }
                >
                  清空选择
                </button>
              </div>
              {moduleIds.map(id => (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={!!modules[id] && !!scope[id]}
                    disabled={!modules[id]}
                    onChange={e => setScope({ ...scope, [id]: e.target.checked })}
                  />
                  {moduleLabels[id]}
                  {!modules[id] && <small>模块未开启</small>}
                </label>
              ))}
            </fieldset>
            <label>
              选择日期
              <input type="date" value={day} onChange={event => setDay(event.target.value)} />
            </label>
            <div className="period-tabs">
              <button
                type="button"
                aria-pressed={period === 'day'}
                onClick={() => setPeriod('day')}
              >
                当天
              </button>
              <button
                type="button"
                aria-pressed={period === 'week'}
                onClick={() => setPeriod('week')}
              >
                所在周
              </button>
            </div>
            <button
              type="button"
              className="primary-button"
              disabled={disabled || !day || !moduleIds.some(id => modules[id] && scope[id])}
              onClick={() => {
                try {
                  onReport(
                    makeReviewReport(
                      db,
                      Object.fromEntries(
                        moduleIds.map(id => [id, modules[id] && scope[id]]),
                      ) as Modules,
                      day,
                      period,
                    ),
                  );
                  setPanel(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : '生成失败，请重试');
                }
              }}
            >
              生成可视化复盘
            </button>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
          </div>
        </Sheet>
      )}
      {panel === 'templates' && (
        <TemplateLibrary
          close={() => setPanel(null)}
          choose={text => {
            onTemplate(text);
            setPanel(null);
          }}
        />
      )}
    </>
  );
}

function TemplateLibrary({ close, choose }: { close: () => void; choose: (text: string) => void }) {
  const [rows, setRows] = useState<PromptTemplate[]>([]),
    [loaded, setLoaded] = useState(false),
    [editing, setEditing] = useState<PromptTemplate | null>(null),
    [deleting, setDeleting] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    loadPromptTemplates()
      .then(result => {
        if (active) {
          setRows(result);
          setLoaded(true);
        }
      })
      .catch(e => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  async function save(next: PromptTemplate[]) {
    setBusy(true);
    setError('');
    try {
      setRows(await savePromptTemplates(next));
      setEditing(null);
      setDeleting(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      title="常用指令"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="productivity-panel">
        <p>点击指令只放入输入框，填写【占位内容】后再发送。指令保存在本机，不随业务备份导出。</p>
        {rows.map(row => (
          <div className="template-row" key={row.id}>
            <button type="button" disabled={busy} onClick={() => choose(row.text)}>
              <strong>{row.title}</strong>
              <small>{row.text}</small>
            </button>
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing({ ...row });
                  setError('');
                }}
              >
                编辑
              </button>
              <button type="button" disabled={busy} onClick={() => setDeleting(row.id)}>
                删除
              </button>
            </div>
            {deleting === row.id && (
              <p>
                删除这条常用指令？
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save(rows.filter(item => item.id !== row.id))}
                >
                  确认删除
                </button>
                <button type="button" disabled={busy} onClick={() => setDeleting(null)}>
                  取消
                </button>
              </p>
            )}
          </div>
        ))}
        {loaded && rows.length < 50 && (
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={() => {
              setEditing(newPromptTemplate());
              setError('');
            }}
          >
            添加常用指令
          </button>
        )}
        {!loaded && !error && <p>正在读取…</p>}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {editing && (
          <Sheet protectChanges saving={busy} title="编辑常用指令" close={() => setEditing(null)}>
            <DraftForm
              draftValue={editing}
              data-protect-draft
              className="productivity-panel"
              onSubmit={event => {
                event.preventDefault();
                void save(
                  rows.some(row => row.id === editing.id)
                    ? rows.map(row => (row.id === editing.id ? editing : row))
                    : [...rows, editing],
                );
              }}
            >
              <label>
                名称
                <input
                  disabled={busy}
                  required
                  maxLength={40}
                  value={editing.title}
                  onChange={event => setEditing({ ...editing, title: event.target.value })}
                />
              </label>
              <label>
                指令内容
                <textarea
                  disabled={busy}
                  required
                  rows={7}
                  maxLength={4000}
                  value={editing.text}
                  onChange={event => setEditing({ ...editing, text: event.target.value })}
                />
              </label>
              {error && (
                <p className="error-text" role="alert">
                  {error}
                </p>
              )}
              <button type="submit" className="primary-button" disabled={busy}>
                保存指令
              </button>
            </DraftForm>
          </Sheet>
        )}
      </div>
    </Sheet>
  );
}

export function ReviewCard({
  report,
  disabled,
  interpret,
}: {
  report: ReviewReport;
  disabled: boolean;
  interpret: (report: ReviewReport) => void;
}) {
  const [saving, setSaving] = useState(false),
    [message, setMessage] = useState('');
  async function exportImage() {
    setSaving(true);
    setMessage('');
    try {
      const saved = await savePngDocument(
        await reviewPng(report),
        `弦记复盘-${report.start}-${report.period}.png`,
      );
      setMessage(saved ? '复盘图片已导出' : '已取消导出，报告仍保留');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '图片未能导出，请重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="review-card">
      <img
        className="review-image"
        src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(reviewSvg(report))}
        alt={`弦记复盘图，${report.start} 至 ${report.end}。${report.metrics.map(row => row.label + row.value).join('；')}`}
      />
      <div className="review-actions">
        <button type="button" disabled={disabled || saving} onClick={() => void exportImage()}>
          {saving ? '正在生成图片…' : '导出 PNG 图片'}
        </button>
        <button type="button" disabled={disabled || saving} onClick={() => interpret(report)}>
          让助手解读
        </button>
      </div>
      {message && (
        <p role="status" className="field-hint">
          {message}
        </p>
      )}
      <details>
        <summary>统计口径与来源 · {report.sourceCount} 条</summary>
        <p>这是生成时的快照，不随后来编辑自动变化。需要最新数据可重新生成。</p>
        {report.notes.map(note => (
          <p key={note}>{note}</p>
        ))}
        {report.sourceCount > report.sources.length && (
          <p>统计覆盖全部记录，下面仅展示前 {report.sources.length} 条来源。</p>
        )}
        {report.sources.map(row => (
          <div className="review-source" key={row.module + row.id}>
            <strong>
              {row.module} · {row.title}
            </strong>
            <span>{row.detail}</span>
            <small>记录编号：{row.id}</small>
          </div>
        ))}
      </details>
    </div>
  );
}

export function DraftCard({
  plan,
  db,
  modules,
  disabled,
  executionEnabled,
  update,
  apply,
}: {
  plan: DraftPlan;
  db: Database;
  modules: Modules;
  disabled: boolean;
  executionEnabled: boolean;
  update: (rows: DraftRow[]) => Promise<void>;
  apply: (rows: DraftRow[], allowConflicts: boolean) => Promise<void>;
}) {
  const applied = (row: DraftRow) =>
    plan.appliedIds.includes(row.id) ||
    db[tableNames[row.kind]].some(record => record.id === row.id);
  const [selected, setSelected] = useState<string[]>(
      plan.rows.filter(row => !applied(row) && modules[kindModule(row.kind)!]).map(row => row.id),
    ),
    [editing, setEditing] = useState<DraftRow | null>(null),
    [amount, setAmount] = useState(''),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false),
    [allowConflicts, setAllowConflicts] = useState(false);
  const eligible = plan.rows.filter(
    row => selected.includes(row.id) && !applied(row) && modules[kindModule(row.kind)!],
  );
  async function saveEdit() {
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      const next = {
        ...editing,
        amountCents:
          editing.kind === 'transaction'
            ? amount.trim()
              ? parseYuan(amount)
              : null
            : editing.amountCents,
      };
      await update(plan.rows.map(row => (row.id === next.id ? next : row)));
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '草稿尚未保存，请重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="draft-card">
      <strong>
        {plan.rows.length && plan.rows.every(applied)
          ? '本批草稿已保存过'
          : '待核对草稿 · 未选中部分不入库'}
      </strong>
      <p>核对每条内容，补齐缺项后选择入库。不需要的取消勾选，已保存的不会重复添加。</p>
      {plan.notes.map((note, index) => (
        <p key={index} className="warning">
          {note}
        </p>
      ))}
      {plan.rows.map(row => (
        <div className="draft-row" key={row.id}>
          <label>
            <input
              type="checkbox"
              checked={!applied(row) && modules[kindModule(row.kind)!] && selected.includes(row.id)}
              disabled={disabled || saving || applied(row) || !modules[kindModule(row.kind)!]}
              onChange={event =>
                setSelected(old =>
                  event.target.checked ? [...old, row.id] : old.filter(id => id !== row.id),
                )
              }
            />
            <span>
              <strong>
                {{ task: '任务', event: '日程', transaction: '账目' }[row.kind]} ·{' '}
                {row.title || '待补名称'}
              </strong>
              <small>
                {row.category || '待补分类'} ·{' '}
                {row.kind === 'event'
                  ? `${row.start ?? '待补开始'}—${row.end ?? '待补结束'}`
                  : (row.date ?? '无日期')}
                {row.kind === 'transaction'
                  ? ` · ${row.flow === 'expense' ? '支出' : '收入'} ¥${row.amountCents === null ? '待补' : money(row.amountCents)}`
                  : ''}
              </small>
            </span>
          </label>
          {applied(row) ? (
            <small>已保存过</small>
          ) : (
            <>
              <button
                type="button"
                disabled={disabled || saving}
                onClick={() => {
                  setEditing({ ...row });
                  setAmount(row.amountCents === null ? '' : (row.amountCents / 100).toFixed(2));
                  setError('');
                }}
              >
                编辑
              </button>
              {row.needs && <p className="field-hint">需核对：{row.needs}</p>}
              {draftError(row) && <p className="error-text">待补齐：{draftError(row)}</p>}
              {!modules[kindModule(row.kind)!] && (
                <p className="field-hint">该模块已关闭，开启后可保存。</p>
              )}
            </>
          )}
        </div>
      ))}
      {!!plan.rows.length && (
        <>
          <label className="draft-conflict-choice">
            <input
              type="checkbox"
              checked={allowConflicts}
              disabled={disabled || saving}
              onChange={event => setAllowConflicts(event.target.checked)}
            />
            发现日程重叠时仍保留（已自行核对）
          </label>
          <button
            type="button"
            className="primary-button"
            disabled={
              disabled ||
              saving ||
              !executionEnabled ||
              !eligible.length ||
              eligible.some(row => !!draftError(row) || !modules[kindModule(row.kind)!])
            }
            onClick={() => {
              setSaving(true);
              setError('');
              void apply(eligible, allowConflicts)
                .catch(e => setError(e instanceof Error ? e.message : '保存未完成，请重试'))
                .finally(() => setSaving(false));
            }}
          >
            确认将选中 {eligible.length} 条入库
          </button>
        </>
      )}
      {!executionEnabled && (
        <p className="field-hint">本对话仅聊天。草稿可保存与编辑；入库前请勾选「允许执行操作」。</p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {editing && (
        <Sheet protectChanges saving={saving} title="编辑整理草稿" close={() => setEditing(null)}>
          <DraftForm
            draftValue={editing}
            data-protect-draft
            className="productivity-panel"
            onSubmit={event => {
              event.preventDefault();
              void saveEdit();
            }}
          >
            <label>
              名称
              <input
                disabled={saving || disabled}
                maxLength={160}
                value={editing.title}
                onChange={event => setEditing({ ...editing, title: event.target.value })}
              />
            </label>
            <label>
              分类
              <input
                disabled={saving || disabled}
                maxLength={30}
                value={editing.category}
                onChange={event => setEditing({ ...editing, category: event.target.value })}
              />
            </label>
            {editing.kind === 'event' ? (
              <>
                <label>
                  开始
                  <input
                    disabled={saving || disabled}
                    type="datetime-local"
                    value={editing.start ?? ''}
                    onChange={event =>
                      setEditing({ ...editing, start: event.target.value || null })
                    }
                  />
                </label>
                <label>
                  结束
                  <input
                    disabled={saving || disabled}
                    type="datetime-local"
                    value={editing.end ?? ''}
                    onChange={event => setEditing({ ...editing, end: event.target.value || null })}
                  />
                </label>
              </>
            ) : (
              <label>
                日期
                <input
                  disabled={saving || disabled}
                  type="date"
                  value={editing.date ?? ''}
                  onChange={event => setEditing({ ...editing, date: event.target.value || null })}
                />
              </label>
            )}
            {editing.kind === 'transaction' && (
              <>
                <label>
                  金额（元）
                  <input
                    disabled={saving || disabled}
                    inputMode="decimal"
                    value={amount}
                    onChange={event => setAmount(event.target.value)}
                  />
                </label>
                <div className="period-tabs">
                  <button
                    type="button"
                    aria-pressed={editing.flow === 'expense'}
                    onClick={() => setEditing({ ...editing, flow: 'expense' })}
                  >
                    支出
                  </button>
                  <button
                    type="button"
                    aria-pressed={editing.flow === 'income'}
                    onClick={() => setEditing({ ...editing, flow: 'income' })}
                  >
                    收入
                  </button>
                </div>
              </>
            )}
            <label>
              备注
              <textarea
                disabled={saving || disabled}
                maxLength={2000}
                value={editing.note}
                onChange={event => setEditing({ ...editing, note: event.target.value })}
              />
            </label>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={saving} className="primary-button">
              保存草稿更改
            </button>
          </DraftForm>
        </Sheet>
      )}
    </div>
  );
}
