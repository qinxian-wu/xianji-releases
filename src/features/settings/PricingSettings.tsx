import { useState } from 'react';
import type { AiConfig } from '../../assistant/providers';
import { PRICE_DATE, priceSources, rateKey, rateSchema, tariff } from '../../assistant/billing';
import type { Rate, RateOverrides } from '../../assistant/billing';
import { ChoicePicker } from '../../ui/ChoicePicker';

export function PricingSettings({
  config,
  rates,
  disabled,
  onChange,
}: {
  config: AiConfig;
  rates: RateOverrides;
  disabled: boolean;
  onChange: (rate: Rate | null) => Promise<void>;
}) {
  const custom = rates[rateKey(config)];
  const builtin = tariff(config, {}, 0);
  const rate = custom ?? builtin?.rates[0];
  const [input, setInput] = useState(String(rate?.input ?? ''));
  const [cached, setCached] = useState(String(rate?.cached ?? ''));
  const [output, setOutput] = useState(String(rate?.output ?? ''));
  const [currency, setCurrency] = useState<'CNY' | 'USD'>(rate?.currency ?? 'CNY');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const locked = disabled || saving;
  async function save(reset = false) {
    if (locked) return;
    setStatus('');
    if (!reset && [input, cached, output].some(v => !v.trim())) {
      setStatus('请填写三项单价，免费项可填 0');
      return;
    }
    const parsed = rateSchema.safeParse({
      currency,
      input: Number(input),
      cached: Number(cached),
      output: Number(output),
    });
    if (!reset && !parsed.success) {
      setStatus('单价必须是 0～1000000 的有效数字');
      return;
    }
    setSaving(true);
    try {
      await onChange(reset ? null : parsed.data!);
      if (reset) {
        const original = builtin?.rates[0];
        setInput(String(original?.input ?? ''));
        setCached(String(original?.cached ?? ''));
        setOutput(String(original?.output ?? ''));
        setCurrency(original?.currency ?? 'CNY');
      }
      setStatus(reset ? '已恢复内置价格' : '单价已保存，将用于后续调用');
    } catch {
      setStatus('单价保存失败，请重试');
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="pricing-settings disclosure">
      <summary>
        <span>用量与费用</span>
        <small>{custom ? '自定义单价' : builtin ? '已内置参考价格' : '需设置单价'}</small>
      </summary>
      <div className="pricing-content">
        <p>
          每条回复下显示本次指令的费用与用量，包含多轮调用。
          {custom
            ? '当前使用你填写的单价。'
            : builtin
              ? `内置价格核对于 ${PRICE_DATE}。${builtin.note}。`
              : '该模型尚无已核实的内置单价，填写后即可估算。'}
        </p>
        {rate && (
          <p className="rate-preview">
            {rate.currency} / 百万 tokens：输入 {rate.input} · 缓存 {rate.cached} · 输出{' '}
            {rate.output}
            {!custom && config.provider === 'deepseek' ? '（空闲价，高峰为 2 倍）' : ''}
          </p>
        )}
        <a
          className="key-link"
          href={priceSources[config.provider]}
          target="_blank"
          rel="noreferrer"
        >
          查看官方价格 ↗
        </a>
        <p>有专属折扣或不同计费单价时可自行填写。估算不扣除赠金或套餐，实际费用以平台账单为准。</p>
        <ChoicePicker
          label="计费币种"
          value={currency}
          disabled={locked}
          options={[
            { id: 'CNY', label: '人民币 CNY' },
            { id: 'USD', label: '美元 USD' },
          ]}
          onChange={id => setCurrency(id as 'CNY' | 'USD')}
        />
        <div className="rate-fields">
          {[
            { label: '输入单价', value: input, set: setInput },
            { label: '缓存单价', value: cached, set: setCached },
            { label: '输出单价', value: output, set: setOutput },
          ].map(item => (
            <label key={item.label}>
              {item.label}
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                max="1000000"
                aria-label={item.label}
                value={item.value}
                onChange={e => item.set(e.target.value)}
                disabled={locked}
              />
            </label>
          ))}
        </div>
        <div className="rate-actions">
          <button
            type="button"
            disabled={locked || !config.model.trim()}
            onClick={() => void save()}
          >
            保存此模型单价
          </button>
          {custom && (
            <button type="button" disabled={locked} onClick={() => void save(true)}>
              恢复内置价格
            </button>
          )}
        </div>
        {status && <p role="status">{status}</p>}
      </div>
    </details>
  );
}
