import { useState } from 'react';
import type { Event } from '../../domain/domain';
import {
  phoneActionsAvailable,
  preparePhoneAction,
  openPhoneAction,
} from '../../assistant/phoneActions';
import type { PhoneAction } from '../../assistant/phoneActions';
import { PhoneActionCard } from '../assistant/PhoneActionCard';

/** A handoff always uses the saved record, never half-edited form fields. */
export function EventPhoneActions({ event, disabled }: { event: Event; disabled: boolean }) {
  const [action, setAction] = useState<PhoneAction | null>(null);
  if (!phoneActionsAvailable()) return null;
  return (
    <details className="event-phone-actions disclosure">
      <summary>发送到手机应用</summary>
      <p className="field-hint">
        使用已保存的「{event.title}
        」。若刚修改表单，请先保存再打开。系统日历中的副本以后需单独维护。
      </p>
      <div className="phone-action-buttons">
        <button
          type="button"
          className="text-button"
          disabled={disabled}
          onClick={() =>
            setAction(
              preparePhoneAction({
                kind: 'calendar',
                title: event.title,
                start: event.start,
                end: event.end,
                note: event.note,
              }),
            )
          }
        >
          添加到系统日历
        </button>
        <button
          type="button"
          className="text-button"
          disabled={disabled}
          onClick={() =>
            setAction(
              preparePhoneAction({
                kind: 'note',
                title: event.title,
                text: `${event.start.replace('T', ' ')} 至 ${event.end.replace('T', ' ')}\n${event.note}`,
              }),
            )
          }
        >
          发送到备忘录
        </button>
      </div>
      {action && (
        <PhoneActionCard
          key={action.id}
          action={action}
          disabled={disabled}
          open={async () => {
            const pending = { ...action, status: 'attempted' as const };
            setAction(pending);
            try {
              await openPhoneAction(action.payload);
              setAction({ ...pending, status: 'opened' });
            } catch (e) {
              setAction({
                ...pending,
                status: 'failed',
                error: e instanceof Error ? e.message : '未能打开',
              });
            }
          }}
        />
      )}
    </details>
  );
}
