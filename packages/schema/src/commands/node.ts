import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// `node.retry {id}` (03 §3 `canvas`, 04 §1, Q-1-111): `failed` / `interrupted` -> `working`, re-running the node's work.
export const NodeRetryPayloadSchema = z.strictObject({ id: UlidSchema });
export const NodeRetryResultSchema = z.strictObject({ id: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "node.retry": {
      payload: z.input<typeof NodeRetryPayloadSchema>;
      result: z.output<typeof NodeRetryResultSchema>;
    };
  }
}

defineCommandSchemas({
  "node.retry": { payload: NodeRetryPayloadSchema, result: NodeRetryResultSchema },
});
