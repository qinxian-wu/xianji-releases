import { useEffect, useRef, useState } from 'react';
import { Download, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  allDiaryPersonas,
  exportPersonaAsCardV3,
  importCharacterCard,
  resolveDiaryPersona,
  writingRulesOf,
} from '../../domain/diaryPersonas';
import { diaryPersonaSchema, diaryWritingRulesSchema } from '../../domain/rhythmSchema';
import type { DiaryFidelity, DiaryPersona } from '../../domain/rhythmSchema';
import { newId } from '../../domain/domain';
import { extractStyleMemories } from '../../assistant/diaryAi';
import type { CallCharge } from '../../assistant/billing';
import { exportTextFile } from '../../data/backup';
import { Sheet } from '../../ui/Sheet';
import { DraftStatus } from '../../ui/draftState';
import { UsageDetails } from '../assistant/UsageDetails';
import { Confirm, ErrorNotice, useRhythmActions } from '../rhythm/shared';

type StudioTab = 'personas' | 'rules' | 'memories';

const fidelityOptions: { id: DiaryFidelity; label: string; hint: string }[] = [
  {
    id: 'verbatim',
    label: '高保真原话',
    hint: '尽量保留你聊天里的原句、口癖与吐槽感，只理顺跳跃语序，不做书面腔改写。',
  },
  {
    id: 'natural',
    label: '自然润色',
    hint: '保持你的第一人称口吻与真实细节，把零碎对话整理成顺畅连贯的一篇日记。',
  },
  {
    id: 'concise',
    label: '要点纪要',
    hint: '精炼串起今天发生的事、情绪转折和当下感受，段落简短干净。',
  },
];

export function DiaryStudioSheet({
  close,
  initialTab = 'personas',
}: {
  close: () => void;
  initialTab?: StudioTab;
}) {
  const c = useRhythmActions();
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const personas = allDiaryPersonas(c.r);
  const active = resolveDiaryPersona(c.r);
  const savedRules = writingRulesOf(c.r);

  // Persona inspector / editor / importer state
  const [expandedId, setExpandedId] = useState('');
  const [editing, setEditing] = useState<DiaryPersona | null>(null);
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState('');
  const [removingPersona, setRemovingPersona] = useState<DiaryPersona | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Rules form state
  const [fidelity, setFidelity] = useState<DiaryFidelity>(savedRules.fidelity);
  const [preserveCatchphrases, setPreserveCatchphrases] = useState(savedRules.preserveCatchphrases);
  const [avoidPreaching, setAvoidPreaching] = useState(savedRules.avoidPreaching);
  const [useStyleSamples, setUseStyleSamples] = useState(savedRules.useStyleSamples);
  const [usePersonalRules, setUsePersonalRules] = useState(savedRules.usePersonalRules);
  const [customRulesText, setCustomRulesText] = useState(savedRules.customRules.join('\n'));
  const [rulesSavedHint, setRulesSavedHint] = useState('');

  // Style memories state
  const [newMemory, setNewMemory] = useState('');
  const [extractBusy, setExtractBusy] = useState(false);
  const [extracted, setExtracted] = useState<string[]>([]);
  const [extractCharge, setExtractCharge] = useState<CallCharge | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => controllerRef.current?.abort(), []);
  const rulesDirty =
    fidelity !== savedRules.fidelity ||
    preserveCatchphrases !== savedRules.preserveCatchphrases ||
    avoidPreaching !== savedRules.avoidPreaching ||
    useStyleSamples !== savedRules.useStyleSamples ||
    usePersonalRules !== savedRules.usePersonalRules ||
    customRulesText !== savedRules.customRules.join('\n');
  const personaDirty =
    !!editing &&
    JSON.stringify(editing) !== JSON.stringify(personas.find(p => p.id === editing.id));

  async function selectPersona(id: string) {
    await c.act(() =>
      c.change(r => {
        r.activePersonaId = id;
      }, '切换日记默认性格'),
    );
  }

  async function savePersona(input: DiaryPersona) {
    await c.act(async () => {
      const parsed = diaryPersonaSchema.parse({ ...input, builtIn: false });
      await c.change(r => {
        const list = r.diaryPersonas ?? [];
        r.diaryPersonas = [...list.filter(p => p.id !== parsed.id), parsed];
        r.activePersonaId = parsed.id;
      }, '保存日记性格卡');
      setEditing(null);
    });
  }

  async function importFromText() {
    await c.act(async () => {
      const persona = importCharacterCard(importText);
      await c.change(r => {
        const list = r.diaryPersonas ?? [];
        r.diaryPersonas = [...list, persona];
        r.activePersonaId = persona.id;
      }, '导入日记性格卡');
      setImportText('');
      setImporting(false);
    });
  }

  async function handleImportFile(file?: File) {
    if (!file) return;
    if (file.size > 2000000) {
      c.setError('性格卡文件过大（上限 2MB）');
      return;
    }
    await c.act(async () => {
      const text = await file.text();
      setImportText(text);
      setImporting(true);
      if (fileRef.current) fileRef.current.value = '';
    });
  }

  async function saveRules() {
    const customRules = [
      ...new Set(
        customRulesText
          .split('\n')
          .map(s => s.trim())
          .filter(Boolean),
      ),
    ];
    await c.act(async () => {
      const next = diaryWritingRulesSchema.parse({
        ...savedRules,
        fidelity,
        preserveCatchphrases,
        avoidPreaching,
        useStyleSamples,
        usePersonalRules,
        customRules,
      });
      await c.change(r => {
        r.diaryWritingRules = next;
      }, '保存日记成篇规则');
      setCustomRulesText(next.customRules.join('\n'));
      setRulesSavedHint('规则已保存，下次对话和成篇时生效。');
    });
  }

  async function addStyleMemory(text: string) {
    const clean = text.trim();
    if (!clean) return;
    await c.act(async () => {
      await c.change(r => {
        const current = writingRulesOf(r);
        if (current.styleMemories.length >= 20 && !current.styleMemories.includes(clean)) {
          throw Error('表达记忆最多 20 条，请先移除一条再添加');
        }
        r.diaryWritingRules = diaryWritingRulesSchema.parse({
          ...current,
          styleMemories: [...new Set([...current.styleMemories, clean])],
        });
      }, '添加表达习惯记忆');
      setNewMemory('');
      setExtracted(prev => prev.filter(item => item !== clean));
    });
  }

  async function removeStyleMemory(target: string) {
    const next = diaryWritingRulesSchema.parse({
      ...savedRules,
      styleMemories: savedRules.styleMemories.filter(item => item !== target),
    });
    await c.act(() =>
      c.change(r => {
        r.diaryWritingRules = next;
      }, '移除表达习惯记忆'),
    );
  }

  async function runExtract() {
    if (controllerRef.current || extractBusy) return;
    const abort = new AbortController();
    controllerRef.current = abort;
    setExtractBusy(true);
    c.setError('');
    try {
      if (c.app.demo) throw Error('示例模式不向 AI 发送个人记录');
      const draftMessages = (c.r.diaryDraftSessions ?? []).flatMap(s => s.messages);
      const result = await extractStyleMemories({
        diaries: c.app.db.diaries ?? [],
        messages: draftMessages,
        existingMemories: savedRules.styleMemories,
        config: c.app.aiConfig,
        key: c.app.apiKey,
        signal: abort.signal,
        rates: c.app.rates,
      });
      setExtracted(result.memories.filter(item => !savedRules.styleMemories.includes(item)));
      setExtractCharge(result.charge);
    } catch (e) {
      if (!abort.signal.aborted) c.setError(e instanceof Error ? e.message : '提炼未完成');
    } finally {
      controllerRef.current = null;
      setExtractBusy(false);
    }
  }

  return (
    <Sheet title="日记性格与写作规则" close={close} protectChanges saving={c.saving || extractBusy}>
      <DraftStatus
        dirty={rulesDirty || personaDirty || !!importText || !!newMemory || extracted.length > 0}
      />
      <div className="rhythm-form">
        <div className="segmented" role="tablist" aria-label="性格与规则分区">
          {(
            [
              ['personas', '性格库'],
              ['rules', '成篇规则'],
              ['memories', '表达记忆'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'selected' : ''}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <ErrorNotice error={c.error} />

        {tab === 'personas' && (
          <div className="studio-section">
            <p className="field-hint">
              选择陪你聊天记日记的对话人格（支持开源 Character Card V2/V3 JSON 与 SOUL.md 导入）。
            </p>
            <div className="persona-card-list">
              {personas.map(p => {
                const isSelected = active.id === p.id;
                const expanded = expandedId === p.id;
                return (
                  <article key={p.id} className={`persona-card${isSelected ? ' is-selected' : ''}`}>
                    <div className="persona-card-head">
                      <div>
                        <strong>{p.name}</strong>
                        <span className="label-pill">{p.builtIn ? '预置' : '自定义'}</span>
                      </div>
                      <button
                        type="button"
                        className={isSelected ? 'text-button' : 'secondary-button'}
                        disabled={c.saving || isSelected}
                        onClick={() => void selectPersona(p.id)}
                      >
                        {isSelected ? '当前默认' : '设为默认'}
                      </button>
                    </div>
                    {p.tagline && <p className="persona-tagline">{p.tagline}</p>}
                    <div className="persona-card-actions">
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setExpandedId(expanded ? '' : p.id)}
                      >
                        {expanded ? '收起设定' : '查看设定'}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() =>
                          void c.act(() =>
                            exportTextFile(
                              JSON.stringify(exportPersonaAsCardV3(p), null, 2),
                              `${p.name}-chara-v3.json`,
                              'application/json',
                              '导出性格卡',
                            ),
                          )
                        }
                      >
                        <Download size={13} /> 导出 V3
                      </button>
                      {!p.builtIn && (
                        <>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => setEditing(p)}
                          >
                            编辑
                          </button>
                          <button
                            type="button"
                            className="text-button danger-action"
                            onClick={() => setRemovingPersona(p)}
                          >
                            <Trash2 size={13} /> 删除
                          </button>
                        </>
                      )}
                    </div>
                    {expanded && (
                      <div className="persona-details">
                        <p>
                          <strong>性格：</strong>
                          {p.personality}
                        </p>
                        {p.firstMessage && (
                          <p>
                            <strong>开场白：</strong>
                            {p.firstMessage}
                          </p>
                        )}
                        {p.exampleDialogue && (
                          <pre className="persona-example">{p.exampleDialogue}</pre>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            <div className="studio-actions-row">
              <button
                type="button"
                className="secondary-button"
                onClick={() =>
                  setEditing({
                    id: `custom-${newId()}`,
                    name: '',
                    tagline: '',
                    personality: '',
                    scenario: '',
                    firstMessage: '',
                    exampleDialogue: '',
                    postHistoryRule: '',
                    builtIn: false,
                  })
                }
              >
                <Plus size={15} /> 新建性格卡
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setImporting(v => !v)}
              >
                <Upload size={15} /> 导入 JSON / SOUL.md
              </button>
              <input
                hidden
                ref={fileRef}
                type="file"
                accept=".json,.md,.txt,application/json,text/markdown,text/plain"
                onChange={e => void handleImportFile(e.target.files?.[0])}
              />
            </div>

            {importing && (
              <div className="studio-subpanel">
                <div className="studio-subpanel-head">
                  <strong>导入开源性格卡 / SOUL.md</strong>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => fileRef.current?.click()}
                  >
                    选择文件…
                  </button>
                </div>
                <textarea
                  rows={6}
                  aria-label="性格卡导入文本"
                  placeholder="粘贴 Character Card V2/V3 JSON，或 Markdown 格式的 SOUL.md 内容（# 角色名 + 性格说明）……"
                  value={importText}
                  onChange={e => setImportText(e.target.value)}
                />
                <div className="studio-actions-row">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={c.saving || !importText.trim()}
                    onClick={() => void importFromText()}
                  >
                    解析并保存性格卡
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setImporting(false);
                      setImportText('');
                    }}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}

            {editing && (
              <div className="studio-subpanel">
                <strong>{editing.name ? `编辑性格 · ${editing.name}` : '新建自定义性格'}</strong>
                <label>
                  角色名称
                  <input
                    maxLength={40}
                    value={editing.name}
                    placeholder="例如：午夜书店老板"
                    onChange={e => setEditing({ ...editing, name: e.target.value })}
                  />
                </label>
                <label>
                  一句话标签
                  <input
                    maxLength={80}
                    value={editing.tagline}
                    placeholder="例如：轻声细语，喜欢追问生活里的小物件"
                    onChange={e => setEditing({ ...editing, tagline: e.target.value })}
                  />
                </label>
                <label>
                  性格与说话风格（必填）
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={editing.personality}
                    placeholder="描述它怎么跟你说话、关注什么细节、什么话绝对不说……"
                    onChange={e => setEditing({ ...editing, personality: e.target.value })}
                  />
                </label>
                <label>
                  开场白（可选）
                  <input
                    maxLength={1000}
                    value={editing.firstMessage}
                    placeholder="进入对话后对方先说的第一句话"
                    onChange={e => setEditing({ ...editing, firstMessage: e.target.value })}
                  />
                </label>
                <label>
                  示范对话（可选，Few-shot 锚定语气最有效）
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={editing.exampleDialogue}
                    placeholder={
                      '用户：今天下班路过买了个橘子。\n角色：刚剥开的时候是不是一屋子酸甜味？'
                    }
                    onChange={e => setEditing({ ...editing, exampleDialogue: e.target.value })}
                  />
                </label>
                <label>
                  附加纪律（可选）
                  <input
                    maxLength={600}
                    value={editing.postHistoryRule}
                    placeholder="例如：每次不超过 3 句话，不说鸡汤"
                    onChange={e => setEditing({ ...editing, postHistoryRule: e.target.value })}
                  />
                </label>
                <div className="studio-actions-row">
                  <button
                    type="button"
                    className="primary-button"
                    disabled={c.saving || !editing.name.trim() || !editing.personality.trim()}
                    onClick={() => void savePersona(editing)}
                  >
                    保存性格卡
                  </button>
                  <button type="button" className="text-button" onClick={() => setEditing(null)}>
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'rules' && (
          <div className="studio-section">
            <p className="field-hint">
              控制 AI 把「聊天对话 + 白天碎片」整理成日记正文时的文风与规则，尽量保持你的真实语气。
            </p>
            <div className="segmented" role="group" aria-label="成篇保真度">
              {fidelityOptions.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={fidelity === opt.id}
                  className={fidelity === opt.id ? 'selected' : ''}
                  onClick={() => {
                    setFidelity(opt.id);
                    setRulesSavedHint('');
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="field-hint">{fidelityOptions.find(opt => opt.id === fidelity)?.hint}</p>
            <label className="rhythm-check">
              <input
                type="checkbox"
                checked={preserveCatchphrases}
                onChange={e => {
                  setPreserveCatchphrases(e.target.checked);
                  setRulesSavedHint('');
                }}
              />
              保留我说话时的原话细节与口头节奏
            </label>
            <label className="rhythm-check">
              <input
                type="checkbox"
                checked={avoidPreaching}
                onChange={e => {
                  setAvoidPreaching(e.target.checked);
                  setRulesSavedHint('');
                }}
              />
              禁止擅自升华、说教或脑补没说过的心情
            </label>
            <label className="rhythm-check">
              <input
                type="checkbox"
                checked={useStyleSamples}
                onChange={e => {
                  setUseStyleSamples(e.target.checked);
                  setRulesSavedHint('');
                }}
              />
              成篇时自动携带近 3 篇历史日记作语感样本
            </label>
            <label className="rhythm-check">
              <input
                type="checkbox"
                checked={usePersonalRules}
                onChange={e => {
                  setUsePersonalRules(e.target.checked);
                  setRulesSavedHint('');
                }}
              />
              同步引用设置里的「助手个人规则」
            </label>
            <label>
              自定义成篇规则（每行一条）
              <textarea
                rows={4}
                aria-label="自定义日记成篇规则"
                placeholder={
                  '例如：\n多用短句，不要使用感叹号和排比句\n重点记下课后的身体疲劳感和吃到的食物细节'
                }
                value={customRulesText}
                onChange={e => {
                  setCustomRulesText(e.target.value);
                  setRulesSavedHint('');
                }}
              />
            </label>
            <button
              type="button"
              className="primary-button"
              disabled={c.saving}
              onClick={() => void saveRules()}
            >
              保存成篇规则
            </button>
            {rulesSavedHint && (
              <p className="field-hint" role="status">
                {rulesSavedHint}
              </p>
            )}
          </div>
        )}

        {tab === 'memories' && (
          <div className="studio-section">
            <p className="field-hint">
              透明保存在本机的「你的表达习惯与叙事偏好」，随时可增删修改。开启成篇/对话时会轻量化注入。
            </p>
            <div className="diary-fragment-input">
              <input
                aria-label="新增表达习惯记忆"
                maxLength={240}
                placeholder="例如：习惯先写具体事情再写一句自嘲，不用书面成语"
                value={newMemory}
                onChange={e => setNewMemory(e.target.value)}
              />
              <button
                type="button"
                className="secondary-button"
                disabled={c.saving || !newMemory.trim()}
                onClick={() => void addStyleMemory(newMemory)}
              >
                添加
              </button>
            </div>
            <div className="diary-fragment-chips">
              {savedRules.styleMemories.map(mem => (
                <span className="fragment-chip" key={mem}>
                  <span>{mem}</span>
                  <button
                    type="button"
                    aria-label={`移除表达习惯 ${mem}`}
                    disabled={c.saving}
                    onClick={() => void removeStyleMemory(mem)}
                  >
                    ×
                  </button>
                </span>
              ))}
              {!savedRules.styleMemories.length && (
                <p className="field-hint">
                  还没有保存的表达习惯记忆，可以手动添加或请 AI 从历史日记提炼。
                </p>
              )}
            </div>
            <div className="studio-actions-row">
              <button
                type="button"
                className="secondary-button"
                disabled={extractBusy || c.app.demo || !c.app.apiKey.trim()}
                onClick={() => void runExtract()}
              >
                <Sparkles size={15} />
                {extractBusy ? '正在提炼习惯…' : '从历史日记与对话提炼风格记忆'}
              </button>
              {extractBusy && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => controllerRef.current?.abort()}
                >
                  停止
                </button>
              )}
            </div>
            {extractCharge && <UsageDetails calls={[extractCharge]} />}
            {extracted.length > 0 && (
              <div className="studio-subpanel">
                <div className="studio-subpanel-head">
                  <strong>AI 提炼结果（点击加入本机记忆）</strong>
                  <button
                    type="button"
                    className="text-button"
                    disabled={c.saving}
                    onClick={async () => {
                      await c.act(async () => {
                        let retained: string[] = [];
                        await c.change(r => {
                          const current = writingRulesOf(r);
                          if (current.styleMemories.length >= 20)
                            throw Error('表达记忆最多 20 条，请先移除一条再添加');
                          retained = [...new Set([...current.styleMemories, ...extracted])].slice(
                            0,
                            20,
                          );
                          r.diaryWritingRules = diaryWritingRulesSchema.parse({
                            ...current,
                            styleMemories: retained,
                          });
                        }, '批量加入表达习惯记忆');
                        setExtracted(items => items.filter(item => !retained.includes(item)));
                      });
                    }}
                  >
                    全部加入
                  </button>
                </div>
                <div className="diary-prompts">
                  {extracted.map(item => (
                    <button key={item} type="button" onClick={() => void addStyleMemory(item)}>
                      ＋ {item}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {removingPersona && (
        <Confirm
          title={`删除性格「${removingPersona.name}」？`}
          close={() => setRemovingPersona(null)}
          busy={c.saving}
          confirm={() =>
            void c.act(async () => {
              await c.change(r => {
                r.diaryPersonas = (r.diaryPersonas ?? []).filter(p => p.id !== removingPersona.id);
                if (r.activePersonaId === removingPersona.id) r.activePersonaId = undefined;
              }, '删除日记性格卡');
              setRemovingPersona(null);
            })
          }
        >
          历史对话仍会保留当时的性格名称标记，不会丢失记录。
        </Confirm>
      )}
    </Sheet>
  );
}
