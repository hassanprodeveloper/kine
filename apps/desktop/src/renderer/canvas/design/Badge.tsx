// StatusBadge as the canvas references draw it (k-badge, 12px icon); reference/canvas-full-pipeline.html.
import { Icon, type IconKey } from '../../shell/icons';

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';

export interface BadgeSpec {
  tone: BadgeTone;
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  label: string;
}

export function Badge({ tone, icon, label }: BadgeSpec) {
  return (
    <span className={tone === 'neutral' ? 'k-badge' : `k-badge k-badge--${tone}`} data-part="badge" data-tone={tone}>
      {icon !== null && <Icon name={icon} size={12} />}
      {label}
    </span>
  );
}
