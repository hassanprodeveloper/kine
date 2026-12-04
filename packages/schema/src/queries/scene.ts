import * as z from "zod";
import { SceneBibleSchema } from "../scene-bible";
import { SoundPlanSchema } from "../sound-plan";
import { ScenePlanSchema } from "../scene-plan";
import { StageStatusSchema } from "../stage";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";
import { SHOT_STATES } from "../events/shot";
import { ATTEMPT_STATES, PAUSE_REASONS } from "../events/attempt";

// Row shapes of a scene's shots and their cards, takes and attempts, as the event patches build them (so the renderer
// merges both the same way); the project snapshot sections use them (S2-T04d, W22). Takes come without `request_json`.
export const ShotSnapshotSchema = z.strictObject({
  id: z.string(),
  scene_id: z.string(),
  order_key: z.string(),
  folder_name: z.string(),
  duration_sec: z.number(),
  model_id: z.string().nullable(),
  settings: z.record(z.string(), z.unknown()),
  spec: z.record(z.string(), z.unknown()),
  prompt_override: z.string().nullable(),
  chain_prev: z.boolean(),
  stale_chain_at: z.number().nullable(),
  status: z.enum(SHOT_STATES),
  approved_at: z.number().nullable(),
});
export const CardSnapshotSchema = z.strictObject({
  id: z.string(),
  node_id: z.string(),
  kind: z.enum(["sheet", "sheet_companion", "keyframe_start", "keyframe_end", "shot_video"]),
  look_id: z.string().nullable(),
  shot_id: z.string().nullable(),
  selected_take_id: z.string().nullable(),
  current_take_id: z.string().nullable(),
  take_count: z.number().int(),
  /** W23: folder name of the previous shot a chained card waits for ("SH02"), else null. */
  waitingOn: z.string().nullable().optional(),
  /** V14-T11: the shot's model against the catalogue; `replacementModelId` is the same provider's newest `ga` model of the kind. */
  modelHealth: z.enum(["ok", "deprecated", "removed"]).optional(),
  replacementModelId: z.string().optional(),
});
export const TakeSnapshotSchema = z.strictObject({
  id: z.string(),
  card_id: z.string(),
  number: z.number().int(),
  variant_index: z.number().int(),
  kind: z.enum(["draft", "final", "standard"]),
  parent_take_id: z.string().nullable(),
  model_id: z.string().nullable(),
  provider: z.string().nullable(),
  status: z.enum(ATTEMPT_STATES),
  output_asset_id: z.string().nullable(),
  approved_at: z.number().nullable(),
  created_at: z.number(),
  finished_at: z.number().nullable(),
});
export const AttemptSnapshotSchema = z.strictObject({
  id: z.string(),
  take_id: z.string(),
  number: z.number().int(),
  trigger: z.enum(["user", "auto_retry", "resume"]),
  state: z.enum(ATTEMPT_STATES),
  pause_reason: z.enum(PAUSE_REASONS).nullable(),
  auto_retry_count: z.number().int(),
  next_retry_at: z.number().nullable(),
  created_at: z.number(),
  submitted_at: z.number().nullable(),
  finished_at: z.number().nullable(),
});

// `scene.detail {sceneId}` (03 §4, W17): everything the scene panel shows, from project.db only. Media is addressed by
// asset id (`app-media://`); nothing here is a URL, a path or a key.
export const SceneDetailPayloadSchema = z.strictObject({ sceneId: UlidSchema });

export const SCENE_ROW_STATUSES = ["not_approved", "reopened", "approved", "in_progress", "all_shots_approved"] as const;

/** The look a scene uses for a subject: `scene_subject.look_id` once frozen, else the first locked look (A-6), else null. */
export const SceneLookUsedSchema = z.strictObject({
  lookId: z.string(),
  /** The variant name shown on the `k-mini--on` chip. */
  name: z.string(),
  /** The look's locked sheet image; null when the look used is not locked. */
  lockedAssetId: z.string().nullable(),
  /** DL-89: the image the panel row shows: the locked sheet, else the look's newest ready sheet, else the subject's newest ready sheet; null when none. */
  previewAssetId: z.string().nullable(),
});

export const SceneSubjectUseSchema = z.strictObject({
  subjectId: z.string(),
  name: z.string(),
  lookUsed: SceneLookUsedSchema.nullable(),
});

export const SceneDetailResultSchema = z.strictObject({
  id: z.string(),
  /** The number in the folder name (`S05`), fixed at creation; the 1-based position when the folder has none. */
  number: z.number().int(),
  /** The scene's slugline (a scene has no separate name column); null when missing. */
  name: z.string().nullable(),
  status: z.enum(SCENE_ROW_STATUSES),
  /** The script version the scene was cut from; null when none could be found (migration 0002 backfill rule). */
  scriptVersionId: z.string().nullable(),
  slugline: z.string().nullable(),
  estDurationSec: z.number().nullable(),
  characterCount: z.number().int(),
  location: SceneSubjectUseSchema.nullable(),
  summary: z.string().nullable(),
  text: z.string().nullable(),
  characters: z.array(SceneSubjectUseSchema),
  props: z.array(SceneSubjectUseSchema),
  /** Read-only: the scene override replaces the project style when it has at least one field (Q-2-2). */
  filmLook: z.strictObject({
    overridden: z.boolean(),
    lens: z.string().nullable(),
    lighting: z.string().nullable(),
    palette: z.string().nullable(),
    filmLook: z.string().nullable(),
    freeText: z.string().nullable(),
  }),
  approved: z.boolean(),
  shotsNodeId: z.string().nullable(),
  /** V6-T01: the scene bible; null until set or written. Optional in the type so renderer fixtures that predate V6 still type-check; the engine always sends it. */
  bible: SceneBibleSchema.nullable().optional(),
  /** V6-T02: the director plan and the status of its `scene:plan` row; null without one. Optional for the same reason as `bible`. */
  plan: ScenePlanSchema.nullable().optional(),
  planStage: StageStatusSchema.nullable().optional(),
  /** V12-T01: the sound plan; null when unset or stored invalid. Optional for the same reason as `bible`. */
  soundPlan: SoundPlanSchema.nullable().optional(),
});
export type SceneDetailResult = z.output<typeof SceneDetailResultSchema>;
export type SceneSubjectUse = z.output<typeof SceneSubjectUseSchema>;

// `scene.edits {sceneId}` (S4-T06, A-34, W18/R2): the Edit with Claude exchanges of one scene, oldest first, as
// `scene.editWithClaude` stored them (`kv` `scene_edit:<sceneId>:<editId>`). `changed` holds the field names the command
// reported (`slugline`, `summary`, `location`, `characters`, `looks`); `undone` is true once `scene.undoEdit` ran for it.
export const SceneEditsPayloadSchema = z.strictObject({ sceneId: UlidSchema });
export const SceneEditsResultSchema = z.strictObject({
  edits: z.array(
    z.strictObject({
      editId: z.string(),
      request: z.string(),
      reply: z.string(),
      changed: z.array(z.string()),
      undone: z.boolean(),
    }),
  ),
});
export type SceneEditsResult = z.output<typeof SceneEditsResultSchema>;

declare module "./map" {
  interface QueryMap {
    "scene.edits": {
      payload: z.input<typeof SceneEditsPayloadSchema>;
      result: z.output<typeof SceneEditsResultSchema>;
    };
    "scene.detail": {
      payload: z.input<typeof SceneDetailPayloadSchema>;
      result: z.output<typeof SceneDetailResultSchema>;
    };
  }
}

defineQuerySchemas({
  "scene.edits": { payload: SceneEditsPayloadSchema, result: SceneEditsResultSchema },
  "scene.detail": { payload: SceneDetailPayloadSchema, result: SceneDetailResultSchema },
});
