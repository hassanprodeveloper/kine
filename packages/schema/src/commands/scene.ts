import * as z from "zod";
import { UlidSchema } from "../ids";
import { QuoteSchema } from "../quote";
import { SceneBibleSchema } from "../scene-bible";
import { SoundPlanSchema } from "../sound-plan";
import { ScenePlanSchema } from "../scene-plan";
import { defineCommandSchemas } from "./map";

// Scene commands (03 §3 `scene`; 04 §7 Scenes list lock). Positions are named by a neighbour, never an index:
// `after` = the scene the row goes behind, `null` = the front; omitted on create = the end. The engine computes the
// one fractional `order_key` (02 §1), so a move or an insert writes one row.
const NullableText = z.string().nullable();
const EstDurationSchema = z.number().int().nonnegative().nullable();

export const SceneCreatePayloadSchema = z.strictObject({
  after: UlidSchema.nullable().optional(),
  slugline: NullableText.optional(),
  summary: NullableText.optional(),
  estDurationSec: EstDurationSchema.optional(),
});
export const SceneCreateResultSchema = z.strictObject({ id: UlidSchema });

/** Only the fields present change; `null` (or blank text) marks the field missing again. */
export const SceneUpdatePayloadSchema = z.strictObject({
  id: UlidSchema,
  slugline: NullableText.optional(),
  summary: NullableText.optional(),
  estDurationSec: EstDurationSchema.optional(),
});
export const SceneUpdateResultSchema = z.strictObject({ id: UlidSchema });

export const SceneDeletePayloadSchema = z.strictObject({ id: UlidSchema });
export const SceneDeleteResultSchema = z.strictObject({ id: UlidSchema });

export const SceneReorderPayloadSchema = z.strictObject({ id: UlidSchema, after: UlidSchema.nullable() });
export const SceneReorderResultSchema = z.strictObject({ id: UlidSchema, orderKey: z.string() });

/** `scene.approve {sceneId}` (W19): reopenable with `scene.reopen`, starts nothing. A repeat answers `already_approved` and changes nothing. */
export const SceneApprovePayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneApproveResultSchema = z.strictObject({ id: UlidSchema, outcome: z.enum(["approved", "already_approved"]) });

/** `scene.reopen {sceneId, reason?}` (DL-107): `approved → reopened`; keeps takes, finals and files; marks downstream stages `needs_review`. A scene that is not approved is refused `not_approved`. */
export const SceneReopenPayloadSchema = z.strictObject({ sceneId: UlidSchema, reason: z.string().trim().min(1).optional() });
export const SceneReopenResultSchema = z.strictObject({ id: UlidSchema, invalidatedCount: z.number().int().nonnegative() });

/** `scene.resume {sceneId}` (V13-T13): `project.resume` for one scene. */
export const SceneResumePayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneResumeResultSchema = z.strictObject({ resumed: z.number().int().nonnegative() });

/** `scene.generateVideos {sceneId}` (03 §3, W20): needs an approved scene; node-first, one `shots:<sceneId>` node per scene; a repeat answers `created: false`. */
export const SceneGenerateVideosPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneGenerateVideosResultSchema = z.strictObject({ shotsNodeId: UlidSchema, created: z.boolean() });

/** `scene.editWithClaude {sceneId, request}` (W18/R2): one Claude exchange edits the scene before approval; refused `locked` after. Starts no generation. */
export const SceneEditWithClaudePayloadSchema = z.strictObject({ sceneId: UlidSchema, request: z.string().trim().min(1) });
export const SceneEditWithClaudeResultSchema = z.strictObject({ editId: UlidSchema, reply: z.string(), changed: z.array(z.string()) });

/** `scene.undoEdit {sceneId, editId}`: restores the values the edit replaced; refused `locked` after approval. */
export const SceneUndoEditPayloadSchema = z.strictObject({ sceneId: UlidSchema, editId: UlidSchema });
export const SceneUndoEditResultSchema = z.strictObject({ editId: UlidSchema, restored: z.array(z.string()) });

/** `scene.setBible {sceneId, bible}` (V6-T01): writes the scene bible by hand; allowed on an approved scene. `present[].subjectId` must be linked to the scene or null. */
export const SceneSetBiblePayloadSchema = z.strictObject({ sceneId: UlidSchema, bible: SceneBibleSchema });
export const SceneSetBibleResultSchema = z.strictObject({ sceneId: UlidSchema });

/** `scene.setSoundPlan {sceneId, plan}` (V12-T01): writes the sound plan by hand. Every `shotId` must be a shot of the scene (`unknown_shot:`). */
export const SceneSetSoundPlanPayloadSchema = z.strictObject({ sceneId: UlidSchema, plan: SoundPlanSchema });
export const SceneSetSoundPlanResultSchema = z.strictObject({ sceneId: UlidSchema });

/** `scene.writeBible {sceneId}` (V6-T11): Claude drafts the bible from this scene only and stores it like `scene.setBible`. */
export const SceneWriteBiblePayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneWriteBibleResultSchema = z.strictObject({ sceneId: UlidSchema, bible: SceneBibleSchema });

/** `scene.writeSoundPlan {sceneId}` (V12-T09): Claude drafts the sound plan from this scene only and stores it like `scene.setSoundPlan`; a scene with no shots is refused `no_shots:`. */
export const SceneWriteSoundPlanPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneWriteSoundPlanResultSchema = z.strictObject({ sceneId: UlidSchema, plan: SoundPlanSchema });

/** `scene.setPlan {sceneId, plan}` (V6-T02): writes the scene plan by hand; it then waits for confirmation (`scene:plan` `awaiting_confirmation`). */
export const SceneSetPlanPayloadSchema = z.strictObject({ sceneId: UlidSchema, plan: ScenePlanSchema });
export const SceneSetPlanResultSchema = z.strictObject({ sceneId: UlidSchema });

/** `scene.confirmPlan {sceneId}` (V6-T04): `scene:plan` → `confirmed`; refused `no_plan:` without a plan; already confirmed writes nothing. */
export const SceneConfirmPlanPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneConfirmPlanResultSchema = z.strictObject({ sceneId: UlidSchema });

/** `scene.reopenPlan {sceneId, reason?}` (V6-T04): only from `confirmed` (else `not_confirmed:`); plan → `awaiting_confirmation`, the scene's shots with results `needs_review`; redoes nothing. */
export const SceneReopenPlanPayloadSchema = z.strictObject({ sceneId: UlidSchema, reason: z.string().trim().min(1).optional() });
export const SceneReopenPlanResultSchema = z.strictObject({ sceneId: UlidSchema, invalidatedCount: z.number().int().nonnegative() });

/** `scene.writePlan {sceneId}` (V6-T02): Claude drafts the plan from this scene and its bible; refused `no_bible:` without a bible. */
export const SceneWritePlanPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneWritePlanResultSchema = z.strictObject({ sceneId: UlidSchema, plan: ScenePlanSchema });

/** V9-T06: one fix round per scene. `expectedQuote` is the quote the user confirmed. */
export const ScenePackPayloadSchema = z.strictObject({ sceneId: UlidSchema, groups: z.array(z.array(UlidSchema).min(1)) });
export const ScenePackResultSchema = z.strictObject({ shotIds: z.array(UlidSchema), removedShotIds: z.array(UlidSchema) });
export const SceneRunFixRoundPayloadSchema = z.strictObject({ sceneId: UlidSchema, takeIds: z.array(UlidSchema), expectedQuote: QuoteSchema });
export const SceneRunFixRoundResultSchema = z.strictObject({ roundId: z.string(), newTakeIds: z.array(UlidSchema) });
export const SceneRecheckFixRoundPayloadSchema = z.strictObject({ sceneId: UlidSchema, roundId: z.string() });
export const SceneRecheckFixRoundResultSchema = z.strictObject({ reviewed: z.array(z.string()) });

declare module "./map" {
  interface CommandMap {
    "scene.create": { payload: z.input<typeof SceneCreatePayloadSchema>; result: z.output<typeof SceneCreateResultSchema> };
    "scene.update": { payload: z.input<typeof SceneUpdatePayloadSchema>; result: z.output<typeof SceneUpdateResultSchema> };
    "scene.delete": { payload: z.input<typeof SceneDeletePayloadSchema>; result: z.output<typeof SceneDeleteResultSchema> };
    "scene.reorder": { payload: z.input<typeof SceneReorderPayloadSchema>; result: z.output<typeof SceneReorderResultSchema> };
    "scene.generateVideos": { payload: z.input<typeof SceneGenerateVideosPayloadSchema>; result: z.output<typeof SceneGenerateVideosResultSchema> };
    "scene.resume": { payload: z.input<typeof SceneResumePayloadSchema>; result: z.output<typeof SceneResumeResultSchema> };
    "scene.approve": { payload: z.input<typeof SceneApprovePayloadSchema>; result: z.output<typeof SceneApproveResultSchema> };
    "scene.reopen": { payload: z.input<typeof SceneReopenPayloadSchema>; result: z.output<typeof SceneReopenResultSchema> };
    "scene.editWithClaude": { payload: z.input<typeof SceneEditWithClaudePayloadSchema>; result: z.output<typeof SceneEditWithClaudeResultSchema> };
    "scene.undoEdit": { payload: z.input<typeof SceneUndoEditPayloadSchema>; result: z.output<typeof SceneUndoEditResultSchema> };
    "scene.setBible": { payload: z.input<typeof SceneSetBiblePayloadSchema>; result: z.output<typeof SceneSetBibleResultSchema> };
    "scene.writeBible": { payload: z.input<typeof SceneWriteBiblePayloadSchema>; result: z.output<typeof SceneWriteBibleResultSchema> };
    "scene.writeSoundPlan": { payload: z.input<typeof SceneWriteSoundPlanPayloadSchema>; result: z.output<typeof SceneWriteSoundPlanResultSchema> };
    "scene.setPlan": { payload: z.input<typeof SceneSetPlanPayloadSchema>; result: z.output<typeof SceneSetPlanResultSchema> };
    "scene.writePlan": { payload: z.input<typeof SceneWritePlanPayloadSchema>; result: z.output<typeof SceneWritePlanResultSchema> };
    "scene.confirmPlan": { payload: z.input<typeof SceneConfirmPlanPayloadSchema>; result: z.output<typeof SceneConfirmPlanResultSchema> };
    "scene.pack": { payload: z.input<typeof ScenePackPayloadSchema>; result: z.output<typeof ScenePackResultSchema> };
    "scene.runFixRound": { payload: z.input<typeof SceneRunFixRoundPayloadSchema>; result: z.output<typeof SceneRunFixRoundResultSchema> };
    "scene.recheckFixRound": { payload: z.input<typeof SceneRecheckFixRoundPayloadSchema>; result: z.output<typeof SceneRecheckFixRoundResultSchema> };
    "scene.reopenPlan": { payload: z.input<typeof SceneReopenPlanPayloadSchema>; result: z.output<typeof SceneReopenPlanResultSchema> };
  }
}

defineCommandSchemas({
  "scene.create": { payload: SceneCreatePayloadSchema, result: SceneCreateResultSchema },
  "scene.update": { payload: SceneUpdatePayloadSchema, result: SceneUpdateResultSchema },
  "scene.delete": { payload: SceneDeletePayloadSchema, result: SceneDeleteResultSchema },
  "scene.reorder": { payload: SceneReorderPayloadSchema, result: SceneReorderResultSchema },
  "scene.generateVideos": { payload: SceneGenerateVideosPayloadSchema, result: SceneGenerateVideosResultSchema },
  "scene.resume": { payload: SceneResumePayloadSchema, result: SceneResumeResultSchema },
  "scene.approve": { payload: SceneApprovePayloadSchema, result: SceneApproveResultSchema },
  "scene.reopen": { payload: SceneReopenPayloadSchema, result: SceneReopenResultSchema },
  "scene.editWithClaude": { payload: SceneEditWithClaudePayloadSchema, result: SceneEditWithClaudeResultSchema },
  "scene.undoEdit": { payload: SceneUndoEditPayloadSchema, result: SceneUndoEditResultSchema },
  "scene.setBible": { payload: SceneSetBiblePayloadSchema, result: SceneSetBibleResultSchema },
  "scene.writeBible": { payload: SceneWriteBiblePayloadSchema, result: SceneWriteBibleResultSchema },
  "scene.writeSoundPlan": { payload: SceneWriteSoundPlanPayloadSchema, result: SceneWriteSoundPlanResultSchema },
  "scene.setPlan": { payload: SceneSetPlanPayloadSchema, result: SceneSetPlanResultSchema },
  "scene.writePlan": { payload: SceneWritePlanPayloadSchema, result: SceneWritePlanResultSchema },
  "scene.confirmPlan": { payload: SceneConfirmPlanPayloadSchema, result: SceneConfirmPlanResultSchema },
  "scene.pack": { payload: ScenePackPayloadSchema, result: ScenePackResultSchema },
  "scene.runFixRound": { payload: SceneRunFixRoundPayloadSchema, result: SceneRunFixRoundResultSchema },
  "scene.recheckFixRound": { payload: SceneRecheckFixRoundPayloadSchema, result: SceneRecheckFixRoundResultSchema },
  "scene.reopenPlan": { payload: SceneReopenPlanPayloadSchema, result: SceneReopenPlanResultSchema },
});
