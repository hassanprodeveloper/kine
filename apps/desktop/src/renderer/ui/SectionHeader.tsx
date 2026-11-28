import type { ReactNode } from 'react';

export interface SectionHeaderProps {
  children: ReactNode;
  /** Small action icons on the right (e.g. `IconButton`s). */
  actions?: ReactNode;
}

export function SectionHeader({ children, actions }: SectionHeaderProps) {
  const title = <h3 className="k-overline">{children}</h3>;
  if (!actions) return title;
  // Layout only, no visual values: title left, actions right, as before the migration.
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      {title}
      <div style={{ display: 'flex', alignItems: 'center' }}>{actions}</div>
    </div>
  );
}
