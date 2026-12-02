// Node ports (canvas-nodes.md "Nodes" table, Node.md; vertical middle per DL-87): React Flow handles drawn as k-handle k-handle--in / --out.
// Edges need a handle on both ends, so every node type with ports is wrapped once, at module load (nodeTypes.ts).
import { memo, useEffect, type ComponentType } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';

export interface Ports {
  in: boolean;
  out: boolean;
}

/**
 * Ports per live node type, from the canvas-nodes.md table: Idea out; Script in, out; Sheet in; Elements in, out; Scenes in only (its out
 * ports are one per row, `RowPort`); Shots in, out; Film in, out; Editor in. `style` has no design and `shot` (a card on the scene canvas) has no ports: neither is listed.
 */
export const PORTS: Readonly<Record<string, Ports>> = {
  idea: { in: false, out: true },
  script: { in: true, out: true },
  sheet: { in: true, out: false },
  elements: { in: true, out: true },
  scenes: { in: true, out: false },
  shots: { in: true, out: true },
  film: { in: true, out: true },
  editor: { in: true, out: false },
};

/**
 * Edge anchors on the left and right edges at 50 % of the node height (DL-87 (1), replacing W8's header line at 22 px).
 * The visible port is the node's own `k-handle` inside `.k-node` (canvas/design/NodeFrame); these React Flow handles
 * are invisible so a port is never drawn twice. Not connectable (13 §8 `nodesConnectable` off).
 */
const ANCHOR = { top: '50%', transform: 'translateY(-50%)', opacity: 0, border: 0, minWidth: 0, minHeight: 0, width: 1, height: 1 } as const;

export function NodePorts({ ports }: { ports: Ports }) {
  return (
    <>
      {ports.in ? <Handle type="target" position={Position.Left} isConnectable={false} style={ANCHOR} data-port="in" /> : null}
      {ports.out ? <Handle type="source" position={Position.Right} isConnectable={false} style={ANCHOR} data-port="out" /> : null}
    </>
  );
}

/** Wraps a node component with its ports. Call at module load only (13 §8: node types are module-level constants). */
export function withPorts(Node: ComponentType<NodeProps>, ports: Ports): ComponentType<NodeProps> {
  const Wrapped = memo(function PortedNode(props: NodeProps) {
    return (
      <>
        <NodePorts ports={ports} />
        <Node {...props} />
      </>
    );
  });
  Wrapped.displayName = `Ported(${Node.displayName ?? Node.name})`;
  return Wrapped;
}

/** Anchor of a Scenes row's out port: the row's vertical centre, on the node's right edge. */
const ROW_ANCHOR = { ...ANCHOR, right: 0 } as const;

/**
 * The source handle of one Scenes row (id = the scene id); the row's edge leaves from here. Rows are windowed, so a
 * row that scrolls in tells React Flow to measure its handle again.
 */
export function RowPort({ nodeId, sceneId }: { nodeId: string; sceneId: string }) {
  const update = useUpdateNodeInternals();
  useEffect(() => {
    update(nodeId);
  }, [update, nodeId, sceneId]);
  return <Handle id={sceneId} type="source" position={Position.Right} isConnectable={false} style={ROW_ANCHOR} data-port="row" />;
}
