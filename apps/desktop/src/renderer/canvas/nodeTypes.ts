// React Flow `nodeTypes` (13 §4, §8): a module-level constant built once at module load from
// `renderer/nodes/*Node.tsx` (Q-1-36, Q-1-46). No hand-edited list: a new node file is a new type.
import { createElement, memo, type ComponentType } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useEntity } from '../store';
import { Badge, Panel, type BadgeTone } from '../ui';
import { PORTS, withPorts } from './live/ports';

type NodeFile = { default?: ComponentType<NodeProps> };

/** File names whose type is not `lowerFirst(<Name>Node)` (13 §4: `ShotCardNode` renders type `shot`). */
const EXPLICIT: Record<string, string> = { ShotCardNode: 'shot' };

/** `../nodes/ScriptNode.tsx` -> `script`. */
export function nodeTypeForFile(path: string): string | undefined {
  const base = /([^/]+)\.tsx$/.exec(path)?.[1];
  if (!base?.endsWith('Node')) return undefined;
  const explicit = EXPLICIT[base];
  if (explicit !== undefined) return explicit;
  const name = base.slice(0, -'Node'.length);
  return name === '' ? undefined : name.charAt(0).toLowerCase() + name.slice(1);
}

export function buildNodeTypes(files: Record<string, NodeFile>): Record<string, ComponentType<NodeProps>> {
  const out: Record<string, ComponentType<NodeProps>> = {};
  for (const [path, mod] of Object.entries(files)) {
    const type = nodeTypeForFile(path);
    if (type === undefined || mod.default === undefined) continue;
    if (type in out) throw new Error(`duplicate node type "${type}" (${path})`);
    // A type with ports (canvas-nodes.md) gets its k-handle in/out handles here, once, so the edges can attach.
    const ports = PORTS[type];
    out[type] = ports === undefined ? mod.default : withPorts(mod.default, ports);
  }
  return out;
}

/** Node state -> badge tone (13 §14.2, Q-1-93). */
export function toneForState(state: string | undefined): BadgeTone {
  switch (state) {
    case 'ready':
      return 'success';
    case 'working':
      return 'accent';
    case 'failed':
      return 'danger';
    case 'paused':
    case 'interrupted':
      return 'warning';
    default:
      return 'neutral';
  }
}

const TITLE_STYLE = { fontSize: 'var(--text-sm)', lineHeight: 'var(--text-sm-lh)', fontWeight: 'var(--weight-medium)' } as const;

/** React Flow renders this for a node whose type has no component yet; data stays `{ id }` (13 §8). */
export const FallbackNode = memo(function FallbackNode({ data }: NodeProps) {
  const id = (data as { id: string }).id;
  const type = useEntity<{ type?: string }, string | undefined>('nodes', id, (n) => n?.type);
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  return createElement(
    Panel,
    null,
    createElement('div', { style: TITLE_STYLE }, type ?? 'node'),
    createElement(Badge, { tone: toneForState(state), children: state ?? '' }),
  );
});

export const nodeTypes: Record<string, ComponentType<NodeProps>> = {
  default: FallbackNode,
  ...buildNodeTypes(import.meta.glob<NodeFile>('../nodes/*Node.tsx', { eager: true })),
};
