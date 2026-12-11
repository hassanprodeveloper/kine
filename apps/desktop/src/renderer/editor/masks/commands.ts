// Mask commands (E7-T03b, A-E7-8, A-E3-3): one mask per element, on video, image and graphic. Each is one undoable edit; ported in behaviour from
// opencut-classic (pinned cf5e79e9) commands/timeline/element/masks/* (add, update, remove). MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorMask, EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { buildDefaultMask } from './index';
import type { MaskType } from './registry';

type Maskable = Extract<EditorElement, { masks?: unknown }>;
const MASKABLE = new Set(['video', 'image', 'graphic']);
const allElements = (p: EditorProject): EditorElement[] => [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio].flatMap((t) => t.elements);

function onMaskable(id: string, edit: (el: Maskable) => boolean): Command['apply'] {
  return (project) => {
    const next = structuredClone(project);
    const el = allElements(next).find((e) => e.id === id);
    if (el === undefined || !MASKABLE.has(el.type)) return null;
    if (!edit(el as Maskable)) return null;
    return { project: next, targets: [id] };
  };
}

/** Replace the element's mask by a new one of `type` with the upstream defaults (id `mask-1`). */
export function setMask(elementId: string, type: MaskType): Command {
  return {
    label: 'Set mask',
    apply: onMaskable(elementId, (el) => {
      if (el.masks?.[0]?.type === type) return false;
      el.masks = [buildDefaultMask(type, 'mask-1')];
      return true;
    }),
  };
}

/** Patch the params of the element's mask; feather and stroke width never go below 0. */
export function updateMaskParams(elementId: string, patch: Record<string, unknown>): Command {
  return {
    label: 'Edit mask',
    apply: onMaskable(elementId, (el) => {
      const m = el.masks?.[0];
      if (m === undefined) return false;
      const merged: Record<string, unknown> = { ...m.params, ...patch };
      for (const k of ['feather', 'strokeWidth']) if (typeof merged[k] === 'number' && (merged[k] as number) < 0) merged[k] = 0;
      if (JSON.stringify(merged) === JSON.stringify(m.params)) return false;
      el.masks = [{ ...m, params: merged } as EditorMask];
      return true;
    }),
  };
}

export function removeMask(elementId: string): Command {
  return {
    label: 'Remove mask',
    apply: onMaskable(elementId, (el) => {
      if (el.masks === undefined || el.masks.length === 0) return false;
      delete el.masks;
      return true;
    }),
  };
}
