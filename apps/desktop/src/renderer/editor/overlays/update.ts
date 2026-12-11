// Update one element (E6-T02, A-E6-9). One command per committed field change.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/commands/timeline/element/update-elements.ts (patch merge only).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorTextStyle, EditorTransform } from '@kine/schema';
import type { Command } from '../commands/types';
import { nameFromContent } from './insert';

export interface ElementPatch {
  content?: string;
  style?: Partial<Omit<EditorTextStyle, 'background'>> & { background?: Partial<EditorTextStyle['background']> };
  transform?: Partial<EditorTransform>;
  opacity?: number;
  params?: Record<string, number | string | boolean>;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function updateElementCommand(id: string, patch: ElementPatch, label: string): Command {
  return {
    label,
    apply(project) {
      const next = structuredClone(project);
      const tracks = [next.tracks.main, ...next.tracks.overlay, ...next.tracks.audio];
      const el = tracks.flatMap((t) => t.elements).find((e) => e.id === id);
      if (el === undefined) return null;
      const before = JSON.stringify(el);
      const e = el as EditorElement & Record<string, unknown>;
      if (patch.content !== undefined && e.type === 'text') {
        e.content = patch.content;
        e.name = nameFromContent(patch.content);
      }
      if (patch.style !== undefined && e.type === 'text' && e.style !== undefined) {
        const { background, ...rest } = patch.style;
        Object.assign(e.style, rest);
        if (background !== undefined) Object.assign(e.style.background, background);
      }
      // Auto-assembled video and image clips carry no `transform` yet (optional in the schema), so the key is created here (E6-T04).
      if (patch.transform !== undefined && e.type !== 'audio' && e.type !== 'placeholder') {
        (e as { transform?: EditorTransform }).transform = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, ...(e as { transform?: EditorTransform }).transform, ...patch.transform };
      }
      if (patch.opacity !== undefined && e.type !== 'audio' && e.type !== 'placeholder') (e as { opacity?: number }).opacity = patch.opacity;
      if (patch.params !== undefined && e.type === 'graphic') Object.assign(e.params, patch.params);
      if (same(JSON.parse(before), el)) return null;
      return { project: next, targets: [id] };
    },
  };
}
