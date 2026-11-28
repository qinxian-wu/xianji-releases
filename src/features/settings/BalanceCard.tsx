import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getDeepSeekBalance } from '../../assistant/balance';
import type { Balance } from '../../assistant/balance';

export function BalanceCard({ apiKey, disabled }: { apiKey: string; disabled: boolean }) {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [updated, setUpdated] = useState('');
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setBalance(null);
    setError('');
    setUpdated('');
    setLoading(false);
    return () => {
      generation.current++;
    };
  }, [apiKey]);
  async function refresh() {
    if (loading || disabled || !apiKey.trim()) return;
    const current = ++generation.current;
    setLoading(true);
    setError('');
    setBalance(null);
    try {
      const result = await getDeepSeekBalance(apiKey);
      if (current === generation.current) {
        setBalance(result);
        setUpdated(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
      }
    } catch (e) {
      if (current === generation.current) setError(e instanceof Error ? e.message : '余额查询失败');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  return (
    <section className="balance-card" aria-label="DeepSeek 账户余额">
      <div className="balance-header">
        <strong>DeepSeek 余额</strong>
        <button
          type="button"
          disabled={disabled || loading || !apiKey.trim()}
          onClick={() => void refresh()}
        >
          <RefreshCw size={13} />
          {loading ? '查询中…' : balance ? '刷新余额' : '查询余额'}
        </button>
      </div>
      {balance ? (
        <div className="balance-result">
          {balance.balance_infos.map((item, i) => (
            <div key={`${item.currency}-${i}`}>
              <div className="balance-total">
                {item.currency === 'CNY' ? '¥' : '$'}
                {item.total_balance}
                <small>{item.currency}</small>
              </div>
              <p>
                充值 {item.topped_up_balance} · 赠金 {item.granted_balance}
              </p>
            </div>
          ))}
          <small>
            {updated} 更新 · {balance.is_available ? '账户可用' : '账户暂无可用余额'}
          </small>
        </div>
      ) : (
        <p>直接查询官方账户余额；不保存 Key 或余额。</p>
      )}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
