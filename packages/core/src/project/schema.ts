// project.db tables created by migration 0000 (02 §3 + §5, Q-1-17). This file is the only project.db
// schema owner (R-P1): `drizzle-kit generate --config drizzle.project.config.ts` turns it into migrations/project.
// Migration 0001 (slice 2, R-P1, R-P1a): subject, look, identity, scene_subject, shot_look, dialogue_line.
// Not created yet: skill_use, project_skill_version (B.00).
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  numeric,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import {
  ASSET_KINDS,
  ASSET_ORIGINS,
  ASSET_ROLES,
  ASSET_STATES,
  ATTEMPT_STATES,
  ATTEMPT_TRIGGERS,
  CARD_KINDS,
  EXPORT_KINDS,
  EXPORT_STATES,
  FILM_CONTEXT_SOURCES,
  GUIDE_SOURCES,
  IDENTITY_KINDS,
  IDENTITY_PROVIDERS,
  IDENTITY_STATUSES,
  ISSUE_CATEGORIES,
  ISSUE_SEVERITIES,
  ISSUE_SOURCES,
  LIKELY_CAUSES,
  JOB_MODES,
  LESSON_SCOPE_KINDS,
  LESSON_STATUSES,
  NODE_APPROVALS,
  NODE_STATES,
  NODE_TYPES,
  PAUSE_REASONS,
  SCRIPT_SOURCES,
  SHOT_STATES,
  STAGE_REASONS,
  STAGE_STATUSES,
  STAGE_SUBJECT_TYPES,
  SUBJECT_KINDS,
  STUDIO_MODALITIES,
  STUDIO_REFINE_STATES,
  TAKE_KINDS,
  VARIANT_KINDS,
  VIDEO_TYPES,
  CREDIT_KINDS,
  CREDIT_OWNERSHIP,
} from '@kine/schema';

/** `CHECK (<col> IN (...))` for an enum column; NULL passes (nullable columns). */
const oneOf = (name: string, col: AnySQLiteColumn, values: readonly string[]): ReturnType<typeof check> =>
  check(name, sql`${col} IN (${sql.raw(values.map((v) => `'${v}'`).join(', '))})` as SQL);

export const project = sqliteTable(
  'project',
  {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  schemaVersion: integer('schema_version').notNull(),
  settingsJson: text('settings_json').notNull().default('{}'),
  styleJson: text('style_json').notNull().default('{}'),
  /** DL-97: the film brief (`FilmBriefSchema`); null for a film created without one. */
  briefJson: text('brief_json'),
  scriptLockedVersionId: text('script_locked_version_id'),
  /** The version the Script node shows and edits (DL-69); the newest, backfilled to the approved or latest one. */
  scriptCurrentVersionId: text('script_current_version_id'),
  pausedReason: text('paused_reason'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  /** DL-111: one of `VIDEO_TYPES`. */
  videoType: text('video_type').notNull().default('custom'),
  /** DL-111 (3): `ProjectPreferencesSchema`. */
  preferencesJson: text('preferences_json').notNull().default('{}'),
  /** DL-111 (6): `BenchmarkSchema`; null when unset. */
  benchmarkJson: text('benchmark_json'),
  /** DL-104: `StylePolicySchema`. */
  stylePolicyJson: text('style_policy_json').notNull().default('{"inAssetImages":true,"inVideoPrompts":true}'),
  /** DL-104: `StyleLockSchema`; null when no lock. */
  styleLockJson: text('style_lock_json'),
  /** DL-134: `BrainSettingsSchema`; '{}' = the default brain. */
  brainJson: text('brain_json').notNull().default('{}'),
  },
  (t) => [oneOf('project_video_type_check', t.videoType, VIDEO_TYPES)],
);

export const node = sqliteTable(
  'node',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    canvas: text('canvas').notNull(),
    refId: text('ref_id'),
    idemKey: text('idem_key').notNull().unique(),
    state: text('state').notNull(),
    stateReasonJson: text('state_reason_json'),
    approval: text('approval').notNull().default('none'),
    x: real('x').notNull().default(0),
    y: real('y').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    oneOf('node_type_check', t.type, NODE_TYPES),
    oneOf('node_state_check', t.state, NODE_STATES),
    oneOf('node_approval_check', t.approval, NODE_APPROVALS),
    index('node_canvas_idx').on(t.canvas),
  ],
);

export const scriptVersion = sqliteTable(
  'script_version',
  {
    id: text('id').primaryKey(),
    version: integer('version').notNull().unique(),
    source: text('source').notNull(),
    relPath: text('rel_path').notNull(),
    sha256: text('sha256').notNull(),
    llmRunId: text('llm_run_id'),
    createdAt: integer('created_at').notNull(),
    approvedAt: integer('approved_at'),
  },
  (t) => [
    oneOf('script_version_source_check', t.source, SCRIPT_SOURCES),
    // DL-69: several versions may be approved (Duplicate as new version); `project.script_current_version_id` says which is current.
  ],
);

/** DL-106: a run of scenes; `implicit_sequence` holds every scene of a film that has no sequences (migration 0023). */
export const sequence = sqliteTable(
  'sequence',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id').notNull(),
    ord: integer('ord').notNull(),
    title: text('title').notNull(),
    actLabel: text('act_label'),
    summary: text('summary').notNull().default(''),
    status: text('status').notNull().default('draft'),
  },
  (t) => [oneOf('sequence_status_check', t.status, ['draft', 'approved'])],
);

export const scene = sqliteTable(
  'scene',
  {
    id: text('id').primaryKey(),
    orderKey: text('order_key').notNull(),
    sequenceId: text('sequence_id').notNull().default('implicit_sequence').references(() => sequence.id),
    folderName: text('folder_name').notNull().unique(),
    slugline: text('slugline'),
    summary: text('summary'),
    locationSubjectId: text('location_subject_id'),
    estDurationSec: integer('est_duration_sec'),
    styleOverrideJson: text('style_override_json'),
    approvedAt: integer('approved_at'),
    shotsNodeId: text('shots_node_id'),
    autopilotJson: text('autopilot_json'),
    /** Script version the scene was cut from (migration 0002): set by code on every new scene. */
    scriptVersionId: text('script_version_id').references(() => scriptVersion.id),
    /** The scene's script text (written from S2-T07). */
    text: text('text'),
    /** `SceneBible` JSON (V6-T01); null until set or written. */
    bibleJson: text('bible_json'),
    /** `ScenePlan` JSON (V6-T02); null until set or written. */
    planJson: text('plan_json'),
    /** `SoundPlan` JSON (V12-T01); null until set or written. */
    soundJson: text('sound_json'),
  },
  (t) => [index('scene_order_idx').on(t.orderKey), index('scene_sequence_idx').on(t.sequenceId)],
);

export const shot = sqliteTable(
  'shot',
  {
    id: text('id').primaryKey(),
    sceneId: text('scene_id')
      .notNull()
      .references(() => scene.id),
    orderKey: text('order_key').notNull(),
    folderName: text('folder_name').notNull(),
    durationSec: real('duration_sec').notNull(),
    modelId: text('model_id'),
    settingsJson: text('settings_json').notNull().default('{}'),
    specJson: text('spec_json').notNull(),
    promptOverride: text('prompt_override'),
    chainPrev: integer('chain_prev', { mode: 'boolean' }).notNull().default(false),
    staleChainAt: integer('stale_chain_at'),
    status: text('status').notNull().default('draft_spec'),
    approvedAt: integer('approved_at'),
  },
  (t) => [
    oneOf('shot_status_check', t.status, SHOT_STATES),
    uniqueIndex('shot_scene_folder_uq').on(t.sceneId, t.folderName),
    index('shot_scene_order_idx').on(t.sceneId, t.orderKey),
  ],
);

/** One viewing unit inside a shot (DL-105, V7-T01). Cuts tile the shot; one cut equals today's shot. */
export const shotCut = sqliteTable(
  'shot_cut',
  {
    id: text('id').primaryKey(),
    shotId: text('shot_id')
      .notNull()
      .references(() => shot.id),
    ord: integer('ord').notNull(),
    startSec: real('start_sec').notNull(),
    endSec: real('end_sec').notNull(),
    framing: text('framing'),
    angle: text('angle'),
    move: text('move'),
    action: text('action').notNull(),
    dialogue: text('dialogue'),
    refsJson: text('refs_json').notNull(),
  },
  (t) => [uniqueIndex('shot_cut_shot_ord_uq').on(t.shotId, t.ord)],
);

export const card = sqliteTable(
  'card',
  {
    id: text('id').primaryKey(),
    nodeId: text('node_id')
      .notNull()
      .references(() => node.id),
    kind: text('kind').notNull(),
    lookId: text('look_id'),
    shotId: text('shot_id'),
    selectedTakeId: text('selected_take_id'),
    currentTakeId: text('current_take_id'),
    takeCount: integer('take_count').notNull().default(0),
    deletedAt: integer('deleted_at'),
  },
  (t) => [
    oneOf('card_kind_check', t.kind, CARD_KINDS),
    // UNIQUE(kind, shot_id) and UNIQUE(kind, look_id) where not deleted (02 §3)
    uniqueIndex('card_kind_shot_uq').on(t.kind, t.shotId).where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex('card_kind_look_uq').on(t.kind, t.lookId).where(sql`${t.deletedAt} IS NULL`),
    index('card_node_idx').on(t.nodeId),
    index('card_shot_idx').on(t.shotId),
    index('card_look_idx').on(t.lookId),
  ],
);

export const take = sqliteTable(
  'take',
  {
    id: text('id').primaryKey(),
    cardId: text('card_id')
      .notNull()
      .references(() => card.id),
    number: integer('number').notNull(),
    variantIndex: integer('variant_index').notNull().default(0),
    kind: text('kind').notNull(),
    parentTakeId: text('parent_take_id'),
    /** NULL = imported take (Q-1-17). */
    modelId: text('model_id'),
    provider: text('provider'),
    requestJson: text('request_json').notNull(),
    status: text('status').notNull(),
    outputAssetId: text('output_asset_id'),
    reviewJson: text('review_json'),
    /** V8-T03: DL-119 end state (TakeEndState JSON); NULL = none. */
    endStateJson: text('end_state_json'),
    rejectReason: text('reject_reason'),
    approvedAt: integer('approved_at'),
    usageJson: text('usage_json'),
    createdAt: integer('created_at').notNull(),
    finishedAt: integer('finished_at'),
    deletedAt: integer('deleted_at'),
    favorite: integer('favorite').notNull().default(0),
  },
  (t) => [
    oneOf('take_kind_check', t.kind, TAKE_KINDS),
    oneOf('take_status_check', t.status, ATTEMPT_STATES),
    uniqueIndex('take_card_number_uq').on(t.cardId, t.number),
    index('take_card_created_idx').on(t.cardId, t.createdAt),
    index('take_favorite_idx').on(t.favorite).where(sql`${t.favorite} = 1`),
    index('take_active_status_idx')
      .on(t.status)
      .where(sql`${t.status} NOT IN ('ready','failed','cancelled','lost')`),
  ],
);

export const studioSubmission = sqliteTable(
  'studio_submission',
  {
    id: text('id').primaryKey(),
    cardId: text('card_id')
      .notNull()
      .unique()
      .references(() => card.id),
    modality: text('modality').notNull(),
    modelId: text('model_id').notNull(),
    userPrompt: text('user_prompt').notNull(),
    refine: integer('refine').notNull().default(0),
    refineState: text('refine_state').notNull().default('pending'),
    refineNote: text('refine_note'),
    refinedPrompt: text('refined_prompt'),
    llmRunId: text('llm_run_id'),
    optionsJson: text('options_json').notNull(),
    attachmentsJson: text('attachments_json').notNull().default('[]'),
    createdAt: integer('created_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => [
    oneOf('studio_submission_modality_check', t.modality, STUDIO_MODALITIES),
    oneOf('studio_submission_refine_state_check', t.refineState, STUDIO_REFINE_STATES),
    index('studio_submission_created_idx').on(sql`${t.createdAt} DESC`),
    index('studio_submission_modality_created_idx').on(t.modality, sql`${t.createdAt} DESC`),
  ],
);

export const attempt = sqliteTable(
  'attempt',
  {
    id: text('id').primaryKey(),
    takeId: text('take_id')
      .notNull()
      .references(() => take.id),
    number: integer('number').notNull(),
    trigger: text('trigger').notNull(),
    state: text('state').notNull(),
    pauseReason: text('pause_reason'),
    requestJson: text('request_json'),
    errorJson: text('error_json'),
    autoRetryCount: integer('auto_retry_count').notNull().default(0),
    nextRetryAt: integer('next_retry_at'),
    createdAt: integer('created_at').notNull(),
    submittedAt: integer('submitted_at'),
    finishedAt: integer('finished_at'),
  },
  (t) => [
    oneOf('attempt_trigger_check', t.trigger, ATTEMPT_TRIGGERS),
    oneOf('attempt_state_check', t.state, ATTEMPT_STATES),
    oneOf('attempt_pause_reason_check', t.pauseReason, PAUSE_REASONS),
    check('attempt_auto_retry_check', sql`${t.autoRetryCount} BETWEEN 0 AND 3`),
    uniqueIndex('attempt_take_number_uq').on(t.takeId, t.number),
    index('attempt_active_state_idx')
      .on(t.state)
      .where(sql`${t.state} IN ('waiting','submitting','generating','downloading','paused','unknown')`),
  ],
);

export const job = sqliteTable(
  'job',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .unique()
      .references(() => attempt.id),
    provider: text('provider').notNull(),
    modelId: text('model_id').notNull(),
    idemKey: text('idem_key').notNull().unique(),
    providerJobId: text('provider_job_id'),
    mode: text('mode').notNull(),
    providerStatus: text('provider_status'),
    submitStartedAt: integer('submit_started_at').notNull(),
    expectedDoneAt: integer('expected_done_at'),
    nextPollAt: integer('next_poll_at'),
    resultUrlExpiresAt: integer('result_url_expires_at'),
    providerExpiresAt: integer('provider_expires_at'),
    pollCount: integer('poll_count').notNull().default(0),
    terminal: integer('terminal', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [
    oneOf('job_mode_check', t.mode, JOB_MODES),
    index('job_poll_idx').on(t.provider, t.nextPollAt).where(sql`${t.terminal} = 0`),
    index('job_provider_job_idx').on(t.providerJobId),
  ],
);

export const asset = sqliteTable(
  'asset',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    role: text('role').notNull(),
    relPath: text('rel_path').notNull().unique(),
    state: text('state').notNull(),
    origin: text('origin').notNull(),
    parentAssetId: text('parent_asset_id'),
    mime: text('mime'),
    codec: text('codec'),
    container: text('container'),
    width: numeric('width', { mode: 'number' }),
    height: numeric('height', { mode: 'number' }),
    durationMs: numeric('duration_ms', { mode: 'number' }),
    fps: numeric('fps', { mode: 'number' }),
    sizeBytes: integer('size_bytes'),
    sha256: text('sha256'),
    bytesDone: integer('bytes_done'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    oneOf('asset_kind_check', t.kind, ASSET_KINDS),
    oneOf('asset_role_check', t.role, ASSET_ROLES),
    oneOf('asset_state_check', t.state, ASSET_STATES),
    oneOf('asset_origin_check', t.origin, ASSET_ORIGINS),
    index('asset_parent_role_idx').on(t.parentAssetId, t.role),
    index('asset_role_state_idx').on(t.role, t.state),
  ],
);

export const llmRun = sqliteTable(
  'llm_run',
  {
    id: text('id').primaryKey(),
    nodeId: text('node_id'),
    step: text('step').notNull(),
    backend: text('backend').notNull(),
    backendVersion: text('backend_version'),
    model: text('model'),
    /** Value set is open item 02 D-3 (task 1.21 defines it): unconstrained here. */
    status: text('status').notNull(),
    inputHash: text('input_hash'),
    skillsJson: text('skills_json'),
    /** DL-100: the lesson ids this run was given (like `skills_json`); NULL when none. */
    lessonsJson: text('lessons_json'),
    sessionId: text('session_id'),
    resultRelPath: text('result_rel_path'),
    errorJson: text('error_json'),
    costEstimateUsd: real('cost_estimate_usd'),
    startedAt: integer('started_at').notNull(),
    finishedAt: integer('finished_at'),
    attempt: integer('attempt').notNull().default(1),
    /** FB2-T02 (spec 18 §4.2): how the run got its context; NULL on rows from before 0025. */
    contextMode: text('context_mode'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    cacheReadTokens: integer('cache_read_tokens'),
    cacheWriteTokens: integer('cache_write_tokens'),
  },
  (t) => [
    index('llm_run_node_started_idx').on(t.nodeId, t.startedAt),
    check('llm_run_context_mode_check', sql`${t.contextMode} IS NULL OR ${t.contextMode} IN ('session', 'replay', 'fresh')` as SQL),
  ],
);

/** The film's one warm session (DL-135, spec 18 §4.2). */
export const brainSession = sqliteTable(
  'brain_session',
  {
    id: text('id').primaryKey(),
    backend: text('backend').notNull(),
    nativeId: text('native_id').notNull(),
    model: text('model'),
    effort: text('effort'),
    backendVersion: text('backend_version'),
    packHash: text('pack_hash').notNull(),
    estTokens: integer('est_tokens').notNull().default(0),
    turns: integer('turns').notNull().default(0),
    state: text('state').notNull(),
    createdAt: integer('created_at').notNull(),
    lastTurnAt: integer('last_turn_at'),
  },
  (t) => [oneOf('brain_session_state_check', t.state, ['warm', 'stale', 'reset'])],
);

/** The film's append-only turn journal (FB-R2). `session_id` is NULL for a replay turn (A-FB2-T02-1). */
export const brainTurn = sqliteTable(
  'brain_turn',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').references(() => brainSession.id),
    runId: text('run_id').references(() => llmRun.id),
    step: text('step').notNull(),
    role: text('role').notNull(),
    contentRelPath: text('content_rel_path').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    cacheReadTokens: integer('cache_read_tokens'),
    cacheWriteTokens: integer('cache_write_tokens'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [oneOf('brain_turn_role_check', t.role, ['user', 'assistant']), index('brain_turn_session_created_idx').on(t.sessionId, t.createdAt)],
);

export const event = sqliteTable('event', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  ts: integer('ts').notNull(),
  type: text('type').notNull(),
  entityId: text('entity_id'),
  payloadJson: text('payload_json').notNull(),
  commandId: text('command_id'),
});

export const commandLog = sqliteTable('command_log', {
  commandId: text('command_id').primaryKey(),
  clientId: text('client_id').notNull(),
  type: text('type').notNull(),
  receivedAt: integer('received_at').notNull(),
  resultJson: text('result_json'),
});

export const filmContextRev = sqliteTable(
  'film_context_rev',
  {
    id: text('id').primaryKey(),
    relPath: text('rel_path').notNull(),
    source: text('source').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [oneOf('film_context_rev_source_check', t.source, FILM_CONTEXT_SOURCES)],
);

export const guideRev = sqliteTable(
  'guide_rev',
  {
    id: text('id').primaryKey(),
    relPath: text('rel_path').notNull(),
    source: text('source').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [oneOf('guide_rev_source_check', t.source, GUIDE_SOURCES)],
);

export const lesson = sqliteTable(
  'lesson',
  {
    id: text('id').primaryKey(),
    takeId: text('take_id'),
    text: text('text').notNull(),
    status: text('status').notNull().default('proposed'),
    /** DL-100 (1). Rows from before the migration get the catch-all category and scope `film` (A-xx). */
    category: text('category').notNull().default('prompt_ambiguity'),
    scopeKind: text('scope_kind').notNull().default('film'),
    scopeId: text('scope_id'),
    modelId: text('model_id'),
    cardKind: text('card_kind'),
    evidenceCount: integer('evidence_count').notNull().default(0),
    appliedCount: integer('applied_count').notNull().default(0),
    regressCount: integer('regress_count').notNull().default(0),
    createdAt: integer('created_at').notNull().default(0),
    updatedAt: integer('updated_at').notNull().default(0),
    lastAppliedAt: integer('last_applied_at'),
  },
  (t) => [
    oneOf('lesson_status_check', t.status, LESSON_STATUSES),
    oneOf('lesson_category_check', t.category, ISSUE_CATEGORIES),
    oneOf('lesson_scope_kind_check', t.scopeKind, LESSON_SCOPE_KINDS),
  ],
);

/** One reported or found problem on a take (02, DL-99). Category stays NULL until analysed. */
export const issue = sqliteTable(
  'issue',
  {
    id: text('id').primaryKey(),
    takeId: text('take_id')
      .notNull()
      .references(() => take.id),
    cardKind: text('card_kind').notNull(),
    modelId: text('model_id'),
    subjectIdsJson: text('subject_ids_json').notNull().default('[]'),
    category: text('category'),
    severity: text('severity'),
    description: text('description'),
    fixInstruction: text('fix_instruction'),
    likelyCause: text('likely_cause'),
    source: text('source').notNull(),
    note: text('note'),
    pinJson: text('pin_json'),
    resolvedByTakeId: text('resolved_by_take_id'),
    lessonId: text('lesson_id'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    oneOf('issue_category_check', t.category, ISSUE_CATEGORIES),
    oneOf('issue_severity_check', t.severity, ISSUE_SEVERITIES),
    oneOf('issue_likely_cause_check', t.likelyCause, LIKELY_CAUSES),
    oneOf('issue_source_check', t.source, ISSUE_SOURCES),
    index('issue_take_idx').on(t.takeId),
  ],
);

export const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
});

// ---- slice 2 (migration 0001) -------------------------------------------------------------------------------------

export const subject = sqliteTable(
  'subject',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    /** Fixed at creation (folder name, 10 §1). */
    slug: text('slug').notNull(),
    fieldsJson: text('fields_json').notNull().default('{}'),
    /** The subject's `sheet` node (Q-2-44). */
    nodeId: text('node_id').notNull(),
    /** Soft delete; blocked while a shot uses the subject (Q-2-13). */
    deletedAt: integer('deleted_at'),
  },
  (t) => [oneOf('subject_kind_check', t.kind, SUBJECT_KINDS)],
);

export const look = sqliteTable('look', {
  id: text('id').primaryKey(),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subject.id),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description').notNull().default(''),
  /** Non-null = locked. */
  lockedSheetAssetId: text('locked_sheet_asset_id').references(() => asset.id),
  lockedAt: integer('locked_at'),
  /** Characters only (slice 5). */
  voiceRefAssetId: text('voice_ref_asset_id'),
  derivedFromLookId: text('derived_from_look_id'),
  panelCropsJson: text('panel_crops_json'),
  /** V14-T18: JSON array of `import` asset ids attached as references of this look's generations. */
  referencesJson: text('references_json'),
  /** DL-115: what this variant varies; NULL = unlabelled. */
  variantKind: text('variant_kind'),
},
(t) => [oneOf('look_variant_kind_check', t.variantKind, VARIANT_KINDS)],
);

export const identity = sqliteTable(
  'identity',
  {
    id: text('id').primaryKey(),
    lookId: text('look_id')
      .notNull()
      .references(() => look.id),
    provider: text('provider').notNull(),
    kind: text('kind').notNull(),
    externalId: text('external_id'),
    externalGroupId: text('external_group_id'),
    status: text('status').notNull(),
    sourceAssetId: text('source_asset_id').notNull(),
    errorJson: text('error_json'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    oneOf('identity_provider_check', t.provider, IDENTITY_PROVIDERS),
    oneOf('identity_kind_check', t.kind, IDENTITY_KINDS),
    oneOf('identity_status_check', t.status, IDENTITY_STATUSES),
    uniqueIndex('identity_look_provider_kind_uq').on(t.lookId, t.provider, t.kind),
  ],
);

export const sceneSubject = sqliteTable(
  'scene_subject',
  {
    sceneId: text('scene_id')
      .notNull()
      .references(() => scene.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subject.id),
    /** Look frozen when the scene is approved (migration 0002); NULL until then. */
    lookId: text('look_id').references(() => look.id),
  },
  (t) => [primaryKey({ columns: [t.sceneId, t.subjectId] })],
);

export const shotLook = sqliteTable(
  'shot_look',
  {
    shotId: text('shot_id')
      .notNull()
      .references(() => shot.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subject.id),
    lookId: text('look_id')
      .notNull()
      .references(() => look.id),
  },
  (t) => [primaryKey({ columns: [t.shotId, t.subjectId] })],
);

export const dialogueLine = sqliteTable('dialogue_line', {
  id: text('id').primaryKey(),
  sceneId: text('scene_id')
    .notNull()
    .references(() => scene.id, { onDelete: 'cascade' }),
  shotId: text('shot_id').references(() => shot.id, { onDelete: 'cascade' }),
  speakerSubjectId: text('speaker_subject_id')
    .notNull()
    .references(() => subject.id),
  orderKey: text('order_key').notNull(),
  text: text('text').notNull(),
  parenthetical: text('parenthetical'),
});

/** The stage ledger (DL-109, 02 §stage_record): one row per stage and scope. Project-scope rows use the project id as subject_id. */
export const stageRecord = sqliteTable(
  'stage_record',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id),
    subjectType: text('subject_type').notNull(),
    subjectId: text('subject_id').notNull(),
    stage: text('stage').notNull(),
    status: text('status').notNull(),
    reason: text('reason'),
    updatedAt: integer('updated_at').notNull(),
    reopenedAt: text('reopened_at'),
    reopenCount: integer('reopen_count').notNull().default(0),
  },
  (t) => [
    uniqueIndex('stage_record_subject_stage_uq').on(t.projectId, t.subjectType, t.subjectId, t.stage),
    oneOf('stage_record_status_check', t.status, STAGE_STATUSES),
    oneOf('stage_record_subject_type_check', t.subjectType, STAGE_SUBJECT_TYPES),
    oneOf('stage_record_reason_check', t.reason, STAGE_REASONS),
  ],
);

/** DL-101 (3): one export run. `out_dir` is the delivery destination; `tmp_rel_path` the render folder under the film root. */
export const exportJob = sqliteTable(
  'export_job',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    paramsJson: text('params_json').notNull(),
    state: text('state').notNull(),
    progress: integer('progress').notNull().default(0),
    outDir: text('out_dir'),
    tmpRelPath: text('tmp_rel_path').notNull(),
    outRelPath: text('out_rel_path'),
    errorJson: text('error_json'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    finishedAt: integer('finished_at'),
  },
  (t) => [
    oneOf('export_job_kind_check', t.kind, EXPORT_KINDS),
    oneOf('export_job_state_check', t.state, EXPORT_STATES),
    check('export_job_progress_check', sql`${t.progress} BETWEEN 0 AND 100`),
  ],
);

/** V14-T05 (02 §3 idea): the premise and its expansion. One row per Idea node; `acts_json` is `[{name, summary}]`. */
export const idea = sqliteTable(
  'idea',
  {
    id: text('id').primaryKey(),
    nodeId: text('node_id')
      .notNull()
      .unique()
      .references(() => node.id),
    premise: text('premise').notNull().default(''),
    genre: text('genre'),
    tone: text('tone'),
    targetLengthMin: integer('target_length_min'),
    audience: text('audience'),
    logline: text('logline'),
    synopsis: text('synopsis'),
    actsJson: text('acts_json'),
    updatedAt: integer('updated_at').notNull(),
  },
);

/** V12-T06 (02 `credit_entry`): the rights and credits ledger, one row per stored entry. */
export const creditEntry = sqliteTable(
  'credit_entry',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    source: text('source'),
    licence: text('licence'),
    ownership: text('ownership').notNull(),
    assetId: text('asset_id').references(() => asset.id, { onDelete: 'set null' }),
    modelId: text('model_id'),
    cleared: integer('cleared').notNull().default(0),
    note: text('note'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => [
    oneOf('credit_entry_kind_check', t.kind, CREDIT_KINDS),
    oneOf('credit_entry_ownership_check', t.ownership, CREDIT_OWNERSHIP),
    check('credit_entry_cleared_check', sql`${t.cleared} IN (0, 1)`),
  ],
);
