import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

/**
 * Rules and limits that matter but should not crowd the screen. Collapsed by default;
 * a native disclosure, so it works with screen readers and keyboard without scripts.
 */
export function InfoTip({ label = '说明', children }: { label?: string; children: ReactNode }) {
  return (
    <details className="info-tip">
      <summary aria-label={label}>
        <Info size={16} />
      </summary>
      <p>{children}</p>
    </details>
  );
}
