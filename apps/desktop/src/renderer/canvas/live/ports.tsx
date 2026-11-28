// Node ports (canvas-nodes.md "Nodes" table, Node.md): React Flow handles drawn as k-handle k-handle--in / --out.
// Edges need a handle on both ends, so every node type with ports is wrapped once, at module load (nodeTypes.ts).
import { memo, type ComponentType } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';

export interface Ports {
  in: boolean;
  out: boolean;
}

/**
 * Ports per live node type, from the canvas-nodes.md table: Idea out; Script in, out; Sheet in; Scenes in, out;
 * Shots in, out. `style` has no design and `shot` (a card on the scene canvas) has no ports: neither is listed.
 */
export const PORTS: Readonly<Record<string, Ports>> = {
  idea: { in: false, out: true },
  script: { in: true, out: true },
  sheet: { in: true, out: false },
  scenes: { in: true, out: true },
  shots: { in: true, out: true },
};

/** The two handles of a node; not connectable (the pipeline draws the edges, 13 §8 `nodesConnectable` off). */
export function NodePorts({ ports }: { ports: Ports }) {
  return (
    <>
      {ports.in ? <Handle type="target" position={Position.Left} isConnectable={false} className="k-handle k-handle--in" /> : null}
      {ports.out ? <Handle type="source" position={Position.Right} isConnectable={false} className="k-handle k-handle--out" /> : null}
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
