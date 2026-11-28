import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { MessageCircle } from 'lucide-react';
import { providers, aiConfigSchema } from '../../assistant/providers';
import type { AiConfig, ProviderId } from '../../assistant/providers';
import { createTransport } from '../../assistant/aiTransport';
import { canRememberKeys, loadRememberedKey } from '../../native/secretVault';
import { ChoicePicker } from '../../ui/ChoicePicker';
import { BalanceCard } from './BalanceCard';
import { PricingSettings } from './PricingSettings';
import { UsageDetails } from '../assistant/UsageDetails';
import { meterTransport, rateKey } from '../../assistant/billing';
import type { CallCharge, RateOverrides } from '../../assistant/billing';

export function AssistantSettings({
  config,
  apiKey,
  busy,
  rates,
  onRatesChange,
  onSave,
}: {
  config: AiConfig;
  apiKey: string;
  busy: boolean;
  rates: RateOverrides;
  onRatesChange: (rates: RateOverrides) => Promise<void>;
  onSave: (config: AiConfig, key: string, remember: boolean) => Promise<void>;
}) {
  const [provider, setProvider] = useState<ProviderId>(config.provider);
  const [model, setModel] = useState<string>(config.model);
  const [key, setKey] = useState(apiKey);
  const [saving, setSaving] = useState(false);
  const [remember, setRemember] = useState(false);
  const [readingKey, setReadingKey] = useState(false);
  useEffect(() => {
    let active = true;
    if (!canRememberKeys()) return;
    setReadingKey(true);
    void loadRememberedKey(provider)
      .then(saved => {
        if (active) {
          setRemember(!!saved);
          setKey(saved || (provider === config.provider ? apiKey : ''));
        }
      })
      .catch(() => {
        if (active) setError('已保存的 Key 无法读取，请重新填写后保存');
      })
      .finally(() => {
        if (active) setReadingKey(false);
      });
    return () => {
      active = false;
    };
  }, [provider]);
  const [error, setError] = useState('');
  const [custom, setCustom] = useState(
    !providers[config.provider].models.some(item => item.id === config.model),
  );
  const [testing, setTesting] = useState(false);
  const [connection, setConnection] = useState('');
  const [testCharges, setTestCharges] = useState<CallCharge[]>([]);
  const service = providers[provider];
  const selectedModel = custom ? undefined : service.models.find(item => item.id === model);
  const locked = busy || saving || testing || readingKey;
  function changeProvider(next: ProviderId) {
    setProvider(next);
    setModel(providers[next].defaultModel);
    setCustom(false);
    setKey('');
    setError('');
    setConnection('');
    setTestCharges([]);
  }
  async function testConnection() {
    if (locked) return;
    setTesting(true);
    setError('');
    setConnection('');
    setTestCharges([]);
    try {
      const selected = aiConfigSchema.parse({ provider, model });
      const transport = meterTransport(createTransport(selected), selected, rates, charge =>
        setTestCharges(old => [...old, charge]),
      );
      const response = (await transport(
        {
          messages: [{ role: 'user', content: '连接测试，请只回复：连接成功。' }],
          stream: false,
          max_tokens: 60,
        },
        key,
      )) as { choices?: { message?: { content?: string } }[] };
      if (!response?.choices?.[0]?.message?.content?.trim())
        throw new Error('接口未返回有效回复，请检查模型权限');
      setConnection('连接成功，可以保存设置后使用。');
    } catch (error) {
      setError(error instanceof Error ? error.message : '连接失败，请检查设置');
    } finally {
      setTesting(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    setSaving(true);
    setError('');
    try {
      await onSave(aiConfigSchema.parse({ provider, model }), key.trim(), remember);
    } catch {
      setError('设置保存失败，请检查模型名称后重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="setting-section-title">
        <MessageCircle size={19} />
        <h3>连接助手</h3>
        <span className={key ? 'connection-ready' : 'muted'}>
          {key ? '已填写 Key · 待联网验证' : '未填写 Key'}
        </span>
      </div>
      <form onSubmit={submit} className="settings-form">
        <ChoicePicker
          label="模型服务"
          value={provider}
          disabled={locked}
          options={Object.entries(providers).map(([id, item]) => ({
            id,
            label: item.label,
            subtitle: item.name === item.label ? '官方 API 接入' : item.name,
          }))}
          onChange={id => {
            if (id !== provider) changeProvider(id as ProviderId);
          }}
        />
        <ChoicePicker
          label="选择模型"
          value={custom ? '__custom' : model}
          disabled={locked}
          options={[
            ...service.models.map(item => ({ id: item.id, label: item.label, subtitle: item.id })),
            ...(provider !== 'zhipu'
              ? [
                  {
                    id: '__custom',
                    label: '自填模型 ID',
                    subtitle: '使用平台提供的其他模型或接入点',
                  },
                ]
              : []),
          ]}
          onChange={next => {
            if (next === (custom ? '__custom' : model)) return;
            setCustom(next === '__custom');
            setModel(next === '__custom' ? '' : next);
            setConnection('');
            setError('');
            setTestCharges([]);
          }}
        />
        {custom && (
          <label>
            模型 ID
            <input
              aria-label="模型名称"
              value={model}
              disabled={locked}
              onChange={e => {
                setModel(e.target.value);
                setConnection('');
              }}
              required
              maxLength={100}
              placeholder="填写平台提供的模型或接入点 ID"
            />
            <small className="field-hint">需支持工具调用；新模型的参数兼容性以实际测试为准。</small>
          </label>
        )}
        <div className="model-details" aria-label="当前模型信息">
          <strong>{selectedModel?.label || '自定义模型'}</strong>
          <p>
            接口 ID：<code>{model || '待填写'}</code>
          </p>
          {selectedModel?.description && <p>{selectedModel.description}</p>}
        </div>
        <div className="provider-note">
          <p>{service.note}</p>
          <small>只使用选定模型，不自动切换平台或付费型号。</small>
        </div>
        <PricingSettings
          key={`${provider}/${model}`}
          config={{ provider, model }}
          rates={rates}
          disabled={locked}
          onChange={async rate => {
            const next = { ...rates };
            const id = rateKey({ provider, model });
            if (rate) next[id] = rate;
            else delete next[id];
            await onRatesChange(next);
          }}
        />
        <a className="key-link" href={service.keyUrl} target="_blank" rel="noreferrer">
          前往{service.name}获取 API Key ↗
        </a>
        <label>
          {service.name} API Key
          <input
            aria-label={`${service.name} API Key`}
            type="password"
            autoComplete="off"
            value={key}
            disabled={locked}
            onChange={e => {
              setKey(e.target.value);
              setConnection('');
            }}
            placeholder={`粘贴你的${service.name} API Key`}
          />
        </label>
        <label className="checkbox-setting">
          <input
            type="checkbox"
            checked={remember}
            disabled={locked || !canRememberKeys()}
            onChange={e => setRemember(e.target.checked)}
          />
          <span>在此设备安全保存 Key</span>
        </label>
        <p className="field-hint">
          勾选后使用安卓系统密钥库加密，重启自动读取；各平台独立保存，不进入数据备份。取消勾选并保存将删除本机保存的该平台
          Key，仅本次打开有效。
        </p>
        {provider === 'deepseek' ? (
          <BalanceCard apiKey={key} disabled={locked} />
        ) : (
          <p className="field-hint">此平台余额请在上方官方账户页面查看。</p>
        )}
        <p className="settings-description provider-privacy">
          发起对话时，指令、当前对话和查询到的相关记录会发送至{service.name}。切换服务或 Key
          后将开始新对话，本机记录保留。
        </p>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {connection && (
          <p className="connection-ready" role="status">
            {connection}
          </p>
        )}
        <UsageDetails calls={testCharges} />
        <button
          className="setting-action"
          type="button"
          disabled={locked || !key.trim() || !model.trim()}
          onClick={() => void testConnection()}
        >
          {testing ? '正在测试连接…' : '测试连接'}
        </button>
        <button className="primary-button" type="submit" disabled={locked}>
          {saving ? '正在保存…' : '保存设置'}
        </button>
      </form>
    </>
  );
}
