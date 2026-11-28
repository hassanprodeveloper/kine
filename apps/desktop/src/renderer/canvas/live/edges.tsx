// Root-canvas edges (canvas-nodes.md "Pipeline", "Layout rules"; CanvasSurface.md; behavior-and-motion.md C3).
// The engine stores no edges: they follow from the pipeline, Idea -> Script -> Scenes -> one Shots node per scene,
// with every Sheet hanging off Script. Style has no design, so it has no edges.
import { memo } from 'react';
import { BaseEdge, getBezierPath, useNodesStore, type Edge, type EdgeProps } from '@xyflow/react';
import { useEntity } from '../../store';

/** The one custom edge type: a 1.5px border-strong cubic curve (k-edge), brand-mark when active (k-edge--active). */
export const KINE_EDGE = 'kine';

interface RootNode {
  type?: string;
  canvas?: string;
}

/**
 * Edges between the root-canvas nodes the store holds. Ids are ULIDs, so the last scenes node is the newest script
 * version's; Shots nodes hang off it. The previous array is returned while the edge set is unchanged, so a node move
 * (which replaces the `nodes` slice) does not hand React Flow new edges.
 */
export function deriveEdges(entities: Record<string, unknown>, prev: readonly Edge[] = []): Edge[] {
  const byType = new Map<string, string[]>();
  for (const [id, n] of Object.entries(entities) as [string, RootNode][]) {
    if (n.canvas !== 'root' || n.type === undefined) continue;
    byType.set(n.type, [...(byType.get(n.type) ?? []), id]);
  }
  for (const ids of byType.values()) ids.sort();
  const of = (type: string): string[] => byType.get(type) ?? [];
  const pairs: [string, string][] = [];
  const script = of('script')[0];
  const lastScenes = of('scenes').at(-1);
  if (script !== undefined) {
    for (const idea of of('idea')) pairs.push([idea, script]);
    for (const scenes of of('scenes')) pairs.push([script, scenes]);
    for (const sheet of of('sheet')) pairs.push([script, sheet]);
  }
  if (lastScenes !== undefined) for (const shots of of('shots')) pairs.push([lastScenes, shots]);

  const next = pairs.map(([source, target]) => ({ id: `${source}->${target}`, source, target, type: KINE_EDGE }));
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
  return <BaseEdge id={p.id} path={path} className={edgeClass(isActiveEdge(sourceSelected, sourceRunning, targetRunning))} />;
});

/** 13 §8: a module-level constant. */
export const edgeTypes = { [KINE_EDGE]: KineEdge };
