import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// Canvas commands (03 §3 `node`). `node.update` commits a dragged node's position (13 §8: debounced 300 ms
// by the renderer); it runs on the project stream.
export const NodeUpdatePayloadSchema = z.strictObject({
  id: UlidSchema,
  x: z.number().finite(),
  y: z.number().finite(),
});
export const NodeUpdateResultSchema = z.strictObject({ id: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "node.update": {
      payload: z.input<typeof NodeUpdatePayloadSchema>;
      result: z.output<typeof NodeUpdateResultSchema>;
    };
  }
}

defineCommandSchemas({
  "node.update": { payload: NodeUpdatePayloadSchema, result: NodeUpdateResultSchema },
});
