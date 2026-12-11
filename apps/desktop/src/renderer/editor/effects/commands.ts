// Effect and background commands (E7-T02c, A-E3-2..A-E3-4, A-E6-7, A-E7-3). Each is one undoable edit; the manager diffs it into a patch.
// Placement of the effect layer follows `overlays/insert.ts` (opencut-classic pinned cf5e79e9 add-element placement call).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, type EditorBackground, type EditorEffect, type EditorElement, type EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { DEFAULT_NEW_ELEMENT_DURATION } from '../overlays/insert';
import { resolveTrackPlacement } from '../timeline/placement/resolve';
import { buildEmptyTrack } from '../timeline/placement/track-factory';
import { effectDefinitions, type EffectDefinition } from './definitions';

type EffectType = EffectDefinition['type'];
type Visual = Extract<EditorElement, { effects?: unknown }>;

const VISUAL = new Set(['video', 'image', 'text', 'sticker', 'graphic']);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const allElements = (p: EditorProject): EditorElement[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio].flatMap((t) => t.elements);
const defaults = (type: EffectType): { intensity: number } => ({ intensity: effectDefinitions[type].params.find((q) => q.key === 'intensity')!.default });
const clamp = (type: EffectType, v: number): number => {
  const d = effectDefinitions[type].params.find((q) => q.key === 'intensity')!;
  return Math.min(d.max, Math.max(d.min, v));
};

function onVisual(id: string, edit: (el: Visual, effects: EditorEffect[]) => boolean): Command['apply'] {
  return (project) => {
    const next = structuredClone(project);
    const el = allElements(next).find((e) => e.id === id);
    if (el === undefined || !VISUAL.has(el.type)) return null;
    const v = el as Visual;
    const effects = v.effects ?? [];
    if (!edit(v, effects)) return null;
    v.effects = effects;
    return { project: next, targets: [id] };
  };
}

export function addEffect(elementId: string, type: EffectType): Command {
  return {
    label: `Add ${effectDefinitions[type].name}`,
    apply: onVisual(elementId, (_el, effects) => {
      const used = new Set(effects.map((e) => e.id));
      let n = 1;
      while (used.has(`${type}-${n}`)) n++;
      effects.push({ id: `${type}-${n}`, type, params: defaults(type), enabled: true });
      return true;
    }),
  };
}

export function removeEffect(elementId: string, effectId: string): Command {
  return {
    label: 'Remove effect',
    apply: onVisual(elementId, (_el, effects) => {
      const i = effects.findIndex((e) => e.id === effectId);
      if (i < 0) return false;
      effects.splice(i, 1);
      return true;
    }),
  };
}

export function setEffectEnabled(elementId: string, effectId: string, enabled: boolean): Command {
  return {
    label: enabled ? 'Turn effect on' : 'Turn effect off',
    apply: onVisual(elementId, (_el, effects) => {
      const e = effects.find((x) => x.id === effectId);
      if (e === undefined || e.enabled === enabled) return false;
      e.enabled = enabled;
      return true;
    }),
  };
}

/** Params of one effect of a visual element, or (`effectId` null) of an `effect` element. Values clamp to the definition's range. */
export function updateEffectParams(elementId: string, effectId: string | null, params: { intensity: number }): Command {
  if (effectId !== null) {
    return {
      label: 'Effect intensity',
      apply: onVisual(elementId, (_el, effects) => {
        const e = effects.find((x) => x.id === effectId);
        if (e === undefined) return false;
        const intensity = clamp(e.type, params.intensity);
        if (e.params.intensity === intensity) return false;
        e.params = { intensity };
        return true;
      }),
    };
  }
  return {
    label: 'Effect intensity',
    apply(project) {
      const next = structuredClone(project);
      const el = allElements(next).find((e) => e.id === elementId);
      if (el === undefined || el.type !== 'effect') return null;
      const intensity = clamp(el.effectType, params.intensity);
      if (el.params.intensity === intensity) return null;
      el.params = { intensity };
      return { project: next, targets: [elementId] };
    },
  };
}

/** An `effect` element (A-E6-7, A-E7-3): frame-snapped playhead, 5 s, overlay index 0 when free, else a new top overlay track. */
export function insertEffectLayer(type: EffectType): Command {
  return {
    label: `Add ${effectDefinitions[type].name} layer`,
    apply(project, ctx) {
      const next = structuredClone(project);
      const startTime = snapToFrame(ctx.currentTime, ctx.fps);
      const used = new Set(allElements(next).map((e) => e.id));
      let n = 1;
      while (used.has(`effect-${n}`)) n++;
      const id = `effect-${n}`;
      const placed: EditorElement = {
        type: 'effect', id, name: effectDefinitions[type].name, startTime, duration: DEFAULT_NEW_ELEMENT_DURATION, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user',
        effectType: type, params: defaults(type),
      };
      const result = resolveTrackPlacement({ project: next, element: 'effect', timeSpans: [{ startTime, duration: DEFAULT_NEW_ELEMENT_DURATION }], strategy: { type: 'preferIndex', trackIndex: 0, hoverDirection: 'above' } });
      const existing = result?.kind === 'existingTrack' ? next.tracks.overlay.find((t) => t.id === result.trackId) : undefined;
      if (existing !== undefined) {
        existing.elements.push(placed);
      } else {
        const track = buildEmptyTrack('overlay', next);
        track.elements.push(placed);
        next.tracks.overlay.unshift(track);
      }
      return { project: next, targets: [id], selection: [id] };
    },
  };
}

/** The film background: colour, blur, or `undefined` for Black (field absent). */
export function setBackground(background: EditorBackground | undefined): Command {
  return {
    label: 'Film background',
    apply(project) {
      if (same(project.background, background)) return null;
      const next = structuredClone(project);
      if (background === undefined) delete next.background;
      else next.background = structuredClone(background);
      return { project: next, targets: [] };
    },
  };
}
