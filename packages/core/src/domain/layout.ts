// Root-canvas positions of the pipeline nodes at 100% zoom (workflow-requirements.md W8, canvas-nodes.md Layout rules).
// Columns left to right; the top row shares y = 0; Sheets and Shots stack in their columns.

/** Column x values (W8). */
export const IDEA_NODE_X = 0;
export const SCRIPT_NODE_X = 380;
export const SHEET_NODE_X = 800;
export const SCENES_NODE_X = 1160;
export const SHOTS_NODE_X = 1640;
export const FILM_NODE_X = 2568;
export const EDITOR_NODE_X = 3108;

/** Top row y (W8): Idea, Script, Scenes, Film, Video editor. */
export const TOP_ROW_Y = 0;

export const IDEA_NODE_POS = { x: IDEA_NODE_X, y: TOP_ROW_Y } as const;
export const SCRIPT_NODE_POS = { x: SCRIPT_NODE_X, y: TOP_ROW_Y } as const;
export const SCENES_NODE_POS = { x: SCENES_NODE_X, y: TOP_ROW_Y } as const;
export const FILM_NODE_POS = { x: FILM_NODE_X, y: TOP_ROW_Y } as const;
export const EDITOR_NODE_POS = { x: EDITOR_NODE_X, y: TOP_ROW_Y } as const;

/** Sheets start at y = 150 and stack with 24 px gaps (W8). */
export const SHEET_NODE_Y0 = 150;
export const SHEET_NODE_GAP_Y = 24;
/** Shots nodes stack from the top row with 62 px gaps, in scene order (W8). */
export const SHOTS_NODE_GAP_Y = 62;

// Core cannot read rendered heights, so stacking uses fixed heights copied once from
// apps/desktop/tests/visual/regions/canvas-full-pipeline.txt (measured from the reference by S1-T04).
// apps/desktop/tests/visual/layout-constants.test.ts fails if a re-measure changes them.
/** Height of box `k-node--sheet.0` in canvas-full-pipeline.txt. */
export const SHEET_NODE_H = 310;
/** Height of box `k-node--shots.0` in canvas-full-pipeline.txt. */
export const SHOTS_NODE_H = 320;

/** Sheet node `index` (0-based, creation order) in the Sheets column. */
export function sheetNodePos(index: number): { x: number; y: number } {
  return { x: SHEET_NODE_X, y: SHEET_NODE_Y0 + index * (SHEET_NODE_H + SHEET_NODE_GAP_Y) };
}

/** Shots node of the scene at `index` (0-based, scene order) in the Shots column. */
export function shotsNodePos(index: number): { x: number; y: number } {
  return { x: SHOTS_NODE_X, y: TOP_ROW_Y + index * (SHOTS_NODE_H + SHOTS_NODE_GAP_Y) };
}

/** Shot nodes on a scene's shots canvas: one column per shot, in order (Q-1-116). Removed with that canvas (S2-T04c). */
export const SHOT_NODE_STEP_X = 360;
