import * as z from "zod";
import { UlidSchema } from "../ids";
import { LadderRungSchema } from "../review";
import { QuoteSchema } from "../quote";
import { defineQuerySchemas } from "./map";

/** `take.ladder {takeId}` (03, V9-T05): the cheapest-first fixes for a take with problems. Read-only; it only suggests. */
export const TakeLadderPayloadSchema = z.strictObject({ takeId: UlidSchema });

export const LadderFindingSchema = z.strictObject({
  source: z.enum(["review", "qc"]),
  key: z.string(),
  label: z.string(),
  issueId: z.string().nullable(),
  severity: z.enum(["low", "medium", "high", "warn", "error"]),
});

export const LadderActionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("command"), type: z.literal("take.revise"), payload: z.strictObject({ fromTakeId: z.string(), issueIds: z.array(z.string()) }) }),
  z.strictObject({ kind: z.literal("edit_prompt"), cardId: z.string() }),
  z.strictObject({ kind: z.literal("open_look"), lookIds: z.array(z.string()).min(1) }),
  z.strictObject({ kind: z.literal("command"), type: z.literal("shot.update"), payload: z.strictObject({ shotId: z.string() }), needs: z.literal("modelId") }),
  z.strictObject({ kind: z.literal("command"), type: z.enum(["scene.reopenPlan", "scene.reopen"]), payload: z.strictObject({ sceneId: z.string() }) }),
]);

export const LadderSchema = z.strictObject({
  findings: z.array(LadderFindingSchema),
  recommended: LadderRungSchema.nullable(),
  rungs: z.array(z.strictObject({ rung: LadderRungSchema, tried: z.boolean(), action: LadderActionSchema })),
});
export type Ladder = z.infer<typeof LadderSchema>;
export type LadderAction = z.infer<typeof LadderActionSchema>;
export type LadderFinding = z.infer<typeof LadderFindingSchema>;

/** `scene.fixRoundQuote {sceneId}` (03, V9-T06): the scene's prompt-level fixes as one batch with one quote. Read-only. */
export const SceneFixRoundQuotePayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneFixRoundQuoteResultSchema = z.strictObject({
  items: z.array(z.strictObject({ takeId: z.string(), shotId: z.string(), issueIds: z.array(z.string()).min(1) })),
  needsYou: z.array(z.strictObject({ takeId: z.string(), shotId: z.string(), rung: LadderRungSchema })),
  quote: QuoteSchema,
  openRound: z.strictObject({ roundId: z.string(), takeIds: z.array(z.string()) }).nullable(),
});
export type SceneFixRoundQuoteResult = z.infer<typeof SceneFixRoundQuoteResultSchema>;

declare module "./map" {
  interface QueryMap {
    "take.ladder": { payload: z.input<typeof TakeLadderPayloadSchema>; result: z.output<typeof LadderSchema> };
    "scene.fixRoundQuote": { payload: z.input<typeof SceneFixRoundQuotePayloadSchema>; result: z.output<typeof SceneFixRoundQuoteResultSchema> };
  }
}

defineQuerySchemas({
  "take.ladder": { payload: TakeLadderPayloadSchema, result: LadderSchema },
  "scene.fixRoundQuote": { payload: SceneFixRoundQuotePayloadSchema, result: SceneFixRoundQuoteResultSchema },
});
