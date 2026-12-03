import * as z from "zod";
import { StateReasonSchema } from "../entities";
import { NODE_APPROVALS, NODE_STATES, NODE_TYPES } from "../events/node";
import { defineSnapshotSections } from "./map";

/** A root-canvas node as `node.upserted` patches build it (02 §3 node; `state_reason` parsed). */
export const NodeSnapshotSchema = z.strictObject({
  id: z.string(),
  type: z.enum(NODE_TYPES),
  canvas: z.string(),
  ref_id: z.string().nullable(),
  idem_key: z.string(),
  state: z.enum(NODE_STATES),
  state_reason: StateReasonSchema.nullable(),
  approval: z.enum(NODE_APPROVALS),
  x: z.number(),
  y: z.number(),
  created_at: z.number(),
  updated_at: z.number(),
});
export type NodeSnapshot = z.output<typeof NodeSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Nodes of the root canvas. */
    nodes: NodeSnapshot[];
  }
}
defineSnapshotSections({ nodes: z.array(NodeSnapshotSchema) });
