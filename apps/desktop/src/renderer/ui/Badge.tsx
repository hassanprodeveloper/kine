import type { ReactNode } from 'react';
import { cx } from './cx';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
}

// StatusBadge.md: neutral is the plain k-badge; accent is the brand state.
const TONE: Record<BadgeTone, string | undefined> = {
  success: 'k-badge--success',
  warning: 'k-badge--warning',
  danger: 'k-badge--danger',
  accent: 'k-badge--brand',
  neutral: undefined,
};

/** A state label. Every badge carries a dot beside its word, so state never depends on hue alone. */
export function Badge({ tone = 'neutral', children }: BadgeProps) {
  return (
    <span className={cx('k-badge', TONE[tone])}>
      <span className="k-dot" aria-hidden="true" />
      {children}
    </span>
  );
}
