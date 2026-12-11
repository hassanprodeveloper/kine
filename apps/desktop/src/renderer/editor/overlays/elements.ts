// New image, sticker and graphic elements (E6-T03, A-E6-7): inserted with `insertOverlayCommand`, edited with `updateElementCommand`.
// Behaviour from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/creation.ts (new element defaults); the graphic params are the definition defaults.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { identityTransform, type EditorElement, type EditorProject } from '@kine/schema';
import { buildDefaultGraphicInstance, getGraphicDefinition } from '../render/graphics';
import type { Command } from '../commands/types';
import { DEFAULT_NEW_ELEMENT_DURATION, insertOverlayCommand, type NewOverlay } from './insert';

type GraphicDefinitionId = Extract<EditorElement, { type: 'graphic' }>['definitionId'];

const base = (name: string) => ({
  id: '',
  name,
  startTime: 0,
  duration: DEFAULT_NEW_ELEMENT_DURATION,
  trimStart: 0,
  trimEnd: 0,
  hidden: false,
  origin: 'user' as const,
  transform: identityTransform(),
  opacity: 1,
});

// `insertOverlayCommand` types its argument as the text element it was written for (E6-T02); at run time it places any visual element,
// so `insertElementCommand` casts once here (insert.ts is not edited in this card).
export type OverlayElement = Extract<EditorElement, { type: 'image' | 'sticker' | 'graphic' }>;

export function insertElementCommand(element: OverlayElement): Command {
  return insertOverlayCommand(element as unknown as NewOverlay);
}

export function imageElement(assetId: string, name: string): OverlayElement {
  return { ...base(name), type: 'image', assetId };
}

export function stickerElement(stickerId: string, name: string): OverlayElement {
  return { ...base(name), type: 'sticker', stickerId };
}

export function graphicElement(definitionId: string): OverlayElement {
  return ({
    ...base(getGraphicDefinition(definitionId).name),
    type: 'graphic',
    definitionId: definitionId as GraphicDefinitionId,
    params: buildDefaultGraphicInstance(definitionId).params,
  });
}

/** "Image n" with the smallest unused n (A-E6-7). */
export function imageName(project: EditorProject): string {
  const used = new Set([project.tracks.main, ...project.tracks.overlay].flatMap((t) => t.elements.map((e) => e.name)));
  let n = 1;
  while (used.has(`Image ${n}`)) n++;
  return `Image ${n}`;
}
