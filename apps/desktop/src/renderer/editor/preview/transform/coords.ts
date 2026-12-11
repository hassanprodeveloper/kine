// Preview coordinates (DL-134, A-E6-2, A-E6-10): CSS pixels on the page, stage pixels on the canvas, reference pixels (the 1080 high stage, offsets from its centre).
// Ported in shape from opencut-classic (pinned cf5e79e9) apps/web/src/preview/preview-coords.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { stageScale, type Stage } from '../../render/geometry';

export interface Point {
  x: number;
  y: number;
}
export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A client point on the CSS-scaled canvas to canvas (stage) pixels. */
export function screenToStage(p: Point, rect: ScreenRect, stage: Stage): Point {
  return { x: ((p.x - rect.left) * stage.width) / rect.width, y: ((p.y - rect.top) * stage.height) / rect.height };
}

/** A stage point to the reference offset from the stage centre, the unit of `transform.x` and `.y`. */
export function stageToReference(p: Point, stage: Stage): Point {
  const k = stageScale(stage.height);
  return { x: (p.x - stage.width / 2) / k, y: (p.y - stage.height / 2) / k };
}

export function referenceToStage(p: Point, stage: Stage): Point {
  const k = stageScale(stage.height);
  return { x: stage.width / 2 + p.x * k, y: stage.height / 2 + p.y * k };
}
