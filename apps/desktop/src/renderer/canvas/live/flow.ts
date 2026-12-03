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
  // DL-72: a left drag on the empty canvas always pans; there is no marquee. Shift+click adds to the selection,
  // scroll and trackpad pan, pinch and ⌘/Ctrl+scroll zoom.
  panOnDrag: true,
  selectionOnDrag: false,
  selectionKeyCode: null,
  multiSelectionKeyCode: 'Shift',
  panOnScroll: true,
  zoomOnPinch: true,
  zoomActivationKeyCode: ['Meta', 'Control'] as string[],
  nodesConnectable: false,
  // C1/R10: only the nodes and edges in the viewport mount, so 10 % zoom with every Shots strip stays cheap.
  onlyRenderVisibleElements: true,
  edgesFocusable: false,
  proOptions: { hideAttribution: true },
} as const;

/** C1: the level the zoom value button resets to. */
export const RESET_ZOOM = 1;

/**
 * Fixture-only opening view. `?fixture=<screen>&source=live` sets it so the seeded canvas opens at zoom 1 (the
 * reference artboards are drawn at 100%; PLAN.final §3 live node rule 4). The real app never sets it and keeps
 * its fit-to-content open.
 */
let openingViewport: { x: number; y: number; zoom: number } | null = null;
export function setOpeningViewport(v: { x: number; y: number; zoom: number } | null): void {
  openingViewport = v;
}
/** The opening-view props: the fixture viewport when set, else the fit-to-content open of `CANVAS_FLOW_PROPS`. */
export function openingViewProps():
  | { fitView: boolean }
  | { fitView: false; onlyRenderVisibleElements: false; defaultViewport: { x: number; y: number; zoom: number } } {
  // The fixture artboards are wider than the browser window and are compared whole, so they mount every node.
  return openingViewport === null
    ? { fitView: true }
    : { fitView: false, onlyRenderVisibleElements: false, defaultViewport: openingViewport };
}
