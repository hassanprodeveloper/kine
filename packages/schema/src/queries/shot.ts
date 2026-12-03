import * as z from "zod";
import { UlidSchema } from "../ids";
import { ShotCutSchema } from "../shotspec";
import { defineQuerySchemas } from "./map";

/** `shot.cuts {shotId}` (03, DL-V7-T11): the cuts of one shot, ordered by `ord`. */
export const ShotCutsPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotCutsResultSchema = z.strictObject({ cuts: z.array(ShotCutSchema) });

declare module "./map" {
  interface QueryMap {
    "shot.cuts": { payload: z.input<typeof ShotCutsPayloadSchema>; result: z.output<typeof ShotCutsResultSchema> };
  }
}

defineQuerySchemas({ "shot.cuts": { payload: ShotCutsPayloadSchema, result: ShotCutsResultSchema } });
