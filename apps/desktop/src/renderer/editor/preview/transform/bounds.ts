// Element boxes on the stage (A-E6-2): the base box before the transform, then the node matrix of `render/geometry.ts`, so the box matches what `drawFrame` draws.
// Ported in shape from opencut-classic (pinned cf5e79e9) apps/web/src/preview/element-bounds.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { identityTransform, type EditorElement } from '@kine/schema';
import { resolveAnimated, type ElementAnimations } from '../../animation';
import { containRect, nodeMatrix, stageScale, type Stage } from '../../render/geometry';
import { DEFAULT_GRAPHIC_SOURCE_SIZE } from '../../render/graphics';
import { STICKER_BOX_SIZE } from '../../render/nodes/sticker-node';
import type { Point } from './coords';

/** What the box of a video, image or text needs from outside the project. */
export interface BoundsSources {
  /** The decoded size of a video or image asset, or null while unknown (the box then fills the stage). */
  sourceSize(assetId: string): { width: number; height: number } | null;
  /** The text's visual rect relative to its centre, in stage pixels (`measureTextElement`). */
  textRect(element: Extract<EditorElement, { type: 'text' }>, stage: Stage): { left: number; top: number; width: number; height: number };
}

export interface Bounds {
  /** The box centre, stage pixels. */
  cx: number;
  cy: number;
  /** The box size after scale, stage pixels. */
  width: number;
  height: number;
  rotation: number;
  /** Top-left, top-right, bottom-right, bottom-left. */
  corners: [Point, Point, Point, Point];
  /** The node origin (where position, scale and rotation pivot), stage pixels. */
  origin: Point;
}

export const VISUAL_TYPES = ['video', 'image', 'text', 'sticker', 'graphic'] as const;
export const isVisual = (e: EditorElement): boolean => (VISUAL_TYPES as readonly string[]).includes(e.type);

function baseRect(e: EditorElement, stage: Stage, sources: BoundsSources): { left: number; top: number; width: number; height: number } {
  const k = stageScale(stage.height);
  if (e.type === 'graphic') return centred(DEFAULT_GRAPHIC_SOURCE_SIZE * k, DEFAULT_GRAPHIC_SOURCE_SIZE * k);
  if (e.type === 'sticker') return centred(STICKER_BOX_SIZE * k, STICKER_BOX_SIZE * k);
  if (e.type === 'text') return sources.textRect(e, stage);
  if (e.type === 'video' || e.type === 'image') {
    const size = sources.sourceSize(e.assetId);
    const r = size === null ? { width: stage.width, height: stage.height } : containRect(size.width, size.height, stage.width, stage.height);
    return centred(r.width, r.height);
  }
  return centred(0, 0);
}
const centred = (width: number, height: number) => ({ left: -width / 2, top: -height / 2, width, height });

/** The rotated box of a visual element: the base rect through `nodeMatrix`. With `time` (timeline ticks, the playhead) the transform is the animated one, as drawn (E7-T04a). */
export function elementBounds(e: EditorElement, stage: Stage, sources: BoundsSources, time?: number): Bounds {
  const base = ('transform' in e ? e.transform : undefined) ?? identityTransform();
  const animations = (e as { animations?: ElementAnimations }).animations;
  const t = time === undefined || animations === undefined ? base : resolveAnimated({ transform: base, animations }, Math.max(0, time - e.startTime)).transform;
  const m = nodeMatrix(t, stage);
  const r = baseRect(e, stage, sources);
  const at = (x: number, y: number): Point => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
  const c = at(r.left + r.width / 2, r.top + r.height / 2);
  return {
    cx: c.x,
    cy: c.y,
    width: r.width * t.scaleX,
    height: r.height * t.scaleY,
    rotation: t.rotate,
    corners: [at(r.left, r.top), at(r.left + r.width, r.top), at(r.left + r.width, r.top + r.height), at(r.left, r.top + r.height)],
    origin: { x: m.e, y: m.f },
  };
}

/** Whether a stage point is inside the (rotated) box. */
export function containsPoint(b: Bounds, p: Point): boolean {
  const rad = (-b.rotation * Math.PI) / 180;
  const dx = p.x - b.cx;
  const dy = p.y - b.cy;
  const x = dx * Math.cos(rad) - dy * Math.sin(rad);
  const y = dx * Math.sin(rad) + dy * Math.cos(rad);
  return Math.abs(x) <= b.width / 2 && Math.abs(y) <= b.height / 2;
}
