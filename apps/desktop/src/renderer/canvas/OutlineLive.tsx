// The live Outline tree (C8, canvas-app-view.html): the pipeline from the store, one row per root node, scenes under
// Scenes, the selected scene's shots under it. Clicking a row selects its node and pans the canvas there (focusNode).
import { useMemo } from 'react';
import type { IconKey } from '../shell/icons';
import { setView, useKine, type KineState } from '../store';
import { sortedScenes } from '../nodes/ScenesNode';
import { OutlineTree, type OutlineRow, type OutlineState } from './design/OutlineTree';
import { focusNode } from './live/focus';

type Ent = Record<string, unknown>;
const ents = (s: Pick<KineState, 'entities'>, k: string): Record<string, Ent> => (s.entities[k] ?? {}) as Record<string, Ent>;

export interface Outline {
  rows: OutlineRow[];
  /** Row id to the canvas node a click pans to. */
  target: Record<string, string>;
}

const nodeState = (n: Ent | undefined): OutlineState | undefined =>
  n === undefined ? undefined : n['state'] === 'working' || n['state'] === 'preparing' ? 'run' : n['state'] === 'ready' ? 'ok' : undefined;

/** The rows from the store slices; `expandedScene` is the scene whose shots are listed. Pure. */
export function buildOutline(s: Pick<KineState, 'entities'>, selection: KineState['ui']['selection']): Outline {
  const nodes = ents(s, 'nodes');
  const rows: OutlineRow[] = [];
  const target: Record<string, string> = {};
  const byType = (t: string): [string, Ent][] =>
    Object.entries(nodes).filter(([, n]) => n['type'] === t && n['canvas'] === 'root').sort(([a], [b]) => a.localeCompare(b));
  const add = (id: string, nodeId: string, row: Omit<OutlineRow, 'id'>): void => {
    rows.push({ id, ...row });
    target[id] = nodeId;
  };
  const stage = (type: string, label: string, icon: IconKey | null, dot: boolean): void => {
    const [first] = byType(type);
    if (first === undefined) return;
    const state = dot ? nodeState(first[1]) : undefined;
    add(first[0], first[0], { label, icon, depth: 0, ...(state !== undefined ? { state } : {}) });
  };

  stage('idea', 'Idea', 'sparkle', true);
  stage('script', 'Script', 'script', true);

  stage('elements', 'Elements', null, false);

  stage('scenes', 'Scenes', 'film', true);
  const scenesNode = byType('scenes')[0]?.[0];
  const shots = ents(s, 'shots');
  for (const [si, sc] of sortedScenes(s.entities['scenes']).entries()) {
    const shotsNodeId = sc.shots_node_id ?? undefined;
    const selected = selection !== null && ((selection.kind === 'scene' && selection.id === sc.id) || (selection.kind === 'node' && selection.id === shotsNodeId));
    const run = nodeState(shotsNodeId === undefined ? undefined : nodes[shotsNodeId]) === 'run';
    const state: OutlineState | undefined = run ? 'run' : sc.approved_at !== null ? 'ok' : undefined;
    const label = `S${String(si + 1).padStart(2, '0')} ${(sc.slugline ?? '').trim() || 'Missing slugline'}`;
    add(sc.id, shotsNodeId ?? scenesNode ?? sc.id, { label, icon: selected ? 'chevd' : 'chevr', depth: 1, ...(state !== undefined ? { state } : {}) });
    if (!selected) continue;
    const list = Object.values(shots)
      .map((sh, i) => ({ sh, id: Object.keys(shots)[i]! }))
      .filter(({ sh }) => sh['scene_id'] === sc.id)
      .sort((a, b) => String(a.sh['order_key']).localeCompare(String(b.sh['order_key'])));
    list.forEach(({ sh, id }, i) => {
      const st = sh['status'];
      const dot: OutlineState | undefined = st === 'approved' || st === 'in_review' ? 'ok' : st === 'generating' ? 'run' : undefined;
      add(id, shotsNodeId ?? scenesNode ?? sc.id, { label: `SH${String(i + 1).padStart(2, '0')}`, icon: 'play', depth: 2, ...(dot !== undefined ? { state: dot } : {}) });
    });
  }

  stage('film', 'Film', null, false); // paperclip glyph has no SCREEN-MAP key (Q16)
  stage('editor', 'Video editor', null, false); // scissors glyph likewise
  return { rows, target };
}

/** DL-134: the "Video editor" row is the editor node's own row (its id is the node id); it opens the Editor view instead of panning. */
export function isEditorRow(entities: KineState['entities'], rowId: string): boolean {
  return (entities['nodes']?.[rowId] as { type?: unknown } | undefined)?.type === 'editor';
}

/** The tree in the aside's Pipeline section. */
export function OutlineLive() {
  const entities = useKine((s) => s.entities);
  const selection = useKine((s) => s.ui.selection);
  const outline = useMemo(() => buildOutline({ entities }, selection), [entities, selection]);
  const selectedRow = useMemo(() => {
    if (selection === null) return null;
    const scene = outline.rows.find((r) => selection.kind === 'scene' && r.id === selection.id);
    if (scene) return scene.id;
    return outline.rows.find((r) => outline.target[r.id] === selection.id && r.depth !== 2)?.id ?? null;
  }, [outline, selection]);
  const actionIds = useMemo(() => new Set(outline.rows.filter((r) => isEditorRow(entities, r.id)).map((r) => r.id)), [outline, entities]);
  return (
    <OutlineTree
      rows={outline.rows}
      selectedId={selectedRow}
      actionIds={actionIds}
      onAction={() => setView('editor')}
      onSelect={(id) => { const t = outline.target[id]; if (t !== undefined) focusNode(t); }}
    />
  );
}
