// Cue-off-cut check on the timeline (V12-T03, Q-V12-4).
import type { Timeline, TimelineFinding } from './types';

export const CUE_TOLERANCE_SEC = 0.05;

export function timelineCheck(tl: Timeline): TimelineFinding[] {
  const out: TimelineFinding[] = [];
  const cuts = new Map<string, { start: number; end: number }>();
  for (const i of tl.items) if (i.kind === 'cut') cuts.set(`${i.shotId}:${i.cutOrd}`, i);
  for (const i of tl.items) {
    if (i.kind !== 'cue') continue;
    const cut = cuts.get(`${i.shotId}:${i.cutOrd}`);
    if (cut === undefined) continue;
    if (i.start < cut.start - i.lead - CUE_TOLERANCE_SEC || i.start >= cut.end) {
      out.push({ code: 'cue_off_cut', sceneId: i.sceneId, shotId: i.shotId, cutOrd: i.cutOrd, atSec: i.start, message: `The sound "${i.text}" starts off its cut` });
    }
  }
  for (const o of tl.orphans) {
    out.push({ code: 'cue_orphan', sceneId: o.sceneId, shotId: o.shotId, cutOrd: o.cutOrd, atSec: null, message: `The ${o.kind === 'cue' ? 'sound' : 'silence'} names a cut that no longer exists` });
  }
  return out;
}
