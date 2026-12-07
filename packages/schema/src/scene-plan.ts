import * as z from "zod";
import { CameraMoveSchema, type CameraLock } from "./camera";
import { SceneBibleSchema } from "./scene-bible";

// A plain union (not `CameraLockSchema`'s discriminated union): the step output schema must not emit `oneOf` (DL-67). Same two shapes, same `CameraLock` type.
const PlannedCameraSchema: z.ZodType<CameraLock> = z.union([
  z.strictObject({ kind: z.literal("static") }),
  z.strictObject({ kind: z.literal("move"), move: CameraMoveSchema }),
]);

// Scene plan (V6-T02, spec 02 §scene): the director's coverage of one scene as data. Written by hand (`scene.setPlan`) or by the Claude step (`scene.plan`).
export const ScenePlanCoverageSchema = z.strictObject({
  purpose: z.string().trim().min(1).max(200),
  framing: z.string().trim().min(1).max(40),
  /** Exactly one lock: static or one named move. */
  camera: PlannedCameraSchema,
  reason: z.string().trim().min(1).max(200),
});

export const ScenePlanSchema = z
  .strictObject({
    intent: z.string().trim().min(1).max(400),
    coverage: z.array(ScenePlanCoverageSchema).min(1).max(30),
    signatureShot: z.strictObject({ index: z.number().int().min(0), reason: z.string().trim().min(1).max(200) }).nullable(),
    moveVariety: z.string().trim().max(200),
  })
  .superRefine((p, ctx) => {
    if (p.signatureShot !== null && p.signatureShot.index >= p.coverage.length) {
      ctx.addIssue({ code: "custom", path: ["signatureShot", "index"], message: "signatureShot.index must name a coverage item" });
    }
  });
export type ScenePlan = z.output<typeof ScenePlanSchema>;

/** `scene.plan` step input (V6-T02, Q-V6-3): this scene only, its bible and the effective profile's shot rules. */
export const ScenePlanInputSchema = z.strictObject({
  nodeId: z.string(),
  sceneId: z.string(),
  slugline: z.string().nullable(),
  summary: z.string().nullable(),
  text: z.string().nullable(),
  bible: SceneBibleSchema.nullable(),
  shotRules: z.array(z.string()),
});
export type ScenePlanInput = z.output<typeof ScenePlanInputSchema>;

export const ScenePlanOutputSchema = z.strictObject({ plan: ScenePlanSchema });
export type ScenePlanOutput = z.output<typeof ScenePlanOutputSchema>;
