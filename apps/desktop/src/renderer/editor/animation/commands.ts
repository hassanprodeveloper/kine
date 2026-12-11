// Keyframe edit commands (E7-T04b, A-E7-9, A-E3-3): toggle, move, delete and set the interpolation of keys. Each is one undoable command; the element is in `targets`.
// Behavior after upstream components/editor/panels/properties/components/keyframe-toggle.tsx and timeline/controllers/keyframe-drag-controller.ts (pinned cf5e79e9), over Kine's pure commands.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { identityTransform, snapToFrame, type EditorElement, type EditorProject } from '@kine/schema';
import type { Command, EditContext } from '../commands/types';
import { getGraphicDefinition, resolveGraphicParams } from '../render/graphics';
import { getKeyframeAtTime } from './keyframe-query';
import { removeKeyframe, retimeKeyframe, upsertKeyframe } from './keyframes';
import { getBaseValue, resolveAnimated, type AnimatableElement } from './resolve';
import { isScalarChannel, type AnimationInterpolation, type ElementAnimations } from './types';

export interface KeyframeRef {
  elementId: string;
  path: string;
  keyId: string;
}

type Animated = EditorElement & AnimatableElement;
const ANIMATABLE = new Set(['video', 'image', 'text', 'sticker', 'graphic']);

/** Edit one element of a cloned project; null when the element is missing or not animatable. */
function editElement(project: EditorProject, id: string, fn: (el: Animated) => ElementAnimations | undefined | null): EditorProject | null {
  const next = structuredClone(project);
  const el = [next.tracks.main, ...next.tracks.overlay, ...next.tracks.audio].flatMap((t) => t.elements).find((e) => e.id === id) as Animated | undefined;
  if (el === undefined || !ANIMATABLE.has(el.type)) return null;
  const animations = fn(el);
  if (animations === null) return null;
  if (animations === undefined) delete el.animations;
  else el.animations = animations;
  return next;
}

/** Ticks from the element start when the playhead is on the element (start included, end excluded), else null. */
export function localTicksAt(el: EditorElement, ctx: EditContext): number | null {
  const t = ctx.currentTime - el.startTime;
  return t >= 0 && t < el.duration ? snapToFrame(t, ctx.fps) : null;
}

/** The value of `path` at `local`: the channel when there is one, else the base value (graphic params fall back to the definition's defaults). */
function valueOfPath(el: Animated, path: string, local: number): number | string | undefined {
  const r = resolveAnimated(el, local);
  const view: AnimatableElement = { transform: r.transform, opacity: r.opacity, ...(r.style ? { style: r.style } : {}), ...(r.params ? { params: r.params } : {}), ...(r.effects ? { effects: r.effects } : {}) };
  const v = getBaseValue(view, path);
  if (v !== undefined) return v;
  if (el.type === 'graphic' && path.startsWith('params.')) return resolveGraphicParams(getGraphicDefinition(el.definitionId), el.params)[path.slice(7)] as number | string | undefined;
  if (path.startsWith('transform.')) return (identityTransform() as unknown as Record<string, number>)[path.slice(10)];
  return undefined;
}

function toggleIn(el: Animated, path: string, local: number, add: boolean): ElementAnimations | undefined | null {
  const at = getKeyframeAtTime(el.animations, path, local);
  if (at !== undefined) return add ? el.animations : removeKeyframe({ animations: el.animations, path, keyframeId: at.id });
  if (!add) return el.animations;
  const value = valueOfPath(el, path, local);
  return value === undefined ? null : upsertKeyframe({ animations: el.animations, path, time: local, value });
}

/** Adds a key with the current resolved value at the playhead, or removes the key on that frame. The first key creates the channel; removing the last deletes it. */
export function toggleKeyframe(elementId: string, path: string | readonly string[], localTicks: number): Command {
  const paths = typeof path === 'string' ? [path] : path;
  return {
    label: 'Keyframe',
    apply(project, ctx) {
      const next = editElement(project, elementId, (el) => {
        if (localTicks < 0 || localTicks >= el.duration) return null;
        const local = snapToFrame(localTicks, ctx.fps);
        const all = paths.every((p) => getKeyframeAtTime(el.animations, p, local) !== undefined);
        let animations = el.animations;
        for (const p of paths) {
          const r = toggleIn({ ...el, animations } as Animated, p, local, !all);
          if (r === null) return null;
          animations = r;
        }
        return animations;
      });
      return next === null ? null : { project: next, targets: [elementId] };
    },
  };
}

/** K: every animated path of the element at the playhead; removes them all when every path has a key there. */
export function toggleElementKeyframes(elementId: string): Command {
  return {
    label: 'Keyframe',
    apply(project, ctx) {
      const found = [...[project.tracks.main, ...project.tracks.overlay, ...project.tracks.audio].flatMap((t) => t.elements)].find((e) => e.id === elementId) as Animated | undefined;
      if (found === undefined || found.animations === undefined) return null;
      const local = localTicksAt(found, ctx);
      return local === null ? null : toggleKeyframe(elementId, Object.keys(found.animations), local).apply(project, ctx);
    },
  };
}

/** Moves a key to `localTicks` (frame-snapped, clamped to the element). Refused when another key of the channel is on that frame. */
export function moveKeyframe(elementId: string, path: string, keyId: string, localTicks: number): Command {
  return {
    label: 'Move keyframe',
    apply(project, ctx) {
      const next = editElement(project, elementId, (el) => {
        const time = Math.min(el.duration, Math.max(0, snapToFrame(localTicks, ctx.fps)));
        const channel = el.animations?.[path];
        const key = channel?.keys.find((k) => k.id === keyId);
        if (key === undefined || key.time === time || channel?.keys.some((k) => k.time === time)) return null;
        return retimeKeyframe({ animations: el.animations, path, keyframeId: keyId, time });
      });
      return next === null ? null : { project: next, targets: [elementId] };
    },
  };
}

function editRefs(project: EditorProject, refs: readonly KeyframeRef[], fn: (animations: ElementAnimations | undefined, ref: KeyframeRef) => ElementAnimations | undefined): { project: EditorProject; targets: string[] } | null {
  let cur = project;
  const targets: string[] = [];
  for (const id of new Set(refs.map((r) => r.elementId))) {
    const next = editElement(cur, id, (el) => refs.filter((r) => r.elementId === id).reduce<ElementAnimations | undefined>((a, r) => fn(a, r), el.animations));
    if (next === null) continue;
    cur = next;
    targets.push(id);
  }
  return targets.length === 0 ? null : { project: cur, targets };
}

export function deleteKeyframes(refs: readonly KeyframeRef[]): Command {
  return {
    label: refs.length === 1 ? 'Delete keyframe' : 'Delete keyframes',
    apply: (project) => editRefs(project, refs, (animations, r) => removeKeyframe({ animations, path: r.path, keyframeId: r.keyId })),
  };
}

/** Linear, Hold (`step`) or Bezier (`bezier`, auto tangents, upstream default handles). Colour channels always hold and are left alone. */
export function setInterpolation(refs: readonly KeyframeRef[], interpolation: AnimationInterpolation): Command {
  const segment: 'step' | 'linear' | 'bezier' = interpolation === 'hold' ? 'step' : interpolation;
  return {
    label: `Set ${interpolation === 'hold' ? 'Hold' : interpolation === 'linear' ? 'Linear' : 'Bezier'}`,
    apply: (project) =>
      editRefs(project, refs, (animations, r) => {
        const channel = animations?.[r.path];
        if (animations === undefined || channel === undefined || !isScalarChannel(channel)) return animations;
        const keys = channel.keys.map((k) => {
          if (k.id !== r.keyId) return k;
          if (interpolation !== 'bezier') return { ...k, segmentToNext: segment };
          const auto = { ...k, segmentToNext: segment, tangentMode: 'auto' as const };
          delete auto.leftHandle;
          delete auto.rightHandle;
          return auto;
        });
        return { ...animations, [r.path]: { ...channel, keys } };
      }),
  };
}
