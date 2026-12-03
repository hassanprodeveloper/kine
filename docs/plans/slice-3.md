# Slice 3 — Shot planning

> **Superseded (redesign, DL-49).** This plan predates the approved design. The canonical workflow is `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`; the work is planned in `docs/redesign/PLAN.final.md`. Do not execute tasks from this file as written. Superseded here: autopilot (W21, DL-50: nothing generates automatically), DL-19 "Create videos" (W20), and the scene shots canvas / `SceneCanvas.tsx` (W22). Slice 3 must be re-planned without autopilot.

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 3, lines 206–241 (rows 3.01–3.22 at lines 210–231, wave table at 235–241).
Branch: `slice/03-shot-planning` · Base: `9093a53311a5c106d0c5d4388a2cc99802154d7b` (`main` at planning; the real base is `main` after slice 2 merges, set at refresh) · Max parallel: 3 (pending K-5)
Task branches / worktrees: `task/03/<id>` at `.worktrees/03-<id>` (`scripts/guard.sh:59-60` derives `slice-3` from `slice/03-…` / `task/03/…`, so G8 reads this plan).

## Goal

From `docs/spec/PLAN.md:206-231`: on the scene shots canvas, Claude splits a scene into shots (`scene.splitShots`), writes a structured `ShotSpec` per shot (`shot.writePrompts`), and the deterministic Seedance formatter turns each spec into a prompt within the model's limits. The generation form renders only the selected model's manifest fields with inline rule errors. Drafts for a whole scene go out in script order under the limiter (per-provider concurrency settable in Settings); a draft is finalized from the detail overlay at 1080p/4k (expiry warning from day 12, disabled after day 14); takes can be selected, approved, rejected with a reason, compared, re-rolled (n variants = n takes), revised by Claude from the reject reason, and reviewed by Claude from 4 sampled frames. Offline and provider quota/auth pauses stop only what is affected and resume cleanly; unconfirmed submits are reconciled from the provider list or confirmed by the user. Scene autopilot runs split → prompts → drafts with persisted stages and resumes; project/scene Resume buttons and the home paused badge work; "drafts ready" raises an OS notification; provider-reported usage shows per take and per scene/project; the detail overlay is complete; perf budgets fail CI; the slice e2e (autopilot to drafts, finalize, approve, offline mid-run) passes with the fake provider and fake `claude`.

## Global constraints

Decision log (verbatim, `docs/spec/README.md`):
- DL-04: "Draft mode only where the model has a native draft (Seedance 2.5 today). Final is produced from the **detail overlay** ("Finalize") and references the draft task. Other models generate directly (no draft)."
- DL-07: "Every option, limit and rule is per model in its manifest. The form shows only that model's fields; no shared "generic" option is shown for a model that lacks it."
- DL-08: "The app follows each provider's documented limits (RPM, concurrency, refs, durations); user can lower, never raise above documented maximum unless provider docs say the limit depends on the account (then user sets it)."
- DL-09: "**Strict**: a chained shot cannot generate anything (keyframe, draft or final) until the previous shot has an approved **final** take." (slice 3 only keeps `chain_prev` from the split output; the gate is slice 6, task 6.04)
- DL-10: "Automatic draft review: on in autopilot, off for manual drafts, per-project toggle. Pre-flight: rule checks always (free); Claude checks (film-context contradiction, content-filter risk) only in autopilot or on "Check"."
- DL-14: "Deterministic adapter formatter is the default; Claude rewrite only when a skill is set to "Rewrite with Claude"."
- DL-16: "`n` variants = `n` takes, each with its own attempts."
- DL-17: "Show provider-reported usage units (tokens, images, seconds) and cost only when returned. Never estimate."
- DL-19: "\"Create videos\" everywhere."
- DL-20: "Skill picker arrives with slice 7; earlier slices have an editable prompt only." → every slice-3 LLM step passes **no skills**; the form has no skills section.
- DL-21: "LLM work runs through a **pluggable backend layer** ([08](08-llm-backends.md)). V1 builds one backend, `claude-cli` …" → slice-3 steps live in `core/llm/steps/*`, never contain CLI flags or vendor names (08:25, 08:102-103; `scripts/guard.sh` G3).
- DL-22: "Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs."
- DL-26 / PL-4 / PL-11 (context): S1 live runs and S2.5 / S2.7 live runs are NOT RUN; see **Pre-build gates** below.

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- LLM work goes through the pluggable `LlmBackend` layer; vendor-specific code lives only in `packages/core/src/llm/backends/<id>/`. V1 backend: `claude-cli` (the user's own subscription via their CLI).
- Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events.
- Node-first rule: create and persist the node/card before starting its work.

Shared rules and exact values (every task):
- PLAN rule `docs/spec/PLAN.md:20`: "Unfinished UI | Lands behind `settings.dev.flags.<flag>` until the slice's last task flips it on. Flags removed by the end of the slice." → flag name `settings.dev.flags.shotPlanning` (Q-3-r6); Task 3.22 flips and removes it.
- Commands/queries/events use exactly the names in `docs/spec/03-api-contract.md` §2–§4 (lines 48–115). Provider raw data, URLs and keys never in events (03:46, 07:167).
- Transitions are pure functions in `core/domain/*`, persisted in the same transaction as their event (04:3). Node-first (04:48-53).
- Error codes = `KineError.code` taxonomy (09:77-105); `@kine/schema` `ErrorCodeSchema` already holds the 27 codes (`packages/schema/src/errors.ts`, Q-F-20).
- LLM steps: per-step table `docs/spec/08-llm-backends.md:274-287`; per-call context `08:350-361`; timeouts "text steps 180 s; extract/split 300 s; image review 240 s" (08:264); concurrency 2 `claude` processes (08:263); every step a fresh session, only the invalid-output retry resumes (08:272); runner validates with zod and retries once (08:244). Steps declare `requires.files` / `requires.vision`; `vision=false` → `llm_capability_missing` (08:71).
- Model IDs, limits and params only from manifests (`packages/core/src/providers/*/models/`, AGENTS.md; `scripts/guard.sh` G4). No slice-3 file outside `models/` contains a provider model ID literal (tests excepted by G4's filter).
- Tests: vitest colocated `src/**/*.test.ts`; fixtures `packages/<pkg>/test/fixtures/`; contract fixtures `packages/core/test/fixtures/<provider>/<model>/<scenario>.json` (14:42); e2e `apps/desktop/e2e/*.spec.ts` with `KINE_USER_DATA=<worktree>/.kine-test-data`, fake provider + fake `claude` (14:84-85; parallel-work.md "Builder rules"). Fake clock, no real timers or network in core tests (14:136). TDD required for `packages/core` and `packages/schema` logic (AGENTS.md Superpowers table).
- Renderer: React 19 + React Flow v13 + Zustand; components read their own fields with selectors; `applyFrame` one `set()` per frame (13:139-142); heavy panels lazy (13:155); long lists virtualized with `@tanstack/react-virtual` (13:156). Renderer imports only `@kine/schema` (G2).
- Every task: one Conventional Commit (message from the PLAN row), `pnpm verify` green (`package.json` "verify": `turbo run lint typecheck test build && bash scripts/guard.sh`), no AI attribution.

### Consumed contracts (from units not built yet; parent re-checks against real code at refresh)

Slices 1 and 2 are planned concurrently (`docs/plans/slice-1.md`, `slice-2.md` not written at planning time). Names below are the spec's; real paths are fixed at refresh (`kine-build-slice` step "Refresh").

| # | Contract | Producer | Spec definition |
|---|---|---|---|
| C-1 | `KineClient.command/query/subscribe`, typed command map, port bridge | 1.06 | 03:138-146 |
| C-2 | app.db + migrations runner (`core/app/db.ts`, `core/app/schema.ts`, `migrations/app/`) and tables `projects`, `credentials` (status `untested\|valid\|invalid\|quota`), `settings` | 1.07 | 02:251-258, 02:288-297 |
| C-3 | Event log, seq, frames ≤250 ms, volatile events, `schema/events.ts` with the 03 §2 catalogue incl. `autopilot.updated`, `provider.status`, `connectivity.changed`, `notification.raised`, `take.upserted` (incl. `review`, `usage`), `attempt.updated` (incl. `pause_reason`) | 1.08 | 03:33-72 |
| C-4 | Renderer normalized store + `applyFrame`, `app` slice (CLI status, provider statuses, connectivity, settings) | 1.09 | 13:127-142 |
| C-5 | Host RPC over `parentPort` + `core/host/*` ports; `SecretStore.get`; spec also names `Notifier.notify(event)`, `net.isOnline` hints, `powerMonitor` suspend/resume | 1.10 | 01:50, 01:120-129 |
| C-6 | `LlmBackend`, registry, step runner (`core/llm/runner.ts`: `llm_run` rows, zod validation, retry once, node states, timeouts, `FakeBackend` in `core/llm/backends/fake/`), `claude-cli` backend, fake `claude` (`tooling/fake-claude`) with per-scenario recorded outputs | 1.11, 1.21, 1.21b | 08:21-64, 08:244, 14:51-69 |
| C-7 | BytePlus `ProviderClient` (`core/providers/byteplus/client.ts`), `errors.ts` mapper (`mapError → KineError`, `phase: before_send\|after_send`), `provider.testKey` (`GET /models`) | 1.14, 1.33 | 05:16-46, 05:77-93 |
| C-8 | Manifest schema `schema/manifest.ts` (`ModelManifest`, `ParamSpec`, `Rule`, `Cond`), `seedance-2-5` manifest, `catalog.models`, rules DSL evaluation | 1.16 | 05:170-243, 06:92-137 |
| C-9 | project.db tables of 02 §3 with **all listed columns** (parent ruling R-P1: slice 1 creates them complete per 02, incl. `kv`, `command_log`, `film_context_rev`, `lesson`; `shot.model_id` NULL, `take.model_id/provider` NULL): `project` (`settings_json` = `ProjectSettings` incl. `autoDraftReview`, draft default, default video model; `paused_reason`), `node`, `scene` (`autopilot_json`, `order_key`, `folder_name`), `shot` (`spec_json`, `prompt_override`, `chain_prev`, `status`, `model_id`, `settings_json`), `card`, `take` (`variant_index`, `kind`, `parent_take_id`, `request_json`, `review_json`, `reject_reason`, `usage_json`, `approved_at`), `attempt` (`pause_reason`, `trigger`), `job` (`idem_key`, `submit_started_at`, `provider_expires_at`, `provider_job_id`), `asset` (role `frame_sample`), `llm_run`, `event`, `command_log`, `kv` | 1.17 (+2.02) | 02:37-247; PLAN 1.17 (line 127) |
| C-10 | Node-first infra (`core/domain/node.ts`, idem keys `shots:<sceneId>`, `shot:<shotId>`) | 1.19 | 04:33-53 |
| C-11 | `script.extract` output and `context/film.md`; scene dialogue stored as `dialogue_line` rows (table created by **2.02**, `speaker_subject_id` FK → `subject`, rows inserted by 2.01; parent ruling R-P1a), returned as `dialogue` by `scene.snapshot` (03:109) | 1.22, 2.01, 2.02 | 08:289-294, 08:327-344, 02:137 |
| C-12 | `scene.createVideos` (node-first shots node, `core/commands/scene/*`), `SceneCanvas.tsx`, manual shot (`shot.create`) incl. its `shot_video` card | 1.24 | PLAN:144 |
| C-13 | `card.generate` → take + attempt(`waiting`) committed before submit (`core/commands/card/*`, `core/domain/attempt.ts`), `GenerationRequest` snapshot in `take.request_json` | 1.25 | 04:52, 02:176 |
| C-14 | `SeedanceAdapter` (`core/providers/byteplus/seedance.ts`) implementing 05 §3 `ModelAdapter` (`formatPrompt`, `buildPayload`, `submit` returning `{kind:'accepted', providerJobId, expiresAt?}`, `getStatus`, optional `listForReconcile`, `finalizeFromDraft`) | 1.26 | 05:128-166 |
| C-15 | Tracker: limiter (provider×model slots + RPM bucket), BytePlus poller (timer wheel, list-by-ids >8 in flight, status token buckets), submitter (idem_key persisted first), downloader, media queue | 1.27, 1.28, 1.29 | 07:5-31, 07:49-95, 07:115-136 |
| C-16 | ffmpeg runner (`core/media/ffmpeg.ts`, `spawn(path, args, {shell:false})`), proxy/poster, bounded media queue | 1.29 | 10:77-95 |
| C-17 | `app-media://p/<projectId>/<assetId>[?v=…]` | 1.30 | 03:148-159 |
| C-18 | Shot card UI (`ShotCardNode.tsx` / `GenerationCard`), badge mapping | 1.31 | 13:83-99 |
| C-19 | Minimal detail overlay (`desk/renderer/overlay/*`: player, prompt, model, timing, provider job id, Reveal) and `take.detail` query | 1.32 | 13:116-125, 03:110 |
| C-20 | Error/Retry/restart resume: `core/tracker/recover.ts`, `attempt.retry {asIs:true}`, `submitting → unknown`, `attempt.confirmUnknown` (manual confirm) | 1.33 | 07:183-193, 03:93 |
| C-21 | Seeded perf project + perf specs (`tooling/seed/*`, `apps/desktop/e2e/perf/*`) with 13 §10 budgets as warnings | 1.34 | 14:105-126 |
| C-22 | Dev-flag mechanism `settings.dev.flags.<flag>` (read in engine and renderer) | slice 1 (1.36 flips slice 1's) | PLAN:20 |
| C-23 | Subjects/looks, `scene_subject`, `shot_look`, `look.locked_sheet_asset_id`, identity | 2.02, 2.08, 2.11 | 02:66-118, 02:136 |
| C-24 | Style block + scene override "injected by formatter" (any formatter piece 2.04 ships) | 2.04 | PLAN:184 |
| C-25 | Reference assembly `core/domain/refs.ts` (`ResolvedRef`, `asset://` for registered looks), `shot.setLook` | 2.12 | 05:291-312 |
| C-26 | Rule pre-flight v1 `core/domain/preflight.ts` + `shot.preflight` command | 2.13 | 05:347-369 |
| C-27 | Settings → Providers panel (from 2.10 "settings UI") | 2.10 | 13:57 |
| C-29 | Layout conventions (parent rulings): event/command schemas one file per namespace with `export … from` barrels (R-P11); renderer store entities and project hooks registered by convention (R-P13/R-P14) | 1.06, 1.08, 1.09 | DL-22 |
| C-28 | DL-29 (P10-a) unknown-submit classification in the slice-1 submitter: 4xx → rejected; 5xx / 2xx without id / network error after send → `unknown`; creates never auto-retried. P10-b: 09 E-2 reworded per S1.6 | slice 1 (DL-29, human 2026-11-28) | `docs/spikes/S1.md:752-756` |

## Pre-build gates

Gates are checked by the parent before dispatching the named task (dispatch gate), before `kine-verify-slice` (verify gate), or before release (pre-release check). Each run follows its spike doc; results are recorded there and the facts upgraded in the owning spec file (Q-S-r2 rule in `docs/plans/slice-S.md`). **DL-32 (human 2026-11-28): there is no BytePlus key yet**, so the two S1 runs no longer block the build: 3.05 and 3.12 are built on the docs plus owner production integration evidence (2026-11-28), with the unproven values listed in the manifest's `unverified[]` and pinned by contract tests on docs-shaped fixtures; the live runs become pre-release checks. The S2.5 / S2.7 gates (local `claude`, no key) stay.

| Gate | Before | Needs | Exact command (from the spike doc) | Pass check |
|---|---|---|---|---|
| GATE-S1.2 (**pre-release check**, DL-32) | release; no longer blocks 3.05 | `KINE_SPIKE_BYTEPLUS_API_KEY` (PL-4) | `node spikes/byteplus/seedance.ts draft-final` (resume: `--resume-draft=<draftId>`) then `node spikes/byteplus/check-fixtures.ts` (`docs/spikes/S1.md:296-300`) | prints `clean`; `seedance-draft-final-report.json` shows draft `succeeded` at 480p and final `succeeded` at 1080p via `draft_task`; seed-resend probe status/code recorded; `draft_task_id` and expiry field names recorded; **plus one 4k-finalize probe** (Q-3-7); 05 §10 facts upgraded to VERIFIED |
| GATE-S1.3 (**pre-release check**, DL-32) | release; no longer blocks 3.12 | same key | `node spikes/byteplus/reconcile.ts lost-submit && node spikes/byteplus/reconcile.ts evaluate-all` then `node spikes/byteplus/check-fixtures.ts` (`docs/spikes/S1.md:344-351`); list fixtures from S1.1 `node spikes/byteplus/seedance.ts roundtrip` (`seedance-list-by-model.json`, `S1.md:47-55`) | `clean`; lost-submit matched exactly the sealed id; list items carry `created_at` (unix s), `resolution`, `ratio`, `duration`, `draft`; 07 T-5 upgraded |
| GATE-S2.5 | dispatch of **3.13** | `claude` 2.1.330 signed in (owner allows live runs) | `KINE_SPIKE_OUT=<abs path> node spikes/cli/review.ts --run 1` (then `--run 2`, `--run 3` if needed) then `node spikes/cli/check-fixtures.ts` (`docs/spikes/S2.md:43`, `:215`) | `readsOk` true, `schemaValid` true, `numTurns` ≤ 6, `elapsedMs` ≤ 240000, `offColourFrameFlagged` true; 08 C-5 updated. **Plus one JPEG frame set** (parent adds it to the re-run within the ≤3-run budget, Q-3-3): the same checks pass with the 4 frames as `.jpg` (10:87) |
| GATE-S2.7 | **verify** of slice 3 (all LLM steps 3.02, 3.03, 3.13–3.15 rely on the runner's invalid-output retry) | same as S2.5 | `KINE_SPIKE_OUT=<abs path> node spikes/cli/stream.ts schema-stream && node spikes/cli/stream.ts resume-retry && node spikes/cli/stream.ts config-dir` then `node spikes/cli/check-fixtures.ts` (`docs/spikes/S2.md:44`, `:243`) | resume `sameSession` true and valid output; unknown-id resume error recorded. If it fails, 08 §5's fallback (fresh run with issues) applies in the slice-1 runner; no slice-3 code change |
| GATE-S2.5b | **verify** of slice 3 for 3.03 / 3.14 / 3.15 (`Read,Glob,Grep` tools, effort `medium` NOT RUN per 08:214; 3.03 may `Read` sheet PNGs) | covered by GATE-S2.5 | same as GATE-S2.5 | same; effort `medium` accepted |

Not gated (no slice-3 code depends on the unverified value): S1.4 `seed` (`seed.supported` stays `false`, 06:111; reroll omits seed, 04:132); Seedance `usage` keys (S1.1 table; 3.19 shows whatever keys the provider returns, raw); BytePlus list 1 QPS (05:46 "UNVERIFIED there") — 3.12 spaces list calls ≥1.1 s, which is safe whether or not 1 QPS is the real cap; Seedance prompt maximum (06:209 M-1) — the formatter reads `manifest.capabilities.prompt.maxChars` whatever 1.16 sets; queued-task cap (07 T-1) — Kine never exceeds slots.

PL-10 items in this unit — **decided** (human 2026-11-28):
- **P10-a → DL-29 adopted**: definitive 4xx → rejected; 5xx, 2xx without id, or network error after send → `unknown`, reconciled by 3.12, never assumed absent; creates are never auto-retried. The classification lives in the slice-1 submitter (C-15/C-20, C-28); **3.12 reconciles every `unknown` attempt regardless of how it got there**. 3.12 tests include an `unknown` attempt from a 2xx-without-id and from a 5xx.
- **P10-b**: 09 E-2 reworded per the S1.6 proposal ("Slice 2 contract test or opportunistic capture during S1 re-runs"); no fixture needed before 3.11. **3.11 consumes mapped codes** (`quota_exhausted`, `auth_invalid`, `permission_denied`) from the slice-1 mapper and is tested with synthetic mapped errors. Owner production integration (2026-11-28) confirms `QuotaExceeded` has two meanings (queued/busy vs account quota), which the slice-1 mapper branches on (05:87-88).

## Waves

Verified per `docs/process/parallel-work.md`: dependencies in earlier waves; Owns pairwise disjoint inside each wave (listed per task); one DB-schema owner per wave (3.09 in wave 1, nobody else in slice 3); no task owns a hot file (deps, lockfile, root configs, CI workflows go to wave prep). PLAN's wave table (`PLAN.md:235-241`) is kept, with these changes (rulings Q-3-r1, Q-3-r2, Q-3-r3): new wave 0 (3.00a/b/c, shared contracts and seams), 3.04 split into 3.04a (wave 1) + 3.04b (wave 2), 3.20 split into 3.20a (wave 3) + 3.20b (wave 4), `schema/shotspec.ts` moves from 3.01 to 3.00a. Waves wider than 3 queue at dispatch (cap 3, K-5).

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| 0 | 3.00a, 3.00b, 3.00c | Cut `slice/03-shot-planning` from `main` after slice 2 merges; run the refresh (map every C-n and every Owns path to real slice-1/2 paths, record as class B rulings) | Contracts first: all slice-3 command/query schema additions (3.00a, `packages/schema`), core + main seams and stubs (3.00b), renderer slots (3.00c). Disjoint roots |
| 1 | 3.01, 3.02, 3.04a, 3.07, 3.09, 3.10, 3.18, 3.19 | none expected (no new deps; check `@tanstack/react-virtual` presence for 3.06 in wave 2) | **3.09 = only DB-schema owner of slice 3** (creates app.db `provider_settings` keyed `(provider, family)`, R-P1 / Q-3-2; project.db needs no change, R-P1). 8 tasks: dispatch 3.09, 3.01, 3.02 first (3.09 and 3.01 unblock most) |
| 2 | 3.03, 3.04b, 3.05, 3.06, 3.11, 3.12, 3.13 | add `@tanstack/react-virtual` to `apps/desktop` only if slice 1 did not | GATE-S2.5 before 3.13 (S1.2 / S1.3 are pre-release checks, DL-32). 3.06 alone owns the overlay shell (PLAN:238); 3.05/3.12/3.13 add standalone overlay components that 3.20a mounts |
| 3 | 3.08, 3.14, 3.15, 3.20a | — | 3.14 edits 3.06's `RejectDialog.tsx`; 3.15 edits 3.04b's `PreflightSection.tsx`; 3.20a owns the overlay shell |
| 4 | 3.16, 3.17, 3.20b, 3.21 | if `.github/workflows/*` must change so perf budgets fail CI, the parent edits it here (hot file; K-4) | 3.17 calls the autopilot through the 3.00b interface, so it does not wait for 3.16 |
| 5 | 3.22 | — | Slice e2e; flips and removes `settings.dev.flags.shotPlanning`. GATE-S2.7 / GATE-S2.5b before verify |

Hot spots and who owns them per wave:

| File (refresh fixes the real path) | W0 | W1 | W2 | W3 | W4 | W5 |
|---|---|---|---|---|---|---|
| `packages/schema/src/commands/{shot,take,card,provider,attempt,scene,project}.ts`, `packages/schema/src/queries/spend.ts` (R-P11 layout) | 3.00a | — | — | — | — | — |
| `packages/core/src/providers/byteplus/seedance.ts` | 3.00b | — | — | — | — | — |
| slice-1 tracker files (limiter, poller, downloader, submitter) | 3.00b | — | 3.05 (submitter only, if `expiresAt` not persisted) | 3.08 (dispatcher order) | — | — |
| `packages/core/src/domain/preflight.ts` | — | 3.01 | 3.05 | — | — | — |
| `packages/core/src/commands/card/generate.ts` | — | 3.07 | 3.05 | — | — | — |
| `packages/core/src/commands/shot/preflight.ts` | — | 3.01 | — | — | — | — |
| `apps/desktop/src/renderer/canvas/SceneCanvas.tsx` | 3.00c | 3.04a | — | — | — | 3.22 |
| `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` | — | 3.04a | 3.13 | — | — | 3.22 |
| `apps/desktop/src/renderer/form/FormPanel.tsx` | — | 3.04a | 3.04b | — | — | 3.22 |
| `apps/desktop/src/renderer/form/PreflightSection.tsx` | — | — | 3.04b | 3.15 | — | — |
| overlay shell (1.32's `DetailOverlay.tsx`) | — | — | 3.06 | 3.20a | 3.20b | — |
| `apps/desktop/src/renderer/overlay/RejectDialog.tsx` | — | — | 3.06 | 3.14 | — | — |
| `apps/desktop/src/renderer/banners/BannerBar.tsx` | 3.00c | 3.10 | 3.11 | — | — | — |
| `packages/core/src/commands/take/reroll.ts` | — | — | 3.06 | 3.14 | — | — |
| scene / project toolbar registries (`canvas/scene-toolbar/*`, `canvas/project-toolbar/*`) | 3.00c (registry) | 3.19 (new files) | 3.03, 3.13 (new files, disjoint) | 3.08 (new files) | 3.16, 3.17 (new files, disjoint) | 3.22 (flag removal in the registry) |

## Answers & rulings

Binding for every task. Classes per `docs/process/question-protocol.md`. Parent answers to the former open questions are under "Parent answers (2026-11-28)"; no open question remains.

Structure rulings (planner):
- Q-3-r1 [B] (planner, waves) Slice-3 command/query schemas live in per-namespace files (`schema/commands/<namespace>.ts`, 03:76) that 3.02/3.03/3.04/3.05/3.06/3.13/3.14/3.15 would all edit, with clashes inside waves 1 and 2. → New **Task 3.00a** (wave 0) adds every slice-3 payload/result schema at once; later tasks only import. `schema/shotspec.ts` (PLAN 3.01 Files) moves to 3.00a because 3.02 (wave 1) and 3.00a's `shot.writePrompts` result need it. Layout follows parent R-P11: one schema file per namespace, `export … from` barrels. Applies to: all. Cost if wrong: one extra small commit.
- Q-3-r2 [B] (planner, waves) Seams that several tasks plug into in the same wave (tracker pause gates for 3.10/3.11, concurrency source for 3.09, Host ports `Notifier` + connectivity hints for 3.10/3.18, adapter methods for 3.01/3.05/3.12 in `seedance.ts`, internal event subscription for 3.13/3.18, autopilot interface for 3.16/3.17) → **Task 3.00b** (wave 0) adds interfaces + no-op stubs and wires them once; each feature task owns and fills its stub file. Renderer slots (banner bar, scene/project toolbar registries, flag hook) → **Task 3.00c**, registered by the same convention slice 1 uses for store entities and project hooks (R-P13/R-P14). Applies to: all. Cost if wrong: stubs are thin; at worst merged into the feature tasks.
- Q-3-r3 [B] (planner, size) PLAN 3.04 and 3.20 are each more than one reviewable commit. → 3.04a (form shell: model picker, params from manifest, rules inline, prefill, variants, submit) + 3.04b (prompt section with ShotSpec fields + formatted preview + override, references list, pre-flight panel). 3.20a (right panel complete + mounting the standalone panels from 3.05/3.12/3.13/3.19 + attempts history) + 3.20b (failed-state inline editing, Retry as is / Submit with changes, delete take, copy prompt, edit & regenerate). Commit messages: 3.04a/3.20a keep the PLAN message; 3.04b `feat(desktop): edit shot prompts and references in the form`; 3.20b `feat(desktop): retry and edit takes from the detail overlay`. Cost if wrong: two commits instead of one.
- Q-3-r4 [B] (all) Command handler file names: `core/commands/<namespace>/<verb>.ts`, verb = command type after the namespace prefix in camelCase (`shot.writePrompts` → `commands/shot/writePrompts.ts`; scene-namespace `autopilot.start` → `commands/scene/autopilotStart.ts`). Query files `core/queries/<camelCase>.ts`. Refresh aligns with slice 1's actual convention if different. Cost if wrong: renames.
- Q-3-r5 [B] (all LLM steps) Step file pairs: zod schema in `packages/schema/src/llm/<step-file>.ts` (same as 1.22's `schema/llm/script-extract.ts`, PLAN:142), step definition in `packages/core/src/llm/steps/<step-file>.ts`. JSON Schema for the backend via `z.toJSONSchema` (08:244). Each step task adds its own fake-`claude` scenario file(s) for its step under slice 1's fake-claude scenario convention (C-6); if that convention is a single hand-edited file, the parent adds a per-file convention in wave-0 prep. Cost if wrong: fixture moves.
- Q-3-r6 [B] (UI tasks) Unfinished UI is gated by `settings.dev.flags.shotPlanning` (PLAN:20) through one hook `useShotPlanningEnabled()` created by 3.00c; gates sit only at entry points (form open action, scene/project toolbar registries, overlay panels added in this slice, provider concurrency settings, banners). 3.22 sets it on and deletes the hook + every use. Cost if wrong: a few extra edits in 3.22.
- Q-3-r7 [B] (UI tests) No new component-test libraries: renderer logic goes into pure view-model modules (`*-model.ts`) tested with vitest (`apps/desktop` `test` = `vitest run --passWithNoTests src`, `apps/desktop/package.json`), DOM behaviour in Playwright e2e. Cost if wrong: add testing-library later.

Sourced answers and rulings by task:
- Q-3-r8 [A] (3.09) Concurrency values: Seedance 2.x default slots by account tier "Individual **3**, Enterprise **10** (user picks tier in Settings)", creation RPM 180 / 600; Seedream default 4, max 16, 500 images/min (07:87-89; https://docs.byteplus.com/en/docs/modelark/model-list · https://docs.byteplus.com/en/docs/modelark/video-generation-tutorial). These are documented values (not marked UNVERIFIED), so no gate. User may lower, never raise above the documented max (DL-08). 06:34 notes image tiers UNVERIFIED → Seedream keeps default 4 / max 16 from 07.
- Q-3-r9 [B → superseded by parent R-P1] (3.09, waves) 3.09 is the only DB-schema owner in slice 3 and is the **first owner** of app.db `provider_settings` (R-P1): it creates the table with columns `provider, family, concurrency, account_tier, enabled`, PK `(provider, family)` (Q-3-2; parent edits 02 §4). project.db needs no slice-3 change: slice 1 creates its tables complete per 02 (R-P1) and 2.02 creates `dialogue_line` (R-P1a). If the refresh still finds a gap, 3.09 adds it in the same task. Cost if wrong: one more migration.
- Q-3-r10 [B] (3.11) Persisted provider pause: reuse `app.db.credentials.status` (02:254: `untested|valid|invalid|quota`): `quota_exhausted` (incl. BytePlus `SetLimitExceeded`, mapped by C-7) → `quota`; `auth_invalid` / `permission_denied` → `invalid`. A provider is paused while any of its credential rows has status `quota|invalid`; `provider.resume` re-tests (`provider.testKey`, `GET /models`, 05:20) and sets `valid` on success. The triggering attempt: `quota_exhausted`/`auth_invalid` → `paused` (`pause_reason='provider_paused'`, 09:82-83); `permission_denied` → `failed` (09:84) while the provider is still paused for new submits (09:44). No schema change. Cost if wrong: one column later.
- Q-3-r11 [B] (3.10, 3.11, 3.17, 3.18) Main-side work: `net.isOnline()` polling and `powerMonitor` events (09:11-12, https://www.electronjs.org/docs/latest/api/net · https://www.electronjs.org/docs/latest/api/power-monitor) in `apps/desktop/src/main/connectivity-hints.ts`; OS notification in `apps/desktop/src/main/notifier.ts`; both reached through the Host ports 3.00b adds (01:50, 01:123). Notification click focuses the project's window only; navigating to the target scene is parked (proposal PK-3). Cost if wrong: small main edit.
- Q-3-r12 [B] (3.02) `scene.splitShots` target model = the scene's project default video model (`ProjectSettings` default video model, 02:45) because shots do not exist yet. `durationSec.maximum` = that manifest's `capabilities.durations.max`; instruction recommends `min(15, model.max)` (08:325); after parsing, durations below `durations.min` or above `max` are post-validation issues fed to the runner's single retry (08:244). Unknown character names are dropped and listed in the run output (never create subjects); `lookHints` pick a look by case-insensitive name among the subject's looks, else the subject's default look (via 2.12's `shot.setLook` logic, C-25). The scene's dialogue in the context comes from its `dialogue_line` rows (C-11; each line given with its id, speaker name and text); `dialogueLineIds` in the output are validated against those ids (unknown id = post-validation issue) and, per **DL-33** (dialogue truth = ShotSpec after split), written into the new shot's `spec_json.dialogue` as `{speakerSubjectId, line, delivery}` (`delivery` = the line's parenthetical or null); later edits go through `shot.update`. New shots: `folder_name` `SH01…` in output order (10:59-60), `order_key` fractional, `status` `draft_spec` (04:138), `chain_prev` from `chainPrev`, `spec_json` = minimal ShotSpec (`subjectAction` = summary, `durationSec`, every nullable field null, `dialogue` per DL-33 below, `references: []`). Each shot gets its node (`shot:<shotId>`, canvas `scene:<sceneId>`) and `shot_video` card in the same transaction (node-first, 04:51). `shot.split` is rejected with `locked` ("Locked: shots already exist") when the scene has any shot. `scene.createVideos` schedules `shot.split` after committing the shots node when the LLM backend is ready and the scene has no shots (08:279 trigger "Create videos / autopilot"). Cost if wrong: re-split UX later.
- Q-3-r13 [B] (3.03) `shot.writePrompts` runs per scene for every shot that is not `approved` and has no non-terminal take; it overwrites `spec_json`, never `prompt_override`; it writes `ShotSpec.dialogue` (DL-33) starting from the shot's current spec dialogue, which the step may refine (delivery) but not move between shots. "Approved specs of previous/next shot" (08:356) = the spec of the last shot of the previous scene and of the first shot of the next scene when those shots are `approved` (04:151). `speakerSubjectId` and `references[].subjectId/lookId` must be ids from the context's subject table; unknown ids or missing/extra `shotId`s are post-validation issues (runner retry). Skills: none (DL-20). Cost if wrong: context tweak.
- Q-3-r14 [B] (3.01) Formatter details 05 §6 leaves open: sections joined with a single space, each section ends with a period; camera fields (shot size, angle, movement, lens) joined with ", "; truncation (05:286) **drops** whole fields in the order sound → mood → continuity → lighting → environment → style `freeText` (lens/lighting/palette/filmLook of the style block stay); ref tokens: the first case-insensitive whole-word mention of each referenced subject's name in `subjectAction` becomes `<Name> (Image n)`; a referenced subject not mentioned gets `Image n: <Name>` (+ `, <purpose>` if set) appended to the subject+action section; non-subject refs (keyframes, chain frame) get `Image n` per 05:282 order. Golden tests pin the output. Cost if wrong: golden updates only.
- Q-3-r15 [B] (3.04a) Form data comes from `catalog.modelForm {modelId, context}` (03:112, "resolved form schema for a card (defaults applied)"); prefill follows 05:230 (shot override → project defaults via `projectDefaultKey` → manifest default) for params, and 13:108 for the rest (sheets, style); rule results come from `shot.preflight` (engine); `showWhen` is evaluated with the pure `Cond` evaluator from `@kine/schema` if 1.16 put it there, else 3.04a adds `packages/schema/src/manifest-cond.ts` (pure, zod-free logic over the manifest types). Model picker lists only models with a valid key, deprecated never (13:105). Cost if wrong: one helper moves.
- Q-3-r16 [B] (3.05) Draft vs standard: `card.generate` makes a `draft` take when the model's `capabilities.draft.kind = 'native'` and (`payload.kind = 'draft'` or the project draft default is on), forcing `resolution = draftResolution` (480p) and `draft: true` (05:373, 06:107, SE-3 06:119); otherwise `standard`. `job.provider_expires_at` for a draft = provider `created_at` (unix s → ms) + `manifest.capabilities.draft.ttlDays` days, falling back to `submitted_at` when the status has no `created_at`; the 7-day rule for drafts created before 2026-10-28 10:00 UTC+8 (05:373) cannot apply to new drafts. Finalize is enabled only on an **approved** draft take (04:123) with `now < provider_expires_at`; warning "Draft expires in N days" when `now ≥ provider_expires_at − 2 days` ("warning from day 12" of 14, 04:129, 13:123). Finalize body = `{model, content:[{type:'draft_task', draft_task:{id}}], resolution, watermark:false, return_last_frame:true}` — the two fixed params of 06:104-105 are sent again because omitted settings "fall back to model defaults, not the draft's" (05:373) and `return_last_frame` feeds chaining; owner production integration (2026-11-28) sends `watermark:false` on finals; `return_last_frame` on a final is listed in `manifest.unverified[]`. Several finals per draft are allowed (each a new take; the spec sets no limit). Cost if wrong: thresholds in one helper; one key in the body.
- Q-3-r17 [B] (3.06) `take.select` sets `card.selected_take_id`; `take.approve` sets `approved_at` and selects it; shot transitions per 04:136-151 (draft approved → `final_pending`; final/standard approved → `approved`); a later approve of another take un-approves the previous selected take of that card. `take.reject {reason, note}` with reason ∈ `face|action|camera|lighting|voice|other` (02:180, all six now; 5.04 reuses `voice`). `take.reroll` = same request snapshot, new take, seed omitted unless `seed.supported` (04:132). Compare: exactly 2 takes, synced playhead (13:120, UI-2). Cost if wrong: small.
- Q-3-r18 [B] (3.07) `variants` n ∈ [1, `manifest.capabilities.variants.max`] (05:204, "1 for video"); each take its own request and attempt chain (DL-16) with `variant_index` 0..n-1 (02:172). Provider-side `n` batching (OpenAI) is slice 9's adapter concern. Cost if wrong: slice 9 adapter change.
- Q-3-r19 [B] (3.12) Reconcile (07:145): candidates = list items with `created_at*1000 ∈ [submit_started_at − 5000, submit_started_at + 120000]` (inclusive) and equal `resolution`, `ratio`, `duration`, `draft` (missing `draft` = false), comparing only params the request actually sent (a finalize omits `ratio`/`duration`); exclude ids already in any `job.provider_job_id`; `page_size=100`; list calls ≥1.1 s apart through the provider's list bucket; at most 5 pages, no early stop (list sort order is not documented in the spec, so paging does not assume newest-first); 1 candidate → auto-match (`attempt` → `generating`, job gets `provider_job_id`), 0 or >1 → `attempt.confirmUnknown` prompt. Heuristic and constants = `spikes/byteplus/reconcile.ts` (S1.3, `docs/spikes/S1.md:322-324`). Runs on entering `unknown`, on project open (07:191) and on "Check again". Sync providers: always ask (07:147). Candidate thumbnails (07:151): for `succeeded` candidates, `content.last_frame_url` is downloaded into `proxies/<assetId>.jpg` as asset role `poster` (10:39), state set `deleted` when the attempt is resolved. Cost if wrong: thumbnails dropped later.
- Q-3-r20 [B] (3.13) Review frames: 4 JPEGs at 10/35/65/90 % of duration, 1024 px long edge, `mjpeg` (10:87) at `scenes/S{NNN}_{slug}/SH{NN}/keyframes/frames/T{NN}_{10|35|65|90}.jpg` (10:22, 10:39), asset role `frame_sample`, `parent_asset_id` = the take's original (02:224-228). Auto review runs when a draft take turns ready and (`ProjectSettings.autoDraftReview` is true **or** the scene's `autopilot_json.status` is `running`) (DL-10, 08:374); default `autoDraftReview` = false ("off for manual drafts", DL-10). The per-project toggle is a project-toolbar item `AutoReviewToggle` calling `project.updateSettings {autoDraftReview}` (Q-3-1), owned by 3.13. The run's `llm_run.node_id` = the shot's node. Flag on card: `warn`/`fail` verdict icon + text. Cost if wrong: trigger condition in one function.
- Q-3-r21 [B] (3.14) "Revise & reroll" (04 SM-1) lives in the reject dialog after a reason is chosen: runs `take.reviseAfterReject` (08:284), saves `{spec}` to `shot.spec_json` (undoable field edit, 04:196), stores `changeNote` in the new take's request snapshot, then rerolls the same take kind. Disabled with "Clear the final-prompt override to revise" when `shot.prompt_override` is set (the revised spec would not be used, 05:287). Payload: `take.reroll {takeId, revise: true}`. Cost if wrong: one button.
- Q-3-r22 [B] (3.15, 3.16) `shot.check` returns `{ok, issues[]}` (08:282); the result is the latest `llm_run` with step `preflight.check` on the shot's node, shown in the form's pre-flight section; it never blocks (05:369). In autopilot, each shot's check runs after the prompts stage and before that shot's draft is queued; the draft is queued whatever the result (warnings attach to the shot); if the LLM is unavailable the check is skipped. Cost if wrong: ordering in autopilot.
- Q-3-r23 [B] (3.16, 3.17) Autopilot: `autopilot.start {sceneId}` requires an approved scene with a shots node (creates it node-first if missing via the `scene.createVideos` logic); stages `split → prompts → drafts → done` persisted in `scene.autopilot_json` `{stage, status, updatedAt}` (02:116, 04:162); `split` is skipped when shots exist; `drafts` completes when every eligible card has a draft attempt created ("drafts submitted", PRD:470); `autopilot.pause` lets an in-flight LLM run finish but starts no next stage; submitted drafts continue. `scene.resume` = resume autopilot at its stage if its status is `paused`/`interrupted`, then re-evaluate causes of the scene's `waiting`/`paused` attempts and enqueue in script order (07:187); `failed` attempts and `interrupted` LLM nodes are not retried (they need a decision, 04:27-28, 09:50). `project.resume` = the same for every scene in `order_key` order. `paused_reason` (project + app.db `projects` mirror, 02:48, 02:253) = highest of disk > offline > provider paused > LLM paused, cleared when none. Cost if wrong: resume scope tweaks.
- Q-3-r24 [B → narrowed by DL-32] (gates) A gate that is not met holds only its task (now only 3.13; 3.05 and 3.12 build without the S1 runs, DL-32); the rest of its wave proceeds; slice verification needs all gates met. The alternative (build on docs-shaped synthetic fixtures behind the dev flag, mark the facts in `manifest.unverified[]`) is the human's call under K-3. Cost if wrong: schedule only.
- Q-3-r25 [B] (3.18) "Drafts ready": raised once per scene when a draft take turns ready and the scene then has no non-terminal draft attempt; text `Scene <n>: <k> drafts ready for review` (09:69) with `target = {sceneId}`; debounce 2 s to merge near-simultaneous completions. Kind `paused` is raised by 3.11 (provider) through 3.18's `raiseNotification()`; once per pause (09:66). Dock badge (13:203) is parked (PK-2). Cost if wrong: copy and timing.
- Q-3-r26 [B] (3.19) Usage is shown raw as returned (`take.usage_json`, provider keys and units, e.g. Seedance `completion_tokens`/`total_tokens`, 06:127); totals sum per key and per currency only across takes that reported that key; a key no take reports is omitted (PRD:464). Cost if wrong: display only.
- Q-3-r27 [A] (3.10) Offline semantics: device offline = `net.isOnline()=false` or every probed target `unreachable` (09:31); a single failed request never switches offline (09:36); targets only with a saved key or the CLI (09:16); `HEAD https://<host>/`, 5 s timeout, any HTTP response = reachable (09:14); suspect → probes at +2 s and +5 s (09:21-23); recovering → reachable after 3 probes ok over 5 s (09:25); cadence while unreachable 5 s for 1 min then 15 s (09:33). Effects: submits/polls/downloads/new Claude calls pause (09:42); `generating` attempts keep their state (04:97); waiting attempts → `paused` (`offline`); poll wheel frozen, `next_poll_at` untouched, on resume every job due, staggered over 2 s (07:68); coming back online order 09:54-57. In `KINE_TEST_MODE=1` the probe targets are the overridden base-URL hosts (14:84). E-3 (HEAD as usage, 09:186) stays open; no gate.

### Human decisions affecting slice 3 (2026-11-28, DL-27…DL-37)

- DL-29 (P10-a) and P10-b: see "PL-10 items" above. Applies to: 3.11, 3.12.
- DL-32: no BytePlus key yet → GATE-S1.2 / GATE-S1.3 become pre-release checks; 3.05 and 3.12 build on docs + owner production integration (2026-11-28), unproven values in `unverified[]` + contract tests. Applies to: 3.05, 3.12.
- DL-33: dialogue truth = ShotSpec after split → 3.02 and 3.03 write `ShotSpec.dialogue`; edits via `shot.update` (Q-3-r12, Q-3-r13). Applies to: 3.02, 3.03, 3.04b.
- DL-34: Seedance frame modes auto-set `ratio = adaptive` → no slice-3 change (frame refs arrive with slice 6); 3.04a's form shows the `set` result if a rule sets it.
- DL-27 (chunked extract, slice 1) and DL-28 (no `inheritAuthEnv`): no slice-3 change.
- Owner production integration (2026-11-28) notes: `Output*SensitiveContentDetected` is random per attempt (a retry may pass) — slice 3 keeps 09's "content: never auto-retried"; the user's manual Retry (3.20b) covers it. The BytePlus list endpoint is never used in that integration → 3.12's list item fields stay docs-only UNVERIFIED, pinned by a contract test.

### Parent answers (2026-11-28)

- Q-3-1 [B] (asked by 3.04b, 3.08, 3.13, 3.19) API surface missing from 03 §3/§4.
  → Option (1): add commands `project.updateSettings {patch}`, `scene.generateDrafts {sceneId}`, `scene.finalizeApproved {sceneId, resolution}` and query `spend.summary {scope:'scene'|'project', id}` to 03 (parent edits the spec). Schemas in 3.00a; handlers: `project.updateSettings` → 3.13 (with the auto-review toggle), `scene.generateDrafts` / `scene.finalizeApproved` → 3.08, `spend.summary` → 3.19. Source: parent 2026-11-28. Applies to: 3.00a, 3.08, 3.13, 3.19. Cost if wrong: low.
- Q-3-2 [A] (asked by 3.09) `provider_settings` granularity.
  → Option (1): DL-08 ("user can lower, never raise above documented maximum") cannot hold for Seedance and Seedream with one per-provider value, so the key is `(provider, family)` with a `family` column (manifest `family`, e.g. `seedance`, `seedream`); `account_tier` stored per provider row set. 3.09 creates the table that way (first owner, R-P1). Parent edits 02 §4. Source: DL-08, parent 2026-11-28. Applies to: 3.00a, 3.09. Cost if wrong: low.
- Q-3-3 [C] (asked by 3.13) Claude `Read` on JPEG frames.
  → Docs settle it: Claude Code `Read` returns PNG, JPEG, GIF and WebP "as visual content", downscales large images, refuses image files >128 MB (https://code.claude.com/docs/en/tools-reference); Vision accepts JPEG/PNG/GIF/WebP, ≤8000×8000 px, ≤10 MB base64 per image, up to 100 images per request on 200k-context models, 3,000 px per-side limit only above 20 images (https://platform.claude.com/docs/en/build-with-claude/vision). Review frames stay **JPEG** per 10:87 (1024 px long edge, 4 frames + sheets, well inside these limits). GATE-S2.5 keeps its PNG run and adds one JPEG frame set as live evidence. Source: `docs/research/2026-11-28/Q-3-3.md`; parent adds it to 08 §9 / 10 §5. Applies to: 3.13.
- Q-3-4 [B] (asked by 3.10, 3.12, 3.22) 14 §7 scenario assignment.
  → Parent edits 14 §7: the "Offline" e2e moves to slice 3 (3.10's `offline.spec.ts` + 3.22's offline mid-run); "Unknown submit" splits into slice 1 ("Needs check → resubmit/abandon") and slice 3 ("→ list match", covered by 3.12 contract/unit tests and a list-match case in 3.22). Source: parent 2026-11-28. Applies to: 3.10, 3.12, 3.22. Cost if wrong: low.
- Q-3-5 [A] (asked by 3.20b) `content.rewrite` / `lesson.propose`.
  → The spec defines both (08 §7, 09 §4) and no PLAN row builds them, so they get rows in slice 9 (parent informs planner 9). 3.20b shows the provider rejection reason and the retry actions only. Source: 08:285-287, 09:175, parent 2026-11-28. Applies to: 3.20b.
- Q-3-6 [A] Kling default concurrency.
  → Already ruled for slice 9 (Q-9-3): default from 07 §5 (Kling 3), max = documented maximum; parent fixes the 06 text. Not a slice-3 concern.

### Answered after the DL-27…DL-37 update

- Q-3-7 [A, via DL-36] (asked by 3.05) Seedance 2.5 4k finalize.
  → Option (2). DL-36 (human 2026-11-28): "Confirm everything from provider official docs" — official docs decide. 05 §10 quotes the official page: final resolution "Required for the final video and supports only 1080p or 4k" (https://docs.byteplus.com/en/docs/modelark/seedance-2-5, `docs/research/2026-11-27/Q-S-4.md` §2). Finalize offers **1080p and 4k** (manifest `draft.finalResolutions = ['1080p','4k']`); 4k is recorded as "documented, not exercised live" in the manifest's `unverified[]` (owner production integration 2026-11-28 used only 1080p, which does not contradict the docs). The pre-release GATE-S1.2 run adds one 4k-finalize probe. Source: DL-36, parent 2026-11-28. Applies to: 3.05.

### For the parent at refresh (cross-plan, class B; not human questions)

- X-1 Resolved (R-P1): 3.09 creates `provider_settings`; slice 1 creates the project tables complete per 02.
- X-2 Resolved (R-P1a): `dialogue_line` is created by 2.02 and filled by 2.01; slice 3 reads it (`scene.snapshot` `dialogue`).
- X-3 `ShotSpec` zod: if slice 1 (1.17 `spec_json`) or 2.12 already defines it, 3.00a re-exports instead of creating `schema/shotspec.ts`.
- X-4 Host RPC: does 1.10 register handlers by convention or in one switch? 3.00b adds `notify` + connectivity hints there either way (wave 0, alone).
- X-5 1.33's `attempt.confirmUnknown`: which actions exist (03:93 has `match|resubmit|abandon`); 3.12 adds `match` + candidates if missing.
- X-6 2.04 ("injected by formatter", PLAN:184) and 2.13 (PF-PROMPT needs a formatter): 3.01 must reuse 2.04's style injection and own PF-PROMPT only if 2.13 did not implement it.
- X-7 1.34 perf job: is it a CI workflow job? 3.21 changes only spec files; a workflow edit is wave-4 prep (K-4).

### Parking-lot proposals (for `PLAN.md` Open items; parent decides)

- PK-2 Dock/taskbar badge "count of takes ready for review" (13:203) has no PLAN row.
- PK-3 Notification click → navigate to the target scene (13:201 "click focuses target"); slice 3 focuses the window only (Q-3-r11).

## Tasks

### Task 3.00a — Slice-3 API contracts (schemas)

- **Implements:** `docs/spec/03-api-contract.md:76` "Each has a zod payload + zod result in `packages/schema/src/commands/<namespace>.ts`"; the slice-3 rows of 03:82-93 (`provider.updateSettings`, `provider.resume`, `project.resume`, `scene.resume`, `autopilot.start`, `autopilot.pause`, `shot.split`, `shot.writePrompts`, `shot.check`, `card.generate` variants, `take.select|approve|reject {reason}|reroll|finalize {resolution}|delete|review`, `attempt.retry {asIs:true} / {changes}`, `attempt.confirmUnknown {action, providerJobId?}`); `docs/spec/05-provider-layer.md:245-268` `ShotSpec`; plus Q-3-1's additions `project.updateSettings`, `scene.generateDrafts`, `scene.finalizeApproved` and query `spend.summary`.
- **Exact values:** `ShotSpec` fields and enums verbatim from 05:250-268 (`shotSize` ∈ `ECU, CU, MCU, MS, MLS, LS, ELS, OTS, POV, INSERT` nullable; `references[].role` ∈ `character, prop, location, keyframe_start, keyframe_end, chain_frame, voice, style`). Reject reasons `face|action|camera|lighting|voice|other` + note (02:180). `confirmUnknown.action` ∈ `match|resubmit|abandon` (03:93). `take.finalize.resolution` = string validated by the engine against `manifest.capabilities.draft.finalResolutions` (05:197; Seedance 2.5: `1080p`, `4k`, 06:131), not a schema enum (DL-07). `take.reroll {takeId, revise?: boolean}` (Q-3-r21). `card.generate.variants` int ≥1 (upper bound checked in engine from the manifest, Q-3-r18), `kind?: 'draft'|'standard'` (Q-3-r16). `shot.preflight` result gains `formatted?: {prompt, negative?, chars, truncatedFields[]}` (05:277) for the form preview (3.04b). `shot.check` result `{ok, issues[{type: context_conflict|content_risk|continuity, severity, note, field?}]}` (08:282). Provider settings payload per Q-3-2: `provider.updateSettings {provider, accountTier?: 'individual'|'enterprise', families?: [{family, concurrency}]}` (`concurrency` int ≥1, max checked in engine, 07:87-89). `project.updateSettings {patch: Partial<ProjectSettings>}` (02:45). `scene.generateDrafts {sceneId}` → `{takeIds[]}`; `scene.finalizeApproved {sceneId, resolution}` → `{takeIds[]}`; `spend.summary {scope:'scene'|'project', id}` → `{totals: Record<string, number>, takeCount}` (Q-3-r26).
- **Interfaces:** exported zod schemas + inferred types, one per command payload/result, added to the existing per-namespace files (or created if slice 1 has not) and the command map used by `KineClient` (C-1); `ShotSpecSchema`, `ShotSpec`.
- **Depends on:** slice 2 merged (C-1, C-3).
- **Owns:** `packages/schema/src/shotspec.ts`, `packages/schema/src/shotspec.test.ts`, `packages/schema/src/commands/shot.ts`, `packages/schema/src/commands/take.ts`, `packages/schema/src/commands/card.ts`, `packages/schema/src/commands/provider.ts`, `packages/schema/src/commands/attempt.ts`, `packages/schema/src/commands/scene.ts`, `packages/schema/src/commands/project.ts`, their `*.test.ts`, the command-map file and the `export … from` barrels (R-P11; refresh names them), `packages/schema/src/queries/spend.ts` (+test; or the query namespace file slice 1 uses).
- **Needs deps:** none.
- **Files:** Owns + read `docs/spec/03-api-contract.md`, `05-provider-layer.md` §5, `08-llm-backends.md` §7.
- **Steps (TDD):** failing round-trip tests per new payload/result (valid sample round-trips; wrong enum, missing required field rejected) → add schemas → command map entries → `ShotSpec` test with a full and a minimal spec.
- **Acceptance:** every slice-3 command named above has a payload and result schema exported from `@kine/schema` and present in the typed command map; `ShotSpecSchema` matches 05:250-268 field-for-field; round-trip tests pass; no other package changed.
- **Test:** `pnpm --filter @kine/schema test && pnpm verify` → all pass, `guards: PASS`.
- **Review:** full (protocol)
- **Commit:** `feat(schema): add shot planning command contracts`
- **Known questions:** Q-3-r1, Q-3-r4, Q-3-r16, Q-3-r18, Q-3-r21, Q-3-1, Q-3-2, C-29

### Task 3.00b — Core and main seams for slice 3

- **Implements:** `docs/spec/07-generation-tracker.md:21` "Conn -.pause/resume.-> Lim & Poll & Dl"; 09:40-46 pause scopes; 01:50 host RPC `notify`, `net.isOnline` hints, `powerMonitor`; 01:123 `Notifier.notify(event)`; 05:142-151 adapter methods `formatPrompt`, `listForReconcile?`, `finalizeFromDraft?`; 07:27 limiter persisted `provider_settings.concurrency`.
- **Exact values:** none external. Interfaces only; every stub is a no-op that keeps current behaviour (allow-all gates, manifest `limits.concurrencyDefault` as concurrency, formatter stub returns the slice-1/2 prompt path unchanged, `finalizeFromDraft`/`listForReconcile` throw `internal` "not implemented", autopilot stub methods return `invalid_request` "not available").
- **Interfaces (names binding for later tasks):**
  - `core/tracker/gates.ts`: `TrackerGates` = `{ canSubmit(provider, modelId): PauseReason|null; canPoll(provider): boolean; canDownload(provider): boolean; canRunLlm(): boolean; onChange(cb): unsubscribe }`, composed from registered `GateSource`s; limiter/submitter, poller, downloader and the LLM runner consult it (07:21, 09:42-46). `PauseReason` = 02:194 `pause_reason` values.
  - `core/tracker/concurrency-source.ts`: `ConcurrencySource.slotsFor(provider, modelId): number` (stub: manifest default) used by the limiter.
  - `core/connectivity/index.ts`: `createConnectivityMonitor(deps): ConnectivityMonitor & GateSource` stub (always reachable).
  - `core/tracker/provider-state.ts`: `createProviderState(deps): ProviderState & GateSource` stub (never paused).
  - `core/events/notify.ts`: `raiseNotification(kind, {title, body, target})` stub (emits nothing).
  - `core/events/internal.ts` (only if 1.08 has no engine-internal listener API): `onPersistedEvent(type, cb)` after-commit hook.
  - `core/autopilot.ts`: `Autopilot = { start(sceneId), pause(sceneId), resume(sceneId) }` stub.
  - `core/providers/format/index.ts`: `formatShotPrompt(spec, ctx)` stub; `SeedanceAdapter.formatPrompt` delegates to it.
  - `core/providers/byteplus/seedance-finalize.ts`: `buildFinalizePayload(...)`, `draftExpiresAt(...)` stubs; `SeedanceAdapter.finalizeFromDraft` and the draft-accept path delegate.
  - `core/providers/byteplus/seedance-reconcile.ts`: `listCandidates(...)` stub; `SeedanceAdapter.listForReconcile` delegates.
  - Host ports in `core/host/*`: `Notifier.notify({kind, title, body, target, projectId})`; `ConnectivityHints.onOnlineChange(cb)`, `onSuspend(cb)`, `onResume(cb)`; desktop stubs `apps/desktop/src/main/notifier.ts`, `apps/desktop/src/main/connectivity-hints.ts` registered in the host RPC.
- **Depends on:** slice 2 merged (C-5, C-6, C-14, C-15).
- **Owns:** `packages/core/src/tracker/gates.ts` (+test), `packages/core/src/tracker/concurrency-source.ts`, `packages/core/src/connectivity/index.ts`, `packages/core/src/tracker/provider-state.ts`, `packages/core/src/events/notify.ts`, `packages/core/src/events/internal.ts` (if needed), `packages/core/src/autopilot.ts`, `packages/core/src/providers/format/index.ts`, `packages/core/src/providers/byteplus/seedance-finalize.ts`, `packages/core/src/providers/byteplus/seedance-reconcile.ts`, edits to `packages/core/src/providers/byteplus/seedance.ts`, the slice-1 limiter/submitter/poller/downloader files and `core/llm/runner.ts` (gate checks only), the engine composition root, `packages/core/src/host/*` (port types), `apps/desktop/src/main/host-rpc.ts`, `apps/desktop/src/main/notifier.ts`, `apps/desktop/src/main/connectivity-hints.ts` (refresh fixes slice-1 names).
- **Needs deps:** none.
- **Files:** Owns + read 07 §1–§5, 09 §1–§2, 01 §1/§3, 05 §3.
- **Steps (TDD):** gates unit test first (allow-all default; one registered source pausing `submit` for provider X leaves provider Y and polling untouched; `onChange` fires) → implement gates → wire limiter/poller/downloader/runner to consult them (existing slice-1 tests stay green) → stubs + delegation → host ports + main stubs.
- **Acceptance:** `pnpm verify` green with every slice-1/2 test unchanged and passing; gates test proves per-provider and per-activity scoping; `seedance.ts` methods delegate to the three new files; Host exposes `Notifier` and `ConnectivityHints`; no behaviour change visible in the app.
- **Test:** `pnpm --filter @kine/core test && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** full (tracker, protocol)
- **Commit:** `refactor(core): add pause gates and seams for shot planning`
- **Known questions:** Q-3-r2, Q-3-r11, X-4

### Task 3.00c — Renderer slots for slice 3

- **Implements:** 13:61-69 "Banners (top, slim, one at a time by priority)"; 13:55-56 project top bar "Resume … Export" and scene shots canvas actions "Generate drafts for all, Finalize all approved, Autopilot, Resume scene"; DL-22 "registries discover them by convention (… `import.meta.glob`)"; PLAN:20 dev flag.
- **Exact values:** banner priorities 1 disk, 2 offline, 3 provider, 4 Claude, 5 back online (13:63-69); flag `settings.dev.flags.shotPlanning` (Q-3-r6).
- **Interfaces:** (registration follows slice 1's convention for store entities / project hooks, R-P13/R-P14) `BannerBar` (renders the highest-priority active banner from registered banner modules `banners/*Banner.tsx`, each exporting `{priority, useActive(): BannerProps|null}`); `SceneToolbar` and `ProjectToolbar` rendering every module in `canvas/scene-toolbar/*.tsx` / `canvas/project-toolbar/*.tsx` (export `{order, Action}`) found by `import.meta.glob`; `useShotPlanningEnabled()`.
- **Depends on:** slice 2 merged (C-4, C-12, C-22).
- **Owns:** `apps/desktop/src/renderer/banners/BannerBar.tsx`, `apps/desktop/src/renderer/banners/banner-registry.ts` (+test), `apps/desktop/src/renderer/canvas/scene-toolbar/SceneToolbar.tsx`, `apps/desktop/src/renderer/canvas/project-toolbar/ProjectToolbar.tsx`, `apps/desktop/src/renderer/canvas/toolbar-registry.ts` (+test), `apps/desktop/src/renderer/flags/shotPlanning.ts`, edits mounting them in `apps/desktop/src/renderer/canvas/SceneCanvas.tsx` and the root canvas top bar / app shell (refresh names).
- **Needs deps:** none.
- **Files:** Owns + read 13 §3.
- **Steps:** registry ordering unit tests (pure: sort by priority/order, pick top active) → components → mount (empty registries render nothing) → flag hook reads `settings.dev.flags.shotPlanning` from the `app` store slice.
- **Acceptance:** app renders unchanged with empty registries; registry tests pass; `pnpm verify` green; existing e2e (`apps/desktop/e2e/*`) still pass.
- **Test:** `pnpm --filter @kine/desktop test && pnpm verify && pnpm --filter @kine/desktop e2e`.
- **Review:** light
- **Commit:** `feat(desktop): add banner and toolbar slots for shot planning`
- **Known questions:** Q-3-r6, Q-3-r7

### Task 3.01 — ShotSpec schema + formatter (Seedance)

- **Implements:** 05:271-289 (formatter: "Deterministic: the same spec, manifest and context always give the same prompt"; steps 1–6); 14:20 "Golden output per model for a fixed ShotSpec set; truncation priority respects `promptMaxChars`; reference token syntax per model"; 05:365 PF-PROMPT "Formatted prompt ≤ maxChars, all ref tokens present".
- **Exact values:** signature `formatPrompt(spec, { manifest, style, sceneStyleOverride, refsOrdered, subjects }) → { prompt, negative?, refsOrdered, truncatedFields, chars }` (05:276-277); ref order "keyframes and chain frame, then characters (in order of appearance), props, location, voice" (05:282); `image_n_text` tokens "Image 1", "Video 1", "Audio 1" (05:283, https://docs.byteplus.com/en/docs/modelark/seedance-portrait-asset-guide); sections order 05:284; dialogue `<Name> says: "…" (delivery)` and sound only when `nativeAudio ≠ none`; negative `field|inline ("Avoid: …")|none` (05:285); budget = `prompt.recommendedChars ?? prompt.maxChars` (05:286) from the manifest (Seedance value set by 1.16; no hard maximum documented, 06:209 M-1); drop order and blocking `preflight_failed` (05:286); override path 05:287. Seedance 2.5 manifest: `refSyntax` and `negativePrompt` as 1.16 set them (C-8). Join/token/drop details: Q-3-r14.
- **Interfaces:** `formatShotPrompt` in `core/providers/format/index.ts` (stub from 3.00b, now real) + `core/providers/format/{order-refs,tokens,sections,budget}.ts`; `shot.preflight` result `formatted` field (3.00a schema) filled by the handler; PF-PROMPT issue in the rule pre-flight.
- **Depends on:** 3.00a, 3.00b.
- **Owns:** `packages/core/src/providers/format/index.ts`, `packages/core/src/providers/format/order-refs.ts`, `packages/core/src/providers/format/tokens.ts`, `packages/core/src/providers/format/sections.ts`, `packages/core/src/providers/format/budget.ts`, `packages/core/src/providers/format/*.test.ts`, `packages/core/test/fixtures/format/seedance-2-5/*.json` (goldens), `packages/core/src/commands/shot/preflight.ts` (+test), `packages/core/src/domain/preflight.ts` (+test; PF-PROMPT only, X-6).
- **Needs deps:** none.
- **Files:** Owns + read `core/providers/byteplus/models/seedance-2-5.ts`, 2.04 style code (C-24), `core/domain/refs.ts` (C-25).
- **Steps (TDD):** goldens first for a fixed set (text-only; 2 characters + location; dialogue on a native-audio model; negative inline vs field; over budget dropping sound→mood→…; still too long → blocked; prompt_override valid/too long/missing token) → implement order → tokens → sections → budget → PF-PROMPT → `shot.preflight` returns `formatted`.
- **Acceptance:** goldens pass and are byte-stable across two runs; `truncatedFields` lists dropped fields in drop order; subjectAction, ref tokens and dialogue never dropped; over-budget after all drops → `preflight_failed`; with `prompt_override` only length + token checks run; no model ID literal outside `models/` (G4).
- **Test:** `pnpm --filter @kine/core exec vitest run src/providers/format src/domain/preflight src/commands/shot/preflight && pnpm verify`.
- **Review:** full (provider adapter path)
- **Commit:** `feat(core): format shot specs into model prompts`
- **Known questions:** Q-3-r1, Q-3-r14, X-6

### Task 3.02 — `scene.splitShots` step

- **Implements:** 08:279 "`scene.splitShots` | Create videos / autopilot | none | 3 | high | full schema below"; JSON schema 08:298-323; 08:325 "`maximum` is replaced per call with the target model's `duration.max`; the instruction sets the recommended length to `min(15, model.max)` … Engine re-checks durations against the manifest after parsing."; context 08:355 "film.md, scene (slugline, summary, dialogue), target model capability card | other scenes, full script"; capability card 08:363.
- **Exact values:** tools none, max turns 3, effort high (08:279), timeout 300 s (08:264); schema fields `order, summary (≤400), durationSec (min 1, max per model), characters[], lookHints{}, dialogueLineIds[], chainPrev, notes` (08:308-317); capability card fields `promptMaxChars`, reference syntax, duration range, aspect ratios, first/last frame support, native audio, negative-prompt mode, camera vocabulary (08:363) from the manifest; target model and post-processing per Q-3-r12.
- **Interfaces:** step `scene.splitShots` (`core/llm/steps/split-shots.ts`); `buildCapabilityCard(manifest)` (`core/llm/capability-card.ts`, reused by 3.03/3.14); command `shot.split {sceneId}` (03:90) handler; `scene.createVideos` schedules it.
- **Depends on:** 3.00a.
- **Owns:** `packages/core/src/llm/steps/split-shots.ts` (+test), `packages/schema/src/llm/split-shots.ts` (+test), `packages/core/src/llm/capability-card.ts` (+test), `packages/core/src/commands/shot/split.ts` (+test), `packages/core/src/commands/scene/createVideos.ts` (edit, +test), fake-claude scenario file(s) for `scene.splitShots` (Q-3-r5).
- **Needs deps:** none.
- **Files:** Owns + read 1.22 `script-extract` step (pattern), `dialogue_line` (C-11), C-6, C-10, C-12, C-23, C-25.
- **Steps (TDD):** schema test (per-call `maximum` substitution) → capability card from the Seedance 2.5 manifest → step context excludes other scenes/full script → handler with `FakeBackend`: valid output creates shots + nodes + cards in one tx; durations > max or < min → retry issue; unknown character dropped; existing shots → `locked` → createVideos schedules split only when ready and empty.
- **Acceptance:** with `FakeBackend` a 3-shot output creates 3 shots (`SH01..SH03`, `draft_spec`), 3 shot nodes and 3 `shot_video` cards, `shot_look` rows from hints; every duration ≤ model max (and ≥ min after the engine re-check); each shot's `spec_json.dialogue` holds its assigned `dialogue_line` texts (DL-33); the instruction text contains the recommended `min(15, max)`; the shots node goes `preparing → working → ready`; no vendor flag/name in the step (G3).
- **Test:** `pnpm --filter @kine/schema test && pnpm --filter @kine/core exec vitest run src/llm/steps/split-shots src/llm/capability-card src/commands/shot/split src/commands/scene && pnpm verify`.
- **Review:** full (LLM step)
- **Commit:** `feat: split scenes into shots with claude`
- **Known questions:** Q-3-r5, Q-3-r12, DL-33

### Task 3.03 — `shot.writePrompts` step

- **Implements:** (scene dialogue from `dialogue_line`, C-11) 08:280 "`shot.writePrompts` | per scene, batch | Read,Glob,Grep | 6 | high | `{shots[{shotId, spec: ShotSpec}]}`"; 08:346-348 "`film.md` is included **in the prompt text** … Images are passed as project-relative paths for `Read`."; 08:356 context "film.md, scene summary, approved specs of previous/next shot, referenced looks (descriptions + sheet paths), skills, capability card | other scenes"; 08:71 `requires.vision` for image-aware writePrompts.
- **Exact values:** tools `Read,Glob,Grep` → step declares `requires.files: true`, `requires.vision: true`; max turns 6; effort high; timeout 180 s (text steps, 08:264); output uses `ShotSpecSchema` (3.00a); skills none (DL-20); context rules Q-3-r13; sheet path = locked look asset `rel_path` (02:83, 10:57).
- **Interfaces:** `assembleContext(stepId, scope)` in `core/llm/context.ts` (per-call assembly for writePrompts now; 3.13–3.15 add their builders to the same module in later waves — they own only their own builder functions in their step files and call shared helpers here); command `shot.writePrompts {sceneId}` (03:90); scene toolbar action `WritePromptsAction`.
- **Depends on:** 3.00a, 3.00c, 3.01, 3.02.
- **Owns:** `packages/core/src/llm/steps/write-prompts.ts` (+test), `packages/schema/src/llm/write-prompts.ts` (+test), `packages/core/src/llm/context.ts` (+test), `packages/core/src/commands/shot/writePrompts.ts` (+test), `apps/desktop/src/renderer/canvas/scene-toolbar/WritePromptsAction.tsx`, fake-claude scenario for `shot.writePrompts`.
- **Needs deps:** none.
- **Files:** Owns + read `context/film.md` handling (C-11), C-23, C-25.
- **Steps (TDD):** context builder tests (includes film.md text, scene summary, neighbour approved specs only, look descriptions + sheet rel paths, capability card; excludes other scenes) → step schema → handler with `FakeBackend` writes `spec_json` for eligible shots only, keeps `prompt_override` → post-validation (unknown ids) → toolbar action behind the flag.
- **Acceptance:** one run per scene returns a valid ShotSpec per eligible shot, persisted with `shot.upserted`; approved shots and shots with a non-terminal take untouched; context snapshot test proves the include/exclude list of 08:356; capability `vision=false` → `llm_capability_missing`.
- **Test:** `pnpm --filter @kine/schema test && pnpm --filter @kine/core exec vitest run src/llm/context src/llm/steps/write-prompts src/commands/shot/writePrompts && pnpm verify`.
- **Review:** full (LLM step)
- **Commit:** `feat: write structured shot prompts`
- **Known questions:** Q-3-r5, Q-3-r13, GATE-S2.5b, DL-33

### Task 3.04a — Generation form from manifest

- **Implements:** 13:101-114 (Model picker, Params, Prefill order, Variants, Submit); 05:218-230 "The form renders **only** `manifest.params` (DL-07) … When a shot switches models, values the new model rejects are dropped … Prefill order: shot override → project defaults (`projectDefaultKey`) → manifest `default`."; 05:243 "Rules are evaluated in `validate()` and live in the form"; 03:112 `catalog.modelForm`.
- **Exact values:** `ParamSpec` 05:221-225 (`enum → segmented/select, int range → slider+input, bool → switch`, 13:106); `showWhen` `Cond` grammar 05:235-238; "Not supported by <model>" diff label (13:106); submit label draft/final/standard (13:114); variants n per Q-3-r18; data sources per Q-3-r15.
- **Interfaces:** `FormPanel` (lazy, 13:155) opened from the shot card "Open form" action (13:83) and mounted as a side panel in `SceneCanvas`; `form-model.ts` pure functions `buildFields(form)`, `diffOnModelSwitch(prev, next)`, `visibleFields(fields, values)`; query `catalog.modelForm` handler; `card.generate {cardId, variants, kind}` on submit.
- **Depends on:** 3.00a, 3.00c.
- **Owns:** `apps/desktop/src/renderer/form/FormPanel.tsx`, `apps/desktop/src/renderer/form/ParamField.tsx`, `apps/desktop/src/renderer/form/ModelPicker.tsx`, `apps/desktop/src/renderer/form/form-model.ts` (+test), `packages/core/src/queries/catalogModelForm.ts` (+test; create or edit), `packages/schema/src/manifest-cond.ts` (+test, only if C-8 has no pure evaluator), edits to `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` (Open form action) and `apps/desktop/src/renderer/canvas/SceneCanvas.tsx` (side panel), `apps/desktop/e2e/form.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns + read C-8 manifest, C-26 `shot.preflight`.
- **Steps:** `form-model` tests (fields only from params; showWhen; model switch drops + labels; prefill order) → `catalog.modelForm` handler test (core, TDD) → components → Playwright: open form on a shot, only Seedance 2.5 fields shown, a blocking rule shows inline and disables Submit, switching model lists dropped fields.
- **Acceptance:** fields rendered = selected manifest's `params` only; inline rule message from `shot.preflight`; Submit disabled while any `block` issue; prefill order verified in unit tests; e2e passes behind `settings.dev.flags.shotPlanning` (test sets the flag).
- **Test:** `pnpm --filter @kine/core exec vitest run src/queries && pnpm --filter @kine/desktop test && pnpm --filter @kine/desktop e2e -- form.spec.ts && pnpm verify`.
- **Review:** light
- **Commit:** `feat(desktop): render generation form from manifest`
- **Known questions:** Q-3-r3, Q-3-r6, Q-3-r7, Q-3-r15

### Task 3.04b — Form prompt, references and pre-flight sections

- **Implements:** 13:109 References "List with thumbnail, role label (`[Image1]: character Ali, look "jacket"`), source …; add, remove, reorder; count vs manifest limit"; 13:111 Prompt "ShotSpec fields (editable) + read-only formatted final prompt preview with char count vs `promptMaxChars`; "Edit final prompt" sets `prompt_override`"; 13:112 Pre-flight "Inline rule results (block / warn) from `shot.preflight`".
- **Exact values:** preview from `shot.preflight` `formatted` (3.01); limits from `capabilities.refs` (05:189-193); edits via `shot.update` (spec + `prompt_override`, 03:90); thumbnails via `app-media://…?v=poster|original` (03:152).
- **Interfaces:** `PromptSection`, `RefsSection`, `PreflightSection` (3.15 adds the Check button to the last one); `prompt-model.ts` pure helpers (ref label text, count vs limit, override dirty state).
- **Depends on:** 3.04a, 3.01.
- **Owns:** `apps/desktop/src/renderer/form/PromptSection.tsx`, `apps/desktop/src/renderer/form/RefsSection.tsx`, `apps/desktop/src/renderer/form/PreflightSection.tsx`, `apps/desktop/src/renderer/form/prompt-model.ts` (+test), `apps/desktop/src/renderer/form/FormPanel.tsx` (edit), `apps/desktop/e2e/form.spec.ts` (edit).
- **Needs deps:** none.
- **Files:** Owns.
- **Steps:** `prompt-model` tests → sections → Playwright: edit `subjectAction` → preview and char count update; "Edit final prompt" sets override; reorder refs changes `Image n` labels; ref count over limit shows a block issue.
- **Acceptance:** preview equals the engine-formatted prompt; override persisted and shown as "override"; ref add/remove/reorder persisted via `shot.update`; pre-flight block/warn listed inline.
- **Test:** `pnpm --filter @kine/desktop test && pnpm --filter @kine/desktop e2e -- form.spec.ts && pnpm verify`.
- **Review:** light
- **Commit:** `feat(desktop): edit shot prompts and references in the form`
- **Known questions:** Q-3-r3, Q-3-r7

### Task 3.05 — Native draft + Finalize

- **Implements:** DL-04; 04:123-130 ("`native` (Seedance 2.5) | `draft` (480p) → `final` (1080p/4k) | Detail overlay "Finalize" → new take, request = `{draft_task_id, resolution}` only. Disabled when `job.provider_expires_at` passed (14 days); warning from day 12."); 05:371-373 (`finalizeFromDraft` builds `{model, content:[{type:'draft_task', draft_task:{id}}], resolution}`, omit list); 05:366 PF-DRAFT; 13:123 Finalize action.
- **Exact values:** draft `draft: true, resolution: '480p'` (05:373, SE-3 06:119); final resolutions from manifest `draft.finalResolutions` = `['1080p','4k']` (05:373 official page, 06:131; Q-3-7 / DL-36); 4k in `unverified[]` as "documented, not exercised live"; omitted on finalize: prompt (`content.text`), `image_url`/`video_url`/`audio_url`, `duration`, `ratio`, `seed`, `generate_audio`, `omni_reference_task_type` (05:373; docs 2026-11-27, not exercised, https://docs.byteplus.com/en/docs/modelark/seedance-2-5; GATE-S1.2); `model` equal to the draft's; also sent: `watermark:false`, `return_last_frame:true` (Q-3-r16; owner production integration 2026-11-28 sends `watermark:false`); draft TTL 14 days (`manifest.capabilities.draft.ttlDays`, 06:131); expiry rules Q-3-r16; resend error code undocumented → mapped by C-7 (`InvalidParameter.*` → `invalid_request` assumed, 05:92). No live fixture exists (DL-32): contract fixtures are docs-shaped (statuses `queued|running|succeeded|failed|cancelled|expired`, result `content.video_url`, 05:39, 05:154) and every unproven value (`draft_task` body accepted, `return_last_frame` on a final, `created_at` field on GET, draft usage keys, 4k final) is listed in the Seedance 2.5 manifest's `unverified[]`.
- **Interfaces:** `take.finalize {takeId, resolution}` (03:92) → child take `kind='final'`, `parent_take_id` = draft (04:124, 02:174); `buildFinalizePayload` / `draftExpiresAt` in `seedance-finalize.ts` (3.00b stubs); draft-kind decision in `card.generate`; PF-DRAFT; `FinalizeAction` overlay component (mounted by 3.20a) + `finalize-model.ts` (days left, enabled, warning).
- **Depends on:** 3.00a, 3.00b, 3.07. (GATE-S1.2 is a pre-release check, DL-32.)
- **Owns:** `packages/core/src/commands/take/finalize.ts` (+test), `packages/core/src/providers/byteplus/seedance-finalize.ts`, `packages/core/src/providers/byteplus/seedance-finalize.contract.test.ts`, `packages/core/test/fixtures/byteplus/seedance-2-5/draft-final-*.json`, `packages/core/src/commands/card/generate.ts` (edit: draft kind), `packages/core/src/domain/preflight.ts` (edit: PF-DRAFT), the slice-1 submitter file (edit, only if `expiresAt` from `submit()` is not persisted to `job.provider_expires_at`), `apps/desktop/src/renderer/overlay/FinalizeAction.tsx`, `apps/desktop/src/renderer/overlay/finalize-model.ts` (+test).
- **Needs deps:** none.
- **Files:** Owns + read `spikes/byteplus/seedance.ts` `draft-final` dry-run output (`docs/spikes/S1.md:154-240`, body shapes only), 14:39-47; the Seedance 2.5 manifest (its `unverified[]` / `finalResolutions` edit: add the manifest file to Owns at refresh).
- **Steps (TDD):** contract golden: finalize body equals `{model, content:[{type:'draft_task',draft_task:{id}}], resolution, watermark:false, return_last_frame:true}` and contains none of the omitted keys; draft body has `draft:true, resolution:'480p'` → status fixture draft→succeeded→final succeeded (MockAgent) → `take.finalize` handler: not approved / expired / non-native model → `preflight_failed` (PF-DRAFT) → expiry helper tests (day 11 no warning, day 12 warning, day 14 disabled) with fake clock.
- **Acceptance:** contract tests pass on docs-shaped fixtures (MockAgent, no network), marked UNVERIFIED until the pre-release run (DL-32); finalize creates a `final` take linked to its draft and an attempt `waiting`; Finalize disabled after expiry and warns from day 12; draft defaults follow Q-3-r16.
- **Test:** `pnpm --filter @kine/core exec vitest run src/providers/byteplus src/commands/take/finalize src/commands/card src/domain/preflight && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** full (provider adapter)
- **Commit:** `feat: finalize seedance drafts from overlay`
- **Known questions:** Q-3-r16, Q-3-7, DL-32

### Task 3.06 — Takes history, select, approve, reject reasons

- **Implements:** 04:114-151 (take lifecycle, shot state, "Shot `approved` ⇔ it has a selected take with `approved_at` and kind ∈ {`final`, `standard`}"); 13:120 compare "side-by-side compare with another take (synced playhead)"; 13:123-124 actions Select / Approve / Reject (reason + note) / Re-roll and "Take strip | Bottom, virtualized, all takes of the card; ←/→ move, Esc closes"; 03:92 `take.select`, `take.approve`, `take.reject {reason}`, `take.reroll`.
- **Exact values:** reasons Q-3-r17; compare max 2 (UI-2, 13:224); take strip virtualized with `@tanstack/react-virtual` (13:156); events `take.upserted`, `card.upserted`, `shot.upserted` (03:59-61); approved takes never mutate (14:18).
- **Interfaces:** handlers `take/select.ts`, `take/approve.ts`, `take/reject.ts`, `take/reroll.ts`; shot transition functions in `core/domain/shot.ts`; `TakeStrip`, `CompareView`, `RejectDialog` mounted in the overlay shell.
- **Depends on:** 3.00a.
- **Owns:** `packages/core/src/commands/take/select.ts`, `packages/core/src/commands/take/approve.ts`, `packages/core/src/commands/take/reject.ts`, `packages/core/src/commands/take/reroll.ts` (+tests each), `packages/core/src/domain/shot.ts` (+test; create or edit), `apps/desktop/src/renderer/overlay/TakeStrip.tsx`, `apps/desktop/src/renderer/overlay/CompareView.tsx`, `apps/desktop/src/renderer/overlay/RejectDialog.tsx`, `apps/desktop/src/renderer/overlay/takes-model.ts` (+test), overlay shell file from 1.32 (edit), `apps/desktop/e2e/takes.spec.ts`.
- **Needs deps:** `@tanstack/react-virtual` in `apps/desktop` if slice 1 did not add it (wave-2 prep; version via `kine-external-facts`).
- **Files:** Owns + read C-19.
- **Steps (TDD for core):** exhaustive shot-transition table (04:136-149) → handlers (approve of a draft → `final_pending`; of final/standard → `approved`; re-approve another take un-approves the previous one; reject stores reason+note; reroll copies request without seed) → strip/compare/reject UI → Playwright: ←/→ moves takes, Esc closes, compare plays two proxies in sync, reject with reason persists.
- **Acceptance:** core tests cover every 04 §5 transition; approved takes are never modified by later commands; e2e covers strip navigation, compare and reject-with-reason.
- **Test:** `pnpm --filter @kine/core exec vitest run src/commands/take src/domain/shot && pnpm --filter @kine/desktop test && pnpm --filter @kine/desktop e2e -- takes.spec.ts && pnpm verify`.
- **Review:** light
- **Commit:** `feat: manage takes with approve and reject reasons`
- **Known questions:** Q-3-r17

### Task 3.07 — Variants (n takes)

- **Implements:** DL-16; 03:91 "`card.generate` (new take(s); `variants`)"; 05:204 `variants: z.object({ max: z.number() })`.
- **Exact values:** Q-3-r18; takes committed with attempts `waiting` before any submit (04:52); `variant_index` (02:172); prompt = `prompt_override ?? adapter.formatPrompt(spec, ctx)` if slice 1's request builder does not already do it (05:287).
- **Interfaces:** `card.generate {cardId, variants?, kind?}` handler in `core/commands/card/generate.ts`.
- **Depends on:** 3.00a.
- **Owns:** `packages/core/src/commands/card/generate.ts` (+test).
- **Needs deps:** none.
- **Files:** Owns + read C-13, C-14.
- **Steps (TDD):** n=3 on a manifest with `variants.max ≥ 3` → 3 takes (`variant_index` 0..2), 3 attempts `waiting`, one transaction, events; n > max → `invalid_request`; n=1 default; idempotent replay via `command_log` returns the same take ids.
- **Acceptance:** unit tests above pass; `take_count` and `current_take_id` updated once.
- **Test:** `pnpm --filter @kine/core exec vitest run src/commands/card && pnpm verify`.
- **Review:** light
- **Commit:** `feat(core): create one take per variant`
- **Known questions:** Q-3-r18

### Task 3.08 — Batch drafts per scene + script-order scheduler

- **Implements:** 07:97-103 scheduling order ("Order: scene `order_key` → shot `order_key` → card kind (`keyframe_start`, `keyframe_end`, `shot_video`) → take created_at. Sheet cards (no scene) come before all shots."; "Pre-flight rules run immediately before `submitting` … failure → `failed` with `preflight_failed`"; "Independent cards run in parallel up to the limiter"); 13:56 "Generate drafts for all, Finalize all approved".
- **Exact values:** candidates = `waiting` attempts whose causes are clear via `TrackerGates` (3.00b); chain gate `blocked_chain` left to 6.04; batch scope (Q-3-1): eligible = every `shot_video` card of the scene with no non-terminal attempt and no approved take; finalize-all = every approved, unexpired draft without a final).
- **Interfaces:** `core/tracker/scheduler.ts` `nextCandidates(projectDb, limit)` used by the slice-1 dispatcher; `scene.generateDrafts` / `scene.finalizeApproved` handlers (Q-3-1); toolbar actions `GenerateDraftsAction`, `FinalizeApprovedAction`.
- **Depends on:** 3.05, 3.07, 3.00b, 3.00c, 3.10, 3.11.
- **Owns:** `packages/core/src/tracker/scheduler.ts` (+test), slice-1 dispatcher file (edit: use scheduler order), `packages/core/src/commands/scene/generateDrafts.ts` (+test), `packages/core/src/commands/scene/finalizeApproved.ts` (+test), `apps/desktop/src/renderer/canvas/scene-toolbar/GenerateDraftsAction.tsx`, `apps/desktop/src/renderer/canvas/scene-toolbar/FinalizeApprovedAction.tsx`.
- **Needs deps:** none.
- **Files:** Owns + read 07 §5–§6.
- **Steps (TDD, fake clock):** order test across 2 scenes × 3 shots with shuffled creation times → gate-paused provider skipped, others continue → limiter slots respected (never more in flight than slots) → pre-flight failure fails the attempt without a submit → batch commands create one draft per eligible card.
- **Acceptance:** submits happen in script order up to the limiter's slots; a paused provider's cards wait while other providers proceed; "Generate drafts for all" creates drafts for all eligible cards of the scene in one command.
- **Test:** `pnpm --filter @kine/core exec vitest run src/tracker/scheduler src/commands/scene && pnpm verify`.
- **Review:** full (tracker)
- **Commit:** `feat: batch drafts per scene in script order`
- **Known questions:** Q-3-1

### Task 3.09 — Provider concurrency settings

- **Implements:** DL-08; 02:256 `provider_settings | provider, concurrency, account_tier, enabled | DL-08`; 07:83-95 limiter table; 13:57 Settings → Providers "(keys, status, concurrency, account tier)"; 03:82 `provider.updateSettings`; 02:288-297 migrations.
- **Exact values:** Q-3-r8; table `provider_settings(provider, family, concurrency, account_tier, enabled)`, PK `(provider, family)` (Q-3-2, R-P1; 02 §4 as edited by the parent); migration via `drizzle-kit generate`, applied by `migrate(db, { migrationsFolder })` (02:292, https://unpkg.com/drizzle-orm@0.45.4/better-sqlite3/migrator.d.ts); fixture DB at the previous version → migrate → zod-validate JSON columns (02:297, 14:28); project.db gap per Q-3-r9.
- **Interfaces:** `ProviderSettingsRepo` (`core/app/provider-settings.ts`): `get(provider, family)`, `update` with clamp `1 ≤ concurrency ≤ documented max` (tier value for Seedance; manifest `limits.concurrencyMax` otherwise); `ConcurrencySource` implementation (fills the 3.00b stub); `provider.updateSettings` handler; Settings UI `ConcurrencySettings`.
- **Depends on:** 3.00a, 3.00b.
- **Owns:** `packages/core/src/app/provider-settings.ts` (+test), `packages/core/src/tracker/concurrency-source.ts` (+test), `packages/core/src/commands/provider/updateSettings.ts` (+test), app.db schema file (`packages/core/src/app/schema.ts`, edit), new app migration file (creates `provider_settings`) + its fixture DB, `apps/desktop/src/renderer/settings/providers/ConcurrencySettings.tsx`, `apps/desktop/src/renderer/settings/providers/concurrency-model.ts` (+test), the 2.10 providers panel file (edit: mount).
- **Needs deps:** none (drizzle-kit present from 1.07).
- **Files:** Owns + read 06:20-34, 07 §5.
- **Steps (TDD):** migration test on a fixture app.db (table + PK `(provider, family)`) → repo clamp tests per family (Seedance Individual: 3 max; Enterprise: 10 max; Seedream 4 default/16 max independent of tier; values > max rejected with `invalid_request`) → limiter uses the new source (slots change live) → UI (tier select + number input bounded by the max) behind the flag.
- **Acceptance:** Settings → Providers shows one concurrency row per BytePlus family; setting tier Enterprise allows up to 10 Seedance slots, Individual caps at 3, Seedream keeps 4 (max 16); values above the documented max are rejected; the limiter honours the saved value without restart; migration test passes and backup created for project migrations (02:294) if any.
- **Test:** `pnpm --filter @kine/core exec vitest run src/app src/tracker/concurrency-source src/commands/provider && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** full (migrations)
- **Commit:** `feat: configure provider concurrency`
- **Known questions:** Q-3-r8, Q-3-r9, Q-3-2

### Task 3.10 — Connectivity monitor + offline pause

- **Implements:** 09 §1 (lines 5-36) and §2 device/provider rows (09:42-43); "Coming back online" 09:52-57; banners 09:63-65, 13:66,69; 07:68 frozen wheel; 04:97 "Polling pauses but state stays".
- **Exact values:** Q-3-r27; targets 09:16 (`ark.ap-southeast.bytepluses.com`, `ark.ap-southeast-1.byteplusapi.com` only if configured, `api.anthropic.com` for the CLI; Kling/MiniMax/OpenAI/Google only with a saved key); event `connectivity.changed` "device online, per-target reachability" (03:67); banner texts "You're offline. Generations will resume when you're back online. · N paused", "<Provider> is unreachable. Its N jobs are paused.", "Back online, syncing N jobs" (09:63-65).
- **Interfaces:** `createConnectivityMonitor` (fills 3.00b stub) registering a `GateSource` (device offline → all submits/polls/downloads/LLM paused; one target unreachable → that provider only); per-target state machine (`reachable|suspect|unreachable|recovering`) pure in `core/connectivity/target-state.ts`; main `connectivity-hints.ts` polls `net.isOnline()` every 5 s and forwards changes + `powerMonitor` `suspend`/`resume`; `OfflineBanner` (priority 2) and back-online banner (priority 5).
- **Depends on:** 3.00b, 3.00c.
- **Owns:** `packages/core/src/connectivity/index.ts`, `packages/core/src/connectivity/target-state.ts`, `packages/core/src/connectivity/probe.ts`, `packages/core/src/connectivity/*.test.ts`, `apps/desktop/src/main/connectivity-hints.ts` (+test), `apps/desktop/src/renderer/banners/BannerBar.tsx` (edit), `apps/desktop/src/renderer/banners/OfflineBanner.tsx`, `apps/desktop/src/renderer/banners/BackOnlineBanner.tsx`, `apps/desktop/e2e/offline.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns + read 09, 07 §3.
- **Steps (TDD, fake clock + fake net):** target state machine table (suspect at +2 s/+5 s, unreachable, recovering, 3 ok over 5 s) → single failure never goes offline → device offline from `isOnline=false` → gate effects (generating stays generating, waiting → paused `offline`, LLM gate closed) → resume order (status re-fetch staggered ≤2 s, downloads, submits) → banners → e2e: stop fake provider mid-generation → offline banner, no failed cards → restart → "Back online, syncing N jobs" → take completes.
- **Acceptance:** confirmed offline pauses polls/submits/downloads; resumes after stable 5 s; one-provider outage pauses only that provider; no attempt is marked failed by connectivity loss; e2e passes.
- **Test:** `pnpm --filter @kine/core exec vitest run src/connectivity && pnpm --filter @kine/desktop test && pnpm --filter @kine/desktop e2e -- offline.spec.ts && pnpm verify`.
- **Review:** full (tracker)
- **Commit:** `feat: pause and resume on connectivity loss`
- **Known questions:** Q-3-r11, Q-3-r27, Q-3-4 (Offline e2e is slice 3's per the 14 §7 edit)

### Task 3.11 — Provider pause/resume (quota/auth)

- **Implements:** 09:44 "Provider paused | `quota_exhausted`, `auth_invalid`, `permission_denied`, BytePlus `SetLimitExceeded` | that provider's new submits (`pause_reason='provider_paused'`) | polls + downloads of jobs already running (they may still finish) | user presses **Resume** → key re-tested → continue with next waiting card"; 09:66 banner + "OS notification once per pause"; 03:66 `provider.status` (app) `provider, state (ok|paused), reason`; 03:82 `provider.resume`.
- **Exact values:** Q-3-r10; banner "BytePlus: out of credits. N cards waiting. [Open key settings] [Resume]" (09:66), priority 3 (13:67); test call `GET /models` (05:20); P10-b default (see PL-10 above).
- **Interfaces:** `createProviderState` (fills 3.00b stub) as `GateSource` for submits only; hook from the attempt error path (mapped `KineError.code`); `provider.resume {provider}` handler; `ProviderBanner`; `raiseNotification('paused', …)` (3.18).
- **Depends on:** 3.00b, 3.10, 3.18.
- **Owns:** `packages/core/src/tracker/provider-state.ts` (+test), `packages/core/src/commands/provider/resume.ts` (+test), `apps/desktop/src/renderer/banners/ProviderBanner.tsx`, `apps/desktop/src/renderer/banners/BannerBar.tsx` (edit).
- **Needs deps:** none.
- **Files:** Owns + read C-2 `credentials`, C-7.
- **Steps (TDD):** `quota_exhausted` on provider A → A's waiting attempts `paused (provider_paused)`, A's generating jobs keep polling, provider B unaffected → `permission_denied` → attempt `failed`, A paused → restart keeps the pause (credentials status) → resume with valid test → `ok`, waiting cards continue in script order; invalid test → stays paused with message → one notification per pause.
- **Acceptance:** quota/auth pauses that provider only; running jobs still finish; Resume re-tests the key; `provider.status` events emitted; pause survives restart.
- **Test:** `pnpm --filter @kine/core exec vitest run src/tracker/provider-state src/commands/provider && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** full (tracker, keys path)
- **Commit:** `feat: pause provider on quota or auth errors`
- **Known questions:** Q-3-r10, Q-3-r25, P10-b (decided)

### Task 3.12 — Unknown-submit reconcile

- **Implements:** 07:138-151 ("Never resubmitted blindly"; BytePlus row 07:145; sync row 07:147; user prompt 07:151); 04:104-112 recovery; 09:92 `submit_unconfirmed` ("Submit not confirmed — checking" | Match / Resubmit / Abandon); 09:177 "Card shows "Needs check"; overlay lists candidates".
- **Exact values:** Q-3-r19; list endpoint `GET /contents/generations/tasks?filter.model=<model>&page_size=100` (07:145; params 05:46: `page_num` [1,500], `page_size` [1,500], `filter.model` exact one value; docs 2026-11-27, https://docs.byteplus.com/en/docs/modelark/list-video-generation-tasks-api); item fields `created_at` (unix s), `resolution`, `ratio`, `duration`, `draft`, `status` (07:149; docs only — owner production integration 2026-11-28 never calls the list endpoint, so these stay UNVERIFIED, pinned by a contract test on a docs-shaped fixture; live check = pre-release GATE-S1.3, DL-32); ID validity 7 days (07:149); resubmit warning "may be charged twice" (07:151); DL-29 classification (see PL-10 above).
- **Interfaces:** `reconcileUnknown(attemptId)` in `core/tracker/reconcile.ts`; `listCandidates` in `seedance-reconcile.ts` (fills 3.00b stub) using the BytePlus client; `attempt.confirmUnknown {action:'match'|'resubmit'|'abandon', providerJobId?}` handler; `UnknownSubmitPanel` overlay component (mounted by 3.20a).
- **Depends on:** 3.00a, 3.00b. (GATE-S1.3 is a pre-release check, DL-32.)
- **Owns:** `packages/core/src/tracker/reconcile.ts` (+test), `packages/core/src/providers/byteplus/seedance-reconcile.ts`, `packages/core/src/providers/byteplus/seedance-reconcile.contract.test.ts`, `packages/core/test/fixtures/byteplus/seedance-2-5/list-*.json`, `packages/core/src/commands/attempt/confirmUnknown.ts` (+test; create or edit, X-5), `packages/core/src/providers/byteplus/client.ts` (edit only if it lacks a generic GET), `apps/desktop/src/renderer/overlay/UnknownSubmitPanel.tsx`, `apps/desktop/src/renderer/overlay/unknown-model.ts` (+test).
- **Needs deps:** none.
- **Files:** Owns + read `spikes/byteplus/reconcile.ts` (heuristic reference only, never imported) and its 11 synthetic cases.
- **Steps (TDD, fake clock):** heuristic tests ported from S1.3's 11 synthetic cases (window edges inclusive, each param near-miss, claimed exclusion, 0/1/>1) → paging (≤5 pages, ≥1.1 s apart, no early stop) → contract test on a docs-shaped list fixture (UNVERIFIED, DL-32) → unknown attempts from a 2xx-without-id and a 5xx (DL-29) are reconciled the same way → auto-match moves attempt to `generating` and puts the job on the poll wheel → 0/>1 leaves `unknown` with candidates → confirm actions (match picks a candidate; resubmit = new attempt, new idem_key; abandon = `failed`) → sync provider always asks → thumbnail asset lifecycle.
- **Acceptance:** exactly one unclaimed candidate auto-matches; ambiguous or none asks with a candidates list; never resubmits without the user; boot reconciles `unknown` attempts; contract test passes on the docs-shaped fixture.
- **Test:** `pnpm --filter @kine/core exec vitest run src/tracker/reconcile src/providers/byteplus src/commands/attempt && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** full (tracker, provider adapter)
- **Commit:** `feat: reconcile unconfirmed submits`
- **Known questions:** Q-3-r19, Q-3-4, X-5, DL-29, DL-32

### Task 3.13 — Frame samples + Claude draft review

- **Implements:** 08:283 "`draft.review` | DL-10 | Read,Glob,Grep | 6 | medium | `{verdict: pass|warn|fail, issues[{type: face|outfit|action|camera|lighting|other, severity: low|med|high, note, frame?}]}`"; 08:359 context "ShotSpec, frame paths, locked sheet paths per character | film.md except continuity rules"; 08:365-382 flow; 07:178 frame samples "drafts when review enabled (DL-10) or user presses Review | 4 × `frame_sample`"; 10:87 frames; 03:92 `take.review`; 02:179 `take.review_json`.
- **Exact values:** tools `Read,Glob,Grep` (`requires.files`, `requires.vision`), max turns **8** (08 §7, raised 2026-11-28 after the S2.5 re-run measured `num_turns` 7 under `--max-turns 6`), effort medium, timeout 240 s (08:264) — GATE-S2.5 **passed 2026-11-28** (`docs/spikes/S2.md` § Re-runs 2026-11-28: 3 runs incl. one JPEG set, all 5 images read, schema valid, off-colour frame flagged, ≈9–10 s); frames and trigger Q-3-r20; JPEG readable by `Read` per docs (Q-3-3, https://code.claude.com/docs/en/tools-reference); ffmpeg spawn rules 10:93.
- **Interfaces:** `project.updateSettings {patch}` handler (Q-3-1) + `AutoReviewToggle` project-toolbar item; `extractFrameSamples(takeId)` (`core/media/frames.ts`, via the media queue); step `draft.review`; `take.review {takeId}` handler; auto-review hook on draft-ready (via the 3.00b internal event seam); `ReviewPanel` overlay component (mounted by 3.20a); review flag on the shot card.
- **Depends on:** 3.00a, 3.00b. **GATE-S2.5** (PNG run + one JPEG frame set).
- **Owns:** `packages/core/src/media/frames.ts` (+test), `packages/core/src/llm/steps/draft-review.ts` (+test), `packages/schema/src/llm/draft-review.ts` (+test), `packages/core/src/commands/take/review.ts` (+test), `packages/core/src/llm/auto-review.ts` (+test), `packages/core/src/commands/project/updateSettings.ts` (+test), `apps/desktop/src/renderer/canvas/project-toolbar/AutoReviewToggle.tsx`, fake-claude scenario for `draft.review`, `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` (edit: review flag), `apps/desktop/src/renderer/overlay/ReviewPanel.tsx`.
- **Needs deps:** none.
- **Files:** Owns + read C-16, `spikes/cli/review.ts` (prompt/schema reference only).
- **Steps (TDD):** frames integration test on lavfi media (`-f lavfi -i testsrc2=size=640x360:rate=24 -t 2`, 14:73): 4 JPEGs at 10/35/65/90 %, long edge ≤1024, asset rows `frame_sample` → context excludes film.md except continuity rules → `FakeBackend` review stores `review_json` + `take.upserted` → `project.updateSettings` patches `settings_json` (zod-validated) and emits `project.updated` → trigger matrix (manual draft, autoDraftReview off → no auto; on → auto; autopilot running → auto) → `vision=false` → `llm_capability_missing`.
- **Acceptance:** review on demand works; auto only per DL-10; the project toolbar toggle flips `autoDraftReview`; verdict flag on the card (warn/fail); frames saved next to the shot; no vendor names in the step (G3).
- **Test:** `pnpm --filter @kine/schema test && pnpm --filter @kine/core exec vitest run src/media/frames src/llm/steps/draft-review src/llm/auto-review src/commands/take/review src/commands/project && pnpm verify`.
- **Review:** full (LLM step)
- **Commit:** `feat: review drafts with claude`
- **Known questions:** Q-3-r20, Q-3-3 (answered: JPEG readable per docs), Q-3-1, GATE-S2.5

### Task 3.14 — Revise after reject

- **Implements:** 08:284 "`take.reviseAfterReject` | Revise & reroll | Read,Glob,Grep | 4 | medium | `{spec: ShotSpec, changeNote}`"; 08:360 context "ShotSpec, reject reason + note, review issues, capability card"; 04:202 SM-1 "V1: no, user presses "Revise & reroll"."; PRD:403.
- **Exact values:** tools `Read,Glob,Grep`, max 4, effort medium, timeout 180 s (08:264); Q-3-r21.
- **Interfaces:** step `take.reviseAfterReject`; `take.reroll {takeId, revise: true}`; "Revise & reroll" in `RejectDialog`.
- **Depends on:** 3.06, 3.13, 3.03 (capability card/context helpers).
- **Owns:** `packages/core/src/llm/steps/revise.ts` (+test), `packages/schema/src/llm/revise.ts` (+test), `packages/core/src/commands/take/reroll.ts` (edit, +test), `apps/desktop/src/renderer/overlay/RejectDialog.tsx` (edit), fake-claude scenario for `take.reviseAfterReject`.
- **Needs deps:** none.
- **Files:** Owns.
- **Steps (TDD):** context test (reason + note + review issues present) → `FakeBackend` revise → spec saved + new take with `changeNote` → disabled when `prompt_override` set → UI button behind the flag.
- **Acceptance:** reason → revised ShotSpec → reroll creates a new take of the same kind; the change note is visible in the new take's request snapshot.
- **Test:** `pnpm --filter @kine/schema test && pnpm --filter @kine/core exec vitest run src/llm/steps/revise src/commands/take/reroll && pnpm verify`.
- **Review:** full (LLM step)
- **Commit:** `feat: revise prompt from rejection reason`
- **Known questions:** Q-3-r21, GATE-S2.5b

### Task 3.15 — Claude pre-flight check

- **Implements:** DL-10; 05:369 "Claude checks (DL-10) run only in autopilot or when the user presses **Check** (`shot.check`): film-context contradictions and content-filter risk. They return warnings with a suggested rewrite and never block"; 08:282 `preflight.check` (Read,Glob,Grep, 4, medium, `{ok, issues[{type: context_conflict|content_risk|continuity, severity, note, field?}]}`); 08:358 context "film.md, ShotSpec, ref list"; 13:112 "Check with Claude" button.
- **Exact values:** timeout 180 s (08:264); Q-3-r22.
- **Interfaces:** step `preflight.check`; `shot.check {shotId}` handler; "Check with Claude" button + results list in `PreflightSection`.
- **Depends on:** 3.04b, 3.03.
- **Owns:** `packages/core/src/llm/steps/preflight-check.ts` (+test), `packages/schema/src/llm/preflight-check.ts` (+test), `packages/core/src/commands/shot/check.ts` (+test), `apps/desktop/src/renderer/form/PreflightSection.tsx` (edit), fake-claude scenario for `preflight.check`.
- **Needs deps:** none.
- **Files:** Owns.
- **Steps (TDD):** context test → `FakeBackend` result returned and stored on the shot node's `llm_run` → never changes attempt state or blocks submit → button behind the flag.
- **Acceptance:** "Check" runs only on user action (and from autopilot in 3.16); warnings shown; Submit stays enabled when only Claude warnings exist.
- **Test:** `pnpm --filter @kine/schema test && pnpm --filter @kine/core exec vitest run src/llm/steps/preflight-check src/commands/shot/check && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** full (LLM step)
- **Commit:** `feat: add claude preflight check`
- **Known questions:** Q-3-r22, GATE-S2.5b

### Task 3.16 — Scene autopilot

- **Implements:** PRD:408 "one click has Claude split a scene, write every shot prompt and submit all drafts"; 04:162 "Autopilot sub-state (`scene.autopilot_json.stage`): `split → prompts → drafts → done`; each stage persisted on completion; resume continues at the first incomplete stage."; 03:89 `autopilot.start`, `autopilot.pause`; 03:65 `autopilot.updated`; DL-10 (review + Claude check in autopilot).
- **Exact values:** Q-3-r23, Q-3-r22, Q-3-r20.
- **Interfaces:** `Autopilot` (fills the 3.00b stub) orchestrating `shot.split` (3.02), `shot.writePrompts` (3.03), `shot.check` (3.15), batch drafts (3.08); handlers `scene/autopilotStart.ts`, `scene/autopilotPause.ts`; `AutopilotAction` toolbar button with stage/status.
- **Depends on:** 3.02, 3.03, 3.08, 3.13, 3.15.
- **Owns:** `packages/core/src/autopilot.ts` (+test), `packages/core/src/commands/scene/autopilotStart.ts` (+test), `packages/core/src/commands/scene/autopilotPause.ts` (+test), `apps/desktop/src/renderer/canvas/scene-toolbar/AutopilotAction.tsx`, `apps/desktop/e2e/autopilot.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns.
- **Steps (TDD):** stage machine with `FakeBackend` (each stage persisted before the next) → crash after `prompts` → resume starts at `drafts` → pause between stages → LLM signed out pauses autopilot (`paused`) → e2e with fake claude + fake provider: one click → shots, specs, drafts submitted.
- **Acceptance:** split → prompts → drafts run unattended; stages persisted and resumed after restart; `autopilot.updated` events drive the toolbar state.
- **Test:** `pnpm --filter @kine/core exec vitest run src/autopilot src/commands/scene && pnpm --filter @kine/desktop e2e -- autopilot.spec.ts && pnpm verify`.
- **Review:** full (orchestrates tracker + LLM)
- **Commit:** `feat: run scene autopilot`
- **Known questions:** Q-3-r22, Q-3-r23

### Task 3.17 — Resume buttons + home paused state

- **Implements:** 09:178 "Project **Resume** and per-scene **Resume** start from the first unfinished card in script order; autopilot resumes at its stage."; PRD:467-471; 03:83, 03:89 `project.resume`, `scene.resume`; 02:48 `project.paused_reason`, 02:253 app.db `projects.paused_reason`; 13:54 home "paused reason badge"; 03:52 `project.updated` carries `paused_reason`.
- **Exact values:** Q-3-r23.
- **Interfaces:** handlers `project/resume.ts`, `scene/resume.ts` (call `Autopilot.resume` through the 3.00b interface and the scheduler); `computePausedReason()` (`core/project/paused-reason.ts`) fed by gates/provider/LLM status; home card badge; `ResumeSceneAction`, `ResumeProjectAction`.
- **Depends on:** 3.00b, 3.08, 3.10, 3.11.
- **Owns:** `packages/core/src/commands/project/resume.ts` (+test), `packages/core/src/commands/scene/resume.ts` (+test), `packages/core/src/project/paused-reason.ts` (+test), the 1.18 home project-card file (edit), `apps/desktop/src/renderer/canvas/scene-toolbar/ResumeSceneAction.tsx`, `apps/desktop/src/renderer/canvas/project-toolbar/ResumeProjectAction.tsx`.
- **Needs deps:** none.
- **Files:** Owns + read 04 §3 recovery.
- **Steps (TDD):** paused-reason priority tests → scene resume re-queues paused/waiting attempts in script order, leaves failed ones → resumes a paused autopilot (fake) → project resume covers scenes in order → home shows the reason from `projects.paused_reason`.
- **Acceptance:** Resume continues from the first unfinished card in script order; approved/downloaded takes untouched (PRD:416); home shows each project's paused reason.
- **Test:** `pnpm --filter @kine/core exec vitest run src/commands/project src/commands/scene/resume src/project/paused-reason && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** light
- **Commit:** `feat: resume project and scene work`
- **Known questions:** Q-3-r23

### Task 3.18 — Notifications as events

- **Implements:** 01:141 V2-7 "`notification.raised` event → desktop host maps to OS notification"; 03:69 `notification.raised` "kind (`drafts_ready`, `export_done`, `paused`), title, body, target"; 13:201 "Notifications | `notification.raised` … → OS notification via main; click focuses target"; 09:69 "Scene 12: 8 drafts ready for review".
- **Exact values:** Q-3-r25, Q-3-r11; persisted event (03:69 ✓).
- **Interfaces:** `raiseNotification(kind, payload)` (fills the 3.00b stub): persists the event, then calls Host `Notifier.notify`; `createDraftsReadyWatcher()` (`core/events/drafts-ready.ts`) on take-ready events; main `notifier.ts` shows `new Notification()` and focuses the project window on click.
- **Depends on:** 3.00b.
- **Owns:** `packages/core/src/events/notify.ts` (+test), `packages/core/src/events/drafts-ready.ts` (+test), `apps/desktop/src/main/notifier.ts` (+test).
- **Needs deps:** none.
- **Files:** Owns + read 01 §3.
- **Steps (TDD, fake clock):** 3 drafts in a scene finish within 2 s → one `drafts_ready` with count 3; a fourth still running → none until it ends; event persisted and Host notified once; main maps payload to a Notification (Electron API mocked).
- **Acceptance:** "Drafts ready" raises one OS notification per scene batch; the event is replayable; no URL/secret in the payload.
- **Test:** `pnpm --filter @kine/core exec vitest run src/events && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** light
- **Commit:** `feat: notify when drafts are ready`
- **Known questions:** Q-3-r11, Q-3-r25, PK-2, PK-3

### Task 3.19 — Spend log

- **Implements:** DL-17; PRD:460-465 ("Only exact figures the provider reports … Shown per generation (in the detail overlay) and totalled per scene and per project. If a provider reports nothing, the field is left out"); 02:182 `take.usage_json` "provider-reported only (DL-17)"; 13:121 "provider-reported usage/cost (DL-17)".
- **Exact values:** Q-3-r26; Seedance keys `usage.completion_tokens`/`total_tokens` shown raw (06:127; live shape UNVERIFIED, `docs/spikes/S1.md:113`, not gated); totals via query `spend.summary` (Q-3-1).
- **Interfaces:** `summarizeUsage(takes)` and `spendFor(scope, id)` (`core/spend.ts`); `spend.summary` query handler; `UsagePanel` (overlay, mounted by 3.20a); `SpendTotal` in scene and project toolbars.
- **Depends on:** 3.00a, 3.00c.
- **Owns:** `packages/core/src/spend.ts` (+test), `packages/core/src/queries/spendSummary.ts` (+test), `apps/desktop/src/renderer/overlay/UsagePanel.tsx`, `apps/desktop/src/renderer/spend/spend-format.ts` (+test), `apps/desktop/src/renderer/canvas/scene-toolbar/SpendTotal.tsx`, `apps/desktop/src/renderer/canvas/project-toolbar/SpendTotal.tsx`.
- **Needs deps:** none.
- **Files:** Owns.
- **Steps (TDD):** sums per key across takes; keys absent everywhere omitted; no price math anywhere; deleted takes excluded → display formatting tests → toolbar items behind the flag.
- **Acceptance:** only provider-reported numbers appear; a take without usage shows no usage field; scene and project totals equal the sum of their takes' reported keys.
- **Test:** `pnpm --filter @kine/core exec vitest run src/spend src/queries && pnpm --filter @kine/desktop test && pnpm verify`.
- **Review:** light
- **Commit:** `feat: show provider-reported usage`
- **Known questions:** Q-3-r26, Q-3-1

### Task 3.20a — Full detail overlay (panel and mounts)

- **Implements:** 13:116-125 (Main area; Right panel "Final prompt + prompt before rewrite; references with roles (click opens); skills with versions; model, provider, settings (aspect, resolution, duration, seed if supported, draft/final); keyframes and dialogue audio; timing (submitted, finished, duration), provider-reported usage/cost (DL-17), provider job ID; file location (display path) + Reveal; attempts history with full errors (code, message, time, attempt #); Claude draft review result"; "Data source | `take.detail` query only"); PRD:202-216; 09:173 "Full error: provider code + exact message, time, attempt number".
- **Exact values:** `take.detail {takeId}` returns "full request snapshot, attempts with errors, usage, skill uses, file location (display path only)" (03:110); skills section shows "none" until slice 7 (DL-20); seed hidden unless `seed.supported` (06:111); open overlay < 150 ms (13:179).
- **Interfaces:** overlay shell mounts `RightPanel`, `AttemptsHistory`, `UsagePanel` (3.19), `ReviewPanel` (3.13), `UnknownSubmitPanel` (3.12), `FinalizeAction` (3.05); `take.detail` extended fields.
- **Depends on:** 3.05, 3.06, 3.12, 3.13, 3.19.
- **Owns:** overlay shell file from 1.32 (edit), `apps/desktop/src/renderer/overlay/RightPanel.tsx`, `apps/desktop/src/renderer/overlay/AttemptsHistory.tsx`, `apps/desktop/src/renderer/overlay/overlay-model.ts` (+test), `packages/core/src/queries/takeDetail.ts` (edit, +test), `apps/desktop/e2e/overlay.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns.
- **Steps:** `take.detail` test (attempts with normalized errors + provider code/message; no URLs, no absolute paths beyond the display path) → view-model tests → mounts → Playwright: open a failed take → code + message + attempt #; open a draft → Finalize visible; unknown attempt → candidates panel.
- **Acceptance:** every 13 §6 right-panel field present (skills "none", seed per manifest); panels from 3.05/3.12/3.13/3.19 visible in the right states; data only from `take.detail`.
- **Test:** `pnpm --filter @kine/core exec vitest run src/queries && pnpm --filter @kine/desktop test && pnpm --filter @kine/desktop e2e -- overlay.spec.ts && pnpm verify`.
- **Review:** light
- **Commit:** `feat(desktop): complete detail overlay`
- **Known questions:** Q-3-r3

### Task 3.20b — Overlay retry, edit and take actions

- **Implements:** 13:122 "Failed state | Everything editable inline (prompt, refs, skills, model, settings); **Retry as is** / **Submit with changes**"; 09:172-175 retry UX; 04:99 "`attempt.retry` creates a new attempt on the **same take** (`asIs`) or a **new take** when changes are submitted"; 13:123 actions Re-roll, Edit & regenerate, Copy prompt, Delete take; 03:92-93 `take.delete`, `attempt.retry {changes}`.
- **Exact values:** manual retries unlimited (09:174); "Editing while generating creates a new take" (04:100); skills not editable before slice 7 (DL-20); content rejection: show the provider reason + Retry as is / Submit with changes only; `content.rewrite` is a slice-9 row (Q-3-5).
- **Interfaces:** `FailedEditor` (reuses 3.04b sections), `OverlayActions`; `attempt.retry {changes}` handler extension; `take.delete` handler (confirm dialog; deleting a take with a running job follows 04:101).
- **Depends on:** 3.20a, 3.04b.
- **Owns:** `apps/desktop/src/renderer/overlay/FailedEditor.tsx`, `apps/desktop/src/renderer/overlay/OverlayActions.tsx`, `apps/desktop/src/renderer/overlay/RightPanel.tsx` (edit), overlay shell file (edit), `packages/core/src/commands/attempt/retry.ts` (edit, +test), `packages/core/src/commands/take/delete.ts` (+test), `apps/desktop/e2e/overlay.spec.ts` (edit).
- **Needs deps:** none.
- **Files:** Owns.
- **Steps (TDD for core):** retry asIs → new attempt same take; retry with changes → new take with edited request; delete take (queued job cancelled where supported, else result discarded) → UI → Playwright: failed take → edit prompt → Submit with changes → new take; Retry as is → attempt #2.
- **Acceptance:** both retry paths work from the overlay and keep history; delete asks for confirmation; Copy prompt copies the final prompt.
- **Test:** `pnpm --filter @kine/core exec vitest run src/commands/attempt src/commands/take/delete && pnpm --filter @kine/desktop e2e -- overlay.spec.ts && pnpm verify`.
- **Review:** light
- **Commit:** `feat(desktop): retry and edit takes from the detail overlay`
- **Known questions:** Q-3-r3, Q-3-5

### Task 3.21 — Perf budgets enforced

- **Implements:** 13:169-180 budgets (one attempt status update re-renders exactly 1 card; `applyFrame` with 200 changed ids ≤ 4 ms; 100 generations in flight input latency < 50 ms; open scene < 300 ms; open overlay < 150 ms; pan 60 fps p95 ≤ 16.7 ms); 14:118-126 perf tests; 14:133 "Perf | Required on PRs labelled `perf` and on `main` nightly; regression > 10% vs baseline fails".
- **Exact values:** the numbers above; 100 simulated in-flight jobs (14:122).
- **Interfaces:** in-flight simulator for the seeded project (fake provider emitting status changes); perf specs turn warnings into failures.
- **Depends on:** 3.20a, 3.08 (and C-21).
- **Owns:** `apps/desktop/e2e/perf/*` (new and edited specs), `tooling/seed/inflight.ts` (+test) if the simulator lives with the seed generator.
- **Needs deps:** none. CI job edits (if any) are wave-4 prep by the parent (K-4).
- **Files:** Owns + read C-21.
- **Steps:** simulator emits 100 jobs' updates → measure each budget → assert (fail) instead of warn → run locally twice for stability.
- **Acceptance:** each budget is asserted and fails the perf run when exceeded; local run passes on the seeded project.
- **Test:** the 1.34 perf command (refresh names it, e.g. `pnpm --filter @kine/desktop e2e -- perf/`) → passes; `pnpm verify`.
- **Review:** light
- **Commit:** `test(perf): enforce generation tracking budgets`
- **Known questions:** X-7

### Task 3.22 — Slice e2e

- **Implements:** PLAN:231 "Autopilot to drafts, finalize, approve; offline mid-run"; 14:96 "Shot split + prompts + batch drafts + finalize | 3"; PLAN:20 flag flip and removal.
- **Exact values:** fake provider + fake `claude` (14:84); isolation via `KINE_USER_DATA` (14:85).
- **Interfaces:** none new.
- **Depends on:** every other slice-3 task.
- **Owns:** `apps/desktop/e2e/shot-planning.spec.ts`, fake-provider handlers for draft/finalize/list (slice-1 fake server files, edit), `apps/desktop/src/renderer/flags/shotPlanning.ts` (delete), every file that calls `useShotPlanningEnabled()` (edit: remove the gate), the engine-side flag default (edit).
- **Needs deps:** none.
- **Files:** Owns.
- **Steps:** scenario (per the 14 §7 edit, Q-3-4): open approved scene → Autopilot → shots + specs + drafts (fake claude, fake provider) → stop fake provider mid-run → offline banner, no failed cards → restore → drafts ready notification event → one unknown submit (fake provider drops the response) is matched from the list → approve a draft → Finalize 1080p → final ready → approve → shot `approved` → remove the flag and its uses.
- **Acceptance:** spec passes on macOS (Windows in CI when available, K-4); no reference to `shotPlanning` flag remains (`grep -rn shotPlanning apps packages` empty).
- **Test:** `pnpm --filter @kine/desktop e2e -- shot-planning.spec.ts && pnpm --filter @kine/desktop e2e && pnpm verify`.
- **Review:** light
- **Commit:** `test(e2e): cover shot planning`
- **Known questions:** Q-3-4, Q-3-r6
