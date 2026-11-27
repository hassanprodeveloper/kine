import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const AppPingPayloadSchema = z.object({}).strict();
export const AppPingResultSchema = z.object({ pong: z.literal(true), at: z.number() });

declare module "./map" {
  interface QueryMap {
    "app.ping": {
      payload: z.input<typeof AppPingPayloadSchema>;
      result: z.output<typeof AppPingResultSchema>;
    };
  }
}

defineQuerySchemas({
  "app.ping": { payload: AppPingPayloadSchema, result: AppPingResultSchema },
});
