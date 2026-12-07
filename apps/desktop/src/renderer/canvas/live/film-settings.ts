// The Film settings node (DL-132, A-U12-1, A-U12-3): a renderer-only root-canvas node left of Idea/Script that holds the
// film-level settings. It is not stored: it is appended to the nodes React Flow draws and filtered out of everything sent to the engine.
import type { Node } from '@xyflow/react';

export const FILM_SETTINGS_NODE_ID = 'film-settings:root';
export const FILM_SETTINGS_NODE_TYPE = 'filmSettings';
/** One column pitch left of Idea: IDEA_NODE_X - (SCRIPT_NODE_X - IDEA_NODE_X), at TOP_ROW_Y (checked in layout-constants.test.ts). */
export const FILM_SETTINGS_NODE_POS = { x: -380, y: 0 } as const;

export const isFilmSettingsNode = (id: string): boolean => id === FILM_SETTINGS_NODE_ID;

/** `nodes` plus the Film settings node; the previous object is kept while it is dragging or unchanged. An empty canvas stays empty. */
export function withFilmSettings(nodes: Node[], prev: readonly Node[] = []): Node[] {
  if (nodes.length === 0) return nodes;
  const old = prev.find((n) => n.id === FILM_SETTINGS_NODE_ID);
  if (old !== undefined && (old.dragging === true || (old.type === FILM_SETTINGS_NODE_TYPE && old.deletable === false))) {
    return [...nodes, old];
  }
  return [...nodes, { id: FILM_SETTINGS_NODE_ID, type: FILM_SETTINGS_NODE_TYPE, position: { ...FILM_SETTINGS_NODE_POS }, data: { id: FILM_SETTINGS_NODE_ID }, deletable: false }];
}
