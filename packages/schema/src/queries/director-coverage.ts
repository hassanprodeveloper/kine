// director.coverage (V6-T06, DL-112): advisory coverage and variety warnings over all scene plans. Read-only.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const DirectorCoveragePayloadSchema = z.strictObject({});
export const DirectorCoverageResultSchema = z.strictObject({
  distinctMoves: z.number().int().min(0),
  minDistinctMoves: z.number().nullable(),
  warnings: z.array(z.strictObject({ code: z.enum(["few_moves", "no_hero"]), sequenceId: z.string().nullable(), message: z.string() })),
});

declare module "./map" {
  interface QueryMap {
    "director.coverage": { payload: z.input<typeof DirectorCoveragePayloadSchema>; result: z.output<typeof DirectorCoverageResultSchema> };
  }
}

defineQuerySchemas({
  "director.coverage": { payload: DirectorCoveragePayloadSchema, result: DirectorCoverageResultSchema },
});
