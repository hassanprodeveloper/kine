# 03 — API contract

One API for every client (V1 desktop renderer, V2 mobile). Defined once in `@kine/schema` with zod. Transport-agnostic.

## 1. Message kinds

| Kind | Direction | Purpose |
|---|---|---|
| `command` | client → engine | Mutates state. Idempotent by `commandId`. Produces events. |
| `query` | client → engine | Reads a snapshot. No side effects. |
| `subscribe` / `unsubscribe` | client → engine | Join a stream (`app` or `project:<id>`) from `afterSeq`. |
| `result` | engine → client | Reply to a command/query (correlated by `id`). |
| `frame` | engine → client | Batch of events for one stream (≤ every 250 ms). |

```ts
// packages/schema/src/envelope.ts (shape, not code to copy)
Envelope =
 | { kind:'command', id: ULID, clientId: string, stream:'app'|`project:${ULID}`, type: CommandType, payload: unknown, sentAt: number }
 | { kind:'query',   id: ULID, clientId: string, stream, type: QueryType, payload }
 | { kind:'subscribe', id: ULID, stream, afterSeq: number | null }
 | { kind:'result', id: ULID, ok: true, data } | { kind:'result', id, ok:false, error: KineError }
 | { kind:'frame', stream, fromSeq: number, toSeq: number, events: Event[] }
 | { kind:'stream.reset', stream, reason:'compacted'|'schema' }   // client must re-query snapshot
```

Rules:

- Engine validates every inbound envelope + payload with zod (renderer is untrusted). Invalid → `result{ok:false, error:{code:'invalid_request'}}`.
- `commandId` replay: if already in `command_log`, return the stored result, emit nothing.
- `clientId` is required; V1 has one client `local-desktop` with permission `*`. Handlers get `ctx = { client, commandId, now }` (V2-5).
- Payload size cap 4 MB per message (script paste is the largest; scripts > 4 MB are rejected with a clear error).

## 2. Events

```ts
Event = { seq: number, ts: number, type: EventType, entityId: string, data: unknown, causedBy?: ULID }
```

| Rule | Decision |
|---|---|
| Sequence | Per stream, monotonically increasing `seq` from the `event` table (AUTOINCREMENT). |
| Persisted vs volatile | Entity changes are persisted (replayable). Pure progress ticks (`download.progress`, `llm.progress`) are **volatile**: sent in frames with `seq: 0`, never stored, never replayed. |
| Granularity | Events carry the **changed fields** of one entity (patch), never the whole project. |
| Batching | Engine collects events per stream; flushes a `frame` at most every 250 ms (or immediately for command-caused events of the caller, to keep UI responsive). |
| Ordering | Within a frame, events are in seq order; renderer applies a frame in **one** store update. |
| Provider raw data | Never in events (no URLs, no raw responses, no keys). |

### Event catalogue

| Type | Data (patch) | Persisted |
|---|---|---|
| `project.updated` | name, settings, style, brief, styleLock, paused_reason | ✓ |
| `node.upserted` / `node.removed` | node row fields | ✓ |
| `script.version.added` / `script.approved` | id, version, approved_at | ✓ |
| `subject.upserted` / `subject.removed` | fields | ✓ |
| `look.upserted` | fields incl. locked_sheet_asset_id | ✓ |
| `look.removed` | `{id, subjectId}` (DL-80) | ✓ |
| `identity.updated` | status, external_id (IDs are not secrets) | ✓ |
| `scene.upserted` / `scene.removed` / `scene.reordered` | fields / order_key | ✓ |
| `shot.upserted` / `shot.removed` / `shot.reordered` | fields | ✓ |
| `card.upserted` | selected/current take, take_count | ✓ |
| `take.upserted` | status, kind, output_asset_id, approved_at, review, usage, favorite (Studio) | ✓ |
| `studio.updated` | Studio submission: enhanceState, enhanceNote, enhancedPrompt, deletedAt ([16 §8](16-studio.md#8-api-additions-03)) | ✓ |
| `attempt.updated` | state, pause_reason, error (normalized), submitted_at, finished_at, providerStatus (provider's status string only, e.g. `queued`/`running`; never URLs or bodies — DL-45/16 §5) | ✓ |
| `asset.updated` | state, mime, dims, duration | ✓ |
| `llm.run.updated` | step, status, error | ✓ |
| `settings.updated` (app) | changed keys with their new values (`settings.update`, `onboarding.complete`, `llm.setPath`); never `llm.status`/`tracker.latencyEwma` (own events) | ✓ |
| `provider.status` (app) | provider, state (`ok`\|`paused`), reason | ✓ |
| `connectivity.changed` (app) | device online, per-target reachability | ✓ |
| `app.updateAvailable` (app) | `{version, url, prerelease, publishedAt}` from the public GitHub Releases check (DL-30, V15-T02); sent once per newer version | ✓ |
| `llm.status` (app) | backend, installed, version, compatibility (`ok`\|`outdated`, 08 §1 version rule and capability probe; `missingFlags[]` when outdated), auth (`signed_in`\|`signed_out`\|`limited`\|`not_required`), authMethod (08 §2 `auth status` values), loginExpiresAt + loginExpiresSoon (08 §2 expiry warning, < 10 days), resetAt, isDefault | ✓ |
| `notification.raised` | kind (`drafts_ready`, `export_done`, `paused`), title, body, target `{projectId, nodeId?, sceneId?}`; engine forwards it to main over host RPC `notify` | ✓ |
| `download.progress` | assetId, bytesDone, bytesTotal | volatile |
| `llm.progress` | runId, phase | volatile |
| `llm.usageLimits` (app) | `LlmUsageLimits` (DL-81) | ✓ |
| `export.progress` | exportId, pct | volatile |
| `idea.upserted` | idea row fields (changed only) | ✓ |
| `export.updated` | exportId, state, progress, out_rel_path, error | ✓ |
| `lesson.upserted` | lesson row fields, changed only (status `proposed`\|`approved`\|`dismissed`\|`retired`; `LessonUpsertedSchema` in `packages/schema/src/events/lesson.ts`); emitted by every lesson write: `lesson.approve`, `dismiss`, `setEnabled`, `update`, a proposal or merge from `take.analyzeIssue` / `issue.remember`, and the auto-retire in `take.analyzeIssue` (DL-100, DL-110) | ✓ |
| `catalog.updated` (app) | per-model health (`ok`\|`retired`, successor) | ✓ |
| `stage.updated` | `{projectId, stage, subjectId, status, previousStatus, reason?}`; a stage record was written or moved (`previousStatus` null for a new row; `reason`: `invalidated`, `reopened`, `user` or `engine`; `entityId` is the stage record id; `StageUpdatedSchema` in `packages/schema/src/events/stage.ts`) | ✓ |
| `scene.reopened` | projectId, sceneId, invalidatedCount | ✓ |

Events added 2026-11-28 (Phase 1 rulings): `idea.upserted`, `export.updated`, `lesson.upserted`, `catalog.updated`, following the `<entity>.upserted` pattern.

Events added 2026-12-03 (DL-107, DL-109): `stage.updated` (`StageUpdatedSchema` in `packages/schema/src/events/stage.ts`), `scene.reopened` (`SceneReopenedSchema` in `packages/schema/src/events/scene.ts`). `stage.invalidated` is retired (V2-T12): it stays registered so stored logs still parse and nothing emits it.

## 3. Commands (V1 catalogue)

Naming: `<namespace>.<verb>`. Each has a zod payload + zod result in `packages/schema/src/commands/<namespace>.ts`.

| Namespace | Commands |
|---|---|
| `app` | `settings.update`, `onboarding.complete`, `app.revealDataFolder` (host RPC `shell.revealPath`, DL-95), `app.pickDirectory` → `{path\|null}` (engine → host RPC `dialog.openDirectory`; renderer never calls main directly) |
| `llm` | `llm.detect {backend?}`, `llm.test {backend?}`, `llm.openLogin {backend?}`, `llm.setPath {backend?, path}` (omitted `backend` = the default backend; unregistered id → `invalid_request`, DL-47), `llm.setDefault {backend}`, `llm.updateSettings {backend, settings}` |
| `provider` | `provider.saveKey`, `provider.testKey`, `provider.removeKey`, `provider.updateSettings {provider, family, concurrency?, accountTier?, enabled?}` → `{}` (V14-T09; `concurrency` is a positive integer, above a non-null manifest `concurrencyMax` for the family → `invalid_request`, null max accepts any; the tracker limiter pools slots per family from the stored value, else `concurrencyDefault`; `provider.list` rows carry `settings` per family), `provider.resume {provider}` → `{status, testedAt, released}` \| `{paused:'offline'}` (re-tests the saved key; a `valid` key releases that provider's waiting attempts, PV4), `provider.testAndSave {provider, value}` → `{status:'valid'\|'quota', last4, testedAt}` \| `{paused:'offline'}` (tests the pasted key in memory and stores it only when `valid` or `quota`; any other outcome stores nothing, keeps an existing key and refuses with the provider-named message; the key is in the payload only). While offline `provider.testKey`, `testAndSave` and `resume` return `{paused:'offline'}` and change no stored status (PV6, O6) |
| `film` | `film.updateBrief {brief, applyStyle}`, `film.updateGuide {markdown}`, `film.writeGuide` (LLM, queued by core) (DL-97) |
| `project` | `project.create {name, brief?, defaultVideoModel?, videoType?, preferences?}` (DL-97, DL-111; `videoType` default `custom`), `project.setPreferences {fields?, custom?, profileOverrides?}` → `{}`, `project.setVideoType {videoType}` → `{invalidatedCount}`, `project.setBenchmark {learn, avoid}` → `{}` (DL-111; each text trimmed, ≤ 2000 characters, both empty clears the note; all four `meta {riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none'}`, each emits `project.updated` with the changed fields), `project.open`, `project.close`, `project.rename`, `project.trash`, `project.import {}` → `{projectId}|null` and `project.locate {projectId}` → `{ok}` (V16-T10, DL-96: the engine asks the host for the folder; refused with a reason when project.db is newer, a `rel_path` leaves the root or JSON is invalid; a film id already registered is not registered twice; locate needs the same film id; both `meta` safe, spend `none`), `project.exportFolder {projectId, destination?}` → `{path}` (V16-T05; `meta` safe, spend `none`), `project.resume {projectId}` → `{resumed}` (V13-T13: app stream, the film must be open; restarts `paused` attempts and `waiting` attempts held by a pause reason, in script order; a still-paused provider keeps its attempts; ready and approved takes untouched; `meta` spend `none`, approval required), `project.setDraftDefault {draftFirst: boolean}` → `{}` (DL-115; sets `ProjectSettings.draftDefault`; `meta {riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none'}`; in `packages/core/src/commands/project/set-draft-default.ts`), `project.updateSettings {projectId, patch}` (e.g. autoDraftReview, DL-10; timelineFps; dialogueLanguage) |
| `idea` | `idea.update {ideaId?, premise}` (no `ideaId` creates the node and row) → `{ideaId, nodeId}`, `idea.expand {ideaId, skills?}` → `{ideaId, nodeId}`, `idea.skip {ideaId?}` → `{scriptNodeId}` (V14-T05) |
| `script` | `script.paste`, `script.generate {ideaId, skills?}` → `{versionId}` (runs step `script.write`), `script.edit`, `script.approve`, `script.duplicate` (`{versionId}` → `{versionId}`, DL-69) |
| `subject` | `subject.create`, `subject.update` (DL-115: `fields` also accepts the design keys of `DESIGN_FIELDS`, 02 `subject`; a change to any design or extraction field marks the `shot:shot` stage `needs_review` for shots whose `shot_look` names an affected look, `invalidateForLook`), `subject.delete` (refused `locked`, "Used by N approved scene(s)", when an approved scene uses the subject as a character, prop or location; U30), `look.create`, `look.update` (DL-115: both take `variantKind?: 'outfit'|'age'|'condition'|null`; `look.update` changing `description` or `variantKind` invalidates like `subject.update`; `look.setVoiceRef` does too), `look.delete {lookId}` (DL-80: refused `locked` while a shot or approved scene uses the look, refused `invalid_request` for a subject's last look (DL-84 (3): no `default` look); deletes its identity rows and the look, soft-deletes its sheet card; files stay), `look.lock {action:'lock'|'unlock'}` (one command; unlock refused while a shot or an approved scene uses the look, W14), `look.setCrops {lookId, crops: {front, back, headshot}}` → `{lookId}` (V14-T03; each box `{x, y, w, h}` as fractions of the locked sheet, inside the image; refused `invalid_request` for an unknown or unlocked look; emits `look.upserted` with `panel_crops`), `look.registerIdentity`, `look.setVoiceRef {lookId, path} | {lookId, recordingBase64}` → `{lookId, assetId, durationSec}` (V14-T04: character looks only; any container ffmpeg reads, converted to WAV, refused outside 2–15 s; stored as `voice_ref_vNN.wav`, the look's `voice_ref_asset_id` points at the newest; emits `asset.updated` and `look.upserted`), `look.rerender {lookId}` (stale or uploaded character sheet → derived look with a fresh Seedream sheet, so it can be registered at lock; G-4, slice 2) |
| `sheet` | DL-98: `sheet.inspect {lookId, takeId}` (Claude), `sheet.revise {lookId, instruction, fromTakeId?, issueIds?, mode: revise\|extend}` (DL-115: without `fromTakeId` the source is the take whose output is `look.locked_sheet_asset_id`, else `invalid_request` prefix `not_locked:`; the design card stays in the prompt unchanged; the result is a new take with `parent_take_id` = source; nothing is relocked, dependents become `needs_review` only when the user relocks via `look.lock` replace, which calls `invalidateForLook`); `look.lock` relock in use with `confirm: true`. `sheet.upload`, `sheet.generate` (→ card.generate). S4-T03, S4-T04: `sheet.writePrompt` (Claude writes the sheet prompt, W12; takes `lookId, referenceAssetIds, skillIds, description, modelId`, the typed description replaces the stored one in the step input) and `sheet.generate {draft?, lookId, description, referenceAssetIds, skillIds, modelId, prompt}` makes the sheet of that variant (DL-85; `sheet.writePrompt` takes the same `lookId`); `sheet.upload {lookId, path}` sets that variant's sheet from one PNG/JPG (S4-T02, A-31; webp refused; DL-85). New variants come from `look.create` (DL-84) |
| `style` | `style.lock {imageAssetId, axes}` → `{version, invalidatedCount}` (DL-111; `riskClass: 'lock'`, reversible by locking again), `style.setPolicy {inAssetImages?, inVideoPrompts?}` → `{stylePolicy}` (at least one flag; merged into `style_policy_json`; emits `project.updated {stylePolicy}`), `style.derive {description?, imageAssetId?}` → `{axes}` (runs `look.derive`, stores nothing, emits nothing; others emit `project.updated` with the changed fields; `meta` safe, no approval, reversible, spend none except `style.lock` (`lock`, approval required, reversible, spend none)), `style.update`, `scene.styleOverride` (refused `locked` for an approved scene: its film look cannot change; U30; `subject.update` stays editable, it edits a subject shared across scenes) |
| `scene` | `scene.create`, `scene.update`, `scene.delete`, `scene.reorder`, `scene.approve {sceneId}` (S2-T09, W19: sets `scene.approved_at`, freezes `scene_subject.look_id` to the look used (A-6), reopenable with `scene.reopen` (DL-107), starts nothing; a repeat answers `outcome: 'already_approved'`, but after a reopen `scene.approve` re-approves: it sets `approved_at` again and relocks the look), `scene.generateVideos {sceneId}` → `{shotsNodeId, created}` (S2-T12, W20: refuses an unapproved scene with `not_approved` (carried by `preflight_failed`), node-first → shots node created `preparing`, a repeat answers `created: false` and starts nothing; on creation the `scene.splitShots` run starts after the transaction, 04 §3, S2-T13), `scene.reopen {sceneId, reason?}` (DL-107: `approved → reopened`, clears `scene.approved_at` (status back to `draft`), increments `stage_record.reopen_count` and sets `reopened_at`, lifts the `locked` refusals, marks every downstream stage record `needs_review`, keeps takes, finals and files, starts and spends nothing; emits `scene.reopened {projectId, sceneId, invalidatedCount}` and then one `stage.updated` per marked stage (`status: needs_review`, `reason: 'reopened'`); meta `riskClass: 'safe'`, `requiresApproval: false`, `reversible: true`; re-approval is `scene.approve`), `scene.resume {sceneId}` → `{resumed}` (V13-T13: `project.resume` for one scene), `scene.generateDrafts {sceneId}`, `scene.finalizeApproved {sceneId, resolution}`. `scene.editWithClaude {sceneId, request}` → `{editId, reply, changed}` (S4-T05, W18/R2: one `scene.edit` run may change slugline, summary, location, characters and their looks; refused `locked` on an approved scene; the exchange and the replaced values are stored in `kv` as `scene_edit:<sceneId>:<editId>` and the run in `llm_run`; starts no generation) and `scene.undoEdit {sceneId, editId}` → `{editId, restored}` (restores exactly the replaced values; refused `locked` once approved; a second undo of the same edit is `invalid_request`). There are no autopilot commands or events (W21). **Scene bible and plan (V6, DL-112):** `scene.setBible {sceneId, bible}` and `scene.setPlan {sceneId, plan}` (manual edits; `safe`, no approval, reversible, spend none), `scene.writeBible {sceneId}` and `scene.writePlan {sceneId}` (Claude steps `scene.bible`, `scene.plan`, 08; same meta as `scene.editWithClaude`; `writePlan` without a bible is refused `invalid_request` `no_bible:`), `scene.confirmPlan {sceneId}` (`riskClass: 'lock'`, `requiresApproval: true`, `reversible: true`, spend none; no plan → `invalid_request` `no_plan:`), `scene.reopenPlan {sceneId, reason?}` (`safe`, reversible; only a `confirmed` plan, else `invalid_request` `not_confirmed:`; moves `scene:plan` `confirmed → awaiting_confirmation` (reason `reopened`, bumps `reopen_count`) and marks `shot` stages with results `needs_review`; returns `{sceneId, invalidatedCount}`). None starts generation or spends credits. `scene.generateVideos` is refused `invalid_request` with prefix `plan_unconfirmed:` when the scene has a `scene:plan` row that is not `confirmed` or `skipped`; a scene with no plan row is not gated. Code: `packages/core/src/commands/scene/{set-bible,set-plan,write-bible,write-plan,confirm-plan,reopen-plan}.ts` (each exports `meta`), gate in `commands/scene/generate-videos.ts`. |
| `shot` | `shot.split` (LLM), `shot.writePrompts {sceneId}` → `{shotIds[]}` (LLM; fills `shot.spec_json` of every shot of the scene, never `prompt_override`), `shot.create`, `shot.update` (also `modelId`, `settings`, DL-93; `spec`: a whole ShotSpec replacing `spec_json`, V14-T10, refused `multi_cut:` on a multi-cut shot), `shot.updateMany {sceneId, modelId}` (DL-93), `shot.delete`, `shot.reorder`, `shot.setLook`, `shot.setChain`, `shot.dismissStaleChain {shotId}`, `shot.preflight`, `shot.check {shotId}` → `{runId}` (Claude pre-flight, step `preflight.check`, on press only; result `{ok, issues[]}` read with `llm.runResult`; V14-T10), `shot.setCuts {shotId, cuts: ShotCutInput[]}` → `{shotId, durationSec}` (DL-113; code: `command` in `packages/core/src/commands/shot/set-cuts.ts`; replaces all cuts in one transaction; the tiling rule of DL-105 (2) else `invalid_request` with prefix `cuts_tiling:`; `shot.duration_sec` = the last `endSec`, checked against the model's durations as `shot.update` does (`preflight_failed`); stage `shot:shot` → `needs_review` when its stage record is `draft`, `awaiting_confirmation` or `confirmed`; `cuts` needs at least one item; undoable; meta `{riskClass safe, requiresApproval false, reversible true, spend none}`). `shot.update` also takes `clearOverride: true` (sets `prompt_override` NULL; sent together with `prompt` it is refused `invalid_request`); `prompt` on a multi-cut shot is refused `invalid_request` with prefix `multi_cut:`; `durationSec` on a multi-cut shot moves the last cut's `endSec` and is refused `cuts_tiling:` when it would end at or before that cut's start. One-cut sync: on a one-cut shot `shot.create`, `shot.update`, `persistShots` and `shot.writePrompts` write the per-cut spec fields to cut 1 too; on a multi-cut shot the cuts are the source and `shot.writePrompts` writes the spec only |
| `card` | `card.createKeyframe {shotId, which: start\|end}` → `{cardId, created}` (V14-T01; `end` needs a model with last-frame support), `card.generate {draft?}` (DL-115: `draft` overrides `ProjectSettings.draftDefault` for this call; also a keyframe card: image model; new take(s); `variants`; intent dedupe, V2-T07: intent key = hash(subject, prompt, model, inputs) stored in `request_json.intentKey`; a repeated call while a take of that key is queued, running or ready, and not superseded by a later take with another key, returns those takes with `deduped: true` and spends nothing; `force: true` is a separate spend; `sheet.generate` and `shots.generateDrafts` follow the same rule), `card.cancel`, `card.delete` |
| `issue` / `lesson` | DL-99: `take.reportIssue {takeId, note, pin?}`, `take.analyzeIssue {issueId}` (Claude), `take.revise {fromTakeId, issueIds, withLessons, issueEdits?: [{issueId, note}]}` (`note` 1–500 chars, each id also in `issueIds`; core stores each note on `issue.note` in the same command before the work starts and the revise uses it; replaces `take.reviseAfterReject`; implements `attempt.retry {changes}`), Accept and Restore = `take.select {takeId}` (sets `current_take_id` and `selected_take_id`; `packages/core/src/commands/take/select.ts`, S20); query `take.issues {takeId}`, `take.reviseEstimate`. DL-100: `lesson.approve`, `lesson.dismiss`, `lesson.setEnabled`, `lesson.update {text}`, `issue.remember {issueId}`, `lesson.promoteToApp {lessonId}` → `{modelLessonId}` (PL-51: approved model-scoped lessons only, a repeat answers the same id), `lesson.setUseAppLessons {enabled}` (per-film opt-in `settings.lessons.useAppLessons`, default off); `lessons.list` also returns `useAppLessons`; query `lessons.list` |
| `take` | `take.select`, `take.approve {takeId}` (S4-T09: a `ready` take; sets `card.selected_take_id`, `take.approved_at`, `shot.approved_at`, `shot.status='approved'`; starts no job, attempt or take; a repeat answers `already_approved`), `take.reject {reason}`, `take.reroll`, `take.finalize {takeId, resolution?}` (DL-115: also on a ready sheet draft: creates a `final` take with `parent_take_id` = the draft, the same prompt, `SHEET_SIZE`, and the draft image as the primary reference) → `{takeId, draftTakeId, cardId, outcome}` (S4-T11, W25/A-8: an approved shot whose selected take is a ready draft; creates a `final` take with `parent_take_id` = the draft, submitted with the draft task id only (06 §3.1); when ready it becomes the selected take and the shot stays approved; a repeat answers `already_finalizing`), `shots.finalizeApproved {shotsNodeId}` → `{submitted: [{cardId, takeId}]}` (S4-T11: the same for every approved card of the Shots node), `take.delete`, `take.review` (Claude draft review), `take.useLastFrameAsNextStart`; `take.contentRewrite {takeId}` → `{runId}` (V14-T10, step `content.rewrite`; refused `invalid_request` unless the take's latest failed attempt is `content_rejected`; stores nothing and creates no take, attempt or job; the proposal `{spec, prompt, changeNote}` is read with `llm.runResult`, accepting it is `shot.update {shotId, spec, prompt}`; meta `{riskClass safe, requiresApproval false, reversible true, spend none}`) |
| `attempt` | `attempt.retry {asIs:true}` / `attempt.retry {changes}`, `attempt.confirmUnknown {action:'match'\|'resubmit'\|'abandon'\|'check', providerJobId?}` (`check` → `{state, result:'matched'\|'none'\|'ambiguous', candidates?}`) |
| `media` | `media.import {kind:'video'\|'image', role:'take'\|'reference', target:{cardId}\|{shotId}\|{lookId}, path?}` → `{assetId: string\|null, takeId?}` (V14-T06: copies untouched, ffprobe-checked, an undecodable file leaves nothing; a take is a ready `origin='imported'` take with `model_id` NULL and no attempt; a shot reference is appended to `ShotSpec.references`; no `path` = the engine opens the host file dialog, cancelled → `assetId: null`; a `{lookId}` target takes an image only and appends the asset id to `look.references_json`, V14-T18), `media.reveal {assetId}` |
| `shell` | `shell.openUrl {url}` (engine → host RPC `shell.openExternal`; main allows only the https host list of 12 §3 / Q-1-4) |
| `export` | `export.takes {scope: {kind:'project'}\|{kind:'scenes', sceneIds}\|{kind:'selection', cardIds}, format, destination?}` → `{exportId}` (format `mp4_h264`\|`mp4_h265`\|`mov_prores_422`\|`mov_prores_422_hq`), `export.timeline {format:'edl'\|'fcpxml', scope, destination?}` → `{exportId}`, `export.chooseDestination {}` → `{path\|null}` (engine → host RPC `dialog.chooseExportFolder {defaultPath}`; remembers the pick in app setting `lastExportDir`, DL-101), `export.retryDelivery {exportId, destination?}` → `{}` (delivers a job that failed at delivery again from its kept temp output), `export.cancel {exportId}` → `{}`, `export.reveal {exportId}` → `{}` (a done job's delivered folder, from `out_rel_path`, shown through host RPC `shell.revealPath`; A-V16-T03-1) — rendered in `tmp/export-<id>/`, delivered to the user's destination folder (DL-101; no `exports/<timestamp>` path). Code: `packages/schema/src/commands/export.ts` |
| `storage` | `storage.scan`, `storage.deleteUnselectedTakes {scope:'project'|'scene', id, dryRun}` → `{items:[{takeId, relPath, bytes}], bytes}` (dry run lists, moves nothing), `storage.purgeProxies {projectId, dryRun}` → `{items:[{assetId, relPath, bytes}], bytes}`, `storage.resolveOrphans {items:[{relPath, action:'trash'\|'adopt'}]}` |
| `skills` (11, DL-68) | `skill.save {name, previousName?, description, instructions}` (create, edit, rename; writes `SKILL.md`), `skill.duplicate {name}` (built-in → Yours copy, free name), `skill.delete {name}` (after the renderer's confirmation; OS trash), `skill.setEnabled {name, enabled}` (`skills.disabled`), `skill.import {path}` (one folder, 11 §4 checks), `skill.select {projectId?, targetId?, stepId, names: string[]}` (a picker's selection; no `projectId` = Home's `studio.refinePrompt`) |
| `context` | `filmContext.update`, `lesson.approve`, `lesson.dismiss` |
| `canvas` | `node.update {id, x, y}` (debounced 300 ms, undoable), `node.place {id, x, y, nodes: {id, w, h}[]}` (drag stop and first measure: core moves the node to the nearest free spot so no two nodes overlap and persists it, DL-74), `canvas.arrange {nodes: {id, w, h}[], edges: {from, to}[]}` (Tidy up: dagre left-to-right layout of every root-canvas node from the measured sizes and the drawn edges, all positions persisted in one transaction, one `node.upserted` per moved node, DL-74), `node.retry {id}` (04 §1 `failed`/`interrupted` → `working`: re-runs the node's work via a per-type starter, Q-1-111) |
| `history` | `undo {projectId}`, `redo {projectId}` → `{applied: string \| null, canUndo, canRedo}` (V14-T13; `applied` is the reverted or reapplied command type, null when the stack was empty; canvas + prompt edits; engine-side stacks per project session) |
| `studio` (Phase 3, DL-40…46) | `studio.generate`, `studio.preflight`, `studio.attach`, `studio.favorite`, `studio.rerun`, `studio.delete`, `studio.download` (contracts built: generate, attach, favorite, retry); queries `studio.history`, `studio.item`, `studio.models`. Payloads: [16 §8](16-studio.md#8-api-additions-03). Studio stream = `project:<studioLibraryId>` |

## 4. Queries

| Query | Returns |
|---|---|
| `app.snapshot` | settings, provider statuses (last4 only), CLI status, connectivity, `update` (latest available release or null, DL-30), `lastSeq` |
| `projects.list` | registry rows |
| `director.profiles {}` (app; DL-111) | `{profiles[]}`: every video-type profile file |
| `project.preferences {}` (project; DL-111) | `{videoType, profile (effective, overrides applied), fields (every input resolved with value and source), custom, benchmark, stylePolicy, styleLock}` |
| `style.candidates {}` (project; DL-111) | ready image assets newest first, at most 24: `{assets[{id, createdAt, width, height}]}` |
| `film.guide` | `{markdown, rev, source, state: basic\|writing\|ready}` (DL-97) |
| `project.snapshot` | project, nodes (root canvas), idea, subjects, looks, identities, scenes, style, lessons (every lesson row of the film, any status, creation order; `snapshot/lessons.ts`), `shots` (every shot row, in the `ShotSnapshotSchema` shape, by `scene_id, order_key, id`; S2-T04d), `cards`/`takes`/`attempts`: the root-canvas (sheet) cards with their takes and attempts (Q-2-42), then every scene's shot cards with their takes and attempts, filtered (card `deleted_at IS NULL`; take `deleted_at IS NULL`, whatever the card's; S2-T04d), `shotsCards: {[shotsNodeId]: cardId[]}` (W22: every `shot_video` card under `scene.shots_node_id` of its `shot.scene_id`, whether it sits on a legacy `shot` node or on the Shots node, in shot `order_key` order; a scene without a Shots node has no entry), `lastSeq` |
| `take.detail {takeId}` | full request snapshot, attempts with errors, usage, skill uses, `lessonsUsed` (`{id, text, scope}` of the lessons the run that wrote the prompt was given, empty when none; DL-100), file location (display path only), `contentRewrite` (latest `content.rewrite` proposal, if any) |
| `scene.detail {sceneId}` (project; S2-T08, W17) | everything the scene panel shows: `number` (from the folder name, `S005_night` gives 5; a folder without a number falls back to the scene's 1-based position by `order_key`), `name` (the slugline), `status` (`not_approved` \| `approved` \| `in_progress` \| `all_shots_approved`, 04 §6), `scriptVersionId` (nullable), `slugline`, `estDurationSec`, `characterCount`, `location`, `summary`, `text`, `characters`, `props` (each `{subjectId, name, lookUsed: {lookId, name, lockedAssetId, previewAssetId} \| null}`; look used = `scene_subject.look_id` when set, else the subject's first locked look by `ORDER BY look.id` (A-6; this locked-only rule is what `scene.approve` freezes and shot splits write); for display only, when neither exists `scene.detail` still returns the look whose sheet is the DL-89 preview (`lockedAssetId` null, `previewAssetId` set), and null when the subject has no ready sheet at all; DL-89), `filmLook` (read-only: the scene override when it has at least one field, else the project style; `overridden` is true when the override was used; then `lens`, `lighting`, `palette`, `filmLook`, `freeText`, each nullable), `approved`, `shotsNodeId` V6 adds `bible` (`SceneBible | null`), `plan` (`ScenePlan | null`) and `planStage` (status of the `scene:plan` row, null without one). |
| `scene.edits {sceneId}` (project; S4-T06, A-34, W18/R2) | the Edit with Claude exchanges of one scene, oldest first, read from the `kv` rows `scene.editWithClaude` wrote: `{edits: [{editId, request, reply, changed, undone}]}`; `changed` holds the S4-T05 field names; `undone` is true after `scene.undoEdit` |
| `script.versions {versionId?}` (project) | every `script_version` row `{id, version, source, sha256, createdAt, approvedAt, text?}`; `text` (read from `script/vNNN.md` inside the project root) only for the latest version, the approved version and the requested `versionId`, so one result stays under the 4 MB cap (Q-1-99, Q-1-102) |
| `card.quote {draft?}`, `sheet.quote {draft?}` (DL-115) | when the call would make a draft (`draft` or `draftDefault`; sheets also need an image model with a `size` param), two lines `Draft` and `Final`, else one |
| `sheet.promptPreview {lookId}` | `{prompt, modelId}` — editable default sheet prompt (template lives in core) |
| `sheet.probeUpload {path?}` | `{path, width, height, ok}` — header check of a picked PNG/JPG; without `path` the engine opens the host file dialog (`path` null on cancel; S4-T02, A-31) |
| `spend.summary {scope: project\|scene\|take, id}` | `{units: {tokens?, images?, seconds?}, costs: [{currency, amount}], takesCounted, takesWithoutUsage}`: sums of provider-reported `take.usage_json` (units `tokens`, `images`, `seconds`; cost only from `cost_<currency>` keys, never added across currencies); deleted takes excluded, takes with no usage counted in `takesWithoutUsage`; nothing estimated (DL-17) |
| `catalog.models` | all **visible** manifests (DL-36) + availability per saved key + health (`ok`\|`retired`, successor); a model listed in the setting `models.disabled` is not available (PV2) |
| `catalog.modelForm {modelId, context}` | resolved form schema for a card (defaults applied) |
| `export.formats {}` | `{formats:[{format, available, reason?}]}`: which export formats this computer can encode (10 §8 `checkEncoders`; no software fallback, so an unavailable one carries `reason`, Q-V16-2); `packages/schema/src/queries/export.ts` |
| `storage.usage {projectId}` | `{categories:{originals,imports,proxies,posters,exports,tmp,backups}, totalBytes, scenes:[{folderName,bytes}]}` (bytes on disk, 10 §11) |
| `storage.freeSpace {path?}` | `{path, freeBytes, totalBytes, writable}` (`path` = the folder measured; `fsPromises.statfs`: `bavail × bsize` and `blocks × bsize`, docs/research/2026-11-28/Q-4-7-Q-9-8.md; `writable` = a temp file can be created and removed in the folder or its nearest existing parent) |
| `provider.list` | `{providers: [{id, name, modelSummary, state:'connected'\|'paused'\|'rejected'\|'not_connected', reason:'quota_exhausted'\|'auth_invalid'\|null, last4, testedAt, waitingJobs, running, spend}]}`: one row per provider that has a key test (05 §Key tests). `state`: credential `valid` → connected, `quota` → paused, `invalid` → rejected (its new submits pause too), no key or `untested` → not_connected. `modelSummary` = the manifest display names joined by ", "; `waitingJobs` counts attempts with `pause_reason='provider_paused'`; `running` counts attempts in `submitting`, `generating` or `downloading`; `spend` is `null` unless an adapter reports it. No key or secret leaves the vault |
| `tracker.activity` | `{running}`: attempts in `submitting`, `generating` or `downloading` across the open projects and the studio library (status bar) |
| `tracker.running` (app; DL-83) | the same attempts as items grouped by project: `{groups: {projectId, projectName, items: {attemptId, kind, label, modelName, state, startedAt, target}[]}[]}` (running-generations menu) |
| `app.ping` | `{pong:true, at}` (`at` = engine epoch ms) — engine liveness (task 1.06, DL-47) |
| `skill.list` / `skill.selection` | `skill.list` → `{name, description, instructions, builtIn, enabled, addedAt}[]`, newest first (11 §4); `skill.selection {projectId?, targetId?, stepId}` → `{names: string[]}` as saved (disabled and missing names still listed; dropped only at run time) |
| `llm.run {id}` | step, prompts (no secrets), output |
| `llm.usageLimits` (app; DL-81) | the latest `LlmUsageLimits` from app settings, or null before the first reading |
| `llm.runResult {runId}` (project; A-V14-T10-1) | the parsed result file of one succeeded `llm_run` (path from `result_rel_path`, kept inside the project folder), or null when there is none |

## Operation metadata and readiness (DL-109)

Defined once here; built in V2. Core refuses a command file without `meta`.

| Term | Definition |
|---|---|
| `meta` | Static declaration on every command: `{riskClass, requiresApproval, reversible, spend}`. |
| `riskClass` | `safe` (no cost, no lock, undoable), `spend` (can use provider credits), `lock` (approves or locks an entity), `destructive` (deletes or overwrites user data). |
| `requiresApproval` | `true` when a human must confirm before the command runs (always true for `spend` with a non-zero quote, `lock` and `destructive`). Layer 1 has no auto-approval (DL-50). |
| `reversible` | `true` when undo/redo or a reopen restores the previous state. |
| `spend` | `none`, or `quote`: the operation has a matching `<op>.quote` query. |

Classification (V2-T01; every command file exports `meta`, checked by `packages/core/src/commands/meta.test.ts`):

| Class | Commands | Reason |
|---|---|---|
| `safe`, reversible | settings, onboarding, canvas/node edits, film/style/scene/shot/script/subject/look/skill/lesson edits, studio attach/favorite, llm.*, project create/open/close/rename, sheet.upload/writePrompt/inspect/revise, take.reportIssue/analyzeIssue/select | no credits, no lock; an edit or reopen restores the state (LLM runs use the user's CLI subscription) |
| `safe`, irreversible | `attempt.confirmUnknown` | resolves an unknown submit; cannot be taken back |
| `spend`, approval | `attempt.retry`, `node.retry`, `look.registerIdentity`, `provider.resume`, `scene.generateVideos`, `shots.finalizeApproved`, `take.finalize`, `take.revise`, `studio.generate` | can use provider credits; `spend: none` until a later card adds their quote |
| `spend`, `quote` | `card.generate`, `shots.generateDrafts`, `sheet.generate` | credits plus a `<op>.quote` query (V2-T06) |
| `lock` | `script.approve`, `take.approve` (irreversible); `scene.approve` (reversible by `scene.reopen`, DL-107); `look.lock` (reversible, unlock exists) | approves or locks an entity |
| `destructive` | `scene.delete`, `subject.delete`, `look.delete`, `skill.delete`, `provider.removeKey`; `project.trash` (reversible) | deletes user data or a key |

| Query | Returns |
|---|---|
| `project.stages` | The stage ledger as `stages[]` of `{stage, scope, status \| not_started, total, counts}` in the fixed order script → scenes → scene → shot; `status` is the most urgent one across the scope's records, `total` and `counts` the record count and its per-status split. |
| `project.next` | The actions available now, each operation `{command, scope, meta, blockedBy?: {stage, reason}}`; a blocked action names why (the missing or unconfirmed upstream stage: `script`, `scenes` or `scene`; a provider-readiness reason is not built). V6: a scene whose plan is unconfirmed has `scene.generateVideos` blocked by `{stage: 'plan', reason: 'Confirm this scene\'s plan first.'}` (`query` in `projectNext.ts`). |
| `shot.cuts` | `{shotId}` → `{cuts: ShotCut[]}` (DL-113; ordered by `ord`; no cut id). Read-only. Code: `query` in `packages/core/src/queries/shot-cuts.ts`; an unknown shot is `invalid_request`. |
| `shot.promptPreview` | `{shotId}` → `{source: 'override'\|'formatted', prompt, formatted, negative: string\|null, truncatedFields: string[], chars, maxChars, modelId, lint: PromptLintIssue[]}` (DL-113). `prompt` is what Generate sends (the override when non-empty, else `formatted`); `formatted` is the formatter output, always returned; `lint` is `lintPrompt` of `prompt` (05 §6a); a formatter result still too long returns as an error `too_long` issue, not thrown (V7-T14). Read-only, free. Code: `query` in `packages/core/src/queries/shot-prompt-preview.ts`. |
| `director.coverage` | `{}` → `{distinctMoves, minDistinctMoves: number\|null, warnings: [{code: 'few_moves'\|'no_hero', sequenceId: string\|null, message}]}` (V6, DL-112). Advisory and read-only. `distinctMoves` counts distinct `move` values over all scene plans (`static` excluded). `few_moves` (at least one coverage item exists) only when the effective profile's `checks` has `camera_variety`, `pacing.minDistinctMoves` is a number and `distinctMoves` is below it. `no_hero` is per sequence (the whole film is one implicit sequence with `sequenceId: null` until V5 builds `sequence`, DL-106) and only when `checks` has `hero_per_sequence` and no plan in it has a `signatureShot`. Code: `query` in `packages/core/src/queries/director-coverage.ts`, rules in `coverageLint` (`packages/core/src/lint/coverage.ts`). |
| `await.stage` | `{subject: {type, id}, stage, timeoutMs, until?}` → `{status}` (V2-T08, ST-08): long-poll on the stage ledger; resolves with the stage status once it is not `generating` or `not_started` (or is one of `until`), else `timeout`. `timeoutMs` is 1 to 60000. Stateless: it reads `stage_record`, so it works after an engine restart. |
| `<op>.quote` (`card.quote`, `shots.quote`, `sheet.quote`; V2-T06) | `{amount, unit, confidence: 'exact'\|'estimate'\|'unknown', items}`; read-only, never calls a provider. Demo manifests cost demo credits (`exact`); a real model without a sourced price fact returns `amount: null`, `unknown`, shown as "price unknown". |

Stage changes travel on `stage.updated {projectId, stage, subjectId, status, previousStatus, reason?}` (`StageUpdatedSchema` in `packages/schema/src/events/stage.ts`); `moveStage` (`packages/core/src/stages/repo.ts`) writes the row and emits one in the same transaction as the change that caused it, and emits nothing when the status and reason are unchanged. Invalidation (`packages/core/src/stages/invalidate.ts`) moves rows through it. `scene.reopen` (`packages/core/src/commands/scene/reopen.ts`, the `scene.reopened` emit after `invalidateForScene`) also emits `scene.reopened {projectId, sceneId, invalidatedCount}` before the stage events it caused. Both events are persisted and replayable like other entity events. Statuses are defined in 04 §"Stage ledger and invalidation".

Code locations (V2, file plus symbol): `project.stages` `projectStages.ts`, `project.next` `projectNext.ts`, `await.stage` `awaitStage.ts`, `card.quote` `card-quote.ts`, `shots.quote` `shots-quote.ts`, `sheet.quote` `sheet-quote.ts`, `storage.usage` `storage-usage.ts` (each exports `query`, all in `packages/core/src/queries/`); `storage.deleteUnselectedTakes` (`meta` in `packages/core/src/commands/storage/delete-unselected-takes.ts`) and `storage.purgeProxies` (`meta` in `purge-proxies.ts`; destructive, approval); intent dedupe `intentKey` in `packages/core/src/commands/dedupe.ts`; `meta` check `packages/core/src/commands/meta.test.ts`.

## 5. Resumable stream

```mermaid
sequenceDiagram
  participant C as Client
  participant E as Engine
  C->>E: query project.snapshot
  E-->>C: {…, lastSeq: 1200}
  C->>E: subscribe project:X afterSeq=1200
  E-->>C: frame 1201..1210
  Note over C,E: transport drops (engine restart / V2 network)
  C->>E: subscribe project:X afterSeq=1210
  alt seq 1211 still in event table
    E-->>C: frame 1211..N (replay), then live
  else compacted
    E-->>C: stream.reset → client re-queries snapshot
  end
```

Snapshot + subscribe race: engine handles `query` and `subscribe` on one serialized queue, so `lastSeq` from a snapshot is exact.

## 6. Typed IPC bridge (desktop transport)

| Piece | Decision |
|---|---|
| Channel | `MessagePort` per window, renderer ↔ engine; main only brokers the port at window creation and after engine restart. |
| Preload API | `window.kine = { post(envelope), onMessage(cb) → unsubscribe, onPortReset(cb) }` — no other surface. |
| Client | `KineClient` in `@kine/schema/client`: `command(type, payload)` (typed by command map), `query`, `subscribe(stream, afterSeq, onFrame)`, auto-resubscribe on port reset, request timeout 30 s (commands that start long work return immediately with IDs). |
| Serialization | Structured clone (no JSON stringify on the hot path). |
| Sender check | Main only hands ports to windows whose URL is the app's own bundle ([12](12-security.md)). |

## 7. `app-media://` protocol

| Item | Decision |
|---|---|
| URL | `app-media://p/<projectId>/<assetId>[?v=proxy\|poster\|original]` (default `proxy` for video, `original` for images). |
| Registration | `protocol.registerSchemesAsPrivileged([{scheme:'app-media', privileges:{standard:true, secure:true, stream:true, supportFetchAPI:true}}])` before `ready`; **no** `bypassCSP`. https://www.electronjs.org/docs/latest/api/protocol |
| Resolution | main → engine `media.resolve(projectId, assetId, variant)` → absolute path + mime, LRU cached; asset must be `ready` and path inside project root. Wire `variant` = `proxy\|poster\|original\|default` (`default` when the URL has no `?v=`; the engine picks proxy for video, original for images; unknown `?v=` → 404). Proxy/poster = child asset by `parent_asset_id` + role + `ready`; no proxy → the original plays (DL-31); a base asset that is not `ready` serves no variant. LRU (10,000) invalidated by `asset.updated` and on project close; `mime` from `asset.mime`, then an extension map. Methods: GET and HEAD; others 404 (Q-1-92). |
| Range | Handler parses `Range`, returns `206` + `Content-Range`, `Accept-Ranges: bytes`, `Content-Length` via `fs.createReadStream({start,end})`; `416` when unsatisfiable. Confirmed on Electron 45.5.0 (Chromium 156) macOS Intel, 2026-11-27, 2.07 GiB MP4 ([S3.4](../spikes/S3.md#s34-app-media-range-playback)): `bytes=0-`, `bytes=a-b`, `bytes=-n` -> `206` with `Content-Range: bytes <s>-<e>/<size>`; unsatisfiable start -> `416` with `Content-Range: bytes */<size>`; no `Range` -> `200` with `Accept-Ranges: bytes`. Every ranged `<video>` request got `206` (0 wrong); seek p95 65.5 to 97.8 ms over 3 runs of 20 seeks (warm page cache; cold disk and Windows NOT RUN). Required: `protocol.handle` has no built-in range support (open issue https://github.com/electron/electron/issues/38749). |
| Caching | `Cache-Control: private, max-age=31536000, immutable` (asset files never change in place; new file = new ID). |
| Errors | 404 unknown/not ready; 403 outside project root (the engine answers `media.resolve` with error code `permission_denied`; host RPC forwards only the code with a fixed message; main maps `permission_denied` → 403, `null` → 404, any other rejection → 404, Q-1-92); never leak paths in bodies. Verified 2026-11-27 ([S3.4](../spikes/S3.md#s34-app-media-range-playback)): unknown project/asset, missing file and directory -> 404; symlink escaping the root and `../` -> 403; ids are looked up by own key, so `constructor`, `__proto__`, `toString` must be plain 404 (a prototype lookup threw before the fix); error bodies are fixed strings. Error responses (404/403/416) carry `Cache-Control: no-store` (adopted 2026-11-28, slice-1 ruling P10-i; S3.4 behaviour). |
| CSP interplay | A `<video src="app-media://...">` on a page served from `app://` under the [12 §3](12-security.md) CSP loads, plays and seeks; `media-src 'self' app-media: blob:` suffices, no CORS header needed. `fetch('app-media://...')` from that page is blocked by `connect-src 'self'` (`TypeError: Failed to fetch`, request never reaches the handler). Whether the renderer may `fetch()` is open (S3.md proposed deltas). Ruling 2026-11-28 (P10-o): the V1 renderer uses `app-media://` only from `<video>`/`<img>` elements and never `fetch()`es it; CSP unchanged. |
| V2 | Same IDs served over HTTPS with range by the V2 transport. |

## 8. Error shape

```ts
KineError = { code: ErrorCode, message: string, retryable: boolean, scope?: 'card'|'provider'|'llm'|'app',
              provider?: string, providerCode?: string, providerMessage?: string, attempt?: number, at: number }
```
`ErrorCode` taxonomy: [09](09-offline-errors.md#error-taxonomy).

## Open items

| # | Item |
|---|---|
| API-1 | Undo/redo scope is engine-side, per project session, not persisted (V1). Persisted undo deferred. |
| API-2 | V2 auth: permissions per client (`review`, `generate`) — schema has a `permissions` field, V1 ignores it. |
