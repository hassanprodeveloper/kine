import * as z from "zod";
import { UlidSchema } from "../ids";
import { ShotCutInputSchema, ShotSpecSchema } from "../shotspec";
import { PreflightIssueSchema } from "../preflight";
import { defineCommandSchemas } from "./map";

// Shot commands (03 §3 `shot`). Thin path (Q-1-19): the manual prompt is `shot.prompt_override`; the duration is
// checked against the shot's model manifest by the engine.
const PromptSchema = z.string().trim().min(1);
const DurationSchema = z.number().positive();

export const ShotCreatePayloadSchema = z.strictObject({ sceneId: UlidSchema, prompt: PromptSchema, durationSec: DurationSchema });
export const ShotCreateResultSchema = z.strictObject({ shotId: UlidSchema, nodeId: UlidSchema, cardId: UlidSchema });

/** Only the fields present change. */
export const ShotUpdatePayloadSchema = z.strictObject({
  shotId: UlidSchema,
  prompt: PromptSchema.optional(),
  durationSec: DurationSchema.optional(),
  /** DL-93: a catalog video model id; null clears it so the defaults apply. */
  modelId: z.string().min(1).nullable().optional(),
  /** DL-93: checked by core against the resolved manifest's params. */
  settings: z.record(z.string(), z.unknown()).optional(),
  /** DL-105: sets `prompt_override` to null; not with `prompt`. */
  clearOverride: z.literal(true).optional(),
  /** V14-T10: replaces `spec_json` (an accepted `content.rewrite`); refused on a multi-cut shot. */
  spec: ShotSpecSchema.optional(),
});
export const ShotUpdateResultSchema = z.strictObject({ shotId: UlidSchema });

/** `shot.updateMany` (DL-93): one model for every shot of the scene. */
export const ShotUpdateManyPayloadSchema = z.strictObject({ sceneId: UlidSchema, modelId: z.string().min(1) });
export const ShotUpdateManyResultSchema = z.strictObject({ shotIds: z.array(UlidSchema) });

/** `shot.setLook` (03 §3, Q-2-21): `lookId: null` removes the subject's look for the shot. */
export const ShotSetLookPayloadSchema = z.strictObject({ shotId: UlidSchema, subjectId: UlidSchema, lookId: UlidSchema.nullable() });
export const ShotSetLookResultSchema = z.strictObject({ shotId: UlidSchema, subjectId: UlidSchema, lookId: UlidSchema.nullable() });

/** `shot.preflight` (03 §3, Q-2-49): the rule findings, free of cost. */
export const ShotPreflightPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotPreflightResultSchema = z.strictObject({ issues: z.array(PreflightIssueSchema) });

/** `shot.check` (V14-T10, DL-10, DL-50): the Claude pre-flight, on press only. The result is read with `llm.runResult {runId}`. */
export const ShotCheckPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotCheckResultSchema = z.strictObject({ runId: z.string().min(1) });
/** Output of step `preflight.check` (08 §7). */
export const PreflightCheckOutputSchema = z.strictObject({
  ok: z.boolean(),
  issues: z.array(
    z.strictObject({
      type: z.enum(["context_conflict", "content_risk", "continuity"]),
      severity: z.enum(["low", "medium", "high"]),
      note: z.string(),
      field: z.string().optional(),
    }),
  ),
});
export type PreflightCheckOutput = z.output<typeof PreflightCheckOutputSchema>;

/** `shot.writePrompts` (03 §3, 08 §7): Claude fills the structured spec of every shot of one scene, or only of `shotIds` (DL-131 (1)). */
export const ShotWritePromptsPayloadSchema = z.strictObject({ sceneId: UlidSchema, shotIds: z.array(UlidSchema).min(1).optional() });
export const ShotWritePromptsResultSchema = z.strictObject({ shotIds: z.array(UlidSchema) });

/** `shot.fixIssues` (03 §3, 08 §7, DL-131 (2)): Claude rewrites only the spec fields the chosen issues name; one undoable write. */
export const ShotFixIssueSchema = z.strictObject({ source: z.enum(["lint", "check"]), code: z.string().optional(), message: z.string(), field: z.string().optional() });
export const ShotFixIssuesPayloadSchema = z.strictObject({ shotId: UlidSchema, issues: z.array(ShotFixIssueSchema).min(1) });
export const ShotFixIssuesResultSchema = z.strictObject({
  shotId: UlidSchema,
  changedFields: z.array(z.string()),
  unresolved: z.array(z.strictObject({ message: z.string(), reason: z.string() })),
  overrideProposal: z.string().nullable(),
});

/** `shot.dismissStaleChain` (V14-T01, 6.04): clears `stale_chain_at` without regenerating. */
export const ShotDismissStaleChainPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotDismissStaleChainResultSchema = z.strictObject({ shotId: UlidSchema });

/** `shot.setCuts` (03, DL-113): replaces all cuts of one shot; the tiling rule is checked by the command. */
export const ShotSetCutsPayloadSchema = z.strictObject({ shotId: UlidSchema, cuts: z.array(ShotCutInputSchema).min(1) });
export const ShotSetCutsResultSchema = z.strictObject({ shotId: UlidSchema, durationSec: z.number().positive() });

/** `shot.delete {id}` (B-M1, V17-T07): refused `locked` for an approved shot or one with any take. */
export const ShotDeletePayloadSchema = z.strictObject({ id: UlidSchema });
export const ShotDeleteResultSchema = z.strictObject({ id: UlidSchema });

/** `shot.reorder {id, after}`: `after` = the shot it goes behind (same scene), `null` = first. Clears `chain_prev` around the move. */
export const ShotReorderPayloadSchema = z.strictObject({ id: UlidSchema, after: UlidSchema.nullable() });
export const ShotReorderResultSchema = z.strictObject({ id: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "shot.delete": { payload: z.input<typeof ShotDeletePayloadSchema>; result: z.output<typeof ShotDeleteResultSchema> };
    "shot.reorder": { payload: z.input<typeof ShotReorderPayloadSchema>; result: z.output<typeof ShotReorderResultSchema> };
    "shot.setCuts": { payload: z.input<typeof ShotSetCutsPayloadSchema>; result: z.output<typeof ShotSetCutsResultSchema> };
    "shot.dismissStaleChain": { payload: z.input<typeof ShotDismissStaleChainPayloadSchema>; result: z.output<typeof ShotDismissStaleChainResultSchema> };
    "shot.create": { payload: z.input<typeof ShotCreatePayloadSchema>; result: z.output<typeof ShotCreateResultSchema> };
    "shot.update": { payload: z.input<typeof ShotUpdatePayloadSchema>; result: z.output<typeof ShotUpdateResultSchema> };
    "shot.updateMany": { payload: z.input<typeof ShotUpdateManyPayloadSchema>; result: z.output<typeof ShotUpdateManyResultSchema> };
    "shot.setLook": { payload: z.input<typeof ShotSetLookPayloadSchema>; result: z.output<typeof ShotSetLookResultSchema> };
    "shot.preflight": { payload: z.input<typeof ShotPreflightPayloadSchema>; result: z.output<typeof ShotPreflightResultSchema> };
    "shot.check": { payload: z.input<typeof ShotCheckPayloadSchema>; result: z.output<typeof ShotCheckResultSchema> };
    "shot.writePrompts": { payload: z.input<typeof ShotWritePromptsPayloadSchema>; result: z.output<typeof ShotWritePromptsResultSchema> };
    "shot.fixIssues": { payload: z.input<typeof ShotFixIssuesPayloadSchema>; result: z.output<typeof ShotFixIssuesResultSchema> };
  }
}

defineCommandSchemas({
  "shot.delete": { payload: ShotDeletePayloadSchema, result: ShotDeleteResultSchema },
  "shot.reorder": { payload: ShotReorderPayloadSchema, result: ShotReorderResultSchema },
  "shot.dismissStaleChain": { payload: ShotDismissStaleChainPayloadSchema, result: ShotDismissStaleChainResultSchema },
  "shot.setCuts": { payload: ShotSetCutsPayloadSchema, result: ShotSetCutsResultSchema },
  "shot.create": { payload: ShotCreatePayloadSchema, result: ShotCreateResultSchema },
  "shot.update": { payload: ShotUpdatePayloadSchema, result: ShotUpdateResultSchema },
  "shot.updateMany": { payload: ShotUpdateManyPayloadSchema, result: ShotUpdateManyResultSchema },
  "shot.setLook": { payload: ShotSetLookPayloadSchema, result: ShotSetLookResultSchema },
  "shot.preflight": { payload: ShotPreflightPayloadSchema, result: ShotPreflightResultSchema },
  "shot.check": { payload: ShotCheckPayloadSchema, result: ShotCheckResultSchema },
  "shot.writePrompts": { payload: ShotWritePromptsPayloadSchema, result: ShotWritePromptsResultSchema },
  "shot.fixIssues": { payload: ShotFixIssuesPayloadSchema, result: ShotFixIssuesResultSchema },
});
