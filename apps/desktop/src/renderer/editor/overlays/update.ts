// Update one element (E6-T02, A-E6-9). One command per committed field change. A property that has a keyframe channel writes a key at the playhead instead of the base value (E7-T04a, A-E7-9; upstream property-param-field.tsx).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/element/update-elements.ts (patch merge only).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, type EditorElement, type EditorTextStyle, type EditorTransform } from '@kine/schema';
import { upsertKeyframe, type ElementAnimations } from '../animation';
import type { Command } from '../commands/types';
import { nameFromContent } from './insert';

export interface ElementPatch {
  content?: string;
  style?: Partial<Omit<EditorTextStyle, 'background'>> & { background?: Partial<EditorTextStyle['background']> };
  transform?: Partial<EditorTransform>;
  opacity?: number;
  params?: Record<string, number | string | boolean>;
  /** Effect params by effect id (`{ fx1: { intensity: 40 } }`). */
  effectParams?: Record<string, Record<string, number>>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function updateElementCommand(id: string, patch: ElementPatch, label: string): Command {
  return {
    label,
    apply(project, ctx) {
      const next = structuredClone(project);
      const tracks = [next.tracks.main, ...next.tracks.overlay, ...next.tracks.audio];
      const el = tracks.flatMap((t) => t.elements).find((e) => e.id === id);
      if (el === undefined) return null;
      const before = JSON.stringify(el);
      const e = el as EditorElement & Record<string, unknown>;
      const visual = e.type !== 'audio' && e.type !== 'placeholder';
      const local = Math.min(e.duration, Math.max(0, snapToFrame(ctx.currentTime - e.startTime, ctx.fps)));
      /** Write a key when `path` has a channel; false when the caller should set the base value. */
      const key = (path: string, value: number | string): boolean => {
        const animations = (e as { animations?: ElementAnimations }).animations;
        if (animations?.[path] === undefined) return false;
        (e as { animations?: ElementAnimations }).animations = upsertKeyframe({ animations, path, time: local, value });
        return true;
      };
      if (patch.content !== undefined && e.type === 'text') {
        e.content = patch.content;
        e.name = nameFromContent(patch.content);
      }
      if (patch.style !== undefined && e.type === 'text' && e.style !== undefined) {
        const { background, ...rest } = patch.style;
        for (const [k, v] of Object.entries(rest)) if (!(k === 'color' && key('style.color', v as string))) Object.assign(e.style, { [k]: v });
        if (background !== undefined) {
          for (const [k, v] of Object.entries(background)) if (!key(`style.background.${k}`, v as number | string)) Object.assign(e.style.background, { [k]: v });
        }
      }
      // Auto-assembled video and image clips carry no `transform` yet (optional in the schema), so the key is created here (E6-T04).
      if (patch.transform !== undefined && visual) {
        const rest: Partial<EditorTransform> = {};
        for (const [k, v] of Object.entries(patch.transform)) if (!key(`transform.${k}`, v)) Object.assign(rest, { [k]: v });
        if (Object.keys(rest).length > 0) (e as { transform?: EditorTransform }).transform = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, ...(e as { transform?: EditorTransform }).transform, ...rest };
      }
      if (patch.opacity !== undefined && visual && !key('opacity', patch.opacity)) (e as { opacity?: number }).opacity = patch.opacity;
      if (patch.params !== undefined && e.type === 'graphic') {
        for (const [k, v] of Object.entries(patch.params)) if (!(typeof v === 'number' && key(`params.${k}`, v))) Object.assign(e.params, { [k]: v });
      }
      if (patch.effectParams !== undefined && visual) {
        for (const fx of (e as { effects?: { id: string; params: Record<string, number> }[] }).effects ?? []) {
          for (const [k, v] of Object.entries(patch.effectParams[fx.id] ?? {})) if (!key(`effects.${fx.id}.params.${k}`, v)) fx.params[k] = v;
        }
      }
      if (same(JSON.parse(before), el)) return null;
      return { project: next, targets: [id] };
    },
  };
}
