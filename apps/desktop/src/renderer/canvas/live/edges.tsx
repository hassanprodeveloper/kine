// Root-canvas edges (canvas-nodes.md "Pipeline", "Layout rules"; CanvasSurface.md; behavior-and-motion.md C3).
// The engine stores no edges: they follow from the pipeline, Idea -> Script -> Scenes -> one Shots node per scene,
// with every Sheet hanging off Script, every Shots node into Film and Film into the Video editor (dashed).
// Each Scenes row owns one source handle (id = the scene id): its edge leaves from that row. A Sheet is not wired to
// Shots (W2). Style has no design, so it has no edges.
import { memo } from 'react';
import { BaseEdge, getBezierPath, useNodesStore, type Edge, type EdgeProps } from '@xyflow/react';
import { useEntity } from '../../store';

/** The one custom edge type: a 1.5px border-strong cubic curve (k-edge), brand-mark when active (k-edge--active). */
export const KINE_EDGE = 'kine';

interface RootNode {
  type?: string;
  canvas?: string;
}

interface SceneLink {
  shots_node_id?: string | null;
}

/** `data` of the Film -> Video editor edge: a planned target, drawn dashed. */
export interface KineEdgeData extends Record<string, unknown> {
  dashed?: boolean;
}

/**
 * Edges between the root-canvas nodes the store holds. Ids are ULIDs, so the last scenes node is the newest script
 * version's; its rows (`scenes` entities, which carry `shots_node_id`) hand their Shots node an edge from the row's own
 * handle. Film and Editor edges appear once those nodes exist. The previous array is returned while the edge set is
 * unchanged, so a node move (which replaces the `nodes` slice) does not hand React Flow new edges.
 */
export function deriveEdges(entities: Record<string, unknown>, prev: readonly Edge[] = [], scenes: Record<string, unknown> = {}): Edge[] {
  const byType = new Map<string, string[]>();
  for (const [id, n] of Object.entries(entities) as [string, RootNode][]) {
    if (n.canvas !== 'root' || n.type === undefined) continue;
    byType.set(n.type, [...(byType.get(n.type) ?? []), id]);
  }
  for (const ids of byType.values()) ids.sort();
  const of = (type: string): string[] => byType.get(type) ?? [];
  const next: Edge[] = [];
  const add = (source: string, target: string, sourceHandle?: string, data?: KineEdgeData): void => {
    next.push({
      id: sourceHandle === undefined ? `${source}->${target}` : `${source}:${sourceHandle}->${target}`,
      source,
      target,
      type: KINE_EDGE,
      ...(sourceHandle !== undefined ? { sourceHandle } : {}),
      ...(data !== undefined ? { data } : {}),
    });
  };
  const script = of('script')[0];
  const lastScenes = of('scenes').at(-1);
  if (script !== undefined) {
    for (const idea of of('idea')) add(idea, script);
    // DL-70: Script -> Elements -> every Scenes node; Script -> Scenes only while there is no Elements node.
    const elements = of('elements')[0];
    if (elements !== undefined) add(script, elements);
    for (const node of of('scenes')) add(elements ?? script, node);
    for (const sheet of of('sheet')) add(script, sheet);
  }
  if (lastScenes !== undefined) {
    const shotsIds = new Set(of('shots'));
    const rows = (Object.entries(scenes) as [string, SceneLink][]).sort(([a], [b]) => (a < b ? -1 : 1));
    for (const [sceneId, scene] of rows) {
      const shots = scene.shots_node_id;
      if (typeof shots === 'string' && shotsIds.has(shots)) add(lastScenes, shots, sceneId);
    }
  }
  const film = of('film')[0];
  if (film !== undefined) for (const shots of of('shots')) add(shots, film);
  const editor = of('editor')[0];
  if (film !== undefined && editor !== undefined) add(film, editor, undefined, { dashed: true });

  const same = next.length === prev.length && next.every((e, i) => e.id === prev[i]?.id);
  return same ? (prev as Edge[]) : next;
}

/**
 * Active edge: C3 "the edge leaving the selected node turns brand-mark"; canvas-nodes.md adds an edge touching a
 * running node. (canvas-nodes.md says "touching a selected" node; behavior-and-motion.md, the higher source, says
 * "leaving", so an edge into the selected node stays border-strong.)
 */
export function isActiveEdge(sourceSelected: boolean, sourceRunning: boolean, targetRunning: boolean): boolean {
  return sourceSelected || sourceRunning || targetRunning;
}

export function edgeClass(active: boolean): string {
  return active ? 'k-edge k-edge--active' : 'k-edge';
}

const running = (n: { state?: string } | undefined): boolean => n?.state === 'working';

export const KineEdge = memo(function KineEdge(p: EdgeProps) {
  const sourceSelected = useNodesStore((s) => s.nodeLookup.get(p.source)?.selected === true);
  const sourceRunning = useEntity<{ state?: string }, boolean>('nodes', p.source, running);
  const targetRunning = useEntity<{ state?: string }, boolean>('nodes', p.target, running);
  const [path] = getBezierPath(p);
  const dashed = (p.data as KineEdgeData | undefined)?.dashed === true;
  const active = isActiveEdge(sourceSelected, sourceRunning, targetRunning);
  return (
    <BaseEdge
      id={p.id}
      path={path}
      className={edgeClass(active)}
      data-active={active}
      {...(dashed ? { strokeDasharray: '5 5' } : {})}
    />
  );
});

/** 13 §8: a module-level constant. */
export const edgeTypes = { [KINE_EDGE]: KineEdge };
