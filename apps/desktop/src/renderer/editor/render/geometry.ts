// Stage geometry (A-E6-2). The matrix order follows opencut-classic (pinned cf5e79e9) text-node.ts renderTextToContext: translate, rotate, scale.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorTransform } from '@kine/schema';

export interface Stage {
  width: number;
  height: number;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/** The reference stage is 1080 high; a stage of height H draws reference lengths times H / 1080. */
export const REFERENCE_STAGE_HEIGHT = 1080;
export const stageScale = (stageHeight: number): number => stageHeight / REFERENCE_STAGE_HEIGHT;

/** The source contained (letterboxed) in the stage. */
export function containRect(srcW: number, srcH: number, stageW: number, stageH: number): Rect {
  const scale = Math.min(stageW / srcW, stageH / srcH);
  const width = srcW * scale;
  const height = srcH * scale;
  return { x: (stageW - width) / 2, y: (stageH - height) / 2, width, height };
}

/** translate(centre + k(x, y)) . rotate(deg) . scale(sx, sy), as the 2D matrix [a b c d e f]. */
export function nodeMatrix(t: EditorTransform, stage: Stage): Matrix {
  const k = stageScale(stage.height);
  const rad = (t.rotate * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    a: cos * t.scaleX,
    b: sin * t.scaleX,
    c: -sin * t.scaleY,
    d: cos * t.scaleY,
    e: stage.width / 2 + k * t.x,
    f: stage.height / 2 + k * t.y,
  };
}
