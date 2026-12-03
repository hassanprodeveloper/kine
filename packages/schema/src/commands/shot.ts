import * as z from "zod";
import { UlidSchema } from "../ids";
import { ShotCutInputSchema } from "../shotspec";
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

/** `shot.writePrompts` (03 §3, 08 §7): Claude fills the structured spec of every shot of one scene. */
export const ShotWritePromptsPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const ShotWritePromptsResultSchema = z.strictObject({ shotIds: z.array(UlidSchema) });

/** `shot.dismissStaleChain` (V14-T01, 6.04): clears `stale_chain_at` without regenerating. */
export const ShotDismissStaleChainPayloadSchema = z.strictObject({ shotId: UlidSchema });
export const ShotDismissStaleChainResultSchema = z.strictObject({ shotId: UlidSchema });

/** `shot.setCuts` (03, DL-V7-T11): replaces all cuts of one shot; the tiling rule is checked by the command. */
export const ShotSetCutsPayloadSchema = z.strictObject({ shotId: UlidSchema, cuts: z.array(ShotCutInputSchema).min(1) });
export const ShotSetCutsResultSchema = z.strictObject({ shotId: UlidSchema, durationSec: z.number().positive() });

declare module "./map" {
  interface CommandMap {
    "shot.setCuts": { payload: z.input<typeof ShotSetCutsPayloadSchema>; result: z.output<typeof ShotSetCutsResultSchema> };
    "shot.dismissStaleChain": { payload: z.input<typeof ShotDismissStaleChainPayloadSchema>; result: z.output<typeof ShotDismissStaleChainResultSchema> };
    "shot.create": { payload: z.input<typeof ShotCreatePayloadSchema>; result: z.output<typeof ShotCreateResultSchema> };
    "shot.update": { payload: z.input<typeof ShotUpdatePayloadSchema>; result: z.output<typeof ShotUpdateResultSchema> };
    "shot.updateMany": { payload: z.input<typeof ShotUpdateManyPayloadSchema>; result: z.output<typeof ShotUpdateManyResultSchema> };
    "shot.setLook": { payload: z.input<typeof ShotSetLookPayloadSchema>; result: z.output<typeof ShotSetLookResultSchema> };
    "shot.preflight": { payload: z.input<typeof ShotPreflightPayloadSchema>; result: z.output<typeof ShotPreflightResultSchema> };
    "shot.writePrompts": { payload: z.input<typeof ShotWritePromptsPayloadSchema>; result: z.output<typeof ShotWritePromptsResultSchema> };
  }
}

defineCommandSchemas({
  "shot.dismissStaleChain": { payload: ShotDismissStaleChainPayloadSchema, result: ShotDismissStaleChainResultSchema },
  "shot.setCuts": { payload: ShotSetCutsPayloadSchema, result: ShotSetCutsResultSchema },
  "shot.create": { payload: ShotCreatePayloadSchema, result: ShotCreateResultSchema },
  "shot.update": { payload: ShotUpdatePayloadSchema, result: ShotUpdateResultSchema },
  "shot.updateMany": { payload: ShotUpdateManyPayloadSchema, result: ShotUpdateManyResultSchema },
  "shot.setLook": { payload: ShotSetLookPayloadSchema, result: ShotSetLookResultSchema },
  "shot.preflight": { payload: ShotPreflightPayloadSchema, result: ShotPreflightResultSchema },
  "shot.writePrompts": { payload: ShotWritePromptsPayloadSchema, result: ShotWritePromptsResultSchema },
});
