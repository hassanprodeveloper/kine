// Shared React Flow options for the live canvases (behavior-and-motion.md C1, C4; 13 §8). One module-level object,
// so every canvas pans, zooms and selects the same way and React Flow sees stable props.
import type { FitViewOptions } from '@xyflow/react';

/** C1: zoom 10% to 400%. */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

/** C1: pan and zoom are transforms only; the initial fit does not animate. */
export const FIT_VIEW_OPTIONS: FitViewOptions = { maxZoom: 1, duration: 0 };

export const CANVAS_FLOW_PROPS = {
  minZoom: MIN_ZOOM,
  maxZoom: MAX_ZOOM,
  fitView: true,
  fitViewOptions: FIT_VIEW_OPTIONS,
  // C4: with the select tool a drag on the empty canvas draws the marquee and multi-selects; the left button no
  // longer pans. Space held still pans (React Flow's `panActivationKeyCode` default, C2 "Space held to pan").
  selectionOnDrag: true,
  panOnDrag: false,
  nodesConnectable: false,
  edgesFocusable: false,
  proOptions: { hideAttribution: true },
} as const;
