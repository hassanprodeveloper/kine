// Root-canvas positions of the fixed pipeline nodes (13 §3); named so later tasks (1.22, 1.23) import them.
/** Script node; Idea (slice 8) sits to its left. */
export const SCRIPT_NODE_POS = { x: 0, y: 0 } as const;
/** Scenes node, to the right of the Script node. */
export const SCENES_NODE_POS = { x: 600, y: 0 } as const;
/** Shots node of a scene on the root canvas (Q-1-116): right of the Scenes node, one row per scene. */
export const SHOTS_NODE_POS_X = SCENES_NODE_POS.x + 700;
export const SHOTS_NODE_STEP_Y = 260;
/** Shot nodes on a scene's shots canvas: one column per shot, in order (Q-1-116). */
export const SHOT_NODE_STEP_X = 360;
/** Style node on the root canvas, above the Script node (Q-2-44). */
export const STYLE_NODE_POS = { x: 0, y: -560 } as const;
/** Sheet nodes on the root canvas: one row above the pipeline, one column per subject (Q-2-44). */
export const SHEET_NODE_POS_X0 = 600;
export const SHEET_NODE_POS_Y = -560;
export const SHEET_NODE_STEP_X = 380;
