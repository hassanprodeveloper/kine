# 02 — Domain model & SQLite schema

## 1. Databases

| DB | Location | Holds |
|---|---|---|
| `app.db` | `<userData>/app.db` | Project registry, app settings, encrypted provider credentials, app-scope skill versions, app event log |
| `project.db` | `<project>/project.db` | Everything about one project. Source of truth for paths (relative to project root) |

Pragmas (both): `journal_mode=WAL`, `foreign_keys=ON`, `synchronous=NORMAL`, `busy_timeout=5000`, `temp_store=MEMORY`. Single writer = engine. All multi-row changes in one transaction.

IDs: ULID `TEXT PRIMARY KEY`. Timestamps: `INTEGER` ms epoch. JSON: `TEXT` validated by zod on read/write. Ordering: fractional-index `TEXT` (`order_key`) so reorder touches one row.

## 2. Entity diagram

```mermaid
erDiagram
  PROJECT ||--o{ SCRIPT_VERSION : has
  PROJECT ||--o{ SUBJECT : has
  SUBJECT ||--o{ LOOK : has
  LOOK ||--o{ IDENTITY : "registered as"
  PROJECT ||--o{ SCENE : has
  SCENE ||--o{ SCENE_SUBJECT : features
  SCENE ||--o{ SHOT : has
  SHOT ||--o{ SHOT_LOOK : uses
  SHOT ||--o{ DIALOGUE_LINE : has
  NODE ||--o{ CARD : holds
  CARD ||--o{ TAKE : has
  TAKE ||--o{ ATTEMPT : has
  ATTEMPT ||--o| JOB : "provider task"
  TAKE }o--o| ASSET : output
  LOOK }o--o| ASSET : "locked sheet"
  NODE ||--o{ LLM_RUN : runs
  PROJECT ||--o{ EVENT : logs
```

## 3. `project.db` tables

### project (1 row)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | also in `app.db.projects` |
| name, slug | TEXT | slug fixed at creation (folder name) |
| schema_version | INTEGER | mirrors drizzle migration count |
| settings_json | TEXT | `ProjectSettings`: default image/video model, aspect, resolution, duration, prompt switches (`promptSwitches {ownershipSentences, constantsBlock}`, DL-120: both booleans, a missing key or corrupt value reads `true`; reader `promptSwitchesOf` in `packages/core/src/domain/prompt-switches.ts`, schema `PromptSwitchesSchema` in `packages/schema/src/preferences.ts`), draft default (`draftDefault`, DL-115: absent = `true`; true makes shot and sheet generations draft first, false makes them standard takes; `card.generate`/`sheet.generate {draft?}` override it per call), per-provider concurrency override, `timelineFps` (24\|25\|30, default 24; EDL/FCPXML), `dialogueLanguage` (default `English`; Seedance dialogue language clause), autoDraftReview (DL-10) |
| style_json | TEXT | style block: lens, lighting, palette, filmLook, freeText (seeded from the brief's visual style on create, DL-97) |
| video_type | TEXT NOT NULL DEFAULT 'custom' | video type (DL-111): `short_video`, `short_film`, `drama_episode`, `long_form_film`, `music_video`, `explainer_documentary` or `custom`; separate from the brief's genre `type` |
| preferences_json | TEXT NOT NULL DEFAULT '{}' | DL-111: `{fields: Record<key, {value, source: 'user'\|'default'\|'inferred'}>, custom: [{key, label, value}], profileOverrides: Record<setting, value>}` |
| benchmark_json | TEXT NULL | DL-111: `{learn: string, avoid: string}`; references teach grammar only |
| brain_json | TEXT NOT NULL DEFAULT '{}' | DL-134: `{backend, model, effort}`; `'{}'` resolves to the default brain (`claude-cli`, Opus, `medium`) in code |
| style_policy_json | TEXT NOT NULL DEFAULT '{"inAssetImages":true,"inVideoPrompts":true}' | `style_policy {inAssetImages: boolean, inVideoPrompts: boolean}`, default both `true` (DL-104): whether the formatter inserts the style text into asset-image prompts and into video prompts (05 §6) |
| style_lock_json | TEXT NULL | `style_lock` (DL-104): `{version: int ≥ 1, imageAssetId, axes: {lens, light, palette, filmLook, texture, pace} (each 1–120 chars), lockedAt}`: the approved test image plus the style axes as short text; the words are reused verbatim by the formatter; null until the user approves a lock |
| brief_json | TEXT NULL | film brief `FilmBriefSchema` (DL-97): description, type, typeOther, style, styleCustom, aspectRatio, tone[], length; null for films created without one |
| script_locked_version_id | TEXT NULL | set on script approval; cleared by `script.duplicate` (DL-69) |
| script_current_version_id | TEXT NULL | the version the Script node shows and edits; the newest (migration 0004, DL-69) |
| paused_reason | TEXT NULL | for home screen |
| created_at, updated_at | INTEGER | |

### Video-type profiles (DL-111)

A profile is data, never enforced. One file per type: `packages/core/src/director/profiles/<id>.json`, validated by `packages/schema/src/director-profile.ts`. Fields: `inputs[] = {key, label, type: 'text'|'number'|'boolean'|'choice'|'list', default, why, options?}`; default length and aspect; treatment structure options; shot rules; sound rules; pacing thresholds; applicable director checks; `skills[] = {id, step}` (`id` names a SKILL.md package, `step` the LLM step id it would apply to; ships empty and is unused in Layer 1; not overridable). Values owned by later slices (structure V5 (filled, below), shot rules V6, sound, pacing and checks V12) ship empty or null. `custom` has no structure, rules or thresholds and applies only universal checks. The project's `profileOverrides` are applied over the file to give the effective profile; the file is never changed. **V6 keys (DL-112):** `pacing.minDistinctMoves` (number or null) and the checks `camera_variety` and `hero_per_sequence` (read by `director.coverage`, 03); the shot rules stay owned by V6 and are not enforced (DL-111 (2)). **V5 keys (DL-121):** `structureOptions` (exactly 3 fresh strings per non-custom type; shown to `treatment.write` and `script.review`); `pacing.hookWithinSec` (short_video 3, short_film 20, drama_episode 60, long_form_film 300, music_video 10, explainer_documentary 15); the checks `story_hook`, `story_turn`, `story_ending`, `story_focus` for every non-custom type, read by `storyLint` (`packages/core/src/lint/story.ts`, 03 `director.story`); `custom` has none. Structure options: short_video "hook, build, payoff" / "problem, attempt, reveal" / "loop: the last frame returns to the first"; short_film "three acts: setup, confrontation, resolution" / "circular: the ending mirrors the opening" / "one situation in real time"; drama_episode "cold open, three acts, tag" / "A and B plots joined at the turn" / "setup, escalation, open ending"; long_form_film "three acts with a midpoint reversal" / "call, ordeal, return" / "parallel stories that meet at the climax"; music_video "performance intercut with one story" / "one continuous journey across the track" / "motifs that repeat and grow with each chorus"; explainer_documentary "question, evidence, answer" / "problem, cause, solution" / "before, change, after". Profile files filled by V5-T12. **V12 keys (DL-118):** `soundRules` (2–3 fresh sentences per non-custom type, read by `sound.plan`); `pacing.silencesBeforeTurn` (number or null: short_film 2, drama_episode 2, long_form_film 3, others null), `pacing.minSubtitleHoldSec` (1.0) and `pacing.minTitleHoldSec` (2.0) for every non-custom type; the profile checks `sound_coverage` (all non-custom types) and `planned_silences` (where `silencesBeforeTurn` is a number). The universal checks `cue_off_cut`, `cue_orphan`, `transition_invalid`, `subtitle_hold`, `reading_time` and `title_hold` run for every type, `custom` included, and are never listed in `checks`; when `minSubtitleHoldSec` or `minTitleHoldSec` is null or absent they fall back to 1.0 and 2.0 (`PACING_FALLBACKS` in `packages/core/src/lint/pacing.ts`). Rules in `soundLint` (`packages/core/src/lint/sound.ts`) and `pacingLint`; profile files filled by V12-T10.

### idea
| id | node_id | premise | genre | tone | target_length_min | audience | logline | synopsis | acts_json | updated_at |
|---|---|---|---|---|---|---|---|---|---|---|

### script_version
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| version | INTEGER UNIQUE | 1,2,3 → `script/v001.md` |
| source | TEXT | `pasted` \| `generated` \| `edited` |
| rel_path | TEXT | |
| sha256 | TEXT | |
| llm_run_id | TEXT NULL | |
| created_at, approved_at | INTEGER | several versions may be approved (DL-69; the 0004 migration dropped `script_version_one_approved_uq`) |

### subject (character / prop / location)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| kind | TEXT | `character` \| `prop` \| `location` |
| name, slug | TEXT | slug fixed (folder) |
| fields_json | TEXT | `{role, ageRange, look, personality, voiceDescription, …}`; each field `{value: string\|null, source: 'script'\|'inferred'\|'user', missing: bool}` (`inferred`: filled by extraction without a statement in the script, DL-86). **Design card (DL-115):** beside those keys, the design keys of `DESIGN_FIELDS` in `packages/schema/src/design-card.ts`: character `face, hair, build, costume, palette, marks`; prop `shape, material, palette, marks`; location `layout, era, palette, marks`. Same `{value, source, missing}` shape, source `user`; extraction does not fill them; no migration. `designCardText(kind, name, fields, look)` in `packages/core/src/assets/design-card.ts` is the one writer of the asset description used by `sheetPrompt`, `sheet.writePrompt` and `sheet.revise` |
| node_id | TEXT | the project's Elements node (DL-70); older files may point at a legacy `sheet` node |
| deleted_at | INTEGER NULL | soft delete (blocked if used by a shot) |

### look
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| subject_id | TEXT FK | |
| name, slug | TEXT | "default", "suit", … |
| description | TEXT | used in context assembly |
| locked_sheet_asset_id | TEXT NULL FK asset | non-null = locked |
| locked_at | INTEGER NULL | |
| voice_ref_asset_id | TEXT NULL | characters only (slice 5) |
| variant_kind | TEXT NULL | DL-115: `outfit` \| `age` \| `condition`; NULL = base look. A variant is a `look`; shots keep referencing it by `look.id` (`shot_look`, `shot.setLook`); `look.upserted` carries it |
| derived_from_look_id | TEXT NULL | "changing a locked look creates a new look" |
| panel_crops_json | TEXT NULL | front/back/headshot crop boxes on the sheet, each `{x, y, w, h}` as fractions of the image (`PanelCropsSchema`; set by `look.setCrops`; for Kling elements, Gemini refs) |
| references_json | TEXT NULL | JSON array of `import` asset ids attached to the look as reference images (V14-T18); `sheet.generate` sends them after any revise references, refused before submit over the model's reference limit |

**Reference ownership (DL-115).** Derived, no table: a sheet image belongs to the look whose sheet or companion card holds the take; a voice asset belongs to the look whose `voice_ref_asset_id` names it. Reader `imageOwner(sqlite, assetId)` in `packages/core/src/assets/ownership.ts` returns `{subjectId, lookId, kind, name, slot: 'sheet'|'sheet_companion'|'voice'} | null` (null for shot assets, unknown ids and assets of a soft-deleted subject); `lookReferenceSlots(sqlite, lookId)` returns the look's sheet, sheetCompanion and voice asset ids. Not wired into `card.generate` or the formatter (PLAN Open items).

A look has no `source` column: whether the variant was generated or uploaded is derived from `asset.origin` of its locked sheet asset (W12 Upload / Generate with AI).

### identity (provider-side registration of a locked look)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| look_id | TEXT FK | |
| provider | TEXT | `byteplus` \| `kling` |
| kind | TEXT | `byteplus_asset` \| `kling_element` |
| external_id | TEXT NULL | `asset-…` / element_id |
| external_group_id | TEXT NULL | BytePlus asset group |
| status | TEXT | `pending` \| `processing` \| `active` \| `failed` |
| source_asset_id | TEXT | the image registered |
| error_json | TEXT NULL | |
| created_at, updated_at | INTEGER | |
UNIQUE(look_id, provider, kind)

### sequence (DL-106)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT | |
| ord | INTEGER | position in the film |
| title | TEXT | |
| act_label | TEXT NULL | an act is this label, not a table; equal labels group under one act heading |
| summary | TEXT | |
| status | TEXT | `draft` \| `approved` |

A project with no sequences gets one implicit sequence on migration; every scene points to exactly one sequence.

**Mechanics (V5, DL-121).** The migration creates `sequence` and one row with the fixed id `implicit_sequence` (`ord` 0, `title` = `project.name` or '', no `act_label`, `summary` '', `status` derived). A sequence is a contiguous run of scenes in `scene.order_key` order. `ord` is recomputed in each writing transaction from the sequence's first scene (empty sequences last) by `renumberSequences` (`packages/core/src/domain/sequences.ts`). `status` is written by `recomputeSequenceStatus` (same file) in the transaction of every scene approve, reopen, create, delete, reorder and sequence change: `approved` iff the sequence has at least one scene and all are approved (A-5; 04 §6). Event schema `SequenceUpsertedSchema` in `packages/schema/src/events/sequence.ts`. Commands: 03 `sequence`.

### stage_record (DL-109, DL-107)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT FK | |
| subject_type | TEXT | `project` \| `sequence` \| `scene` \| `shot` |
| stage | TEXT | stage name (script, scenes, looks, shots, …) |
| subject_id | TEXT | scope id: the sequence, scene or shot id; the project id for a project-scope stage |
| status | TEXT | `draft` \| `awaiting_confirmation` \| `confirmed` \| `generating` \| `failed` \| `needs_review` \| `skipped` ([04](04-state-machines.md) §"Stage ledger") |
| reason | TEXT NULL | set with `needs_review`: `invalidated` \| `reopened`; else NULL |
| updated_at | INTEGER | |
| reopened_at | TEXT NULL | ISO time of the last `scene.reopen`; NULL until reopened |
| reopen_count | INTEGER | default 0; incremented by each `scene.reopen` |

UNIQUE(project_id, subject_type, subject_id, stage): one row per stage and scope. Written in the transaction of the change that moves it, with its `stage.updated` event.

### scene
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| order_key | TEXT | fractional index |
| sequence_id | TEXT NOT NULL DEFAULT 'implicit_sequence' FK sequence | DL-106; exactly one sequence per scene; migration (a `scene` table rebuild, data copied, FK check) points existing scenes at `implicit_sequence`; code that inserts a scene always sets it, the default exists for rows written before V5 (DL-121) |
| folder_name | TEXT UNIQUE | `S012_<slug>`, fixed at creation |
| slugline, summary | TEXT NULL | null = missing, shown for user to fill |
| location_subject_id | TEXT NULL | |
| est_duration_sec | INTEGER NULL | |
| style_override_json | TEXT NULL | |
| approved_at | INTEGER NULL | |
| shots_node_id | TEXT NULL | created by `scene.generateVideos` (approved scenes only) |
| autopilot_json | TEXT NULL | `{stage: split\|prompts\|drafts\|done, status, updatedAt}`; no code writes it since migration 0002; kept (forward-only); `project.snapshot` still reads it (`queries/project-snapshot/scenes.ts:22`) |
| script_version_id | TEXT NULL FK script_version | script version the scene was cut from (0002); set by `scene.create` and extraction to the locked version, else the approved one, else NULL |
| text | TEXT NULL | the scene's script text (0002; written from S2-T07) |
| bible_json | TEXT NULL | V6 (migration V6-T01): `SceneBible` JSON, null until set or written (`SceneBibleSchema`, `packages/schema/src/scene-bible.ts`) |
| plan_json | TEXT NULL | V6 (same migration): `ScenePlan` JSON, null until set or written (`ScenePlanSchema`, `packages/schema/src/scene-plan.ts`) |
| sound_json | TEXT NULL | V12 (migration V12-T01): `SoundPlan` JSON, null until set or written (`SoundPlanSchema`, `packages/schema/src/sound-plan.ts`) |

`scene_subject(scene_id, subject_id, look_id NULL FK look, PK scene_id+subject_id)`. `look_id` (0002) is the look frozen when the scene is approved; NULL until then.

**Scene bible and plan (V6, DL-112).** `SceneBible` (V6-T01): `{place, time, weather, light}` strings of 1–200 characters, `present: [{subjectId: string|null, name 1–80}]` (at most 20), `carriesOver: string(1–200)[]` (at most 10). `sceneConstantsBlock(bible)` (`packages/core/src/scene/bible.ts`) returns the lines `Scene constants:`, `Place: …`, `Time: …`, `Weather: …`, `Light: …`, `Present: <names joined ", ">` (omitted when empty), `Carries over: <items joined "; ">` (omitted when empty). `CameraLock` (V6-T03, `packages/schema/src/camera.ts`): `{kind: 'static'} | {kind: 'move', move: CameraMove}`; `CAMERA_MOVES` = `pan_left, pan_right, tilt_up, tilt_down, dolly_in, dolly_out, truck_left, truck_right, pedestal_up, pedestal_down, crane_up, crane_down, zoom_in, zoom_out, orbit, tracking, handheld`; one lock per planned shot (spec 05 `cameraMovement` stays free text). `ScenePlan` (V6-T02): `{intent 1–400, coverage: [{purpose 1–200, framing 1–40, camera: CameraLock, reason 1–200}] (1–30 items), signatureShot: {index, reason 1–200} | null, moveVariety string up to 200, may be empty}`; `signatureShot.index` must name a coverage item. `scene.delete` deletes both columns with the row.


**Treatment (V5, DL-121).** A file artifact, not a table: `context/treatment.json` in the film folder, `{version: 1, source: 'llm'|'user', updatedAt, treatment}`, read by `readTreatment` and written atomically only by `writeTreatment` (`packages/core/src/treatment/store.ts`). `Treatment` (`TreatmentSchema` in `packages/schema/src/treatment.ts`): `structures` exactly 3 `{name 1–80, outline 1–400, reason 1–300}`; `chosenIndex` 0–2; `chosenReason` 1–300; `logline` 1–300; `subject` 1–120 (who the film follows); `goal` 1–200; `openingQuestion` 1–200; `arc {setup, turn, ending}` each 1–400; `endingAnswer` 1–200; `benchmark {learn ≤ 400, avoid ≤ 400} | null`; `shotList` at most 60 `{shot 1–200, reason 1–200, beatIndex int | null}`; `beats` 1–40 `{kind: 'hook'|'setup'|'turn'|'climax'|'ending'|'other', atSec ≥ 0, text 1–300}`. Stage `project:treatment` (04 §3). Commands and queries: 03 `treatment`.

**Sound plan (V12, DL-118).** "Section" means scene (no `sequence` plan yet, DL-106). `SoundPlan` (`SoundPlanSchema` in `packages/schema/src/sound-plan.ts`): `ambience` string 1–200; `foley` string(1–120)[] (at most 8); `music {state: 'none'|'enter'|'hold'|'swell'|'exit', note ≤ 200}`; `entries: [{shotId, cutOrd (int ≥ 1), sound 1–200}]` (at most 200); `silences: [{shotId, cutOrd, durationSec 0.2–10, reason ≤ 200}]` (at most 20); `transitions: [{kind: 'j_cut'|'l_cut', fromShotId, toShotId, leadSec 0.1–5}]` (at most 50); `isTurn: boolean`. Read and write in `readSoundPlan` / `writeSoundPlan` (`packages/core/src/scene/sound-plan.ts`). No stage row, no gate, no invalidation: an entry whose shot or cut is gone is a lint finding (`cue_orphan`).

### shot
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| scene_id | TEXT FK | |
| order_key | TEXT | |
| folder_name | TEXT | `SH03`, fixed; UNIQUE(scene_id, folder_name) |
| duration_sec | REAL | |
| model_id | TEXT NULL | manifest id; null = project default |
| settings_json | TEXT | per-model params (validated against that model's manifest) |
| spec_json | TEXT | `ShotSpec` ([05](05-provider-layer.md#5-shotspec)) |
| prompt_override | TEXT NULL | user-edited final prompt |
| chain_prev | INTEGER (bool) | DL-09 strict chaining |
| stale_chain_at | INTEGER NULL | set when the previous shot's selected take changes after this shot generated; cleared on regenerate or `shot.dismissStaleChain` ([04](04-state-machines.md) §8). Added by B.00 |
| status | TEXT | see [04](04-state-machines.md#5-shot) |
| approved_at | INTEGER NULL | set when a final take is approved |

`shot_cut(id TEXT PK, shot_id TEXT FK, ord INTEGER, start_sec REAL, end_sec REAL, framing TEXT NULL, angle TEXT NULL, move TEXT NULL, action TEXT, dialogue TEXT NULL, refs_json TEXT, UNIQUE(shot_id, ord))` (DL-105) — one viewing unit inside a shot. `startSec`/`endSec` are absolute seconds from the shot start; cuts tile the shot with no gap (first `start_sec` 0, each `start_sec` = previous `end_sec`) and `shot.duration_sec` = the last `end_sec`. `dialogue` is optional text (speaker and line) for that cut; `refs_json` is the list of references the cut uses (same item shape as `ShotSpec.references`). A shot with one cut equals today's shot. Cuts have no status. Added by migration in V7. **(DL-113)** `ord` counts from 1. The cut `id` is internal (migrated rows `<shotId>:1`, new rows a ULID) and never crosses IPC. The V7 migration (V7-T01) builds one cut per shot: `ord` 1, `start_sec` 0, `end_sec` = `duration_sec`, `framing` = spec `shotSize`, `angle` = `cameraAngle`, `move` = `cameraMovement`, `action` = spec `subjectAction`, else `prompt_override`, else `''`; `dialogue` NULL; `refs_json` = spec `references`, else `[]`.
**Packing (DL-119).** Packing merges consecutive shots of one scene into fewer generation shots. `packShots` (`packages/core/src/pack/pack.ts`, pure) takes the scene's shots by `order_key` and groups them left to right (greedy, which gives the fewest groups for contiguous groups): a shot joins the open group while the sum of durations ≤ the effective model's `capabilities.durations.max` (no limit when `durations` is null) and the total cut count ≤ `PACK_MAX_CUTS` (4, `packages/core/src/pack/limits.ts`). A shot with any take on any card is fixed: never merged, its own group. A model change between neighbours is a group boundary. Flags per group: `too_long` (one shot alone over max), `too_short` (below `durations.min`), `duration_not_allowed` (`durations.allowed` set and the sum not in it), `fixed`. `scene.pack` (03) merges a group into its first shot: the first keeps its id and receives every member's cuts in order (start times shifted, tiling kept), `duration_sec` = the sum, `spec_json` keeps the first shot's value, and every member's cuts move in order with their own `dialogue` and `refs` (`applyPack` in `packages/core/src/pack/apply.ts`, `readCuts`/`writeCuts`), `prompt_override` NULL, `shot_look` rows and `dialogue_line.shot_id` move to it; the other members' cuts, `stage_record` rows and shot rows are deleted and their never-generated cards soft-deleted (`deleted_at`).

`shot_look(shot_id, subject_id, look_id, PK(shot_id, subject_id))` — which look each character/prop/location uses. Written when a scene is split (`persistShots` → `writeShotLooks`, S4-T07): one row per subject the scene uses (`scene_subject` and the scene's location), with the look the scene uses (the frozen `scene_subject.look_id`, else the subject's first locked look; none → no row). The snapshot carries the rows as `shotLooks` (`id` = `shot_id:subject_id`; rows of soft-deleted subjects left out) and the video card draws the subjects' initials as its reference avatars.
`dialogue_line(id, scene_id, shot_id NULL, speaker_subject_id → subject, order_key, text, parenthetical)` — created with `subject` (slice 2); every speaker is a character subject. Records what extraction produced; after a scene is split, `ShotSpec.dialogue` is the source of truth (DL-33).

### node (canvas)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| type | TEXT | `studio` (Studio library only, 16 §4), `idea`, `script`, `elements` (one per project, `elements:root`, holds every subject's card, DL-70; since migration 0005), `sheet` (legacy: still allowed by the CHECK, never created, left out of the snapshot), `scenes`, `shots` (one per scene on the root canvas; its `shot_video` cards sit on it, W22), `film`, `editor` (CHECK since migration 0002; one each, `film:root` / `editor:root`, ensured `ready` once the project has a Shots node, no film table, W27). `style` and `shot` rows were removed by 0002 and the CHECK rejects them |
| canvas | TEXT | `root`; no `scene:<sceneId>` canvas exists after migration 0002 |
| ref_id | TEXT NULL | subject id / scene id |
| idem_key | TEXT UNIQUE | node-first dedupe, e.g. `scenes:<scriptVersionId>`, `shots:<sceneId>` |
| state | TEXT | `preparing` \| `working` \| `ready` \| `failed` \| `interrupted` \| `paused`. The design shows no node `paused` (W4): whether the node state stays is Unspecified (Q5) |
| state_reason_json | TEXT NULL | `{code, message, retryable}` |
| approval | TEXT | `none` \| `approved` \| `locked` |
| x, y | REAL | position |
| created_at, updated_at | INTEGER | |

### card
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| node_id | TEXT FK | |
| kind | TEXT | `sheet` \| `sheet_companion` (an extension version of a look, file `sheet_extend_vNN.png`; never the look's main sheet, DL-98 (3)) \| `shot_video` \| `studio` as the design shows (W24); `keyframe_start` \| `keyframe_end` stay: a shot's optional start/end image cards, made with the image model and approved like a take, sent as the first/last frame of the video request (V14-T01, Q1 answered) (Studio library, 16 §4; look_id/shot_id null) |
| look_id / shot_id | TEXT NULL | exactly one set by kind |
| selected_take_id | TEXT NULL | |
| current_take_id | TEXT NULL | latest take (drives badge) |
| take_count | INTEGER | denormalized |
| deleted_at | INTEGER NULL | |
UNIQUE(kind, shot_id), UNIQUE(kind, look_id) where not deleted.

### take
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| card_id | TEXT FK | |
| number | INTEGER | T01… per card; UNIQUE(card_id, number) |
| variant_index | INTEGER | DL-16 |
| kind | TEXT | `draft` \| `final` \| `standard` |
| parent_take_id | TEXT NULL | final → its draft |
| model_id, provider | TEXT NULL | NULL = imported take (output asset `origin='imported'`, no attempts; [04](04-state-machines.md)) |
| request_json | TEXT | full `GenerationRequest` snapshot: formatted prompt, prompt before rewrite, ShotSpec, refs (with roles & asset IDs/identity IDs), settings, skills (name@version+sha), seed if supported |
| status | TEXT | mirrors current attempt state ([04](04-state-machines.md)) |
| output_asset_id | TEXT NULL | |
| end_state_json | TEXT NULL | DL-119: `TakeEndState {pose 1–200, position 1–200, light 1–200, props string(1–120)[] ≤ 10, source 'user'\|'claude'}` (`TakeEndStateSchema` in `packages/schema/src/end-state.ts`); only a `shot_video` take with a ready video has one; written by `take.setEndState` / `take.writeEndState`; NULL = none; one forward migration adds the column |
| review_json | TEXT NULL | DL-117: `ReviewRecord {review: TakeReview\|null, qc: QcReport\|null, fixRound: {roundId, recheck: 'pending'\|'done'}\|null}` (`ReviewRecordSchema` in `packages/schema/src/review.ts`; read and written by `readReviewRecord` / `writeReviewRecord` in `packages/core/src/review/record.ts`). `TakeReview {scores: Record<axis, 1–5>, pass, issues, summary}`; axes `identity, action, camera, look, technical`; pass when every score ≥ `RUBRIC_PASS_LINE` (3); the rubric is universal (the same for every video type, so `custom` gets it). `QcReport {findings[{check, severity, atSec?, detail}], sheetAssetId, stripAssetIds}`. NULL until a review or QC runs; no migration (nothing wrote the column before) |
| reject_reason | TEXT NULL | `face` \| `action` \| `camera` \| `lighting` \| `voice` \| `other` + note |
| approved_at | INTEGER NULL | |
| usage_json | TEXT NULL | provider-reported only (DL-17) |
| favorite | INTEGER (bool) | default 0; set by the Studio (DL-45) |
| created_at, finished_at | INTEGER | |
| deleted_at | INTEGER NULL | |

### attempt
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| take_id | TEXT FK | |
| number | INTEGER | 1..n, UNIQUE(take_id, number) |
| trigger | TEXT | `user` \| `auto_retry` \| `resume` |
| state | TEXT | `waiting` \| `submitting` \| `generating` \| `downloading` \| `ready` \| `failed` \| `paused` \| `unknown` \| `cancelled` \| `lost` |
| pause_reason | TEXT NULL | `offline` \| `provider_paused` \| `disk_full` \| `blocked_chain` \| `limiter` |
| request_json | TEXT NULL | only if edited vs take (Submit with changes) |
| error_json | TEXT NULL | normalized `KineError` + provider code/message |
| auto_retry_count | INTEGER | ≤3 |
| next_retry_at | INTEGER NULL | |
| created_at, submitted_at, finished_at | INTEGER | |

### job (provider task)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| attempt_id | TEXT UNIQUE FK | one job per attempt |
| provider, model_id | TEXT | |
| idem_key | TEXT UNIQUE | ULID, written **before** HTTP submit; sent as `external_task_id` where supported (Kling) |
| provider_job_id | TEXT NULL | null while submitting / unknown |
| mode | TEXT | `async` \| `sync` |
| provider_status | TEXT NULL | raw status string |
| submit_started_at | INTEGER | reconcile window |
| expected_done_at | INTEGER NULL | from duration model |
| next_poll_at | INTEGER NULL | |
| result_url_expires_at | INTEGER NULL | URL itself kept in memory only, never in events |
| provider_expires_at | INTEGER NULL | e.g. draft task 14 days |
| poll_count | INTEGER | |
| terminal | INTEGER (bool) | |

### asset
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| kind | TEXT | `image` \| `video` \| `audio` \| `text` |
| role | TEXT | `sheet`, `keyframe`, `take`, `voice_ref`, `import`, `proxy`, `poster`, `frame_sample`, `export` |
| rel_path | TEXT UNIQUE | relative to project root |
| state | TEXT | `pending` \| `downloading` \| `ready` \| `failed` \| `lost` \| `deleted` |
| origin | TEXT | `generated` \| `imported` \| `derived` |
| parent_asset_id | TEXT NULL | proxy/poster/frame → original |
| mime, codec, container | TEXT NULL | |
| width, height, duration_ms, fps | NUMERIC NULL | |
| size_bytes | INTEGER NULL | |
| sha256 | TEXT NULL | |
| bytes_done | INTEGER NULL | download progress |
| created_at | INTEGER | |

### credit_entry (V12, DL-118)
Rights and credits ledger, one row per entry the user stored (migration V12-T06).

| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| kind | TEXT | `model`\|`asset`\|`music`\|`voice`\|`font`\|`other` |
| name | TEXT | 1–200 |
| source, licence | TEXT NULL | each ≤ 300; no licence text or URL is invented, a model's licence stays null until the user writes it |
| ownership | TEXT | `user_owned`\|`third_party`\|`generated` |
| asset_id | TEXT NULL FK asset | |
| model_id | TEXT NULL | |
| cleared | INTEGER | 0/1; 1 = the user confirms the entry crosses none of the rights red lines (no copied characters, no logos, no copied melodies; fixed text in `packages/core/src/credits/red-lines.ts`) |
| note | TEXT NULL | ≤ 500 |
| created_at, updated_at | INTEGER | |

`credits.ledger` (03) adds derived rows that are not stored: one per distinct `take.model_id` + provider (kind `model`, ownership `generated`) and one per `asset` with origin `imported` (kind `asset`, ownership `user_owned`). A derived row becomes stored on its first `credits.upsert`. Code: `readCreditsLedger` in `packages/core/src/credits/ledger.ts`; schema `packages/schema/src/credits.ts`.

### studio_submission (Studio library only, DL-41)
One row per Studio submit: prompt, enhancement state, options, attachments. Columns and indexes: [16 §4](16-studio.md#4-data-studio-library-dl-41). Lives in the Studio library's `project.db`; projects never write it (the table exists in every project.db because the schema is shared).

### Other project tables
| Table | Columns (key) | Purpose |
|---|---|---|
| `llm_run` | id, node_id, step, backend (`claude-cli`, …), backend_version, model, status, input_hash, skills_json, lessons_json (DL-100), session_id, result_rel_path, error_json, cost_estimate_usd (CLI-reported estimate, labelled as such), started_at, finished_at, attempt | Every LLM call, any backend ([08](08-llm-backends.md)) |
| `brain_session` | id, backend, native_id, model, effort, backend_version, pack_hash, est_tokens, turns, state (`warm`\|`stale`\|`reset`), created_at, last_turn_at; at most one live row | The film's one warm session (DL-135, [18](18-film-brain.md) §4.2) |
| `brain_turn` | id, session_id (NULL for a `replay` turn), run_id, step, role (`user`\|`assistant`), content_rel_path (`context/brain/<session>/<n>.json`), input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, created_at; append-only | The film's turn journal (DL-135) |
| `llm_run` additions (DL-135) | context_mode (`session`\|`replay`\|`fresh`), input_tokens, output_tokens, cache_read_tokens, cache_write_tokens (null when the backend reports none) | Token meter ([18](18-film-brain.md) §4.6) |
| `film_context_rev` | id, rel_path (`context/history/NNN.md`), source (`llm`\|`user`), created_at | film.md history |
| `guide_rev` | id, rel_path (`context/guide-history/NNN.md`), source (`template`\|`llm`\|`user`), created_at | film guide history (DL-97) |
| `lesson` | id, take_id, text (one imperative sentence ≤ 25 words), status (`proposed`\|`approved`\|`dismissed`\|`retired`), category, scope_kind (`film`\|`subject`\|`look`\|`model`\|`card_kind`), scope_id, model_id, card_kind, evidence_count, applied_count, regress_count, created_at, updated_at, last_applied_at (DL-100) | Retrieved per run by scope, at most 5 / ~150 words; never written to film.md (DL-100) |
| `issue` | id, take_id, card_kind, model_id, subject_ids_json, category, severity, description, fix_instruction, likely_cause (`prompt`\|`reference`\|`model_limit`\|`random`), source (`user`\|`inspect`\|`review`; `review` is written by `take.review`, DL-117), note, pin_json, resolved_by_take_id, lesson_id, created_at (DL-99) | One reported or found problem on a take |
| `skill_use` | id, owner_type (`take`\|`llm_run`), owner_id, skill_name, scope, version, sha256, mode (`rewrite`\|`append`\|`system`) | Provenance |
| `project_skill_version` | name, version, sha256, rel_path, created_at, renamed_from NULL; PK(name, version) | Project-scope skill history ([11](11-skills.md)); `renamed_from` set on the first version under a new name |
| `event` | seq INTEGER PK AUTOINCREMENT, ts, type, entity_id, payload_json, command_id NULL | Resumable stream ([03](03-api-contract.md)) |
| `command_log` | command_id PK, client_id, type, received_at, result_json | Idempotent command replay (kept 7 days) |
| `export_job` | id, kind (`clips`\|`edl`\|`fcpxml`), params_json, state (`queued`\|`running`\|`done`\|`failed`\|`cancelled`), progress (0–100), out_dir NULL (the picked destination, DL-101), tmp_rel_path (render folder `tmp/export-<id>`), out_rel_path NULL (the absolute delivered folder, A-V16-T09-1), error_json NULL, created_at, updated_at, finished_at NULL | Export progress (persisted `export.updated`) |
| `kv` | key PK, value_json | small project flags |

## 4. `app.db` tables

| Table | Columns | Notes |
|---|---|---|
| `projects` | id, kind (`project` \| `studio`, default `project`; one `studio` row — DL-41), name, abs_path, last_opened_at, thumbnail_rel, progress_json (approved/total cached), paused_reason, missing (bool) | Home screen |
| `credentials` | provider, kind (`api_key` \| `access_key` \| `secret_key`), ciphertext BLOB, last4, status (`untested`\|`valid`\|`invalid`\|`quota`), tested_at, PK(provider, kind) | `safeStorage` ciphertext only ([12](12-security.md)) |
| `settings` | key PK, value_json | app defaults, projects root, storage limits, CLI path override |
| `provider_settings` | provider, family (e.g. `seedance`, `seedream`), concurrency, account_tier, enabled; PK(provider, family) | DL-08 (one documented maximum per family) |
| `model_lesson` | id, model_id, text, source_project_id, source_lesson_id, enabled, created_at, updated_at | PL-51, DL-100 (5): an app-wide lesson promoted by hand from an approved model-scoped film lesson; joins retrieval for that model only in films with `settings.lessons.useAppLessons` on, under the same cap of 5 / ~150 words; never written to film.md |
| `skill_version` | name, version, sha256, rel_path, created_at, renamed_from NULL; PK(name, version) | App-scope skill history |
| `skill_index` | id (hash of real path), source, plugin_name NULL, name, description, path, sha256, mtime, relevance (`pending`\|`relevant`\|`hidden`), reason, triaged_sha, override (`show`\|`hide`\|NULL), triaged_at | Index of the user's Claude Code skills; no bodies (DL-137, [18](18-film-brain.md) §6) |
| `event` / `command_log` | as project | app stream (keys, CLI status, connectivity, registry) |

## 5. Indexes

| Table | Index | Serves |
|---|---|---|
| scene | `(order_key)` | ordered list |
| shot | `(scene_id, order_key)` | shots canvas, resume order |
| card | `(node_id)`, `(shot_id)`, `(look_id)` | node render, lookup |
| take | `(card_id, number)`, `(card_id, created_at)` | take strip |
| take | partial `(status) WHERE status NOT IN ('ready','failed','cancelled','lost')` | resume |
| attempt | `(take_id, number)`; partial `(state) WHERE state IN ('waiting','submitting','generating','downloading','paused','unknown')` | tracker boot |
| job | partial `(provider, next_poll_at) WHERE terminal=0` | pollers |
| job | `(provider_job_id)` | reconcile |
| asset | `(parent_asset_id, role)`, `(role, state)` | proxies, cleanup |
| event | PK seq (implicit) | replay |
| llm_run | `(node_id, started_at)` | node detail |
| identity | UNIQUE `(look_id, provider, kind)` | auto-attach |
| skill_use | `(owner_type, owner_id)` | take/run provenance |

## 6. Scale assumptions (2-hour film)

| Entity | Count | Row size | Note |
|---|---|---|---|
| scenes | 60–120 | <2 KB | |
| shots | 500–1,500 | ~4 KB (spec + settings) | |
| takes | 1,500–4,500 | ~6 KB (request snapshot) | ≤30 MB total |
| attempts | ~2× takes | <1 KB | |
| assets | ~5× takes (orig, proxy, poster, frames, sidecar not tracked) | <0.5 KB | |
| events | compacted to last 100k rows or 30 days | <0.5 KB | older → `stream.reset` |

## 7. Migrations

| Rule | Decision |
|---|---|
| Tooling | `drizzle-kit generate` produces SQL; shipped in `extraResources/migrations/{app,project}` (outside asar) and applied with `migrate(db, { migrationsFolder })` (sync). https://unpkg.com/drizzle-orm@0.45.4/better-sqlite3/migrator.d.ts |
| When | `app.db` at engine start; `project.db` at project open, before any read |
| Safety | Before migrating a project: `VACUUM INTO 'project.db.bak-v<from>'`; keep last 2 backups |
| Forward-only | No down migrations. A project with `schema_version` newer than the app opens read-only with a banner "Update Kine" |
| Data migrations | Plain TS functions run in the same transaction after SQL, keyed by migration tag |
| Tests | Each migration has a fixture DB at previous version → migrate → zod-validate all JSON columns |
| Foreign keys | `openSqlite` sets `foreign_keys = ON`, and drizzle runs all pending migrations in one transaction where `PRAGMA foreign_keys` is a no-op, so a table rebuild's `DROP TABLE` would fail on `no action` children or cascade-delete `cascade` children. `runMigrations` therefore sets `foreign_keys = OFF` outside the transaction, runs `migrate()`, runs `PRAGMA foreign_key_check` and restores the pragma (https://www.sqlite.org/pragma.html#pragma_foreign_keys, https://www.sqlite.org/lang_altertable.html#otheralter). drizzle has already committed when the check runs, so on any violation the runner restores the file itself before throwing: with `from > 0` it closes the handle, copies `<file>.bak-v<from>` back and deletes `-wal`/`-shm`; with `from = 0` (no user data) it closes the handle and deletes the new file. Without a `backup` option (unit tests only) it throws "not restored". |
| Migration list (project.db) | `0000` base tables; `0001` subject, look, identity, scene_subject, shot_look, dialogue_line; `0002` (v3, S2-T05): `node` rebuilt (type CHECK: idea, script, sheet, scenes, shots, film, editor, studio), cards of `shot` nodes re-pointed to their scene's Shots node, `style` and `shot` rows dropped, default node positions moved to the W8 columns, `scene.script_version_id` / `scene.text` / `scene_subject.look_id` added, `scene.approved_at` backfilled for scenes with a Shots node and their `scene_subject.look_id` frozen to the first locked look by `look.id`. Scenes approved only through the old list approval (no Shots node) are not backfilled; `0003` (v4, S5-T02): `card` rebuilt (`card_kind_check` adds `studio`, every project), `studio_submission` table + indexes, `take.favorite INTEGER NOT NULL DEFAULT 0` + partial index (16 §4); `0004` (DL-69) current script version pointer; `0005` (DL-70): `node` rebuilt with the type CHECK adding `elements` (no data converted). app.db: `0001` (v2) adds `projects.kind TEXT NOT NULL DEFAULT 'project'`. |

## Open items

| # | Item |
|---|---|
| D-1 | Event compaction thresholds (100k / 30 days) to be tuned with the seeded perf project. |
| D-2 | Whether `request_json` snapshots should be content-addressed (dedupe identical refs lists) if DB > 100 MB in perf test. |
| D-3 | `llm_run.status` = `running \| succeeded \| failed \| interrupted \| cancelled` (task 1.21, Q-1-98); one row per backend call (the invalid-output retry is attempt 2). |
