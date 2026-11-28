import type { ReactNode } from 'react';
import { ZodError } from 'zod';

/** A readable message for any thrown value; schema errors show their first message. */
export function errorText(error: unknown) {
  return error instanceof ZodError
    ? error.issues[0]?.message || '请检查输入内容'
    : error instanceof Error
      ? error.message
      : '操作没有完成，请重试';
}

export function Empty({
  icon,
  title,
  text,
  action,
}: {
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
