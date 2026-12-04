// The film's one timeline (V12-T03, Q-V12-4): planned durations, one clock for cuts, subtitles, cues and silences.
import { TIMELINE_KINDS, type Timeline, type TimelineInput, type TimelineItem, type TimelineOrphan } from './types';

type Cue = Extract<TimelineItem, { kind: 'cue' }>;
const kindRank = (k: TimelineItem['kind']): number => TIMELINE_KINDS.indexOf(k);

export function buildTimeline(input: TimelineInput): Timeline {
  const items: TimelineItem[] = [];
  const orphans: TimelineOrphan[] = [];
  let clock = 0;
  for (const scene of input.scenes) {
    const cutAt = new Map<string, { start: number; end: number }>();
    const shotSpan = new Map<string, { start: number; end: number }>();
    for (const shot of scene.shots) {
      const shotStart = clock;
      for (const c of shot.cuts) {
        const start = shotStart + c.startSec;
        const end = shotStart + c.endSec;
        cutAt.set(`${shot.id}:${c.ord}`, { start, end });
        items.push({ kind: 'cut', sceneId: scene.id, shotId: shot.id, cutOrd: c.ord, start, end });
        if (c.dialogue !== null) items.push({ kind: 'subtitle', sceneId: scene.id, shotId: shot.id, cutOrd: c.ord, start, end, text: c.dialogue });
      }
      clock += shot.durationSec;
      shotSpan.set(shot.id, { start: shotStart, end: clock });
    }
    const plan = scene.sound;
    if (plan === null) continue;
    const cues: Cue[] = [];
    for (const e of plan.entries) {
      const cut = cutAt.get(`${e.shotId}:${e.cutOrd}`);
      if (cut === undefined) orphans.push({ kind: 'cue', sceneId: scene.id, shotId: e.shotId, cutOrd: e.cutOrd, start: null, text: e.sound });
      else cues.push({ kind: 'cue', sceneId: scene.id, shotId: e.shotId, cutOrd: e.cutOrd, start: cut.start, end: cut.end, text: e.sound, lead: 0 });
    }
    for (const t of plan.transitions) {
      if (t.kind === 'j_cut') {
        const first = cues.filter((c) => c.shotId === t.toShotId).sort((a, b) => a.cutOrd - b.cutOrd)[0];
        const span = shotSpan.get(t.toShotId);
        if (first !== undefined && span !== undefined) { first.start = span.start - t.leadSec; first.lead = t.leadSec; }
      } else {
        const last = cues.filter((c) => c.shotId === t.fromShotId).sort((a, b) => b.cutOrd - a.cutOrd)[0];
        const span = shotSpan.get(t.fromShotId);
        if (last !== undefined && span !== undefined) last.end = span.end + t.leadSec;
      }
    }
    items.push(...cues);
    for (const s of plan.silences) {
      const cut = cutAt.get(`${s.shotId}:${s.cutOrd}`);
      if (cut === undefined) orphans.push({ kind: 'silence', sceneId: scene.id, shotId: s.shotId, cutOrd: s.cutOrd, start: null, text: s.reason });
      else items.push({ kind: 'silence', sceneId: scene.id, shotId: s.shotId, cutOrd: s.cutOrd, start: cut.start, end: cut.start + s.durationSec });
    }
  }
  // Array.sort is stable: equal start and kind keep insertion order (same input, same output).
  items.sort((a, b) => a.start - b.start || kindRank(a.kind) - kindRank(b.kind));
  return { items, orphans, durationSec: clock };
}
