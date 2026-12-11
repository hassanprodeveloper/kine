// Speed change (E5-T04a, A-E5-6, A-E5-7): one undoable command that sets a clip's rate and re-derives its duration.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/retime/{rate,resolve}.ts (the rate and duration rule over Kine elements).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorFps, EditorProject, EditorTrack } from '@kine/schema';
import type { Command } from '../../commands/types';
import { clampRate, durationForRate, rateOf } from '../../audio/retime';

const trackList = (p: EditorProject): EditorTrack[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio];

/**
 * Set the rate of a video or audio clip. The duration follows (`durationForRate`). A longer clip that would run into the next element on its
 * track with Ripple off gives `{ error: 'no_room' }` and nothing is saved; with Ripple on, later elements on the track shift by the change.
 * `project`, `ripple` and `fps` are the editor's current values, read when the field commits.
 */
export function setRateCommand(id: string, rate: number, project: EditorProject, ripple: boolean, fps: EditorFps = 24): Command | { error: 'no_room' } {
  const next = clampRate(rate);
  const noop: Command = { label: 'Speed', apply: () => null };
  const track = trackList(project).find((t) => t.elements.some((e) => e.id === id));
  const el = track?.elements.find((e) => e.id === id);
  if (track === undefined || el === undefined || (el.type !== 'video' && el.type !== 'audio') || rateOf(el) === next) return noop;
  const duration = durationForRate(el, next, fps);
  const end = el.startTime + el.duration;
  const following = track.elements.filter((o) => o.id !== id && o.startTime >= end).map((o) => o.startTime);
  if (!ripple && following.length > 0 && el.startTime + duration > Math.min(...following)) return { error: 'no_room' };
  const delta = duration - el.duration;
  return {
    label: 'Speed',
    apply(p) {
      const out = structuredClone(p);
      const t = trackList(out).find((x) => x.id === track.id)!;
      t.elements = t.elements.map((e): EditorElement => {
        if (e.id === id && (e.type === 'video' || e.type === 'audio')) {
          const out = { ...e, duration, retime: { ...e.retime, rate: next } };
          if (next === 1) delete (out as { retime?: unknown }).retime;
          return out as EditorElement;
        }
        return ripple && e.startTime >= end ? { ...e, startTime: Math.max(0, e.startTime + delta) } : e;
      });
      return { project: out, targets: [id] };
    },
  };
}

/** Switch Keep pitch on or off for a retimed clip: one undoable command, no duration change. */
export function setKeepPitchCommand(id: string, on: boolean): Command {
  return {
    label: 'Keep pitch',
    apply(p) {
      const out = structuredClone(p);
      let hit = false;
      for (const t of trackList(out)) {
        t.elements = t.elements.map((e): EditorElement => {
          if (e.id !== id || (e.type !== 'video' && e.type !== 'audio') || e.retime === undefined || (e.retime.maintainPitch === true) === on) return e;
          hit = true;
          return { ...e, retime: on ? { rate: e.retime.rate, maintainPitch: true } : { rate: e.retime.rate } };
        });
      }
      return hit ? { project: out, targets: [id] } : null;
    },
  };
}
