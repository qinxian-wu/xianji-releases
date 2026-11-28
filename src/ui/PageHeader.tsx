import type { ReactNode } from 'react';

/** Large page title with the brand's red full stop, an optional one-line context and actions. */
export function PageHeader({
  title,
  subtitle,
  trailing,
}: {
  title: string;
  subtitle?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>
          {title}
          <span className="red">.</span>
        </h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {trailing}
    </header>
  );
}
