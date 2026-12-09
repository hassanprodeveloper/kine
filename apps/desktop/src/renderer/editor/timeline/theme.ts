// Timeline theme (E1-T03): upstream track colours become tokens from tokens.css.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/components/theme.ts
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
//   upstream                         Kine token
//   video      transparent         -> transparent (the filmstrip is the fill)
//   text       teal                -> --success-subtle
//   audio      purple              -> --brand-subtle
//   graphic    rose                -> --danger-subtle
//   effect     blue                -> --warning-subtle
//   waveform   70 % white           -> --text-secondary
//   selected row bg-accent/50      -> --surface-hover
//   bookmark   bright blue         -> --brand-mark
export type TimelineTrackKind = 'video' | 'text' | 'audio' | 'graphic' | 'effect';

export const TIMELINE_TRACK_THEME: Record<TimelineTrackKind, { fill: string; waveform?: string }> = {
  video: { fill: 'transparent' },
  text: { fill: 'var(--success-subtle)' },
  audio: { fill: 'var(--brand-subtle)', waveform: 'var(--text-secondary)' },
  graphic: { fill: 'var(--danger-subtle)' },
  effect: { fill: 'var(--warning-subtle)' },
};

export const SELECTED_TRACK_ROW_FILL = 'var(--surface-hover)';
export const TIMELINE_MARKER_COLOR = 'var(--brand-mark)';
