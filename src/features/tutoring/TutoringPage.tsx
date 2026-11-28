import { DraftForm } from '../../ui/draftState';
import { RecordActions } from '../../ui/RecordActions';
import type { DeletableKind } from '../../domain/deletion';
import { DistributionCard } from '../../ui/DistributionCard';
import { PeriodPicker } from '../../ui/PeriodPicker';
import { PageHeader } from '../../ui/PageHeader';
import { InfoTip } from '../../ui/InfoTip';
import { Sheet } from '../../ui/Sheet';
import { Empty, errorText } from '../../ui/feedback';
import { useApp } from '../../app/AppContext';
import { useRecordCommands } from '../records/useRecordCommands';
import { tutoringHours, incomeEntries, distribution } from '../../domain/statistics';
import type { TutorDimension } from '../../domain/statistics';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Plus, Search } from 'lucide-react';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { localDay, money, parseYuan } from '../../domain/domain';
import type { Database } from '../../domain/domain';
import {
  hourlyFee,
  periodRange,
  plannedMinutes,
  receivePayment,
  saveProject,
  saveSession,
  sessionConflicts,
  tutoringTotals,
  voidPayment,
} from '../../domain/tutoring';
import type { IncomePeriod } from '../../domain/tutoring';
import type { TutoringProject, TutoringSession } from '../../domain/tutoringSchema';
import './tutoring.css';
import { TutoringSourcesSettings } from './TutoringSourcesSettings';
import { tutoringSources } from '../../domain/tutoringSources';

const types = ['课程辅导', '保研辅导', '竞赛辅导'];
const options = (items: string[]) => items.map(id => ({ id, label: id }));
const amountValue = (cents: number | null | undefined) =>
  cents == null ? '' : (cents / 100).toFixed(2);
const optionalCents = (raw: string) =>
  raw.trim() === '' ? null : /^0(?:\.0{1,2})?$/.test(raw.trim()) ? 0 : parseYuan(raw);
type Editor =
  | { type: 'project'; record?: TutoringProject }
  | { type: 'session'; project: TutoringProject; record?: TutoringSession }
  | { type: 'payment'; session: TutoringSession }
  | null;
type Save = (db: Database, label: string) => Promise<void>;

export function TutoringPage() {
  const { db, busy, modules } = useApp();
  const commands = useRecordCommands();
  const onSave: Save = commands.save;
  const ledgerEnabled = modules.ledger;
  const removeEntry = async (kind: DeletableKind, id: string) => {
    await commands.remove(kind, id, '删除辅导记录');
    if (kind === 'tutoring_project' && selectedId === id) setSelectedId('');
  };
  const [section, setSection] = useState<'projects' | 'income'>('projects');
  const [selectedId, setSelectedId] = useState('');
  const [source, setSource] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<Editor>(null);
  const [error, setError] = useState('');
  const [confirmVoid, setConfirmVoid] = useState('');
  const [period, setPeriod] = useState<IncomePeriod>('month');
  const [anchor, setAnchor] = useState(localDay);
  const [hoursDimension, setHoursDimension] = useState<TutorDimension>('source'),
    [hoursSelection, setHoursSelection] = useState('');
  const [incomeDimension, setIncomeDimension] = useState<'source' | 'category'>('source'),
    [incomeSelection, setIncomeSelection] = useState('');
  const project = db.tutoring.projects.find(p => p.id === selectedId);
  const allSources = tutoringSources(db);
  const totals = tutoringTotals(db.tutoring, project?.id);
  const range = periodRange(anchor, period);
  const income = db.transactions.filter(
    t => t.kind === 'income' && t.date >= range.from && t.date <= range.to,
  );
  const incomeCents = income.reduce((n, t) => n + t.amountCents, 0);
  const tutorIncome = db.tutoring.payments
    .filter(p => p.date >= range.from && p.date <= range.to)
    .reduce((n, p) => n + p.amountCents, 0);
  const groupedIncome = incomeEntries(db, range.from, range.to, incomeDimension, ledgerEnabled);
  const incomeDetails = groupedIncome
    .filter(row => !incomeSelection || row.label === incomeSelection)
    .map(row => row.record);
  const completedLessons = db.tutoring.sessions.filter(s => {
    const day = s.start?.slice(0, 10) ?? s.due;
    const p = db.tutoring.projects.find(p => p.id === s.projectId);
    return (
      s.kind === 'lesson' &&
      s.status === 'done' &&
      s.actualMinutes !== null &&
      !!day &&
      day >= range.from &&
      day <= range.to &&
      (!project || s.projectId === project.id) &&
      (!hoursSelection ||
        (hoursDimension === 'source' ? p?.organization || '未分类' : p?.category || '未分类') ===
          hoursSelection)
    );
  });
  const sessions = project ? db.tutoring.sessions.filter(s => s.projectId === project.id) : [];
  const projects = db.tutoring.projects.filter(
    p =>
      (!source || p.organization === source) &&
      (!category || p.category === category) &&
      `${p.title} ${p.student} ${p.organization}`.includes(search),
  );
  const save: Save = async (next, label) => {
    await onSave(next, label);
    setEditor(null);
  };
  async function correctPayment(id: string) {
    if (confirmVoid !== id) {
      setConfirmVoid(id);
      return;
    }
    try {
      await onSave(voidPayment(db, id), '已撤销该笔辅导收款，账本同步更正');
      setConfirmVoid('');
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <div className="tutoring-page" data-tutoring-editor={editor ? 'open' : undefined}>
      <PageHeader
        title="辅导"
        subtitle={`${db.tutoring.projects.filter(p => p.status === 'active').length} 份进行中的档案 · 待收 ¥${money(tutoringTotals(db.tutoring).outstandingCents)}`}
      />
      <div className="segmented page-tabs tutor-tabs">
        <button
          className={section === 'projects' ? 'selected' : ''}
          onClick={() => setSection('projects')}
        >
          辅导档案
        </button>
        <button
          className={section === 'income' ? 'selected' : ''}
          onClick={() => {
            setSection('income');
            setSelectedId('');
          }}
        >
          收入汇总
        </button>
      </div>
      {section === 'income' ? (
        <>
          <div className="tutor-period" aria-label="收入周期">
            {(
              [
                ['day', '日'],
                ['week', '周'],
                ['month', '月'],
                ['year', '年'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                className={period === id ? 'active' : ''}
                onClick={() => setPeriod(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="tutor-date">
            选择统计日期
            <input
              aria-label="收入统计日期"
              type="date"
              value={anchor}
              onChange={e => {
                if (e.target.value) setAnchor(e.target.value);
              }}
            />
          </label>
          <div className="tutor-income-card">
            <span>
              {range.from} — {range.to}
            </span>
            <p>{ledgerEnabled ? '本期全部已到账收入' : '本期辅导已到账收入'}</p>
            <strong data-testid="period-income">
              ¥{money(ledgerEnabled ? incomeCents : tutorIncome)}
            </strong>
            <small>辅导收入 ¥{money(tutorIncome)}</small>
            {ledgerEnabled && (
              <small>
                累计全部收入 ¥
                {money(
                  db.transactions
                    .filter(t => t.kind === 'income')
                    .reduce((n, t) => n + t.amountCents, 0),
                )}
              </small>
            )}
          </div>
          <p className="tutor-hint">
            按实际到账日期统计，周一至周日为一周
            <InfoTip>预计费用和待收款都不算收入；收到款并记录收款后才计入这里和账本。</InfoTip>
          </p>
          <DistributionCard
            title="收入到账分布"
            rows={distribution(
              groupedIncome,
              row => row.label,
              row => row.record.amountCents,
            )}
            format={value => '¥' + money(value)}
            scope={
              range.from +
              ' — ' +
              range.to +
              ' · ' +
              (ledgerEnabled ? '全部实际收入' : '仅辅导实际收入') +
              '，待收款不计入'
            }
            selected={incomeSelection}
            onSelect={setIncomeSelection}
          >
            <ChoicePicker
              label="收入图表分组"
              value={incomeDimension}
              options={[
                { id: 'source', label: '按接单来源' },
                { id: 'category', label: '按收入分类' },
              ]}
              onChange={value => {
                setIncomeDimension(value as typeof incomeDimension);
                setIncomeSelection('');
              }}
            />
          </DistributionCard>
          <div className="section-heading">
            <h2>到账明细{incomeSelection ? ` · ${incomeSelection}` : ''}</h2>
            <span className="muted">{incomeDetails.length} 笔</span>
          </div>
          {incomeDetails.length ? (
            incomeDetails
              .sort((a, b) => b.date.localeCompare(a.date))
              .map(t => (
                <div className="tutor-receipt" key={t.id}>
                  <div>
                    <strong>{t.title}</strong>
                    <small>
                      {t.date} · {t.category}
                    </small>
                  </div>
                  <b>+{money(t.amountCents)}</b>
                </div>
              ))
          ) : (
            <Empty
              title="这个周期还没有到账记录"
              text="在辅导事项里记录收款后，会自动计入这里和账本。"
            />
          )}
        </>
      ) : (
        <>
          <div className="tutor-stats">
            <div>
              <span>已完成课时</span>
              <strong>
                {(totals.minutes / 60).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}
                <small> 小时</small>
              </strong>
            </div>
            <div>
              <span>待收费用</span>
              <strong data-testid="outstanding">¥{money(totals.outstandingCents)}</strong>
            </div>
          </div>
          {project ? (
            <>
              <button className="text-button tutor-back" onClick={() => setSelectedId('')}>
                <ArrowLeft size={15} />
                全部档案
              </button>
              <div className="tutor-project-detail">
                <span className="label-pill">
                  {project.category} · {project.status === 'archived' ? '已归档' : '进行中'}
                </span>
                <h2>{project.title}</h2>
                <p>
                  {project.student} · {project.organization || '未分类'}
                </p>
                <p>
                  {project.billingMode === 'hourly'
                    ? `每小时 ${project.hourlyRateCents === null ? '待设置' : `¥${money(project.hourlyRateCents)}`}`
                    : '每个事项单独确认费用'}
                </p>
                {project.plan && (
                  <>
                    <h3>辅导计划 / 机构要求</h3>
                    <p className="tutor-prewrap">{project.plan}</p>
                  </>
                )}
                {project.note && (
                  <>
                    <h3>档案备注</h3>
                    <p className="tutor-prewrap">{project.note}</p>
                  </>
                )}
                <button
                  className="text-button"
                  onClick={() => setEditor({ type: 'project', record: project })}
                >
                  编辑档案与收费 <ChevronRight size={14} />
                </button>
              </div>
              <div className="section-heading">
                <h2>课程与辅导任务</h2>
                <button
                  disabled={busy || project.status === 'archived'}
                  onClick={() => setEditor({ type: 'session', project })}
                >
                  <Plus size={15} />
                  添加事项
                </button>
              </div>
              {!sessions.length && (
                <Empty title="从第一项辅导开始" text="排一节课，或添加文书修改、竞赛指导等任务。" />
              )}
              {[...sessions]
                .sort((a, b) =>
                  (b.start ?? b.due ?? b.createdAt).localeCompare(a.start ?? a.due ?? a.createdAt),
                )
                .map(session => {
                  const paid = db.tutoring.payments.filter(p => p.sessionId === session.id);
                  const remaining =
                    (session.expectedCents ?? 0) - paid.reduce((n, p) => n + p.amountCents, 0);
                  return (
                    <article
                      key={session.id}
                      className="tutor-session"
                      data-session-id={session.id}
                    >
                      <RecordActions
                        title={session.title}
                        disabled={busy}
                        edit={() => setEditor({ type: 'session', project, record: session })}
                        remove={() => removeEntry('tutoring_session', session.id)}
                        removeHint="已有收款的事项需先更正收款，不能连同收入一起直接删除。"
                      >
                        <button
                          className="tutor-session-main"
                          onClick={() => setEditor({ type: 'session', project, record: session })}
                        >
                          <span className={`tutor-status ${session.status}`}>
                            {session.status === 'done'
                              ? '已完成'
                              : session.status === 'cancelled'
                                ? '已取消'
                                : '待完成'}
                          </span>
                          <strong>{session.title}</strong>
                          <small>
                            {session.kind === 'lesson'
                              ? session.start
                                ? `${session.start.replace('T', ' ')} — ${session.end?.slice(11)}`
                                : `${session.due} · 未记录具体起止时间`
                              : session.due
                                ? `截止 ${session.due}`
                                : '辅导任务 · 未设截止日'}
                          </small>
                          {session.actualMinutes !== null && (
                            <small>实际 {session.actualMinutes} 分钟</small>
                          )}
                          {session.note && <p>{session.note}</p>}
                          <small>
                            预计{' '}
                            {session.expectedCents === null
                              ? '待确认'
                              : `¥${money(session.expectedCents)}`}{' '}
                            {session.status === 'done' ? `· 待收 ¥${money(remaining)}` : ''}
                          </small>
                        </button>
                      </RecordActions>
                      {session.status === 'done' && remaining > 0 && (
                        <button
                          className="tutor-collect"
                          disabled={busy}
                          onClick={() => setEditor({ type: 'payment', session })}
                        >
                          记录收款
                        </button>
                      )}
                      {paid.map(p => (
                        <div className="tutor-paid" key={p.id}>
                          <span>
                            {p.date} 到账 ¥{money(p.amountCents)}
                            {p.note && <small>{p.note}</small>}
                          </span>
                          <button disabled={busy} onClick={() => void correctPayment(p.id)}>
                            {confirmVoid === p.id ? '确认撤销收款？' : '更正收款'}
                          </button>
                          {confirmVoid === p.id && (
                            <button onClick={() => setConfirmVoid('')}>保留</button>
                          )}
                        </div>
                      ))}
                    </article>
                  );
                })}
            </>
          ) : (
            <>
              <label className="search-field">
                <Search size={17} />
                <input
                  aria-label="搜索辅导档案"
                  placeholder="学生、档案或机构"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </label>
              <div className="filter-row tutor-controls">
                <ChoicePicker
                  hideLabel
                  label="接单来源"
                  value={source}
                  options={[{ id: '', label: '全部来源' }, ...options(allSources)]}
                  onChange={setSource}
                />
                <ChoicePicker
                  hideLabel
                  label="辅导类型"
                  value={category}
                  options={[{ id: '', label: '全部类型' }, ...options(types)]}
                  onChange={setCategory}
                />
              </div>
              {projects.map(p => {
                const t = tutoringTotals(db.tutoring, p.id);
                return (
                  <RecordActions
                    key={p.id}
                    title={p.title}
                    disabled={busy}
                    edit={() => setEditor({ type: 'project', record: p })}
                    remove={() => removeEntry('tutoring_project', p.id)}
                    removeHint="档案下仍有事项时不能直接删除；可编辑为已归档，保留课时和收款。"
                  >
                    <button
                      className="tutor-project-row"
                      data-project-id={p.id}
                      onClick={() => setSelectedId(p.id)}
                    >
                      <span className="category-tag">
                        {p.category} · {p.organization || '未分类'}
                        {p.status === 'archived' ? ' · 已归档' : ''}
                      </span>
                      <strong>{p.title}</strong>
                      <span>
                        {p.student}
                        <b>待收 ¥{money(t.outstandingCents)}</b>
                      </span>
                    </button>
                  </RecordActions>
                );
              })}
              {!projects.length && (
                <Empty
                  icon={<BookOpen size={28} />}
                  title={
                    db.tutoring.projects.length
                      ? '没有符合条件的档案'
                      : '为每位学生建立一份长期档案'
                  }
                  text={
                    db.tutoring.projects.length
                      ? '换个关键词，或把来源、类型改回「全部」。'
                      : '收费、机构要求、课程安排和每次辅导记录，都放在一起。'
                  }
                />
              )}
              <button
                className="add-inline tutor-new"
                onClick={() => setEditor({ type: 'project' })}
                disabled={busy}
              >
                <Plus size={18} />
                建立辅导档案
              </button>
              <TutoringSourcesSettings
                db={db}
                busy={busy}
                onSave={async (next, label) => {
                  await onSave(next, label);
                  setSource('');
                }}
              />
            </>
          )}
          <details className="tutoring-hours-panel disclosure">
            <summary>课时分布统计</summary>
            <PeriodPicker period={period} day={anchor} onPeriod={setPeriod} onDay={setAnchor} />
            <DistributionCard
              title="已完成课时分布"
              rows={tutoringHours(db, range.from, range.to, hoursDimension, project?.id)}
              format={value =>
                (value / 60).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 小时'
              }
              scope={
                range.from +
                ' — ' +
                range.to +
                ' · ' +
                (project ? project.title : '全部档案') +
                '，只统计已完成的实际分钟；60分钟为1小时'
              }
              selected={hoursSelection}
              onSelect={setHoursSelection}
            >
              <ChoicePicker
                label="课时图表分组"
                value={hoursDimension}
                options={[
                  { id: 'source', label: '按接单来源' },
                  { id: 'category', label: '按辅导类型' },
                ]}
                onChange={value => {
                  setHoursDimension(value as TutorDimension);
                  setHoursSelection('');
                }}
              />
            </DistributionCard>
            {hoursSelection && (
              <div className="distribution-details">
                <strong>{hoursSelection} · 已完成课时明细</strong>
                {completedLessons.map(s => (
                  <div className="distribution-detail-row" key={s.id}>
                    <button type="button" onClick={() => setSelectedId(s.projectId)}>
                      {s.title}
                      <small>{s.start?.slice(0, 10) ?? s.due}</small>
                    </button>
                    <span>{s.actualMinutes} 分钟</span>
                  </div>
                ))}
                {!completedLessons.length && <p>当前范围没有对应课时</p>}
              </div>
            )}
          </details>
        </>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {editor?.type === 'project' && (
        <Sheet
          protectChanges
          saving={busy}
          title={editor.record ? '编辑辅导档案' : '建立辅导档案'}
          close={() => setEditor(null)}
        >
          <ProjectForm
            key={editor.record?.id ?? 'new'}
            db={db}
            record={editor.record}
            busy={busy}
            onSave={save}
          />
        </Sheet>
      )}
      {editor?.type === 'session' && (
        <Sheet
          protectChanges
          saving={busy}
          title={editor.record ? '编辑辅导事项' : '添加辅导事项'}
          close={() => setEditor(null)}
        >
          <SessionForm
            key={editor.record?.id ?? 'new'}
            db={db}
            project={editor.project}
            record={editor.record}
            busy={busy}
            onSave={save}
          />
        </Sheet>
      )}
      {editor?.type === 'payment' && (
        <Sheet protectChanges saving={busy} title="记录实际收款" close={() => setEditor(null)}>
          <PaymentForm db={db} session={editor.session} busy={busy} onSave={save} />
        </Sheet>
      )}
    </div>
  );
}

function ProjectForm({
  db,
  record,
  busy,
  onSave,
}: {
  db: Database;
  record?: TutoringProject;
  busy: boolean;
  onSave: Save;
}) {
  const [category, setCategory] = useState(record?.category ?? '课程辅导');
  const [source, setSource] = useState(record?.organization || '自接单');
  const [billing, setBilling] = useState(record?.billingMode ?? 'hourly');
  const [status, setStatus] = useState(record?.status ?? 'active');
  const [error, setError] = useState('');
  const allSources = tutoringSources(db);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '');
    try {
      const saved = saveProject(
        db,
        {
          title: get('title'),
          student: get('student'),
          organization: source === '__custom' ? get('customSource').trim() : source,
          category,
          billingMode: billing,
          hourlyRateCents: optionalCents(get('hourlyRate')),
          status,
          plan: get('plan'),
          note: get('note'),
        },
        record?.id,
      );
      await onSave(saved.db, record ? '已更新辅导档案' : '已建立辅导档案');
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <DraftForm className="record-form" data-testid="project-form" onSubmit={submit}>
      <label>
        档案名称
        <input
          name="title"
          required
          maxLength={160}
          defaultValue={record?.title}
          placeholder="例如：小林 · 高二数学"
        />
      </label>
      <label>
        学生 / 联系人
        <input
          name="student"
          required
          maxLength={160}
          defaultValue={record?.student}
          placeholder="可使用昵称"
        />
      </label>
      <ChoicePicker
        label="档案辅导类型"
        value={category}
        options={options(types)}
        onChange={v => setCategory(v as typeof category)}
      />
      <ChoicePicker
        label="档案接单来源"
        value={source}
        options={[...options(allSources), { id: '__custom', label: '添加自定义来源' }]}
        onChange={setSource}
      />
      {source === '__custom' && (
        <label>
          自定义来源名称
          <input
            name="customSource"
            required
            maxLength={160}
            placeholder="保存后可在其他档案中选择"
          />
        </label>
      )}
      <ChoicePicker
        label="计费方式"
        value={billing}
        options={[
          { id: 'hourly', label: '按小时计费' },
          { id: 'manual', label: '每个事项单独确认费用' },
        ]}
        onChange={v => setBilling(v as typeof billing)}
      />
      <label>
        每小时单价（元，可留空）
        <input
          name="hourlyRate"
          inputMode="decimal"
          defaultValue={amountValue(record?.hourlyRateCents)}
          placeholder="例如 150.00"
        />
      </label>
      <p className="tutor-hint">每次辅导保留当时的单价，改这里不影响旧课时和旧费用。</p>
      <label>
        辅导计划 / 机构要求
        <textarea
          name="plan"
          rows={4}
          maxLength={8000}
          defaultValue={record?.plan}
          placeholder="机构要求、交付节点，或自行安排的个性化计划"
        />
      </label>
      <label>
        档案备注
        <textarea
          name="note"
          rows={3}
          maxLength={8000}
          defaultValue={record?.note}
          placeholder="背景、目标与持续补充的信息"
        />
      </label>
      <ChoicePicker
        label="档案状态"
        value={status}
        options={[
          { id: 'active', label: '进行中' },
          { id: 'archived', label: '已归档（保留历史与收款）' },
        ]}
        onChange={v => setStatus(v as typeof status)}
      />
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button" disabled={busy} type="submit">
        保存辅导档案
      </button>
    </DraftForm>
  );
}

function SessionForm({
  db,
  project,
  record,
  busy,
  onSave,
}: {
  db: Database;
  project: TutoringProject;
  record?: TutoringSession;
  busy: boolean;
  onSave: Save;
}) {
  const [kind, setKind] = useState(
    record?.kind ?? (project.category === '课程辅导' ? 'lesson' : 'milestone'),
  );
  const [status, setStatus] = useState(record?.status ?? 'planned');
  const [start, setStart] = useState(record?.start ?? `${localDay()}T09:00`);
  const [end, setEnd] = useState(record?.end ?? `${localDay()}T10:00`);
  const [dateOnly, setDateOnly] = useState(
    record?.kind === 'lesson' && record.status === 'done' && !record.start,
  );
  const untimed = kind === 'lesson' && status === 'done' && dateOnly;
  const [minutes, setMinutes] = useState(record?.actualMinutes?.toString() ?? '');
  const [rate, setRate] = useState(
    amountValue(
      record
        ? record.hourlyRateCents
        : project.billingMode === 'hourly'
          ? project.hourlyRateCents
          : null,
    ),
  );
  const [expected, setExpected] = useState(amountValue(record?.expectedCents));
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  function calculate() {
    try {
      const r = optionalCents(rate);
      const m = Number(minutes || (untimed ? 0 : plannedMinutes(start, end)));
      if (r === null || !Number.isInteger(m) || m <= 0) throw Error('请填写单价与实际分钟');
      setMinutes(String(m));
      setExpected(amountValue(hourlyFee(r, m)));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const f = new FormData(e.currentTarget);
    try {
      const input = {
        projectId: project.id,
        title: String(f.get('title') ?? ''),
        kind,
        start: kind === 'lesson' && !untimed ? start : null,
        end: kind === 'lesson' && !untimed ? end : null,
        due: kind === 'milestone' || untimed ? String(f.get('due') ?? '') || null : null,
        reminderAt: untimed ? null : String(f.get('reminderAt') ?? '') || null,
        status,
        actualMinutes: kind === 'lesson' && minutes !== '' ? Number(minutes) : null,
        hourlyRateCents: optionalCents(rate),
        expectedCents: optionalCents(expected),
        note: String(f.get('note') ?? ''),
      };
      const saved = saveSession(db, input, record?.id);
      const conflicts = sessionConflicts(db, saved.record, record?.id).join('、');
      if (conflicts && warning !== conflicts) {
        setWarning(conflicts);
        return;
      }
      await onSave(saved.db, '已保存辅导事项');
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <DraftForm
      className="record-form"
      data-testid="session-form"
      onSubmit={submit}
      onChange={() => setWarning('')}
    >
      <p className="tutor-hint">
        {project.student} · {project.organization || '未分类'}
      </p>
      <label>
        事项名称
        <input
          name="title"
          required
          maxLength={160}
          defaultValue={record?.title}
          placeholder="例如：函数复习 / 文书初稿修改"
        />
      </label>
      <ChoicePicker
        label="事项类型"
        value={kind}
        options={[
          { id: 'lesson', label: '课程 / 计时辅导' },
          { id: 'milestone', label: '辅导任务 / 交付节点' },
        ]}
        onChange={v => {
          setKind(v as typeof kind);
          setWarning('');
        }}
      />
      {kind === 'lesson' && status === 'done' && (
        <ChoicePicker
          label="已上课时间记录"
          value={dateOnly ? 'date' : 'range'}
          options={[
            { id: 'range', label: '具体起止时间' },
            { id: 'date', label: '仅日期和实际分钟' },
          ]}
          onChange={value => setDateOnly(value === 'date')}
        />
      )}{' '}
      {untimed ? (
        <label>
          上课日期
          <input
            name="due"
            aria-label="上课日期"
            type="date"
            required
            defaultValue={record?.due ?? record?.start?.slice(0, 10) ?? localDay()}
          />
        </label>
      ) : kind === 'lesson' ? (
        <>
          <label>
            开始时间
            <input
              name="start"
              type="datetime-local"
              required
              value={start}
              onChange={e => setStart(e.target.value)}
            />
          </label>
          <label>
            结束时间
            <input
              name="end"
              type="datetime-local"
              required
              value={end}
              onChange={e => setEnd(e.target.value)}
            />
          </label>
        </>
      ) : (
        <label>
          截止日期（可留空）
          <input name="due" type="date" defaultValue={record?.due ?? ''} />
        </label>
      )}
      {!untimed && (
        <label>
          提醒时间（可留空）
          <input name="reminderAt" type="datetime-local" defaultValue={record?.reminderAt ?? ''} />
          <small className="field-hint">仅待完成事项提醒；需在设置开启本机提醒。</small>
        </label>
      )}
      <ChoicePicker
        label="辅导事项状态"
        value={status}
        options={[
          { id: 'planned', label: '待完成' },
          { id: 'done', label: '已完成，确认预计费用' },
          { id: 'cancelled', label: '已取消' },
        ]}
        onChange={v => {
          setStatus(v as typeof status);
          setWarning('');
        }}
      />
      {kind === 'lesson' && (
        <>
          <label>
            实际上课分钟{status === 'done' ? '（必填）' : ''}
            <input
              name="actualMinutes"
              type="number"
              min="1"
              step="1"
              value={minutes}
              onChange={e => setMinutes(e.target.value)}
              required={status === 'done'}
              placeholder={untimed ? '例如：150' : `计划 ${plannedMinutes(start, end)} 分钟`}
            />
          </label>
          <label>
            本次每小时单价（元）
            <input
              name="sessionRate"
              inputMode="decimal"
              value={rate}
              onChange={e => setRate(e.target.value)}
            />
          </label>
          <button type="button" className="text-button" onClick={calculate}>
            按单价和分钟计算预计费用
          </button>
        </>
      )}
      <label>
        预计能收（元）
        <input
          name="expected"
          inputMode="decimal"
          value={expected}
          onChange={e => setExpected(e.target.value)}
          required={status === 'done'}
          placeholder="完成时确认，免费可填 0"
        />
      </label>
      <p className="tutor-hint">保存即确认这里的预计费用；收到款后再记录到账，才计入收入。</p>
      <label>
        教学 / 辅导进度记录
        <textarea
          name="note"
          rows={4}
          maxLength={8000}
          defaultValue={record?.note}
          placeholder="本次内容、完成情况、后续安排"
        />
      </label>
      {warning && (
        <p className="warning" role="status">
          与「{warning}」重叠，再次保存确认此安排。
        </p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        {warning ? '仍然保存辅导事项' : '保存辅导事项'}
      </button>
    </DraftForm>
  );
}

function PaymentForm({
  db,
  session,
  busy,
  onSave,
}: {
  db: Database;
  session: TutoringSession;
  busy: boolean;
  onSave: Save;
}) {
  const [error, setError] = useState('');
  const remaining =
    (session.expectedCents ?? 0) -
    db.tutoring.payments
      .filter(p => p.sessionId === session.id)
      .reduce((n, p) => n + p.amountCents, 0);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const saved = receivePayment(db, {
        sessionId: session.id,
        amountCents: parseYuan(String(f.get('amount'))),
        date: String(f.get('date')),
        note: String(f.get('note') ?? ''),
      });
      await onSave(saved.db, '已记录收款并计入账本收入');
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <DraftForm className="record-form" data-testid="payment-form" onSubmit={submit}>
      <p>
        {session.title} · 待收 ¥{money(remaining)}
      </p>
      <label>
        本次实际到账（元）
        <input name="amount" required inputMode="decimal" defaultValue={amountValue(remaining)} />
      </label>
      <label>
        到账日期
        <input name="date" type="date" required defaultValue={localDay()} />
      </label>
      <label>
        收款备注
        <textarea name="note" rows={2} maxLength={8000} placeholder="可填写渠道或结算说明" />
      </label>
      <p className="tutor-hint">保存后自动计入账本一次，不用另记收入；填错可在事项内更正收款。</p>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        确认到账并记入收入
      </button>
    </DraftForm>
  );
}
