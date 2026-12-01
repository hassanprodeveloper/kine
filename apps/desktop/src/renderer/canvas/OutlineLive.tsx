// The live Outline tree (C8, canvas-app-view.html): the pipeline from the store, one row per root node, scenes under
// Scenes, the selected scene's shots under it. Clicking a row selects its node and pans the canvas there (focusNode).
import { useMemo } from 'react';
import type { IconKey } from '../shell/icons';
import { useKine, type KineState } from '../store';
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

/** Count text of one sheet group: "6 characters", "3 props, 9 locations". */
function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`;
}

/** The rows from the store slices; `expandedScene` is the scene whose shots are listed. Pure. */
export function buildOutline(s: Pick<KineState, 'entities'>, selection: KineState['ui']['selection']): Outline {
  const nodes = ents(s, 'nodes');
  const subjects = ents(s, 'subjects');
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

  // Sheet groups by subject kind: characters, then props and locations together (as the reference groups them).
  const sheetsOf = (kinds: readonly string[]): { nodeId: string; kind: string }[] =>
    Object.values(subjects)
      .filter((sub) => kinds.includes(String(sub['kind'])) && typeof sub['node_id'] === 'string')
      .map((sub) => ({ nodeId: sub['node_id'] as string, kind: String(sub['kind']) }));
  const chars = sheetsOf(['character']);
  const rest = sheetsOf(['prop', 'location']);
  if (chars.length > 0) add('sheets-characters', chars[0]!.nodeId, { label: `Sheets · ${plural(chars.length, 'character')}`, icon: 'chevr', depth: 0 });
  if (rest.length > 0) {
    const n = (k: string): number => rest.filter((r) => r.kind === k).length;
    const parts = [n('prop') > 0 ? plural(n('prop'), 'prop') : '', n('location') > 0 ? plural(n('location'), 'location') : ''].filter(Boolean);
    add('sheets-props-locations', rest[0]!.nodeId, { label: `Sheets · ${parts.join(', ')}`, icon: 'chevr', depth: 0 });
  }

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
  return <OutlineTree rows={outline.rows} selectedId={selectedRow} onSelect={(id) => { const t = outline.target[id]; if (t !== undefined) focusNode(t); }} />;
}
