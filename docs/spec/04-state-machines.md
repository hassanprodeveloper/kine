# 04 — State machines, node-first rule, locking

All transitions are pure functions in `core/src/domain/*` (`transition(state, event) → state | Error`), unit-tested exhaustively. Every transition is persisted in the same transaction as its event.

## 1. Node state (canvas nodes)

```mermaid
stateDiagram-v2
  [*] --> preparing: node created (node-first)
  preparing --> working: work started (LLM run / first submit)
  working --> ready: work done
  working --> failed: error needing a decision
  working --> interrupted: app quit / connection lost mid-LLM
  working --> paused: CLI signed out / limit hit / provider paused (Unspecified (Q5))
  paused --> working: resume (Unspecified (Q5))
  failed --> working: Retry
  interrupted --> working: Retry
  ready --> working: Regenerate / more work
  preparing --> interrupted: app quit before work started
  preparing --> failed: preparation failed (approved script missing or unreadable, unknown version)
```

| State | Meaning | UI |
|---|---|---|
| preparing | Node row exists, work not started | spinner "Preparing…" |
| working | LLM run in flight or ≥1 card active | progress, partial results |
| ready | Work finished; awaiting approval or approved | approval controls |
| failed | Needs a user decision | red, error + Retry |
| interrupted | Work stopped by quit/crash/connection loss; **never auto-retried for LLM** | "Interrupted: <reason>" + Retry |
| paused | Waiting on user/provider/CLI (not an error). Kept in the engine (`packages/core/src/domain/node.ts` (`TABLE`, the `working` and `paused` rows)); the design shows no node `paused`: Unspecified (Q5) | amber, reason, Resume (as built) |

The design (W4) shows no node `paused` state; CLI and provider pauses show on the cards and the banner (G4). The engine and schema keep node `paused`; whether it stays is Unspecified (Q5).

`approval` is orthogonal: `none → approved → locked` (script, scenes list, looks).

A scene's approval (`scene.approve`) also freezes its subjects: `subject.delete` and `scene.styleOverride` are refused with `locked` for an approved scene (U30, DL decision 2026-12-01); `scene.approve` records the scene's location as a `scene_subject` row so its look is frozen too.

## Stage ledger and invalidation (DL-109)

A **stage** is a step of the film workflow (for example script, scenes, looks, shots) at a scope (the project, one scene or one shot). The ledger is the table `stage_record` (project.db), one row per stage and scope; it records workflow progress and is separate from node state (§1) and card state (§3). Reopened state is stored on the row as nullable `reopened_at` (ISO time) and `reopen_count` (integer, default 0).

| Status | Meaning |
|---|---|
| `draft` | Work exists but nobody has asked to confirm it. |
| `awaiting_confirmation` | Ready for the human to confirm or change. |
| `confirmed` | The human confirmed it; dependents may start. |
| `generating` | An operation for this stage is running. |
| `failed` | The operation ended in an error needing a decision. |
| `needs_review` | An upstream stage changed after this one was made; the result is kept but may be out of date. |
| `skipped` | The human chose to pass this stage; dependents treat it as satisfied. |

**Invalidation rule:** when a confirmed stage is changed or reopened, every dependent stage that has results becomes `needs_review`. Results are kept, never deleted; nothing is redone silently. A human clears `needs_review` by confirming the stage again or by regenerating it. Every ledger write emits `stage.updated` (03 §2; `StageUpdatedSchema` in `packages/schema/src/events/stage.ts`) in the transaction that caused it.

**Writers (V2-T12):** each command writes its `stage_record` row through `moveStage` (`packages/core/src/stages/repo.ts`) in its own transaction. `script.paste`/`script.edit` → project `script` `draft` (`moveStage` call in `commands/script/paste.ts`); `script.approve` → `confirmed`, also on the locked repeat (`moveStage` call in `commands/script/approve.ts`); `scene.create` and the `script-extract` insert → scene `scene` `draft` (`commands/scene/create.ts`, `llm/steps/script-extract.ts`); `scene.approve` → `confirmed`, both `approved` and `already_approved` (`commands/scene/approve.ts`); `scene.reopen` inserts the scene row when missing, then `draft`, reason NULL, `reopen_count + 1`, `reopened_at` (`commands/scene/reopen.ts`); `scene.delete` deletes the scene's row (`deleteStage` call in `commands/scene/delete.ts`); `shot.create` and the `split-shots` insert → shot `shot` `draft` (`commands/shot/create.ts`, `llm/steps/split-shots.ts`). The project `scenes` row is recomputed after every scene writer (`recomputeScenesStage` in `stages/repo.ts`; a sequence is approved only when all its scenes are, A-5): no scenes → no row; all approved → `confirmed`; else `draft`; a `needs_review` row stays until every scene is approved or `script-extract` rewrites the scenes. The column `reason` is stored only with `needs_review`. **Shot stage (V2-T13):** `syncShotStage` (`packages/core/src/stages/shot-stage.ts`) derives the shot's `shot` status from `shot.approved_at` and the takes of its `shot_video` card, in the transaction that changes them: approved → `confirmed`; a `waiting`/`submitting`/`generating`/`downloading`/`paused` take → `generating`; a `ready` take → `awaiting_confirmation`; newest take `failed`/`lost`/`unknown` → `failed`; else `draft`. A `needs_review` row moves only on `start` (`createTakes` in `domain/generate-takes.ts`; `insertAttempt` in `tracker/recover.ts` when `trigger` is `user`, an automatic retry is `finish`; the `confirm-unknown.ts` `resubmit` path in `commands/attempt/confirm-unknown.ts`, which clears `needs_review`) or `approve` (`syncShotStage` call in `commands/take/approve.ts`), not on `finish` (`syncShotStageEngine` calls in `tracker/tracker.module.ts`, `submitAttempt` in `tracker/submitter.ts`, `markUnknown` and `markLost` in `tracker/recover.ts`, `downloadAsset` in `storage/download.ts`, `saveB64ToAsset` in `storage/save-b64.ts`; the `match` and `abandon` paths of `commands/attempt/confirm-unknown.ts`). Migration 0012 inserts the missing rows for older films (`migrations/project/0012_stage_backfill.sql`; insert only).

**DL-111 hooks:** `style.lock` with a changed image or axes makes every `shot` stage of the project that has results `needs_review` (reason `invalidated`; asset stages join when V4 creates them). `project.setVideoType` with a different type makes the stages in `DIRECTOR_PLAN_STAGES` (`packages/core/src/stages/graph.ts`; V6 sets it to `[scene:plan]`; V5 adds the project stage `project:treatment`, so a video-type switch marks a treatment that has results `needs_review`, DL-121) `needs_review`. Neither redoes or spends anything.

**Treatment stage (V5, DL-121).** The project-scope stage `project:treatment` has no edges. `treatment.update` and `treatment.write` write it `draft` through `moveStage`; nothing else writes it. It is in `DIRECTOR_PLAN_STAGES`.

**Scene bible and plan stages (V6, DL-112).** Two scene-scoped stages join the graph in `packages/core/src/stages/graph.ts`: `scene:bible` and `scene:plan`. Edges: `scene:scene → scene:bible → scene:plan → shot:shot`; the existing `scene:scene → shot:shot` stays. Writers (each through `moveStage`, in the command's transaction): `scene.setBible` and `scene.writeBible` → `scene:bible` `draft`; `scene.setPlan` and `scene.writePlan` → `scene:plan` `awaiting_confirmation`; `scene.confirmPlan` → `scene:plan` `confirmed`; `scene.reopenPlan` → `scene:plan` `awaiting_confirmation` (from `confirmed` only) with dependents `needs_review` (invalidation rule above). A changed bible makes an existing `scene:plan` `needs_review`. `scene.delete` deletes both rows. `DIRECTOR_PLAN_STAGES = [scene:plan]`, so `project.setVideoType` with a different type marks scene plans `needs_review`.

**Chain invalidation (V8, DL-119).** `invalidateForChain(db, env, shotId, {chain, continuity})` (`invalidateForChain` in `packages/core/src/stages/invalidate.ts`) marks `shot:shot` `needs_review` (reason `invalidated`, only rows with results): with `chain` the run of consecutive `chain_prev` shots after the shot in its scene, with `continuity` the next shot (chained or not). The function does not read `carryContinuity`; each caller passes `continuity` from `carryContinuityOn` (same file; absent = on). Hooks: `take.approve` replacing an earlier approved take of the shot (`chain: true`, `continuity` = the setting), `take.setEndState` and `take.writeEndState` on the shot's approved take (`chain: false`, next shot only, and only when the setting is on). Nothing is redone or spent.

**Plan gate.** While a `scene:plan` row exists and is not `confirmed` or `skipped`, `scene.generateVideos` is refused `invalid_request` `plan_unconfirmed:` and `project.next` returns `blockedBy {stage: 'plan', reason: 'Confirm this scene\'s plan first.'}`. A scene with no plan row is not gated: the plan is optional (raw-tool principle). Code: guard in `packages/core/src/commands/scene/generate-videos.ts`, reason in `packages/core/src/queries/projectNext.ts`.

**Dependency map and invalidation (V2-T03, ST-03):** `project:script → project:scenes → scene:scene → shot:shot`; scope narrows downward (a scene change reaches only that scene's shots). A look sheet or voice change marks the `shot` stage of shots using the look. Only `draft`, `awaiting_confirmation` and `confirmed` records become `needs_review` (`reason: invalidated`), so a second run changes nothing. Each change emits `stage.updated {…, status: 'needs_review', previousStatus, reason}` in the same transaction (`reason: reopened` when `scene.reopen` caused it). The engine never deletes, starts work or calls a spend command. Hooks: `script.paste`, `script.edit`, `scene.update`, `subject.look-lock` (replace or unlock).

## 2. Node-first rule

```mermaid
sequenceDiagram
  participant U as User
  participant E as Engine
  U->>E: script.approve (cmd A)
  E->>E: tx: INSERT node(scenes, idem_key='scenes:<scriptVersionId>', state=preparing)
  E-->>U: result {nodeId}; event node.upserted
  E->>E: start LLM extract → node working
  U->>E: script.approve (cmd B, double click)
  E->>E: UNIQUE(idem_key) hit → no insert
  E-->>U: result {nodeId, existing:true} → UI focuses node
```

| Rule | Mechanism |
|---|---|
| Node before work | Handler commits the node row, then schedules work after commit. |
| No duplicates | `node.idem_key` UNIQUE; keys: `idea`, `script`, `scenes:<scriptVersionId>`, `elements:root` (DL-70; `sheet:<subjectId>` is no longer created), `shots:<sceneId>`, `film`, `editor`. There is no `style` or `shot` key (W1, W22). |
| Scenes node | `script.approve` inserts `scenes:<scriptVersionId>` in `preparing`; when its preparation throws (approved script missing or unreadable, unknown version) the node turns `failed` with the error reason (§1 `preparing → failed`, Q-V17-2). |
| Shots node | `scene.generateVideos` inserts `shots:<sceneId>` in `preparing` (was `ready`, Q-1-93; S2-T13) and starts the `scene.splitShots` run after commit; the node turns `ready` with the shot rows and their cards, or `failed` (Retry = `node.retry`). |
| Cards before jobs | `card.generate` commits take + attempt(`waiting`) before the limiter may submit. |
| Relaunch | On project open, `preparing`/`working` nodes whose LLM run has no live process → `interrupted`. Cards follow §3 recovery. |

## 3. Attempt (card) state

The **card badge** = state of the card's current take's latest attempt.

```mermaid
stateDiagram-v2
  [*] --> waiting
  waiting --> submitting: limiter slot + preflight ok
  waiting --> paused: offline / provider paused / disk full
  note right of waiting: blocked_chain keeps the attempt in waiting with pause_reason='blocked_chain' (§8)
  paused --> waiting: cause cleared
  submitting --> generating: provider accepted (job id saved)
  submitting --> ready: sync provider returned image (→ downloading if URL)
  submitting --> unknown: response lost after send
  submitting --> failed: rejected (validation, content, auth…)
  submitting --> waiting: transient before send / rate limit (backoff)
  unknown --> generating: reconciled (match found)
  unknown --> waiting: user confirms resubmit (new attempt)
  unknown --> failed: user abandons
  generating --> downloading: provider succeeded
  generating --> failed: provider failed / expired
  generating --> cancelled: card deleted (provider supports cancel)
  downloading --> ready: file verified + moved
  downloading --> lost: URL expired / download limit reached
  downloading --> downloading: retry
  failed --> [*]
  ready --> [*]
```

| State | Badge (PRD) | Persisted fields that change |
|---|---|---|
| waiting | Waiting / "Blocked by SH02" / "Waiting for slot" | pause_reason null |
| paused | Paused · reason | pause_reason |
| submitting | Submitting | job.idem_key, submit_started_at |
| unknown | Needs check | error_json (`submit_unconfirmed`) |
| generating | Generating · elapsed (client computes from submitted_at) | provider_job_id, provider_status |
| downloading | Downloading · % (volatile progress) | asset.state |
| ready | Ready | output_asset_id, usage |
| failed | Failed · one-line reason | error_json |
| cancelled / lost | Cancelled / Lost (regenerate) | — |

Rules:

- **Polling pauses but state stays**: offline while `generating` → attempt stays `generating`; UI shows "waiting for connection" from `connectivity` state, not a new attempt state (PRD "generating, status paused").
- **Auto-retry** (≤3, backoff) only for `transient`/`rate_limit` error classes ([09](09-offline-errors.md)); each auto-retry is a new attempt row with `trigger='auto_retry'`. A create call that may have reached the provider (5xx, 2xx without id, network error after send) goes to `unknown` instead and is never auto-retried (DL-29).
- **Imported takes** (slice 4): `take.model_id`/`provider` are NULL, the output asset has `origin='imported'`, the take is `ready` with **no attempt rows**; the card badge falls back to `take.status` when a take has no attempt.
- **Manual retry unlimited**: `attempt.retry` creates a new attempt on the **same take** (`asIs`) or a **new take** when changes are submitted (keeps provenance clean).
- **Editing while generating** creates a new take; the running attempt finishes (PRD edge case).
- **Delete card with running job**: cancel at provider if `queued` and provider supports it (BytePlus/MiniMax queued only; Kling none); otherwise let it finish and discard result (asset marked `deleted`).
- **Approved/downloaded takes are never touched by resume.**

### Recovery on project open

| Persisted attempt state | Action |
|---|---|
| waiting / paused | Re-evaluate causes; enqueue in script order |
| submitting, no provider_job_id | → `unknown`; run reconcile ([07](07-generation-tracker.md#unknown-submits)) |
| generating | Poll immediately |
| downloading | Re-check `.part`; resume or re-fetch URL via status call |
| unknown | Reconcile again |

## 4. Take lifecycle & draft → final

```mermaid
stateDiagram-v2
  [*] --> active: created
  active --> ready: attempt ready
  active --> failed: last attempt failed (retry possible)
  ready --> approved: take.approve
  %% ready --> rejected: not reachable; take.reject is superseded by DL-99 take.reportIssue / take.revise (A-V17-1)
  approved --> finalizing: take.finalize (native-draft models only)
  note right of finalizing: creates child take kind=final, parent_take_id=draft
```

| Model draft kind (manifest `draft.kind`) | Take kinds | Finalize |
|---|---|---|
| `native` (Seedance 2.5) | `draft` (480p) → `final` (1080p/4k) | Detail overlay "Finalize" → new take, request = `{draft_task_id, resolution}` only. Disabled when `job.provider_expires_at` passed (14 days); warning from day 12. https://docs.byteplus.com/en/docs/modelark/seedance-2-5 |
| `none` | `standard` | N/A — the take is final |

`shots.generateDrafts` (Shots node footer, W21/W22/W25): on press only, one `draft` take (480p) per not-generated card in script order; chained cards still waiting get none.

`take.reroll` (superseded by DL-99 `take.revise`, A-V17-1; the "same request, new take" rule below stays for `attempt.retry`) = same request, new take; seed field omitted unless manifest `seed.supported`.

## 5. Shot

```mermaid
stateDiagram-v2
  [*] --> draft_spec: created (split or manual)
  draft_spec --> ready_to_generate: spec + model valid (preflight rules pass)
  ready_to_generate --> generating: any take active
  generating --> in_review: a take ready, none approved
  in_review --> generating: reroll / retry
  in_review --> final_pending: draft approved (native draft model)
  final_pending --> approved: final take approved
  in_review --> approved: standard take approved
  approved --> in_review: selected take un-approved / replaced
  ready_to_generate --> blocked: chain_prev and previous shot not approved
  blocked --> ready_to_generate: previous shot approved (final)
```

Cuts (`shot_cut`, DL-105) have no state of their own: the shot's status, takes and approval cover all its cuts, and editing a cut is a spec change to the shot.

Shot `approved` ⇔ it has a selected take with `approved_at` and kind ∈ {`final`, `standard`}.

## 6. Scene

A sequence (DL-106) has no machine of its own: it is a grouping of scenes, and its `status` is `approved` only when the sequence has at least one scene and every scene in it is approved, else `draft`. **Writers (V5, DL-121):** `recomputeSequenceStatus` (`packages/core/src/domain/sequences.ts`) runs in the transaction of every scene approve, reopen, create, delete and reorder and of every `sequence.*` command; `renumberSequences` recomputes `ord` in the same transactions. Reopening a scene (DL-107) returns its sequence to `draft`.

| Status | Condition |
|---|---|
| not_approved | `approved_at` null (a reopened scene reports this too) |
| approved | approved, no shots node or no take started |
| in_progress | ≥1 shot not approved and work started |
| all_shots_approved | every shot approved |
| reopened (built, derived; A-V17-7) | `approved_at IS NULL AND reopen_count > 0` on the scene's `stage_record` (subject `scene`, stage `scene`); label "Reopened"; editable, downstream stages `needs_review` (`scene.reopen`, DL-107) |

```mermaid
stateDiagram-v2
    [*] --> not_approved
    not_approved --> approved: scene.approve
    approved --> in_progress: work started
    in_progress --> all_shots_approved: every shot approved
    approved --> reopened: scene.reopen
    in_progress --> reopened: scene.reopen
    all_shots_approved --> reopened: scene.reopen
    reopened --> approved: scene.approve
```

**Built in V17 (A-V17-7):** the scene row status `reopened`, derived with no migration. Before V17 it was not built: `SCENE_ROW_STATUSES` (`packages/schema/src/queries/scene.ts`) and `sceneStatus` (`packages/core/src/domain/scene-status.ts`) report a reopened scene as `not_approved`; the reopen shows through `stage_record.reopen_count`/`reopened_at` and the downstream `needs_review` badges (open item PL-80).

Labels (W16): Not approved, Approved, In progress, All approved, Reopened. An approved scene without a Shots node shows Generate videos (W20). There is no autopilot sub-state.

## 7. Locking

### Script lock
| Phase | Allowed |
|---|---|
| Before approval | paste, generate, edit (each save = new `script_version`) |
| `script.duplicate` | approved version only: copies its text into version n+1 (unapproved, current), clears `script_locked_version_id`, node approval `none`; the old version, its scenes and takes stay (DL-69) |
| `script.approve` | sets `project.script_locked_version_id`, node approval `locked`, creates scenes node (node-first) |
| After approval | read-only; all `script.*` mutations rejected `locked`. Changes go through Duplicate as new version (W6) |

### Look (sheet) lock
| Rule | Mechanism |
|---|---|
| Lock | `look.lock` requires a selected ready sheet take; sets `locked_sheet_asset_id`, triggers identity registration ([05](05-provider-layer.md#8-identity-registration)) if enabled. |
| Immutable while used | Locked look cannot change sheet/description if any `shot_look` references it or an approved scene froze it (`scene_subject.look_id`, W14). `sheet.generate`/`sheet.upload` already refuse every locked look. While something uses the look, the refusal names it and says to add a new variant; unlock is suggested only for an unused look. |
| Replace sheet (DL-98) | `look.lock {lookId, takeId, confirm: true}` relocks a look in use to another ready take of the **same** look; the result lists the shots that use it. Only future generations change; existing takes keep their `request_json`. Without `confirm` the refusal lists those shots. |
| Change | "Edit" on a used locked look creates a new look (`derived_from_look_id`), unlocked; shots keep the old one until the user switches. |
| Unlock | `look.lock {action:'unlock'}`; allowed only when no `shot_look` row and no approved scene (`scene.approved_at` set, `scene_subject.look_id` = the look) uses it. Otherwise `locked`, naming the shots and scenes and the next step (W14). Unlocking an unlocked look is a no-op. |

### Scene lock (W19, S2-T09; reopen DL-107)
`scene.approve {sceneId}` approves one scene. From then on `scene.update` (slugline, summary, duration), `scene.delete`, `scene.reorder` of that scene and any change to its `scene_subject` rows are refused with `locked`. This includes scenes backfilled approved by migration 0002. A scene that is not approved stays editable (a shots node only locks the duration, as before). The old list approval (`scenes.approve`) is removed (S2-T11b); the Scenes node has no approval of its own.

**Reopen (DL-107, supersedes "cannot be undone"):** `scene.reopen {sceneId, reason?}` takes an approved scene to `reopened` and lifts the `locked` refusals above, so the scene is editable again. In the same transaction every stage record downstream of the scene that has results becomes `needs_review` (§"Stage ledger and invalidation"), emitting `scene.reopened {projectId, sceneId, invalidatedCount, reason?}` once (`reason` is the optional reopen reason, A-O17) and then `stage.updated` per stage (`reason: reopened`) (`packages/core/src/commands/scene/reopen.ts`). `scene.reopen` **clears `scene.approved_at`** (the row status becomes `reopened`, derived, §6; A-O18), increments `stage_record.reopen_count` and sets `stage_record.reopened_at`; while reopened the look is unlocked and the `locked` refusals keyed on `approved_at` do not apply. A later `scene.approve` sets `approved_at` again, relocks the look and does not answer `already_approved`. Takes, finals and files are kept. Nothing reruns and nothing spends: the human edits, re-approves with `scene.approve` (which freezes looks again) and regenerates by explicit command. Reopening a scene that is not approved is refused `invalid_request` with a message starting `not_approved:` (`packages/core/src/commands/scene/reopen.ts`, the `not_approved:` error).

## 8. Chaining (DL-09 strict)

| Rule | Detail |
|---|---|
| Flag | `shot.chain_prev = true` → this shot's start frame = last frame of the previous shot's approved final take. |
| Gate | All cards of a chained shot (keyframes, video) stay `waiting` with `pause_reason='blocked_chain'` until previous shot is `approved`. |
| Wait (W23, C11) | In the redesigned flow a chained card with no take is a **display state**, not an attempt state: the card shows Waiting and "After SHnn is approved" while the previous shot of its scene is not `approved` (`domain/chain.ts`), and `card.generate` refuses it (`dependency_blocked`, naming the previous shot) so no take, attempt or job exists. After approval the card is Not generated and starts only when the user presses Generate. `blocked_chain` stays in the engine but this flow does not use it. |
| Frame source | ffmpeg extracts the last frame from the original (primary, V1; stored as `SH{NN}/keyframes/last_T{NN}.png`, 10 §3). The provider frame (`return_last_frame` → Seedance `content.last_frame_url`, https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api) is optional and UNVERIFIED: not used in the owner's production integration (observed 2026-11-28). Stored as asset role `keyframe`. |
| Stale chain | If the previous shot's selected take changes after this shot generated, this shot gets a `stale_chain` warning; user re-generates or dismisses. Stored as `shot.stale_chain_at` (set on that change; cleared on regenerate or `shot.dismissStaleChain`). |
| Last frame missing (DL-119) | `card.generate` on a chained shot whose previous shot is approved but whose approved take has no ready last-frame `keyframe` asset is refused `dependency_blocked` "The last frame of SHnn is not ready yet." (before, it silently sent no first frame); `shot.promptPreview` adds a `warn` lint finding with the same text. |
| Chain invalidation (DL-119) | `invalidateForChain` (`packages/core/src/stages/invalidate.ts`): see §"Stage ledger and invalidation". `markNextChainedStale` (`commands/take/select.ts`) is unchanged. |
| Model check | Chaining requires manifest `frames.first = true`; preflight blocks otherwise. |

## 9. Undo / redo

Engine-side per project session (not persisted, API-1). Covers: node move, scene/shot reorder, field edits (scene, shot spec, prompt override, subject fields, style). Commands `undo` / `redo` (03 §3 `history`) replay the newest recorded inverse; a new edit clears redo; closing the project clears both. Query `history.state {projectId}` → `{canUndo, canRedo}` (03 §4) drives the canvas toolbar Undo and Redo buttons (A-V17-5); undo stays per session. Shot reorder is undoable; `shot.delete` is not (03 §3). Not undoable: generations, approvals, locks, deletes of takes (they have explicit confirm).

## Open items

| # | Item |
|---|---|
| SM-1 | Should a rejected draft auto-trigger a Claude revision + reroll? V1: no; the user reports issues and presses Regenerate (`take.revise`, DL-99). |
| SM-2 | Stale-chain auto-regeneration policy — V1 warns only. |
