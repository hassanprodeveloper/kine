// SRT sidecar (V16-T06, 10 §7): one cue per timeline subtitle item, times from the shared timeline clock (V12-T03).
import type { Timeline } from '../timeline/types';

const pad = (n: number, w: number): string => String(n).padStart(w, '0');

/** `HH:MM:SS,mmm` from seconds. */
export function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  return `${pad(Math.floor(ms / 3_600_000), 2)}:${pad(Math.floor(ms / 60_000) % 60, 2)}:${pad(Math.floor(ms / 1000) % 60, 2)},${pad(ms % 1000, 3)}`;
}

/** SRT text, or null when the timeline has no subtitle. */
export function writeSrt(tl: Timeline): string | null {
  const subs = tl.items.filter((i) => i.kind === 'subtitle');
  if (subs.length === 0) return null;
  return subs.map((s, n) => `${n + 1}\n${srtTime(s.start)} --> ${srtTime(s.end)}\n${s.kind === 'subtitle' ? s.text : ''}\n`).join('\n');
}
