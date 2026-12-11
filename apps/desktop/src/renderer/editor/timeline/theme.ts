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

/** The clip's name-bar fill by element type (E6-T03): sticker and graphic use the graphic fill, text the text fill, image the video fill; null keeps the card surface. */
export function clipFill(type: string): string | null {
  const kind: TimelineTrackKind | null = type === 'sticker' || type === 'graphic' ? 'graphic' : type === 'text' ? 'text' : type === 'image' || type === 'video' ? 'video' : null;
  if (kind === null) return null;
  const fill = TIMELINE_TRACK_THEME[kind].fill;
  return fill === 'transparent' ? null : fill;
}
