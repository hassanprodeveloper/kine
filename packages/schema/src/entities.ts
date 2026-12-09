// Row schemas for every `project.db` table created by migrations 0000 and 0001 (02 §3, Q-1-17, Q-2-39).
// A row schema describes one database row as better-sqlite3 returns it (column names as in 02);
// every `*_json` column is validated on read: the output holds the parsed value.
import * as z from "zod";
import { CREDIT_KINDS, CREDIT_OWNERSHIP } from "./credits";
import { KineErrorSchema } from "./errors";
import { FilmBriefSchema } from "./film-brief";
import { VideoTypeSchema } from "./preferences";
import { ATTEMPT_STATES, PAUSE_REASONS } from "./events/attempt";
import { ASSET_STATES } from "./events/asset";
import { NODE_APPROVALS, NODE_STATES, NODE_TYPES } from "./events/node";
import { SHOT_STATES } from "./events/shot";
import { SUBJECT_KINDS } from "./llm/script-extract";
import { StageRecordRowSchema } from "./stage";
import { IssueCategorySchema, IssueSeveritySchema, IssueSourceSchema, LikelyCauseSchema } from "./issue";
import { PanelCropsSchema } from "./panel-crops";

// ---- helpers -------------------------------------------------------------------------------

/** TEXT column holding JSON: parses and validates against `schema`; the output is the parsed value. */
export const jsonColumn = <T extends z.ZodType>(schema: T) =>
  z.string().transform((text, ctx): z.output<T> => {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      ctx.addIssue({ code: "custom", message: "column is not valid JSON" });
      return z.NEVER;
    }
    const r = schema.safeParse(value);
    if (!r.success) {
      ctx.addIssue({ code: "custom", message: `column failed validation: ${r.error.message}` });
      return z.NEVER;
    }
    return r.data;
  });

/** SQLite stores booleans as 0/1 INTEGER. */
export const sqlBool = z.union([z.boolean(), z.literal(0), z.literal(1)]).transform((v) => v === true || v === 1);

const id = z.string().min(1);
const ms = z.number().int();
const JsonRecord = z.record(z.string(), z.unknown());

// ---- enums (02 §3) -------------------------------------------------------------------------

export const SCRIPT_SOURCES = ["pasted", "generated", "edited"] as const;
export const CARD_KINDS = ["sheet", "sheet_companion", "keyframe_start", "keyframe_end", "shot_video", "studio"] as const;
export const STUDIO_MODALITIES = ["image", "video"] as const;
export const STUDIO_REFINE_STATES = ["pending", "running", "done", "skipped", "failed"] as const;
export const TAKE_KINDS = ["draft", "final", "standard"] as const;
export const ATTEMPT_TRIGGERS = ["user", "auto_retry", "resume"] as const;
export const JOB_MODES = ["async", "sync"] as const;
export const ASSET_KINDS = ["image", "video", "audio", "text"] as const;
export const ASSET_ROLES = [
  "sheet",
  "keyframe",
  "take",
  "voice_ref",
  "import",
  "proxy",
  "poster",
  "frame_sample",
  "export",
] as const;
export const ASSET_ORIGINS = ["generated", "imported", "derived"] as const;
export const FILM_CONTEXT_SOURCES = ["llm", "user"] as const;
export const GUIDE_SOURCES = ["template", "llm", "user"] as const;
export const LESSON_STATUSES = ["proposed", "approved", "dismissed", "retired"] as const;
/** DL-100 lesson scope kinds. */
export const LESSON_SCOPE_KINDS = ["film", "subject", "look", "model", "card_kind"] as const;
/** DL-100: a lesson is one imperative sentence of at most 25 words. */
export const LESSON_MAX_WORDS = 25;
export const LessonTextSchema = z
  .string()
  .refine((t) => t.trim().length > 0, "empty")
  .refine((t) => t.trim().split(/\s+/).length <= LESSON_MAX_WORDS, "more than 25 words");
/** `subject.kind` (the value list is declared by the extraction contract). */
export type SubjectKind = (typeof SUBJECT_KINDS)[number];
/** `identity.provider` / `identity.kind` / `identity.status` (02 §3 identity). */
export const IDENTITY_PROVIDERS = ["byteplus", "kling"] as const;
export const IDENTITY_KINDS = ["byteplus_asset", "kling_element"] as const;
export const IDENTITY_STATUSES = ["pending", "processing", "active", "failed"] as const;
/** The text fields extraction fills for every subject kind (08 §7 "script.extract fields"). */
export const SUBJECT_FIELD_KEYS = ["role", "ageRange", "look", "personality", "voiceDescription"] as const;

// ---- JSON column shapes --------------------------------------------------------------------

/** `project.settings_json` (02 §3). Slice 1 stores `{}`; B.01a tightens the known keys. */
export const ProjectSettingsSchema = z.looseObject({
  defaultImageModel: z.string().nullable().optional(),
  defaultVideoModel: z.string().nullable().optional(),
  aspect: z.string().nullable().optional(),
  resolution: z.string().nullable().optional(),
  duration: z.number().nullable().optional(),
  draftDefault: z.boolean().optional(),
  /** DL-119: carry the previous shot's end state into the next shot's prompt (absent = on). */
  carryContinuity: z.boolean().optional(),
  providerConcurrency: z.record(z.string(), z.number().int().positive()).optional(),
  timelineFps: z.union([z.literal(24), z.literal(25), z.literal(30)]).optional(),
  dialogueLanguage: z.string().optional(),
  autoDraftReview: z.boolean().optional(),
  /** PL-51: `lessons.useAppLessons` — app-wide model lessons join retrieval for this film (default off). */
  lessons: z.looseObject({ useAppLessons: z.boolean().optional() }).optional(),
});
export type ProjectSettings = z.output<typeof ProjectSettingsSchema>;

/** `project.style_json`: lens, lighting, palette, filmLook, freeText. */
export const ProjectStyleSchema = z.looseObject({
  lens: z.string().nullable().optional(),
  lighting: z.string().nullable().optional(),
  palette: z.string().nullable().optional(),
  filmLook: z.string().nullable().optional(),
  freeText: z.string().nullable().optional(),
});
export type ProjectStyle = z.output<typeof ProjectStyleSchema>;

/** `node.state_reason_json`: `{code, message, retryable}` (02 §3). */
export const StateReasonSchema = z.strictObject({ code: z.string(), message: z.string(), retryable: z.boolean() });
export type StateReason = z.output<typeof StateReasonSchema>;

/** `scene.autopilot_json`: unused and never written (W21, DL-50: nothing generates automatically). Kept because migrations are forward-only. */
export const AutopilotSchema = z.strictObject({
  stage: z.enum(["split", "prompts", "drafts", "done"]),
  status: z.string(),
  updatedAt: ms,
});

/** One subject field (02 §3 subject): `value` null = not in the script; `source` says who wrote it. */
export const SubjectFieldSchema = z.strictObject({
  value: z.string().nullable(),
  source: z.enum(["script", "inferred", "user"]),
  missing: z.boolean(),
});
export type SubjectField = z.output<typeof SubjectFieldSchema>;

/** `subject.fields_json`: `{role, ageRange, look, personality, voiceDescription, …}`, each a {@link SubjectFieldSchema}. */
export const SubjectFieldsSchema = z.record(z.string(), SubjectFieldSchema);
export type SubjectFields = z.output<typeof SubjectFieldsSchema>;

const SkillsJsonSchema = z.array(z.looseObject({}));

// ---- table rows ----------------------------------------------------------------------------

export const ProjectRowSchema = z.strictObject({
  id,
  name: z.string(),
  slug: z.string(),
  schema_version: z.number().int(),
  settings_json: jsonColumn(ProjectSettingsSchema),
  style_json: jsonColumn(ProjectStyleSchema),
  script_locked_version_id: z.string().nullable(),
  paused_reason: z.string().nullable(),
  created_at: ms,
  updated_at: ms,
  script_current_version_id: z.string().nullable(),
  brief_json: jsonColumn(FilmBriefSchema).nullable(),
  video_type: VideoTypeSchema,
  preferences_json: z.string(),
  benchmark_json: z.string().nullable(),
  style_policy_json: z.string(),
  style_lock_json: z.string().nullable(),
  brain_json: z.string(),
});
export type ProjectRow = z.output<typeof ProjectRowSchema>;

export const NodeRowSchema = z.strictObject({
  id,
  type: z.enum(NODE_TYPES),
  canvas: z.string(),
  ref_id: z.string().nullable(),
  idem_key: z.string(),
  state: z.enum(NODE_STATES),
  state_reason_json: jsonColumn(StateReasonSchema).nullable(),
  approval: z.enum(NODE_APPROVALS),
  x: z.number(),
  y: z.number(),
  created_at: ms,
  updated_at: ms,
});
export type NodeRow = z.output<typeof NodeRowSchema>;

export const ScriptVersionRowSchema = z.strictObject({
  id,
  version: z.number().int().positive(),
  source: z.enum(SCRIPT_SOURCES),
  rel_path: z.string(),
  sha256: z.string(),
  llm_run_id: z.string().nullable(),
  created_at: ms,
  approved_at: ms.nullable(),
});
export type ScriptVersionRow = z.output<typeof ScriptVersionRowSchema>;

/** DL-106 `sequence` (02): a run of scenes; `implicit_sequence` holds every scene of a film without sequences. */
export const SequenceRowSchema = z.strictObject({
  id,
  project_id: z.string(),
  ord: z.number().int(),
  title: z.string(),
  act_label: z.string().nullable(),
  summary: z.string(),
  status: z.enum(["draft", "approved"]),
});
export type SequenceRow = z.output<typeof SequenceRowSchema>;

export const SceneRowSchema = z.strictObject({
  id,
  order_key: z.string(),
  sequence_id: z.string(),
  folder_name: z.string(),
  slugline: z.string().nullable(),
  summary: z.string().nullable(),
  location_subject_id: z.string().nullable(),
  est_duration_sec: z.number().int().nullable(),
  style_override_json: jsonColumn(JsonRecord).nullable(),
  approved_at: ms.nullable(),
  shots_node_id: z.string().nullable(),
  autopilot_json: jsonColumn(AutopilotSchema).nullable(),
  script_version_id: z.string().nullable(),
  text: z.string().nullable(),
  /** V6-T01: `SceneBible` / `ScenePlan` JSON, kept as stored text (parsed by `readBible`). */
  bible_json: z.string().nullable(),
  plan_json: z.string().nullable(),
  /** V12-T01: `SoundPlan` JSON, kept as stored text (parsed by `readSoundPlan`). */
  sound_json: z.string().nullable(),
});
export type SceneRow = z.output<typeof SceneRowSchema>;

export const ShotRowSchema = z.strictObject({
  id,
  scene_id: id,
  order_key: z.string(),
  folder_name: z.string(),
  duration_sec: z.number(),
  model_id: z.string().nullable(),
  settings_json: jsonColumn(JsonRecord),
  spec_json: jsonColumn(JsonRecord),
  prompt_override: z.string().nullable(),
  chain_prev: sqlBool,
  stale_chain_at: ms.nullable(),
  status: z.enum(SHOT_STATES),
  approved_at: ms.nullable(),
});
export type ShotRow = z.output<typeof ShotRowSchema>;

export const CardRowSchema = z.strictObject({
  id,
  node_id: id,
  kind: z.enum(CARD_KINDS),
  look_id: z.string().nullable(),
  shot_id: z.string().nullable(),
  selected_take_id: z.string().nullable(),
  current_take_id: z.string().nullable(),
  take_count: z.number().int(),
  deleted_at: ms.nullable(),
});
export type CardRow = z.output<typeof CardRowSchema>;

export const TakeRowSchema = z.strictObject({
  id,
  card_id: id,
  number: z.number().int().positive(),
  variant_index: z.number().int(),
  kind: z.enum(TAKE_KINDS),
  parent_take_id: z.string().nullable(),
  /** null = imported take (Q-1-17). */
  model_id: z.string().nullable(),
  provider: z.string().nullable(),
  request_json: jsonColumn(JsonRecord),
  status: z.enum(ATTEMPT_STATES),
  output_asset_id: z.string().nullable(),
  review_json: jsonColumn(JsonRecord).nullable(),
  reject_reason: z.string().nullable(),
  approved_at: ms.nullable(),
  usage_json: jsonColumn(JsonRecord).nullable(),
  created_at: ms,
  finished_at: ms.nullable(),
  deleted_at: ms.nullable(),
  /** 0 | 1; used by Studio (16 §4), harmless in projects. */
  favorite: z.number().int().min(0).max(1),
  /** V8-T03: TakeEndState JSON (DL-119); NULL = none. */
  end_state_json: z.string().nullable(),
});
export type TakeRow = z.output<typeof TakeRowSchema>;

export const StudioAttachmentSchema = z.strictObject({
  assetId: id,
  kind: z.enum(["image", "video", "audio"]),
  role: z.string(),
});

/** One Studio generation request (16 §4); `refine` replaces the old `enhance` naming. */
export const StudioSubmissionRowSchema = z.strictObject({
  id,
  card_id: id,
  modality: z.enum(STUDIO_MODALITIES),
  model_id: z.string(),
  user_prompt: z.string(),
  refine: z.number().int().min(0).max(1),
  refine_state: z.enum(STUDIO_REFINE_STATES),
  refine_note: z.string().nullable(),
  refined_prompt: z.string().nullable(),
  llm_run_id: z.string().nullable(),
  options_json: jsonColumn(JsonRecord),
  attachments_json: jsonColumn(z.array(StudioAttachmentSchema)),
  created_at: ms,
  deleted_at: ms.nullable(),
});
export type StudioSubmissionRow = z.output<typeof StudioSubmissionRowSchema>;

export const AttemptRowSchema = z.strictObject({
  id,
  take_id: id,
  number: z.number().int().positive(),
  trigger: z.enum(ATTEMPT_TRIGGERS),
  state: z.enum(ATTEMPT_STATES),
  pause_reason: z.enum(PAUSE_REASONS).nullable(),
  request_json: jsonColumn(JsonRecord).nullable(),
  error_json: jsonColumn(KineErrorSchema).nullable(),
  auto_retry_count: z.number().int().min(0).max(3),
  next_retry_at: ms.nullable(),
  created_at: ms,
  submitted_at: ms.nullable(),
  finished_at: ms.nullable(),
});
export type AttemptRow = z.output<typeof AttemptRowSchema>;

export const JobRowSchema = z.strictObject({
  id,
  attempt_id: id,
  provider: z.string(),
  model_id: z.string(),
  idem_key: z.string(),
  provider_job_id: z.string().nullable(),
  mode: z.enum(JOB_MODES),
  provider_status: z.string().nullable(),
  submit_started_at: ms,
  expected_done_at: ms.nullable(),
  next_poll_at: ms.nullable(),
  result_url_expires_at: ms.nullable(),
  provider_expires_at: ms.nullable(),
  poll_count: z.number().int(),
  terminal: sqlBool,
});
export type JobRow = z.output<typeof JobRowSchema>;

export const AssetRowSchema = z.strictObject({
  id,
  kind: z.enum(ASSET_KINDS),
  role: z.enum(ASSET_ROLES),
  rel_path: z.string(),
  state: z.enum(ASSET_STATES),
  origin: z.enum(ASSET_ORIGINS),
  parent_asset_id: z.string().nullable(),
  mime: z.string().nullable(),
  codec: z.string().nullable(),
  container: z.string().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  duration_ms: z.number().nullable(),
  fps: z.number().nullable(),
  size_bytes: z.number().int().nullable(),
  sha256: z.string().nullable(),
  bytes_done: z.number().int().nullable(),
  created_at: ms,
});
export type AssetRow = z.output<typeof AssetRowSchema>;

export const LlmRunRowSchema = z.strictObject({
  id,
  node_id: z.string().nullable(),
  step: z.string(),
  backend: z.string(),
  backend_version: z.string().nullable(),
  model: z.string().nullable(),
  /** Value set is open item 02 D-3 (defined by 1.21): kept a string here. */
  status: z.string(),
  input_hash: z.string().nullable(),
  skills_json: jsonColumn(SkillsJsonSchema).nullable(),
  session_id: z.string().nullable(),
  result_rel_path: z.string().nullable(),
  error_json: jsonColumn(KineErrorSchema).nullable(),
  cost_estimate_usd: z.number().nullable(),
  started_at: ms,
  finished_at: ms.nullable(),
  attempt: z.number().int(),
  /** DL-100: lesson ids the run was given (JSON text). */
  lessons_json: z.string().nullable(),
  /** FB2-T02: `session` | `replay` | `fresh`; NULL on rows from before migration 0025. */
  context_mode: z.string().nullable(),
  input_tokens: z.number().int().nullable(),
  output_tokens: z.number().int().nullable(),
  cache_read_tokens: z.number().int().nullable(),
  cache_write_tokens: z.number().int().nullable(),
});
export type LlmRunRow = z.output<typeof LlmRunRowSchema>;

export const FilmContextRevRowSchema = z.strictObject({
  id,
  rel_path: z.string(),
  source: z.enum(FILM_CONTEXT_SOURCES),
  created_at: ms,
});
export type FilmContextRevRow = z.output<typeof FilmContextRevRowSchema>;

export const GuideRevRowSchema = z.strictObject({
  id,
  rel_path: z.string(),
  source: z.enum(GUIDE_SOURCES),
  created_at: ms,
});
export type GuideRevRow = z.output<typeof GuideRevRowSchema>;

/** DL-100 lesson row (the `lesson` table, migration 0010). */
export const LessonSchema = z.strictObject({
  id,
  take_id: z.string().nullable(),
  text: LessonTextSchema,
  status: z.enum(LESSON_STATUSES),
  category: IssueCategorySchema,
  scope_kind: z.enum(LESSON_SCOPE_KINDS),
  scope_id: z.string().nullable(),
  model_id: z.string().nullable(),
  card_kind: z.string().nullable(),
  evidence_count: z.number().int().min(0),
  applied_count: z.number().int().min(0),
  regress_count: z.number().int().min(0),
  created_at: ms,
  updated_at: ms,
  last_applied_at: ms.nullable(),
});
export type Lesson = z.output<typeof LessonSchema>;

export const SubjectRowSchema = z.strictObject({
  id,
  kind: z.enum(SUBJECT_KINDS),
  name: z.string(),
  slug: z.string(),
  fields_json: jsonColumn(SubjectFieldsSchema),
  node_id: id,
  deleted_at: ms.nullable(),
});
export type SubjectRow = z.output<typeof SubjectRowSchema>;

/** DL-115: what a variant of an asset varies. */
export const VARIANT_KINDS = ["outfit", "age", "condition"] as const;
export const VariantKindSchema = z.enum(VARIANT_KINDS);
export type VariantKind = z.output<typeof VariantKindSchema>;

export const LookRowSchema = z.strictObject({
  id,
  subject_id: id,
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  locked_sheet_asset_id: z.string().nullable(),
  locked_at: ms.nullable(),
  voice_ref_asset_id: z.string().nullable(),
  derived_from_look_id: z.string().nullable(),
  panel_crops_json: jsonColumn(PanelCropsSchema).nullable(),
  /** V14-T18: asset ids of imported images attached as references of this look's generations. */
  references_json: jsonColumn(z.array(z.string())).nullable(),
  variant_kind: VariantKindSchema.nullable(),
});
export type LookRow = z.output<typeof LookRowSchema>;

export const IdentityRowSchema = z.strictObject({
  id,
  look_id: id,
  provider: z.enum(IDENTITY_PROVIDERS),
  kind: z.enum(IDENTITY_KINDS),
  external_id: z.string().nullable(),
  external_group_id: z.string().nullable(),
  status: z.enum(IDENTITY_STATUSES),
  source_asset_id: id,
  error_json: jsonColumn(KineErrorSchema).nullable(),
  created_at: ms,
  updated_at: ms,
});
export type IdentityRow = z.output<typeof IdentityRowSchema>;

export const SceneSubjectRowSchema = z.strictObject({ scene_id: id, subject_id: id, look_id: z.string().nullable() });
export type SceneSubjectRow = z.output<typeof SceneSubjectRowSchema>;

export const ShotLookRowSchema = z.strictObject({ shot_id: id, subject_id: id, look_id: id });
export type ShotLookRow = z.output<typeof ShotLookRowSchema>;

export const DialogueLineRowSchema = z.strictObject({
  id,
  scene_id: id,
  shot_id: z.string().nullable(),
  speaker_subject_id: id,
  order_key: z.string(),
  text: z.string(),
  parenthetical: z.string().nullable(),
});
export type DialogueLineRow = z.output<typeof DialogueLineRowSchema>;

export const EventRowSchema = z.strictObject({
  seq: z.number().int().positive(),
  ts: ms,
  type: z.string(),
  entity_id: z.string().nullable(),
  payload_json: z.string(),
  command_id: z.string().nullable(),
});
export type EventRow = z.output<typeof EventRowSchema>;

export const CommandLogRowSchema = z.strictObject({
  command_id: id,
  client_id: z.string(),
  type: z.string(),
  received_at: ms,
  result_json: z.string().nullable(),
});
export type CommandLogRow = z.output<typeof CommandLogRowSchema>;

export const KvRowSchema = z.strictObject({ key: z.string(), value_json: jsonColumn(z.unknown()) });
export type KvRow = z.output<typeof KvRowSchema>;

/** Table name -> row schema, in creation order (used by migration/contract tests). */
export const IssueRowSchema = z.strictObject({
  id,
  take_id: z.string(),
  card_kind: z.string(),
  model_id: z.string().nullable(),
  subject_ids_json: z.string(),
  category: IssueCategorySchema.nullable(),
  severity: IssueSeveritySchema.nullable(),
  description: z.string().nullable(),
  fix_instruction: z.string().nullable(),
  likely_cause: LikelyCauseSchema.nullable(),
  source: IssueSourceSchema,
  note: z.string().nullable(),
  pin_json: z.string().nullable(),
  resolved_by_take_id: z.string().nullable(),
  lesson_id: z.string().nullable(),
  created_at: ms,
});
export type IssueRow = z.output<typeof IssueRowSchema>;

/** DL-101 (3): export job row. `out_dir` is the picked destination (NULL until delivery), `tmp_rel_path` the render folder under the film root. */
export const EXPORT_KINDS = ["clips", "edl", "fcpxml"] as const;
export const ExportKindSchema = z.enum(EXPORT_KINDS);
export const EXPORT_STATES = ["queued", "running", "done", "failed", "cancelled"] as const;
export const ExportStateSchema = z.enum(EXPORT_STATES);
export const ExportJobRowSchema = z.strictObject({
  id,
  kind: ExportKindSchema,
  params_json: z.string(),
  state: ExportStateSchema,
  progress: z.number().int().min(0).max(100),
  out_dir: z.string().nullable(),
  tmp_rel_path: z.string(),
  out_rel_path: z.string().nullable(),
  error_json: jsonColumn(KineErrorSchema).nullable(),
  created_at: ms,
  updated_at: ms,
  finished_at: ms.nullable(),
});
export type ExportJobRow = z.output<typeof ExportJobRowSchema>;

/** V14-T05 (02 §3 idea): one row per Idea node; `acts_json` is `[{name, summary}]` (null before the first expansion). */
export const IdeaRowSchema = z.strictObject({
  id,
  node_id: id,
  premise: z.string(),
  genre: z.string().nullable(),
  tone: z.string().nullable(),
  target_length_min: z.number().int().nullable(),
  audience: z.string().nullable(),
  logline: z.string().nullable(),
  synopsis: z.string().nullable(),
  acts_json: z.string().nullable(),
  updated_at: ms,
});
export type IdeaRow = z.output<typeof IdeaRowSchema>;

/** V12-T06 (02 `credit_entry`): one row per stored ledger entry. */
export const CreditEntryRowSchema = z.strictObject({
  id,
  kind: z.enum(CREDIT_KINDS),
  name: z.string(),
  source: z.string().nullable(),
  licence: z.string().nullable(),
  ownership: z.enum(CREDIT_OWNERSHIP),
  asset_id: z.string().nullable(),
  model_id: z.string().nullable(),
  cleared: z.number().int().min(0).max(1),
  note: z.string().nullable(),
  created_at: ms,
  updated_at: ms,
});
export type CreditEntryRow = z.output<typeof CreditEntryRowSchema>;

export const PROJECT_ROW_SCHEMAS = {
  project: ProjectRowSchema,
  node: NodeRowSchema,
  script_version: ScriptVersionRowSchema,
  sequence: SequenceRowSchema,
  scene: SceneRowSchema,
  shot: ShotRowSchema,
  card: CardRowSchema,
  take: TakeRowSchema,
  studio_submission: StudioSubmissionRowSchema,
  attempt: AttemptRowSchema,
  job: JobRowSchema,
  asset: AssetRowSchema,
  llm_run: LlmRunRowSchema,
  event: EventRowSchema,
  command_log: CommandLogRowSchema,
  film_context_rev: FilmContextRevRowSchema,
  lesson: LessonSchema,
  kv: KvRowSchema,
  // Slice 2 (migration 0001, R-P1, R-P1a)
  subject: SubjectRowSchema,
  look: LookRowSchema,
  identity: IdentityRowSchema,
  scene_subject: SceneSubjectRowSchema,
  shot_look: ShotLookRowSchema,
  dialogue_line: DialogueLineRowSchema,
  guide_rev: GuideRevRowSchema,
  // Slice 20 (migration 0009, DL-99)
  issue: IssueRowSchema,
  // V2-T02 (migration 0011, DL-109)
  stage_record: StageRecordRowSchema,
  // V16-T07 (migration 0016, DL-101)
  export_job: ExportJobRowSchema,
  // V14-T05 (migration 0017)
  idea: IdeaRowSchema,
  // V12-T06 (migration 0021)
  credit_entry: CreditEntryRowSchema,
} as const;
