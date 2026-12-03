import type { ReactNode } from 'react';

export interface EmptyStateProps {
  /** A lucide icon element (`ICON` props). */
  icon: ReactNode;
  title: string;
  subtitle?: string;
}

export function EmptyState({ icon, title, subtitle }: EmptyStateProps) {
  return (
    <div className="k-empty">
      <div className="k-empty__icon">{icon}</div>
      <h2 className="k-empty__title">{title}</h2>
      {subtitle ? <p className="k-empty__text">{subtitle}</p> : null}
    </div>
  );
}
