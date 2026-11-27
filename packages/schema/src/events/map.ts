// Event contracts, one file per namespace (Q-1-50). Each namespace file augments EventMap
//   declare module './map' { interface EventMap { 'node.upserted': z.infer<typeof NodeUpserted> } }
// and registers its runtime schema with defineEventSchemas({...}) at module load.
// `data` is always a patch of explicit optional fields (03 §2): no passthrough, no provider raw data.
import type * as z from "zod";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- augmented per namespace (Q-1-50)
export interface EventMap {}

export const eventSchemas: Record<string, z.ZodType> = {};

/** Pure progress ticks: sent in frames with `seq: 0`, never stored, never replayed (03 §2). */
export const VOLATILE_EVENT_TYPES = ["download.progress", "llm.progress", "export.progress"] as const;
export type VolatileEventType = (typeof VOLATILE_EVENT_TYPES)[number];

export function isVolatileEventType(type: string): boolean {
  return (VOLATILE_EVENT_TYPES as readonly string[]).includes(type);
}

export function defineEventSchemas(defs: Record<string, z.ZodType>): void {
  for (const [type, schema] of Object.entries(defs)) {
    if (type in eventSchemas) throw new Error(`duplicate event schema: ${type}`);
    eventSchemas[type] = schema;
  }
}
