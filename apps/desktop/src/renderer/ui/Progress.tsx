import type { CSSProperties } from 'react';
import { cx } from './cx';

export interface ProgressProps {
  /** 0–100, clamped. Ignored when indeterminate. */
  value?: number;
  tone?: 'default' | 'success';
  indeterminate?: boolean;
  label?: string;
  fillTestId?: string;
  /** Fill color override (a token), e.g. UsageMenu's danger fill (A-86). */
  fillColor?: string;
}

export function clampPercent(v: number): number {
  return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0;
}

/** DL-94: the one progress bar. The track clips its fill (styles/progress.css). */
export function Progress({ value = 0, tone = 'default', indeterminate = false, label, fillTestId, fillColor }: ProgressProps) {
  const pct = clampPercent(value);
  const fillStyle: CSSProperties | undefined = indeterminate
    ? undefined
    : { width: `${pct}%`, ...(fillColor !== undefined ? { background: fillColor } : {}) };
  return (
    <div
      className={cx('k-progress', tone === 'success' && 'k-progress--success', indeterminate && 'k-progress--indeterminate')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : pct}
    >
      <div className="k-progress__fill" data-testid={fillTestId} style={fillStyle} />
    </div>
  );
}
