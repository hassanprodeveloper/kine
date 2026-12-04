// Cue list sidecar (V16-T06, 10 §7): cuts, subtitles, sound cues and silences on one clock, as CSV (A-V16-T06-1).
import type { Timeline } from '../timeline/types';

const q = (s: string): string => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
const sec = (n: number): string => n.toFixed(3);

export function writeCueList(tl: Timeline): string {
  const rows = ['start_sec,end_sec,kind,scene,shot,cut,text'];
  for (const i of tl.items) {
    const text = i.kind === 'subtitle' || i.kind === 'cue' || i.kind === 'title' ? i.text : '';
    rows.push([sec(i.start), sec(i.end), i.kind, i.sceneId, i.shotId, String(i.cutOrd), q(text)].join(','));
  }
  return `${rows.join('\n')}\n`;
}

/** Cues in clock order (the order the file lists them). */
export const cueCount = (tl: Timeline): number => tl.items.filter((i) => i.kind === 'cue').length;
