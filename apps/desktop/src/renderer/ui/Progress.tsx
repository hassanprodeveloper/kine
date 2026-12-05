import { ProgressBar } from './kit/ProgressBar';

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

/** DL-94: the one progress bar, the kit ProgressBar in its bare form (A-U1-T08-1). The label is the accessible name only. */
export function Progress({ value = 0, tone = 'default', indeterminate = false, label, fillTestId, fillColor }: ProgressProps) {
  return (
    <ProgressBar
      aria-label={label ?? 'Progress'}
      showValue={false}
      value={clampPercent(value)}
      isIndeterminate={indeterminate}
      tone={tone}
      fillColor={fillColor}
      fillTestId={fillTestId}
    />
  );
}
