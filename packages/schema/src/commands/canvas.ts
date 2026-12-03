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

const SizeSchema = z.number().finite().positive();
const SizedNodeSchema = z.strictObject({ id: UlidSchema, w: SizeSchema, h: SizeSchema });
// DL-74: `canvas.arrange` (Tidy up) and `node.place` (nearest free spot). Sizes and edges come from the renderer.
export const CanvasArrangePayloadSchema = z.strictObject({
  nodes: z.array(SizedNodeSchema),
  edges: z.array(z.strictObject({ from: UlidSchema, to: UlidSchema })),
});
export const CanvasArrangeResultSchema = z.strictObject({ moved: z.number().int().nonnegative() });
export const NodePlacePayloadSchema = z.strictObject({
  id: UlidSchema,
  x: z.number().finite(),
  y: z.number().finite(),
  nodes: z.array(SizedNodeSchema),
});
export const NodePlaceResultSchema = z.strictObject({ id: UlidSchema, x: z.number().finite(), y: z.number().finite() });

declare module "./map" {
  interface CommandMap {
    "node.update": {
      payload: z.input<typeof NodeUpdatePayloadSchema>;
      result: z.output<typeof NodeUpdateResultSchema>;
    };
    "canvas.arrange": {
      payload: z.input<typeof CanvasArrangePayloadSchema>;
      result: z.output<typeof CanvasArrangeResultSchema>;
    };
    "node.place": {
      payload: z.input<typeof NodePlacePayloadSchema>;
      result: z.output<typeof NodePlaceResultSchema>;
    };
  }
}

defineCommandSchemas({
  "node.update": { payload: NodeUpdatePayloadSchema, result: NodeUpdateResultSchema },
  "canvas.arrange": { payload: CanvasArrangePayloadSchema, result: CanvasArrangeResultSchema },
  "node.place": { payload: NodePlacePayloadSchema, result: NodePlaceResultSchema },
});
