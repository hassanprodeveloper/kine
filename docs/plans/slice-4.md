# Slice 4 — MOV and export

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 4 (rows 4.01–4.09, `PLAN.md:275-283`); schedule: `docs/spec/PLAN.md` § Group B (combined waves G1–G3, authoritative over the per-slice table at `PLAN.md:287-291`).
Branch: `slice/04-mov-export` · Base: `main` after B.00 merges (sha fixed by the refresh step; planned against `9093a53`) · Max parallel: 4 group-wide (Group B, `PLAN.md` § Group B; pending K-5)
Task branches / worktrees: `task/04/<id>` at `.worktrees/04-<id>` (`scripts/guard.sh` G8 strips leading zeros: `slice/04-…` → `docs/plans/slice-4.md`, `scripts/guard.sh:56-58`).

## Goal

Slice 4 (`PLAN.md:271-283`, PRD § 8 "Export and editor"): a creator can import MOV (incl. ProRes), MP4 and image files into a project (copied untouched, probed, proxied for the canvas) and use them as a take on a shot card or as a shot reference; export the selected takes of the project, a scene or a selection as MP4 (H.264 / H.265, hardware encoders) or MOV (ProRes 422 / 422 HQ) named `S{scene}_SH{shot}_T{take}`, plus an EDL (CMX3600) or FCPXML timeline, in the background with progress and cancel; see storage use by category, move unselected takes to the OS trash and purge proxies; and generation work pauses by itself when the disk is nearly full and resumes when space is freed. Slice e2e: import ProRes → export ProRes + EDL (`PLAN.md:283`), extended to MP4/FCPXML per `14-testing.md` §7.

## Global constraints

Decision log (verbatim, `docs/spec/README.md`):
- DL-30, DL-31, DL-35 (human 2026-11-28, as relayed by the parent; verbatim text lands in README.md via the parent's spec change): DL-30 no Developer ID / notarization (no slice-4 effect); DL-31 no HW encoder → no proxy, play original, libvpx not bundled in V1; DL-35 exports only into `<project>/exports/<timestamp>_<scope>/` + Reveal, user-chosen folder parked.
- DL-12: Headless engine runs in an Electron **utilityProcess**, not the main process; main keeps windows, keychain, protocol, OS integration.
- DL-13: Node state machine and attempt (card) state machine are separate; badge is a projection. See [04](04-state-machines.md).
- DL-16: `n` variants = `n` takes, each with its own attempts.
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs. Process: `docs/process/parallel-work.md`.
- DL-23: Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS. All other slices stay one at a time. Project-level exception to the owner's global "finish one slice before the next" rule, requested 2026-11-27.
- DL-25: The packaged renderer loads only from a custom privileged **`app://`** scheme served by `protocol.handle`; `loadFile`/`file:` are never used. […]

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- Node-first rule: create and persist the node/card before starting its work.

Process boundaries (`docs/spec/01-architecture.md` §1, lines 41-50):
- Renderer "Drawing, local UI state, store of entities received via events | [must not] Hold keys, make network calls, see file paths, import Node APIs".
- Main: "dialogs, `shell.*`"; engine: "All business logic: DB, commands, events, tracker, adapters, CLI runner, ffmpeg, files". Host RPC (main ↔ engine over `parentPort`) carries "`dialog.*`, `shell.trashItem`" (`01-architecture.md:50`).
- So every file picker and OS-trash move is engine → host RPC → main; file paths never reach the renderer.

Shared exact values (copied from the spec):
- ffmpeg spawn: "`spawn(ffmpegPath, argsArray, {shell:false})` only; inputs/outputs validated to be inside the project root; `-nostdin -hide_banner -loglevel error -progress pipe:1` for progress; kill on project close." (`10-storage-media.md:92`; also `12-security.md` §6 "input/output paths resolved and checked inside project root or temp").
- Atomic writes (`10-storage-media.md:73-74`): "Imports | copy to `.part` in the destination folder (same volume) → verify size + sha256 → rename"; "ffmpeg outputs | ffmpeg writes `<target>.tmp.<ext>` → ffprobe check → rename".
- Paths in DB: "Always relative to project root, forward slashes; resolved by `storage/paths.ts`" (`10-storage-media.md` §1).
- Export encoders (`10-storage-media.md:108-112`): H.264 "source res, high bitrate (VBR ~20 Mbps @1080p, scaled), AAC 320k | `h264_videotoolbox` / `h264_mf`"; H.265 "same, `-tag:v hvc1` | `hevc_videotoolbox` / `hevc_mf`"; ProRes 422 "`prores_ks -profile:v 2`, PCM s16le 48 kHz"; ProRes 422 HQ "`prores_ks -profile:v 3`, PCM"; Passthrough "if selected take already matches target codec/container → stream copy".
- Export arg sets VERIFIED on macOS 26.7.1 Intel, FFmpeg 9.1 LGPL (`docs/spikes/S3.md` § S3.3): `prores422: -c:v prores_ks -profile:v 2 -c:a pcm_s16le -ar 48000 out.mov`; `prores422hq: -c:v prores_ks -profile:v 3 -c:a pcm_s16le -ar 48000 out.mov`; `hevc (mac): -c:v hevc_videotoolbox -b:v 20M -tag:v hvc1 -c:a aac -b:a 320k -movflags +faststart out.mp4`; `hevc (win): same with -c:v hevc_mf` (Windows NOT RUN). AVFoundation `isPlayable=true` (`apcn` / `apch` / `hvc1`). Resolve import NOT RUN.
- Proxy encode (consumed from 1.29) VERIFIED on mac (`S3.md` § S3.2): `-vf scale=1280:720 -r 24/1 -c:v h264_videotoolbox -b:v 3M -c:a aac -b:a 128k -ac 2 -movflags +faststart`, written as `<target>.tmp.mp4`, probed, renamed.
- Naming: "Export clip | `S{scene}_SH{shot}_T{take}.{mp4\|mov}` (current order numbers, zero-padded 3/2/2) | `S012_SH03_T02.mov`" and "Numbers in folder names are fixed at creation; export numbers use current order." (`10-storage-media.md:63`, §3 last line).
- Export location: "`exports/<timestamp>_<scope>/` (or user-chosen folder via main dialog)" (`10-storage-media.md:120`); **DL-35: only `<project>/exports/<timestamp>_<scope>/`, user-chosen folder parked** (Q-4-3).
- Disk (`09-offline-errors.md:46`): "free space < 2 GB, or < 2 × expected size of next download | downloads + submits (`pause_reason='disk_full'`) | running provider jobs (picked up later) | after space freed (re-check every 30 s) or Resume; cleanup tool opens". `10-storage-media.md:171-172`: "warn threshold (default: free < 20 GB); pause threshold (free < 2 GB …); proxy resolution 960/1280"; "`fs.statfs` on the project volume before each download/export and every 60 s while active".
- Error code `disk_full` exists in `packages/schema/src/errors.ts` (`ERROR_CODES`, read on main).
- Core tests live under `packages/core/test/**/*.test.ts` (`packages/core/vitest.config.ts`: `include: ['test/**/*.test.ts'], exclude: ['test/fixtures/**', …]`); schema tests sit next to sources (`packages/schema/src/*.test.ts`); desktop unit tests under `apps/desktop/src` (`apps/desktop/package.json` `test: vitest run --passWithNoTests src`), e2e under `apps/desktop/e2e/` (`playwright test`). Paths below assume this; the refresh step re-checks them.
- Every task ends green on `pnpm verify` (`package.json`: `turbo run lint typecheck test build && bash scripts/guard.sh`), one Conventional Commit with the PLAN commit line, no AI attribution.
- No task in this slice owns DB schema files or migrations (B.00 did it, `PLAN.md` § Group B, "No task inside the group owns schema files").

### Consumed contracts (exact spec names; the refresh step checks each against `main`)

| Contract | Producer (unit / task) | Spec source | Used by |
|---|---|---|---|
| `export_job` table: `id, kind ('clips'\|'edl'\|'fcpxml'), params_json, state, progress, out_rel_path` + `error_json, created_at, updated_at, finished_at` (R-P3; `out_abs_path` dropped per DL-35); states `queued\|running\|done\|failed\|cancelled` (Q-4-2) | B.00 | `02-domain-model.md:246`; parent R-P3 | 4.03, 4.06, 4.07 |
| Nullable `take.model_id`, `take.provider` (null = imported); no `take.origin` column; imported origin lives on `asset.origin='imported'` (Q-4-1, R-P5) | 1.17 | `10-storage-media.md:102`; parent R-P5 | 4.02 |
| Card badge falls back to `take.status` when the current take has no attempt (Q-4-1; parent adds the note to 04 §3) | 1.31 (badge projection) | parent R-P5 | 4.02 (if absent at refresh, 4.02 adds it — see Task 4.02) |
| `ProjectSettings.timelineFps: 24\|25\|30` default 24 (Q-4-4) and AppSettings group `storage` (Q-4-11) | B.01a items 3, 4 (G0, `main`) | Q-GB-9, Q-GB-19 | 4.04, 4.05, 4.06, 4.07, 4.08 |
| Host open/save file dialogs over host RPC (if 1.x/2.07 lack them) | B.01b item 4 (G0) | Q-GB-18 | 4.01 |
| Tracker gates `core/tracker/gates.ts` with `GateSource` (`canSubmit`, `canDownload`) and registration; engine modules `core/**/*.module.ts` discovered by `core/engine.ts` | 3.00b; 1.x (`slice-1.md:163`) | Q-GB-16 | 4.08 |
| Root project toolbar actions `canvas/project-toolbar/*.tsx`, banners `banners/*Banner.tsx` | 3.00c | Q-GB-27 | 4.06, 4.08 |
| Renderer store entities, one file per entity under `store/entities/` | 1.x (R-P13) | Q-GB-5 | 4.06 |
| Settings sections `settings/<section>/index.tsx` `{ id, order, title, Page }` | 3.x or B.01b item 2 | Q-GB-17 | 4.07 |
| Overlay actions folder `overlay/actions/*.tsx` exporting `{ order, Action }`, discovered by `import.meta.glob` (DL-22) | 3.20a or B.01b item 1 | Q-GB-13 | 4.06 |
| `asset` table incl. `role` (`take`, `import`, `proxy`, `poster`, `export`, …), `origin` (`generated`\|`imported`\|`derived`), `parent_asset_id`, `state`, probe fields `mime, codec, container, width, height, duration_ms, fps, size_bytes, sha256` | 1.17 | 02 §3 `asset` | all |
| `take`, `card` (`selected_take_id`, `current_take_id`, `take_count`), `scene.order_key`, `shot.order_key`, `attempt.pause_reason` (`disk_full`), `project.paused_reason` | 1.17 | 02 §3 | 4.02, 4.03, 4.07, 4.08 |
| ffmpeg runner `core/media/ffmpeg.ts` (spawn rules, `-progress pipe:1` parsing, kill), proxy + poster jobs `core/media/proxy.ts`, bounded media queue (07 §10: "Bounded queue, ffmpeg concurrency 2"), bundled binaries `apps/desktop/resources/ffmpeg/*` and the way tests locate ffmpeg/ffprobe | 1.29 | `PLAN.md` 1.29; `10-storage-media.md` §5; `07-generation-tracker.md` §10 | 4.01, 4.03, 4.07, 4.09 |
| ffprobe helper (download verify, "ffprobe opens the file", 07 §9); PLAN names `core/media/probe.ts` under 4.01 — if 1.28/1.29 already created it, 4.01 extends it | 1.28 / 1.29 | 07 §9, §10 | 4.01 |
| Path helpers `core/storage/paths.ts` (resolve rel paths, containment check), atomic write helper, slug helper | 1.17 / 1.28 | `10-storage-media.md` §1, §2, §4 | 4.01, 4.02, 4.03, 4.07 |
| Download pipeline `core/storage/download.ts` | 1.28 | `PLAN.md` 1.28; 07 §9 | 4.08 |
| Tracker candidate selection ("Candidates: attempts in `waiting` whose causes are clear (online, provider not paused, disk ok, chain gate open)") — file name fixed by slice 1/3 (`core/tracker/*`, 3.08 `core/tracker/scheduler.ts`, 3.10 `core/connectivity/*`, 3.11 `core/tracker/provider-state.ts`) | 1.27 / 3.08 / 3.10 / 3.11 | `07-generation-tracker.md` §6 item 1 | 4.08 |
| `app-media://` handler and engine `media.resolve(projectId, assetId, variant)` ("asset must be `ready`") | 1.30 | `03-api-contract.md` §7 | 4.07 (lazy proxy regen) |
| Host RPC: `dialog.*` (open file(s) with filters; choose folder) and `shell.trashItem` | 1.10 (host RPC), 1.15 (folder picker), 1.18 (`project.trash`), 2.07 (`sheet.upload` image picker) | `01-architecture.md:50`; `10-storage-media.md:167` | 4.01, 4.06, 4.07 |
| Command/query registration by convention, `ctx = { client, commandId, now }`, `command_log` replay, event emission incl. volatile events (`seq: 0`) | 1.06 / 1.08 / 1.19 | `03-api-contract.md` §1-§3; DL-22 | all core tasks |
| Event types `asset.updated`, `take.upserted`, `card.upserted`, `shot.upserted`, `project.updated`, `attempt.updated`, `notification.raised` (`export_done`, `paused`), volatile `export.progress {exportId, pct}` in `packages/schema/src/events.ts` | 1.08 | `03-api-contract.md` §2 catalogue | 4.01–4.08 |
| `media.reveal {assetId}` (overlay Reveal) and `packages/schema/src/commands/media.ts` | 1.32 | `03-api-contract.md:94`; `PLAN.md` 1.32 | 4.01 (same schema file), 4.06 (Reveal export) |
| Detail overlay; 13 §6 "Actions | … Copy prompt · Export · Delete take" | 1.32 / 3.20 | `13-ui.md` §6 | 4.06 adds the Export action as its own file in the overlay actions folder |
| Generation form References section ("References | List with thumbnail, role label …; add, remove, reorder; count vs manifest limit") and the field where manually added shot references persist | 3.04 / 2.12 | `13-ui.md` §5 | 4.02 |
| Generation card component `cards/GenerationCard.tsx` (`GenerationCard {cardId}`; `shot_video` card actions) | 1.31 (`slice-1.md:743`) | `13-ui.md` §4; Q-GB-15 | 4.02 |
| Root canvas top bar with "Export" (13 §3 "Top bar: project name, Resume, connectivity/provider banners, Export"), Settings screen with sections, banner area ("one at a time by priority") | 1.19 / 3.09 / 3.10 | `13-ui.md` §3 | 4.06, 4.07, 4.08 |
| App settings store + `settings.update` (`app.db.settings` key/value_json), projects root setting | 1.15 | 02 §4; `13-ui.md` §2 step 5 | 4.07, 4.08 |
| `project.resume` (re-evaluates waiting causes) | 3.17 | `PLAN.md` 3.17 | 4.08 (Resume path) |
| Seeded e2e helpers: fake provider + fake `claude`, `KINE_USER_DATA` isolation, project/scene/shot setup, file-dialog stubbing pattern | 1.36 / 1.15 / 3.22 | `14-testing.md` §7 | 4.09 |

Slice 5, 6, 7, 8 code is **not** on this branch (separate slice branches until each merges to `main`, DL-23). Nothing here may depend on it.

## Waves

Schedule = `PLAN.md` § Group B combined waves (authoritative). Verified per `docs/process/parallel-work.md`: dependencies in earlier waves; Owns pairwise disjoint inside slice 4 for each wave; no DB-schema owner (B.00); no hot file (`package.json`, lockfile, root configs, CI) owned by a task. Cross-slice disjointness is checked in `docs/plans/group-B.md`; the shared files this slice edits are listed per wave below for that matrix.

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| G1 | 4.01, 4.03, 4.04, 4.05, 4.07, 4.08 | Cut `slice/04-mov-export` from `main` after G0 (B.00 ∥ B.01a ∥ B.01b). Refresh (consumed contracts above). **No slice-4 prep items** (Q-GB-9, Q-GB-18, Q-GB-19): the host open/save dialogs come from B.01b item 4, the storage settings keys from B.01a item 4, `timelineFps` from B.01a item 3. Q-4-5, Q-4-6, Q-4-7, Q-4-27 answered; every G1 task is dispatchable. Export destination fixed by DL-35. No new npm deps. | 6 slice-4 tasks; group-wide dispatch order (`group-B.md`): 4.03 → 4.01 → 4.08 → 4.04 → 4.05 → 4.07 |
| G2 | 4.02, 4.06 | Per-shot manual-reference field confirmed (Gate P-3); `cards/GenerationCard.tsx` hosts the `shot_video` card actions (else B.01b adds a card-actions slot before the cut, Q-GB-15) | Group-wide order: 4.06 → 4.02; 4.06 rebases after 4.03 |
| G3 | 4.09 | Gate P-1 (Windows) and P-2 (NLE import checklist) scheduled for verification | Slice e2e; slice 4 goes to verification after G3 |

### Files per combined wave (for the Group B matrix)

| Wave | Task | Owns (create unless marked *edit*) |
|---|---|---|
| G1 | 4.01 | `packages/schema/src/commands/media.ts` (+ `media.test.ts`); `packages/schema/src/commands/index.ts` (union barrel line); `packages/core/src/commands/media/import.ts`; `packages/core/src/media/probe.ts` (*edit* if it exists); `packages/core/src/media/import.ts`; `packages/core/test/media/probe.test.ts`; `packages/core/test/media/import.test.ts`; `packages/core/test/commands/media-import.test.ts` |
| G1 | 4.03 | `packages/schema/src/commands/export.ts` (+ `export.test.ts`); `packages/schema/src/commands/index.ts` (union barrel line); `packages/schema/src/events/export.ts` (`export.updated`); `packages/schema/src/events/index.ts` (union barrel line); the notification event schema file (*cond.*: only if the `export_done` kind is missing); `packages/core/src/media/export.ts`; `packages/core/src/media/export-plan.ts`; `packages/core/src/media/export-runner.ts`; `packages/core/src/commands/export/takes.ts`; `packages/core/src/commands/export/cancel.ts`; `packages/core/test/media/export.test.ts`; `packages/core/test/media/export-plan.test.ts`; `packages/core/test/media/export-runner.test.ts` |
| G1 | 4.04 | `packages/core/src/media/edl.ts`; `packages/core/test/media/edl.test.ts`; `packages/core/test/fixtures/edl/*.edl` |
| G1 | 4.05 | `packages/core/src/media/fcpxml.ts`; `packages/core/test/media/fcpxml.test.ts`; `packages/core/test/fixtures/fcpxml/*.fcpxml` (goldens only; the Apple DTD is **not** committed, Q-4-6) |
| G1 | 4.07 | `packages/schema/src/commands/storage.ts` (+ `storage.test.ts`); `packages/schema/src/commands/index.ts` (union barrel line); `packages/schema/src/queries/storage.ts`; `packages/schema/src/queries/index.ts` (union barrel line); `packages/core/src/storage/cleanup.ts`; `packages/core/src/storage/usage.ts`; `packages/core/src/storage/orphans.ts`; `packages/core/src/commands/storage/scan.ts`; `packages/core/src/commands/storage/deleteUnselectedTakes.ts`; `packages/core/src/commands/storage/purgeProxies.ts`; `packages/core/src/commands/storage/resolveOrphans.ts`; `packages/core/src/queries/storage-usage.ts`; `packages/core/test/storage/cleanup.test.ts`; `packages/core/test/storage/usage.test.ts`; `packages/core/test/storage/orphans.test.ts`; `apps/desktop/src/renderer/settings/storage/*` (incl. section module `index.tsx` exporting `{ id, order, title, Page }`; no nav edit, Q-GB-17); **shared edits:** `packages/core/src/media/proxy.ts` (proxy long-edge setting), the engine `media.resolve` file from 1.30 (path at refresh; lazy proxy regen) |
| G1 | 4.08 | `packages/core/src/storage/disk.ts`; `packages/core/src/storage/disk.module.ts` (convention-discovered engine module: registers the gate, starts the 60 s / 30 s timers); `packages/core/test/storage/disk.test.ts`; `apps/desktop/src/renderer/banners/DiskBanner.tsx` (+ test; `banners/*Banner.tsx` convention, no list edit); `packages/core/src/storage/download.ts` (per-download 2 × Content-Length check); `packages/core/src/tracker/gates.ts` (*cond.*: only if it has no registration API). Never `scheduler.ts` (Q-GB-16) |
| G2 | 4.02 | *edit* `packages/core/src/commands/media/import.ts`; `packages/core/src/media/import-take.ts`; `packages/core/src/media/import-ref.ts`; `packages/core/test/media/import-take.test.ts`; `packages/core/test/media/import-ref.test.ts`; `apps/desktop/src/renderer/import/ImportTakeButton.tsx`; `apps/desktop/src/renderer/import/ImportReferenceButton.tsx`; `apps/desktop/src/renderer/import/*.test.tsx`; `apps/desktop/src/renderer/cards/GenerationCard.tsx` (mount line; *cond.* badge no-attempt fallback / DL-31 "No preview"); another 1.31 `apps/desktop/src/renderer/cards/*` badge/preview file (*cond.*, same two items only); `apps/desktop/src/renderer/form/RefsSection.tsx` (mount line). Never `ShotCardNode.tsx` or `FormPanel.tsx`; no overlay file (Q-GB-12, Q-GB-15) |
| G2 | 4.06 | `apps/desktop/src/renderer/export/*` (dialog, jobs panel); `apps/desktop/src/renderer/store/entities/exportJobs.ts` (R-P13); `apps/desktop/src/renderer/canvas/project-toolbar/ExportAction.tsx` (3.00c convention, no top-bar edit); `apps/desktop/src/renderer/overlay/actions/ExportTakeAction.tsx` (exports `{ order, Action }`, Q-GB-13); `packages/core/src/commands/export/timeline.ts`; `packages/core/src/media/timeline-build.ts`; `packages/core/test/media/timeline-build.test.ts`; `packages/core/test/commands/export-timeline.test.ts`; *edit* `packages/core/src/commands/export/takes.ts` (disk pre-check via 4.08); `apps/desktop/e2e/export-dialog.spec.ts`. No shared edit |
| G3 | 4.09 | `apps/desktop/e2e/export.spec.ts`; `apps/desktop/e2e/fixtures/media-export.ts` (lavfi media generator for the test) |

Cross-slice result (`docs/plans/group-B.md`, accepted): slice 4 has **no** shared file with another Group B task. Generation form: 4.02 mounts only in `form/RefsSection.tsx`, never `FormPanel.tsx` (Q-GB-12; if the mount can only go into `FormPanel.tsx`, that is `NEEDS_CONTEXT` at refresh, merge rule M-3). Shot card: 4.02 only in `cards/*`, `ShotCardNode.tsx` is slice-6-only (Q-GB-15). Overlay: one file per action (Q-GB-13). Settings: section module per folder (Q-GB-17). Tracker: `GateSource` + `disk.module.ts`, `scheduler.ts` is 6.04's (Q-GB-16). `download.ts` / `proxy.ts`: 4.08 / 4.07 only; 6.03 uses `last-frame.module.ts` (Q-GB-10). Take verbs: none in slice 4 (Q-GB-27). Union barrels (`schema/src/{commands,events,queries}/index.ts`) merge by `merge=union`.

## Answers & rulings

Binding for every task. Format per `docs/process/question-protocol.md`.

### PL-10 items in this unit (K-2, answered 2026-11-28: keep the planned defaults below)

- Q-4-K2a [B, answered K-2 / P10-j] HEVC export bit depth.
  → **Decided: no `-pix_fmt` (encoder default), the arg set VERIFIED in S3.3** (10-bit ProRes source gave `Main 10`, `hvc1`, AVFoundation-playable). Alternative: force 8-bit `-pix_fmt yuv420p` for compatibility (not run with `hevc_videotoolbox`; would need `node spikes/media/export.ts --format hevc` re-run with the flag added before code depends on it). Source: `docs/spikes/S3.md` § S3.3 note, § Proposed spec deltas 1. Applies to: 4.03. The args live in one table constant in `core/media/export.ts`, so the K-2 answer is a one-line change.
- Q-4-K2b [B, answered K-2 / P10-k] H.265 "same" as H.264.
  → **Decided: same bitrate rule as H.264 (20 Mbps at 1080p, scaled per Q-4-10) and same audio (`-c:a aac -b:a 320k`)**, as used in S3.3. Alternative: a lower HEVC bitrate (HEVC is more efficient) — no source for a number. Source: `S3.md` § S3.3 ("`-b:v 20M` for H.265 follows the table's 'same' as H.264"), § Proposed spec deltas 2. Applies to: 4.03.
- Q-4-K2c [B, answered K-2 / P10-l] `+faststart` on export MP4.
  → **Decided: add `-movflags +faststart` to both MP4 exports (H.264 and H.265)**, as in S3.3 and consistent with the proxy rule (`10-storage-media.md` §5). Alternative: omit it (10 §7 row does not state it). Source: `S3.md` § Proposed spec deltas 3. Applies to: 4.03.
- K-2 kept all three defaults (human 2026-11-28); the parent records them in 10 §7.

### Rulings (class A / B, answered by the planner)

- Q-4-8 [A] (Task 4.02) Is import-as-take a new `take.*` command?
  → No. `media.import {kind, role, target}` with a card target covers it ("Target | as reference (look/shot), or as a take on a card", `10-storage-media.md:102`; `03-api-contract.md:94`). Slice 4 owns no `core/commands/take/*` file. Applies to: 4.01, 4.02.
- Q-4-9 [A] (Task 4.01) How does the engine get the file path, given the renderer never sees paths?
  → The engine opens the OS file dialog through host RPC `dialog.*` (`01-architecture.md:50`; renderer "see file paths" forbidden, `01-architecture.md:41`). `media.import` carries no path; it returns `{ importId }` at once (03 §6: "commands that start long work return immediately with IDs"); assets appear via `asset.updated`. Cancelled dialog → result `{ importId, assetIds: [] }`, no rows. Applies to: 4.01, 4.02.
- Q-4-10 [B] (Task 4.03) "VBR ~20 Mbps @1080p, scaled": scaling rule.
  → `bitrateMbps = max(2, round(20 × (width × height) / (1920 × 1080)))`, passed as `-b:v <n>M`; same for H.265 (Q-4-K2b). Source res kept, no `-vf scale`. Cost if wrong: one function + its unit test.
- Q-4-11 [B] (Tasks 4.07, 4.08) Storage settings keys.
  → App settings group `storage`: `warnFreeBytes` (default `20e9`), `pauseFreeBytes` (default `2e9`), `proxyLongEdge` (`1280 | 960`, default `1280`). Bytes in decimal GB (10^9). Added on `main` by B.01a item 4 (Q-GB-19). Cost if wrong: rename keys + a settings data migration of one JSON value.
- Q-4-12 [B] (Task 4.01) Accepted inputs.
  → Extensions per `10-storage-media.md:98`. Video codecs accepted (by ffprobe `codec_name`): `prores`, `h264`, `hevc`, in `.mov` or `.mp4`; images `png`, `mjpeg` (jpg), `webp`; audio `.wav/.mp3/.m4a` accepted into `imports/` (kind `audio`, no proxy). Anything else, or ffprobe failure → `invalid_request` "Unsupported or damaged file", no row kept, `.part` removed. Cost if wrong: one allow-list.
- Q-4-13 [B] (Task 4.01) Asset rows for imports.
  → Library/ref imports: `role='import'`, `origin='imported'`, `rel_path` `imports/<slug-of-basename>.<ext>` (slug rules 10 §2; collision `-2`, `-3`); `state='pending'` while copying, `ready` after verify + rename, `failed` on error (`error` in the event's message only). ENOSPC while copying → asset `failed`, result error `disk_full`. No progress event (catalogue has none for imports). Derived proxy/poster (video) or 512 px JPEG thumbnail (`poster` role, images, 07 §10) are enqueued on the 1.29 media queue after `ready`. Cost if wrong: folder/role rename.
- Q-4-14 [B] (Task 4.02) Imported take details.
  → Only `shot_video` cards accept a take import in slice 4 (keyframe cards belong to slice 6, not on this branch; sheet cards use `sheet.upload`, 2.07); image/audio into a `shot_video` card → `invalid_request`. File: `scenes/<scene folder>/<shot folder>/takes/T{NN}_std_{height}p_import.{ext}` (pattern of `10-storage-media.md` §3 with `model-short = import`). Take `kind='standard'`, `status='ready'`, `model_id = null`, `provider = null`, next `number` for the card, `variant_index=0`, `finished_at = now`, `request_json` = `{ imported: { originalName, importedAt } }` (no paths), **no attempt rows** (Q-4-1). Output asset `role='take'`, `origin='imported'`. Card `current_take_id` = the new take, `take_count` + 1; `selected_take_id` set only when the card had none. Sidecar JSON (10 §12) written with `model: null`, `providerJobId: null`. Cost if wrong: naming + one handler.
- Q-4-15 [B] (Task 4.03) Which takes are exported, and naming.
  → Per shot in scope, the `shot_video` card's `selected_take_id` take with output asset `ready`; shots without one are skipped and listed in `params_json.skipped[] = {shotId, reason:'no_selected_take'}`. Scope `project` = all scenes; `scenes` = listed scene ids; `selection` = listed take ids (each must be a ready `shot_video` take; it need not be selected). Name: scene = 1-based rank of `scene.order_key`, shot = 1-based rank within its scene, take = `take.number`; padded 3/2/2 (`10-storage-media.md:63`). Two selected takes of one shot in a `selection` export get distinct names because `T` differs. Cost if wrong: one pure function + its tests.
- Q-4-16 [B] (Task 4.03) Passthrough match.
  → Stream copy (`-c copy`) when: target H.264 and source `container mp4` + `codec h264`; target H.265 and source `mp4` + `hevc` (add `-tag:v hvc1`); target ProRes 422 and source `mov` + `prores` + ffprobe `profile` `Standard`; ProRes 422 HQ and `HQ`. Otherwise encode. Cost if wrong: one predicate.
- Q-4-17 [B] (Task 4.03) Job execution.
  → One running export job per project; more jobs wait in `queued`. Clips render in scene → shot order, one ffmpeg process at a time (the 07 §10 media queue is not used, so proxies keep flowing). `pct` = sum of done clip durations + current `out_time_us` over total duration, emitted at most every 250 ms as volatile `export.progress {exportId, pct}`. Cancel kills ffmpeg, deletes the current `.tmp.<ext>`, keeps finished clips, state `cancelled`. Project close or engine restart with a `running`/`queued` job → `failed` with `{code:'internal', message:'Export interrupted'}` and `.tmp.*` files in its folder deleted on next open. ffmpeg non-zero exit → `failed` `{code:'internal', message:'Export encode failed (<encoder>)'}`; ENOSPC → `disk_full`. Encoder absent → `failed` `{code:'invalid_request', message:'<format> is not available on this computer'}`. Every state/progress change of an `export_job` row emits persisted `export.updated` (Q-4-2a); `updated_at` maintained, `finished_at` set on terminal states, failures in `error_json`. Done → `notification.raised {kind:'export_done'}`. Export works offline (`09-offline-errors.md:42`). Each output file gets an asset row `role='export'`, `origin='derived'`, `parent_asset_id` = source take asset. Cost if wrong: runner internals only.
- Q-4-18 [B] (Task 4.03) Folder name.
  → `exports/<YYYYMMDD-HHmmss>_<scope>/`, local time, scope label `project` \| `scenes` (or `scene-<NNN>` when exactly one) \| `selection`. Cost if wrong: one formatter.
- Q-4-19 [B] (Tasks 4.04, 4.05, 4.06) Where timeline code lives.
  → 4.04 and 4.05 are pure writers with their own input types (`EdlInput`, `FcpxmlInput`) and goldens; no command. 4.06 (G2) owns `core/media/timeline-build.ts` (finished clips job → writer inputs) and the `export.timeline` handler, because it needs 4.03, 4.04 and 4.05 merged. `export.timeline {exportId, format}` requires a `clips` job in state `done` (else `invalid_request`), creates an `export_job` of kind `edl`/`fcpxml`, writes `<same folder>/<folder name>.edl|.fcpxml` atomically (10 §4 text rule). The dialog sends it after the clips job reports done. Cost if wrong: move one handler.
- Q-4-20 [B] (Task 4.07) "Used as a chain source or reference".
  → A take is protected when its output asset id, or any asset whose `parent_asset_id` is that asset, appears in the refs of any non-deleted take's `request_json` (and in `attempt.request_json` overrides), or is a look's `locked_sheet_asset_id` / `voice_ref_asset_id`. Chain sources from slice 6 are covered once 6.03 stores the last frame with `parent_asset_id` = take asset (matrix note for slice 6; if slice 6 does it differently, the verifier of whichever slice merges second adds the check). Cost if wrong: one predicate + tests; data loss risk is bounded by OS trash.
- Q-4-21 [B] (Task 4.07) Delete-unselected details.
  → Scope `project` (all cards) or `scene` (cards of that scene's shots). Excludes selected, approved, protected (Q-4-20), and takes whose latest attempt is not terminal. Originals + sidecars → `shell.trashItem` via host RPC; derived proxies/posters/frames of those takes are unlinked (regenerable). Rows kept: `take.deleted_at`, `asset.state='deleted'`. "Bytes to free before confirm" = `storage.usage` returns `reclaimable.unselectedTakes` (total and per scene), so no extra query. Cost if wrong: payload field rename.
- Q-4-22 [B] (Task 4.07) Purge proxies + lazy regen.
  → `storage.purgeProxies` unlinks files under `proxies/` (not OS trash: regenerable), sets proxy/poster rows `state='deleted'`. `media.resolve` for a `proxy`/`poster` variant whose row is `deleted` or missing enqueues the 1.29 proxy/poster job and answers 404 until ready; `asset.updated` lets the renderer retry. Cost if wrong: one branch in resolve.
- Q-4-23 [B] (Task 4.07) Usage computation.
  → Categories of `10-storage-media.md:166` from asset rows (`size_bytes` by role/origin): originals (take, sheet, keyframe), imports, proxies, posters/frames, exports; `tmp` and `backups` (`project.db.bak-v*`) by `stat` of those paths; per scene via take → card → shot → scene. `storage.scan` = orphan scan (files under managed folders with no asset row) returning `{relPath, bytes}[]`, and "Clean tmp" (`10-storage-media.md:170`). `storage.resolveOrphans {items:[{relPath, action:'trash'|'adopt'}]}` (Q-4-2c): each `relPath` re-validated as an orphan inside the project root; trash via `shell.trashItem`; adopt = probe (4.01's `probeMedia` is not on the branch in G1 → use the slice-1 probe helper) + asset row `role='import'`, `origin='imported'` at its current path. Cost if wrong: query shape.
- Q-4-24 [B] (Task 4.08) Disk pause mechanics.
  → Check = `statfs(projectRoot)` → `bavail * bsize` (Q-4-7). Pause when free < `pauseFreeBytes`; per download also when free < 2 × `Content-Length` at download start. While paused: waiting attempts → `paused` `pause_reason='disk_full'`; new downloads are not started; attempts already `downloading` keep their state (04 §3 "Polling pauses but state stays"); running provider jobs keep polling. `project.paused_reason='disk_full'` (+ `project.updated`), one `notification.raised {kind:'paused'}` per pause. Checks every 60 s while any attempt is active, every 30 s while paused (09 §2 vs 10 §11: both apply, by state), and before each download/export. Resume automatically when free ≥ `pauseFreeBytes` (no hysteresis), or via `project.resume` (re-evaluates causes). Cost if wrong: thresholds/timers in one module.
- Q-4-25 [B] (Tasks 4.02, 4.06, 4.07) Dev flag.
  → No `settings.dev.flags` flag: every UI task in this slice lands complete and usable on its own (`PLAN.md` Rules "Unfinished UI"). 4.09 has nothing to flip. Cost if wrong: add a flag check in slice-4-owned components only.
- Q-4-26 [B] (Tasks 4.03, 4.09) Hardware encoders in automated tests.
  → ProRes (`prores_ks`, software) tests always run. H.264/H.265 integration tests run when `ffmpeg -encoders` lists the platform encoder and `KINE_TEST_HW_ENCODERS` is not `0`; otherwise `it.skipIf` with the reason in the test name, reported as NOT RUN (never as pass). Cost if wrong: test guards only.

### Parent answers (2026-11-28)

- Q-4-1 [B] (asked by Task 4.02) How is an imported take represented?
  → No new take column. Parent ruling R-P5: `take.model_id` / `take.provider` are NULLABLE (null = imported), created so by 1.17; the take's output asset carries `asset.origin='imported'` (02 §3 asset `origin generated|imported|derived`; 10 §6 Target). An imported take is `status='ready'` with **zero attempt rows**; the card badge falls back to `take.status` when the take has no attempt. Parent adds this note to 04. Source: parent ruling R-P5, 2026-11-28. Applies to: 4.02, 4.07, 4.09. Cost if wrong: low.
- Q-4-2 [B] (asked by Tasks 4.03, 4.06, 4.07) Export/storage contract gaps.
  → (a) Add persisted event `export.updated {id, kind, state, progress, outRelPath, error}` (03 §2 entity-patch pattern). (b) B.00 already has `error_json`, `created_at`, `updated_at`, `finished_at` on `export_job` (R-P3); states `queued|running|done|failed|cancelled`. (c) Add command `storage.resolveOrphans {items:[{relPath, action:'trash'|'adopt'}]}` (10 §11 "user trashes or adopts"); adopt = asset row `role='import'`, `origin='imported'` at its current path, probed. Parent edits 03/02. Source: parent 2026-11-28. Applies to: 4.03, 4.06, 4.07. Cost if wrong: low.
- Q-4-4 [B] (asked by Tasks 4.04, 4.05, 4.06) Timeline fps source.
  → `ProjectSettings.timelineFps: 24 | 25 | 30`, default 24, in `project.settings_json` (no migration), editable in the export dialog and persisted through the existing project settings update path. All timeline timecodes are computed at that rate from each clip's duration (`frames = round(durationSec × fps)`); clips are not retimed. Parent edits 02. The zod field is added on `main` by B.01a item 3 (Q-GB-9). Source: parent 2026-11-28; `10-storage-media.md:118`. Applies to: 4.04, 4.05, 4.06. Cost if wrong: low.
- Overlay actions (asked by group-B hot spot 4.02/4.06 vs 5.04) → overlay actions live in a convention-discovered folder, one file per action (DL-22). 4.06 adds its overlay "Export" action as its own file there; 4.02 adds no overlay action. Source: parent 2026-11-28. Applies to: 4.02, 4.06.
- P-1 Windows encoders gate accepted as written (K-4 status: see Human decisions below).
- Q-4-5 [C→B] (asked by Task 4.04) CMX3600 format.
  → Facts (`docs/research/2026-11-28/Q-4-5.md`; official Resolve/Premiere pages were unreadable): header `TITLE: <name>` then `FCM: NON-DROP FRAME`, event and comment forms from an Autodesk vendor sample (https://help.autodesk.com/cloudhelp/ENU/SG-Editorial/files/ed-import-cut-depth/SG_Editorial_ed_edl_events_html.html); "The CMX EDL format limits the length of the tape name to eight characters" (Autodesk, https://download.autodesk.com/us/systemdocs/help/2011/smoke/files/WS1a9193826455f5ff1dbc2985116285e2cb47541.htm); event line layout from OpenTimelineIO's CMX3600 writer (**third-party reference**, https://raw.githubusercontent.com/OpenTimelineIO/otio-cmx3600-adapter/main/src/otio_cmx3600_adapter/cmx_3600.py): `"{edit:03d}  {reel:8} {kind:5} C        {src_in} {src_out} {rec_in} {rec_out}"`; marker comment `* LOC: <tc> <color> <comment>` (Autodesk sample + OTIO); ≤999 events per EDL (community report, UNVERIFIED).
  Parent ruling [B] (parent edits 10 §7, since "reel = clip name" breaks the 8-char limit): reel = 8-char compact `S` + scene(3) + shot(2) + take(2), e.g. `S0120302`, unique per take; each event line followed by `* FROM CLIP NAME: <S012_SH03_T02.mov>`; track kind `V`, transition `C`; source in = `00:00:00:00`, source out = clip duration; record start `01:00:00:00`, contiguous; one `* LOC: <rec_in> YELLOW <scene label>` marker at each scene's first event; at most 999 events per EDL, more → split into several files with a suffix. Line ending LF (planner ruling, OTIO writer; cost low). Resolve/Premiere import stays under Gate P-2 (blocks slice PASS, not the build). Source: parent 2026-11-28. Applies to: 4.04, 4.06, 4.09. Cost if wrong: low (golden + writer).
- Q-4-6 [C→B] (asked by Task 4.05) FCPXML version, DTD, structure.
  → Facts (`docs/research/2026-11-28/Q-4-6.md`): Final Cut Pro 13.0 (2026-11-18) "Updates FCPXML to version 1.15" (https://support.apple.com/102825); Resolve's supported version UNVERIFIED (third-party reports only; 1.11–1.14 reportedly need Resolve 21+). Only published DTD = 1.10 (https://developer.apple.com/documentation/professional-video-applications/document-type-definition), no redistribution license → not committed. Structure: `fcpxml` > `resources` (`format`, `asset` > `media-rep src` required) > `event` > `project` > `sequence` (`format` required) > `spine` > `asset-clip` (`ref` required); `library` optional; `<marker start duration value [note]>` inside `asset-clip` in local clip time, not in spine/sequence; time = rational seconds (`"1001/30000s"`, `"5s"`). `media-rep src` may be relative to the FCPXML file — VERIFIED for FCP (https://developer.apple.com/tutorials/data/documentation/professional-video-applications/media-rep.json), Resolve UNVERIFIED.
  Parent ruling [B]: target **FCPXML 1.10**; relative `src` (`./<clip>`), FCPXML written in the export folder next to the clips; scene markers on the first `asset-clip` of each scene at its local start; `frameDuration = 1/<fps>s`, times as reduced rationals in frame units. Test = golden + structural assertions; DTD validation only when `KINE_FCPXML_DTD=<local path>` is set, else NOT RUN. FCP/Resolve import in Gate P-2. Parent updates 10 §7, 10 S-2, 14 T-2 with the URLs. Source: parent 2026-11-28. Applies to: 4.05, 4.06, 4.09. Cost if wrong: low (writer + golden).
- Q-4-27 [C→B] (asked by Task 4.05) FCPXML 1.10 attribute names.
  → From DTD 1.10 (`docs/research/2026-11-28/Q-4-6.md` § "Q-4-27 attributes (DTD 1.10)"; https://developer.apple.com/documentation/professional-video-applications/document-type-definition.md): `fcpxml version` #FIXED "1.10"; `format id` ID #REQUIRED, `name`/`frameDuration`/`width`/`height`/`colorSpace` #IMPLIED; `asset id` #REQUIRED, `format` IDREF, `name`/`start`/`duration`/`hasVideo`/`hasAudio`/`audioSources`/`audioChannels`/`audioRate` #IMPLIED; `media-rep kind` (`original-media`\|`proxy-media`, default `original-media`), `src` #REQUIRED; `sequence format` IDREF #REQUIRED, `duration`/`tcStart` #IMPLIED, `tcFormat` `DF`\|`NDF`; `asset-clip ref` IDREF #REQUIRED, `offset`/`name`/`start`/`duration`/`tcFormat` #IMPLIED; `marker start` + `value` #REQUIRED, `duration`/`note` #IMPLIED. Time values are CDATA (no pattern check). Parent ruling [B]: set `tcFormat="NDF"` (sequence and asset-clips), `hasVideo="1"`, `hasAudio` from the probe, an explicit `duration` on every `asset-clip`. Source: parent 2026-11-28. Applies to: 4.05, 4.06. Cost if wrong: low.
- Q-4-7 [C] (asked by Task 4.08) Free bytes from Node `statfs`.
  → `fsPromises.statfs(path[, {bigint}])` returns `fs.StatFs`; bytes available to the user = `bavail * bsize` ("Free blocks available to unprivileged users. Multiply by statfs.bsize to get the number of available bytes."); added v19.6.0 / v18.15.0. Use `bigint: false` (plain numbers). Windows-specific behaviour UNVERIFIED: 4.08 unit tests stub statfs through the FileSystem port; the Windows e2e/CI run is the check (K-4). Source: https://nodejs.org/docs/latest-v24.x/api/fs.html, `docs/research/2026-11-28/Q-4-7-Q-9-8.md`. Applies to: 4.06, 4.08.

### Group B matrix rulings (accepted by the parent, class B; `docs/plans/group-B.md`)

- Q-GB-1 (B.01a/B.01b seams on `main` in G0), Q-GB-9 (`timelineFps` → B.01a item 3), Q-GB-19 (storage keys → B.01a item 4), Q-GB-18 (host dialogs → B.01b item 4): slice 4's G1 prep has no items. Applies to: 4.01, 4.04–4.08.
- Q-GB-10: 4.07 alone edits `proxy.ts`, 4.08 alone edits `download.ts`; 6.03 hooks via `last-frame.module.ts`. Applies to: 4.07, 4.08.
- Q-GB-12, Q-GB-15: 4.02 mounts in `cards/GenerationCard.tsx` and `form/RefsSection.tsx`; badge/"No preview" cond. edits only in `cards/*`; never `ShotCardNode.tsx` or `FormPanel.tsx` (if unavoidable → `NEEDS_CONTEXT` at refresh, M-3). Applies to: 4.02.
- Q-GB-13: 4.06's overlay action is `overlay/actions/ExportTakeAction.tsx` (`{ order, Action }`). Applies to: 4.06.
- Q-GB-5 / R-P13: 4.06's store entity is `store/entities/exportJobs.ts`. Q-GB-27: top bar via `canvas/project-toolbar/ExportAction.tsx` (3.00c), `DiskBanner` via `banners/*Banner.tsx`. Applies to: 4.06, 4.08.
- Q-GB-16: 4.08 = `GateSource` (`canSubmit → 'disk_full'`, `canDownload → false` while paused) in `disk.ts`, registered with timers in `disk.module.ts`; `gates.ts` edited only if it lacks a registration API; never `scheduler.ts`. Applies to: 4.08.
- Q-GB-17: 4.07 adds `settings/storage/index.tsx`, no nav edit. Applies to: 4.07.
- Q-GB-27: Q-4-20 chain-source protection matches 6.03's `parent_asset_id` = take asset (Q-6-a6); no change needed. Applies to: 4.07.
- Q-GB-26: e2e spec names distinct; slice 1–3 helpers read-only; 4.09's fixture generator is its own file. Applies to: 4.06, 4.09.
- Fixture folder naming (parent 2026-11-28): any Seedance contract fixture a slice-4 test needs goes under `packages/core/test/fixtures/byteplus/seedance-2-5/` (manifest `shortName`, 10 §2/§3). Slice 4 plans none. Applies to: all.

### Human decisions (2026-11-28)

- Q-4-3 [D] (asked by Tasks 4.03, 4.06) Export destination vs the spawn rule (10 §5, 12 §6) and relative DB paths (10 §1).
  → **DL-35: option (A).** Exports go only into `<project>/exports/<timestamp>_<scope>/`; the dialog shows a **Reveal** button (`media.reveal`) after the job; user-chosen folder parked. `export_job.out_abs_path` is **dropped** from B.00 (parent informs unit B). Source: human 2026-11-28, DL-35. Applies to: 4.03, 4.06, 4.09.
- Q-4-28 [D→B] (asked by Task 4.01, from DL-31) No hardware H.264 encoder.
  → **DL-31:** no HW encoder → no proxy, play the original; libvpx is not bundled in V1. A ProRes import (or any video) on a machine without HW H.264 encode gets **no proxy**; the poster (software `mjpeg`) is still made. Chromium cannot play ProRes originals, so the card and overlay show the poster plus a **"No preview"** state instead of a player. Parent ruling [B] on that UI state; cost if wrong: low. 4.01 relies on 1.29's DL-31 path (no proxy row created, or proxy row `failed`; per refresh) and must not fail the import. The "No preview" state on cards: if 1.31/1.32 do not render it already, 4.02 adds it in its card-component edit (G2) and 4.06 has nothing to do. The parent adds a PLAN open item "revisit libvpx (VP9 proxy fallback) — raised by slice 4". Source: human 2026-11-28 (DL-31) + parent ruling. Applies to: 4.01, 4.02, 4.09.
- P10-j/k/l [B] → keep the spike-verified args: Main 10 from a 10-bit source (no `-pix_fmt`), H.265 same bitrate rule as H.264 + AAC 320k, `-movflags +faststart` on both MP4 exports. Source: human/parent 2026-11-28 (K-2). Applies to: 4.03.
- DL-30: no Developer ID / notarization; no effect on slice 4.
- K-4: `.github/workflows/ffmpeg.yml` dispatched 2026-11-28 (run 46059308952); Gate P-1 gets Windows encoder data before Phase 2.

No open questions remain.

## Pre-build gates

| Gate | Blocks | What | Exact command / action | Until done |
|---|---|---|---|---|
| P-1 Windows encoders (PL-11, 10 S-1) | slice-4 verification on Windows (not the G1 build) | `h264_mf`, `hevc_mf`, `prores_ks` present in BtbN lgpl-shared and produce playable files; `-b:v` accepted by `*_mf` | CI: `.github/workflows/ffmpeg.yml` job `media-spike-windows` (`workflow_dispatch`), artifacts `encoders-present.json`, `export-*.json`. Manual: `KINE_SPIKE_FFMPEG=<...>\ffmpeg.exe KINE_SPIKE_FFPROBE=<...>\ffprobe.exe node spikes/media/proxy.ts make-source && node spikes/media/export.ts --format hevc --platform win32` (and `--format prores422`, `prores422hq`) — from `docs/spikes/S3.md` § S3.3 "To run later". `ffmpeg.yml` dispatched 2026-11-28, run 46059308952: parent reads `encoders-present.json` / `export-*.json` before Phase 2 and records results here | Windows code paths built per 10 §7, Windows rows reported **NOT RUN** by 4.03/4.09 and the verifier |
| P-2 NLE import checklist (PL-11, S3.3 Resolve NOT RUN) | slice-4 PASS (manual acceptance of 4.03/4.04/4.05) | Human imports into DaVinci Resolve, Premiere Pro, Final Cut Pro | (1) `KINE_SPIKE_OUT=<repo>/.spike-out` then import `<KINE_SPIKE_OUT>/media/export/export-prores422.mov` and `export-prores422hq.mov` into Resolve (S3.md § S3.3 "To run later"); (2) from the 4.09 e2e output folder (kept with `KINE_E2E_KEEP=1`), import the `.edl` into Resolve and Premiere with the clips in the same folder: every event relinks to `S…_SH…_T….mov`, cut order = scene/shot order; (3) import the `.fcpxml` into Final Cut Pro and Resolve: clips relink by relative path, one marker per scene. Record results in `docs/verification/slice-4.md` | Acceptance lines "imports in Resolve/Premiere/Final Cut" stay **NOT RUN**; verifier reports them as such |
| P-3 Shot reference field (refresh) | 4.02 dispatch (G2) | 3.04/2.12 code on `main` has a persisted per-shot list of manually added references (`13-ui.md` §5 "References … add, remove, reorder") that 4.02 can append `{assetId, role}` to | `grep` the 3.04 form/ShotSpec/settings schema on `main` during refresh | If absent → class D to the human (where shot-level manual refs persist) before 4.02 |
| P-5 (closed) | — | Q-4-5, Q-4-6, Q-4-7, Q-4-27 answered 2026-11-28; 4.04, 4.05, 4.08 unblocked | — | — |

## Tasks

### Task 4.01 — Media import (MOV/ProRes/MP4/images)

- **Implements:** `docs/spec/10-storage-media.md` §6: "Accept | `.mov` (ProRes, H.264, H.265), `.mp4`, `.png`, `.jpg`, `.webp`, audio `.wav/.mp3/.m4a` (voice refs)"; "Copy | original copied untouched into target folder (`imports/` or card folder); never re-encoded"; "Probe | ffprobe → codec, dims, fps, duration, audio; reject undecodable"; "Derive | proxy + poster (ProRes decode is native in libavcodec)". §4: "Imports | copy to `.part` in the destination folder (same volume) → verify size + sha256 → rename". `12-security.md` §7: "Media import | copy into project (never reference external paths); probe with ffprobe before accepting". `03-api-contract.md:94`: "`media.import {kind, role, target}`". 07 §10: "ffprobe | every download/import | fills asset mime/codec/dims/duration/fps".
- **Exact values:** accepted extensions/codecs (Q-4-12); asset role/origin/rel_path rules (Q-4-13); slug rules (`10-storage-media.md` §2: "ASCII lowercase `a-z0-9-` … max 40 chars … collisions append `-2`, `-3`"); ffmpeg/ffprobe spawn flags (Global constraints); ProRes decode VERIFIED (`S3.md` § S3.2 Facts). Payload (zod, this task defines it for all targets so 4.02 needs no schema edit):
  ```ts
  media.import payload = {
    kind: 'video' | 'image' | 'audio' | 'any',        // dialog filter
    role: 'import' | 'take' | 'reference',            // intended use
    target: { type: 'library' }
          | { type: 'card', cardId: ULID }             // 4.02
          | { type: 'shotRef', shotId: ULID },         // 4.02
    multiple?: boolean                                 // library only; default false
  }
  result = { importId: ULID, assetIds: ULID[] }
  ```
  Card/shotRef targets return `invalid_request` "Not supported yet" until 4.02.
- **Interfaces:** creates `importFiles(ctx, absPaths, target)` in `core/media/import.ts` (copy → verify → probe → asset row → enqueue derive), `probeMedia(path) → ProbeResult {container, codec, profile?, width?, height?, fps?, durationMs?, hasAudio, pixFmt?}` in `core/media/probe.ts`; handler `core/commands/media/import.ts`. Consumes host `dialog` open-files RPC, 1.29 media queue, `storage/paths.ts`, asset table.
- **Depends on:** B.00 merged on `main` (slice branch base); slice 1 (1.17, 1.28, 1.29, 1.10) on `main`.
- **Owns:** see Files per combined wave, G1/4.01.
- **Needs deps:** none.
- **Files:** Owns + reads `packages/core/src/media/ffmpeg.ts`, `packages/core/src/media/proxy.ts`, `packages/core/src/storage/paths.ts`, `packages/schema/src/commands/media.ts`.
- **Steps:**
  1. Failing schema round-trip test for the payload union (`packages/schema/src/commands/media.test.ts`).
  2. Failing unit tests: extension/codec allow-list; probe JSON → `ProbeResult` mapping (recorded ffprobe JSON fixture); path containment (destination always inside project root); collision naming.
  3. Failing integration test (real ffmpeg, temp project dir): generate `testsrc2=size=640x360:rate=24 -t 2` ProRes 422 HQ MOV via lavfi (14 §6), import it → copied file sha256 equals the source, asset row `ready` with codec `prores`, 640×360, fps 24, `duration_ms` ≈ 2000; proxy + poster asset rows reach `ready` (proxy only where the HW H.264 encoder exists; without it, per DL-31, no proxy, poster `ready`, import still succeeds — test both via the 1.29 encoder-availability switch). Also a PNG import (thumbnail), a corrupt file (rejected, no row, no `.part` left).
  4. Implement probe, import pipeline, handler (dialog via host RPC, return `importId` at once, work after commit).
- **Acceptance:** importing a ProRes MOV, an MP4 (H.264) and a PNG leaves byte-identical copies under `imports/`, asset rows with probe fields, and derived proxy/poster (video) or thumbnail (image); undecodable or disallowed files are rejected with `invalid_request` and leave nothing behind; no absolute path appears in DB rows or events.
- **Test:** `pnpm --filter @kine/schema test` and `pnpm --filter @kine/core test -- media/import media/probe commands/media-import` → all pass; then `pnpm verify` green.
- **Review:** full (file import from outside the project root, path containment, `12-security.md` §7).
- **Commit:** `feat: import mov prores mp4 and images`
- **Known questions:** Q-4-8, Q-4-9, Q-4-12, Q-4-13, Q-4-28 (DL-31).

### Task 4.02 — Import as take or reference

- **Implements:** `10-storage-media.md:102`: "Target | as reference (look/shot), or as a take on a card (`origin='imported'`)"; PRD § 8: "Import: MOV (including ProRes), MP4 and image files as references or takes. ffmpeg creates H.264 preview copies for the canvas; originals are kept untouched." `13-ui.md` §5 References: "add, remove, reorder; count vs manifest limit".
- **Exact values:** take file naming and fields (Q-4-14); representation per Q-4-1 (nullable `model_id`/`provider`, `asset.origin='imported'`, zero attempts, badge falls back to `take.status`); target payload from 4.01; the per-shot manual reference field (Gate P-3); look references use `sheet.upload` (2.07), not this task. Reference count limit read from the shot's model manifest (`06-model-manifests.md`; no literal limits in code, AGENTS.md grounding).
- **Interfaces:** `importAsTake(ctx, cardId, absPath)` (`core/media/import-take.ts`): copy into the card's `takes/` folder via 4.01's pipeline, create take (+ per Q-4-1), update card, write sidecar, emit `take.upserted`, `card.upserted`, `asset.updated`. `importAsShotRef(ctx, shotId, absPath)` (`core/media/import-ref.ts`): library import into `imports/` then append `{assetId, role}` to the shot's manual refs (P-3), emit `shot.upserted`; reject when the manifest's reference limit for that media kind is full (`preflight`-style `invalid_request` with the limit in the message). Renderer: `ImportTakeButton {cardId}` (sends `media.import {kind:'video', role:'take', target:{type:'card', cardId}}`), `ImportReferenceButton {shotId}`.
- **Depends on:** 4.01 (G1); 1.17 nullable `take.model_id`/`provider` (R-P5); P-3.
- **Owns:** see Files per combined wave, G2/4.02 (incl. the two one-line mounts in `cards/GenerationCard.tsx` and `form/RefsSection.tsx`).
- **Needs deps:** none.
- **Files:** Owns + reads `packages/core/src/media/import.ts`, sidecar writer (slice 1, 10 §12), card/take domain from 1.25.
- **Steps:**
  1. Failing unit tests (temp project + real SQLite): take import creates take `T{NN}` with next number, `status='ready'`, null model/provider, **no attempt row**, output asset `origin='imported'`, file at the Q-4-14 path, card current/selected rules, sidecar written, events emitted; recovery/resume on project open ignores the take (04 §3 "Approved/downloaded takes are never touched by resume"); the badge projection shows Ready for a take without attempts (add the fallback in the 1.31 projection if missing); a take whose video has no proxy (DL-31) shows the poster + "No preview" instead of hover playback (add in the card component if missing); image into a `shot_video` card rejected; shot ref import appends to the shot's refs and respects the manifest limit; double-submitted command (same `commandId`) creates one take (`command_log` replay, 03 §1).
  2. Implement core handlers; extend `core/commands/media/import.ts` dispatch.
  3. Renderer buttons + vitest component tests (command payload sent; disabled state while an import runs); one mount line in `cards/GenerationCard.tsx` and one in `form/RefsSection.tsx` (Q-GB-12, Q-GB-15).
- **Acceptance:** from a shot card, "Import take…" adds a ready `standard` take whose original is byte-identical and whose proxy plays on hover; the take can be selected and approved like a generated one (shot `approved` rule, 04 §5); from the form, "Import reference…" adds the file to the shot's references and the count respects the model's manifest limit.
- **Test:** `pnpm --filter @kine/core test -- media/import-take media/import-ref` and `pnpm --filter @kine/desktop test -- import` → pass; `pnpm verify` green.
- **Review:** full (creates takes outside the generation state machine; touches 04 invariants).
- **Commit:** `feat: use imported media as takes or references`
- **Known questions:** Q-4-1, Q-4-8, Q-4-14, Q-4-28, P-3.

### Task 4.03 — Export clips

- **Implements:** `10-storage-media.md` §7 (format table lines 108-112; Scope "selected takes of: project, scene(s), or explicit selection"; Names; Progress "`export_job` rows + volatile `export.progress`; background, cancellable; renders scene by scene"; Location). `03-api-contract.md:95`: "`export.takes {scope, format}` … `export.cancel`". `10-storage-media.md:74` ffmpeg outputs `.tmp.<ext>` → ffprobe → rename. 10 §11 "Disk check … before each … export" (wired by 4.06, Q-4-19 note).
- **Exact values:** arg table (VERIFIED, Global constraints) with the PL-10 planned defaults: 
  | format | ext | args after `-nostdin -hide_banner -loglevel error -progress pipe:1 -y -i <src>` |
  |---|---|---|
  | `h264` | mp4 | `-c:v h264_videotoolbox` (mac) / `h264_mf` (win) `-b:v <Q-4-10>M -c:a aac -b:a 320k -movflags +faststart` |
  | `h265` | mp4 | `-c:v hevc_videotoolbox` / `hevc_mf` `-b:v <Q-4-10>M -tag:v hvc1 -c:a aac -b:a 320k -movflags +faststart` |
  | `prores422` | mov | `-c:v prores_ks -profile:v 2 -c:a pcm_s16le -ar 48000` |
  | `prores422hq` | mov | `-c:v prores_ks -profile:v 3 -c:a pcm_s16le -ar 48000` |
  | passthrough | per target | `-c copy` (+ `-tag:v hvc1` for h265, + `-movflags +faststart` for mp4) per Q-4-16 |
  Windows `*_mf` rows: UNVERIFIED (Gate P-1). Payload (zod, all export commands here so 4.06 needs no schema edit):
  ```ts
  ExportFormat = 'h264' | 'h265' | 'prores422' | 'prores422hq'
  ExportScope = { type:'project' } | { type:'scenes', sceneIds: ULID[] } | { type:'selection', takeIds: ULID[] }
  export.takes    { scope: ExportScope, format: ExportFormat }      → { exportId }
  export.timeline { exportId: ULID, format: 'edl' | 'fcpxml' }      → { exportId }   // handler: 4.06
  export.cancel   { exportId: ULID }                                → { ok: true }
  ExportJobParams (params_json) = { scope, format, folderRelPath, clips: [{ takeId, sceneId, shotId, name, srcAssetId, durationMs, fps, width, height, passthrough }], skipped: [{ shotId, reason }] }
  ```
  Job states `queued|running|done|failed|cancelled`, columns `error_json, created_at, updated_at, finished_at` (R-P3), persisted event `export.updated {id, kind, state, progress, outRelPath, error}` (Q-4-2). Destination (DL-35): always `exports/<ts>_<scope>/` inside the project. Naming, scope, execution, folder per Q-4-15, Q-4-17, Q-4-18. Test media: `testsrc2=size=640x360:rate=24 -t 2` (14 §6).
- **Interfaces:** `exportArgs(format, platform, src, outTmp, probe) → string[]` and `isPassthrough(probe, format)` (pure, `core/media/export.ts`); `planExport(db, scope) → ExportJobParams` (`core/media/export-plan.ts`); `ExportRunner` (`core/media/export-runner.ts`: queue, run, progress, cancel, boot recovery); handlers `export/takes.ts`, `export/cancel.ts`.
- **Depends on:** B.00 (export_job); slice 1 ffmpeg runner.
- **Owns:** see Files per combined wave, G1/4.03.
- **Needs deps:** none.
- **Files:** Owns + reads `packages/core/src/media/ffmpeg.ts`, `packages/core/src/media/probe.ts` (4.01's version arrives in the same wave: use the 1.28/1.29 probe on `main`; if none exists, 4.03 probes through the ffmpeg runner and the parent rules at integration), export_job table module from B.00.
- **Steps:**
  1. Failing unit tests: `exportArgs` golden arrays per format × platform (mac/win); bitrate scaling (1920×1080 → 20, 854×480 → 4, 3840×2160 → 80); passthrough predicate; `planExport` naming by current order (reordered scenes/shots change numbers; folder names do not), skipped shots, selection scope.
  2. Failing runner tests with a fake ffmpeg process (progress lines `out_time_us=`, exit codes, kill): progress pct monotonic and throttled to 250 ms (fake clock), cancel deletes `.tmp`, ENOSPC → `disk_full`, boot with `running` job → `failed` "Export interrupted", one job at a time.
  3. Failing integration test (real ffmpeg): lavfi ProRes 422 HQ take → export `prores422` (ffprobe: `prores` profile `Standard`, pcm_s16le 48000) and `prores422hq` passthrough (stream copy, same sha of video stream); H.264/H.265 gated per Q-4-26 (ffprobe codec `h264` / `hevc` tag `hvc1`, `moov` before `mdat`).
  4. Implement (incl. `export.updated` zod in `packages/schema/src/events/export.ts` + its union barrel line; add the `export_done` notification kind only if missing); outputs registered as `export` assets; `notification.raised {kind:'export_done'}`.
- **Acceptance:** `export.takes` for a scene writes `exports/<ts>_scene-<NNN>/S{scene}_SH{shot}_T{take}.{mov|mp4}` for every shot's selected take, in scene/shot order, with the formats of 10 §7; progress events reach 100; cancel stops ffmpeg and leaves only finished clips; the macOS H.264/H.265/ProRes outputs probe as specified; Windows rows NOT RUN until P-1.
- **Test:** `pnpm --filter @kine/schema test` and `pnpm --filter @kine/core test -- media/export media/export-plan media/export-runner` → pass (HW cases skipped with reason where unavailable); `pnpm verify` green.
- **Review:** full (spawns ffmpeg with file paths; output path containment; long-running job lifecycle).
- **Commit:** `feat: export selected takes`
- **Known questions:** Q-4-K2a/b/c, Q-4-2, Q-4-3 (DL-35), Q-4-10, Q-4-15–Q-4-18, Q-4-26.

### Task 4.04 — EDL export

- **Implements:** `10-storage-media.md:118`: "**EDL** (CMX3600, one video track, 24/25/30 fps from project setting, reel = clip name) … referencing exported clips … scenes as markers". `14-testing.md` §6: "EDL / FCPXML output validated against golden files".
- **Exact values:** all from Q-4-5 (answered): `TITLE: <title>`, `FCM: NON-DROP FRAME`; event line `{edit:03d}  {reel:8} {kind:5} C        {src_in} {src_out} {rec_in} {rec_out}` (OTIO third-party reference) with kind `V`; reel `S{scene:03}{shot:02}{take:02}`; `* FROM CLIP NAME: <fileName>` after each event; `* LOC: <rec_in> YELLOW <scene label>` at each scene's first event; record start `01:00:00:00`; source in `00:00:00:00`; ≤999 events per file; LF line endings. fps = `ProjectSettings.timelineFps` (Q-4-4), passed in by 4.06.
- **Interfaces:** `writeEdl(input: EdlInput) → { suffix: string, text: string }[]` (one entry per ≤999-event file; `suffix` is `''` for the first, then `_part2`, `_part3`…; 4.06 names files `<folder name><suffix>.edl`) where `EdlInput = { title: string, fps: 24 | 25 | 30, clips: { fileName: string, sceneNumber: number, shotNumber: number, takeNumber: number, durationFrames: number, sceneLabel: string }[] }` (pure; timecode math inside: frames → `HH:MM:SS:FF` at `fps`, non-drop; record TC continues across split files). No I/O, no DB.
- **Depends on:** none in-slice (pure).
- **Owns:** see Files per combined wave, G1/4.04.
- **Needs deps:** none.
- **Files:** Owns only.
- **Steps:**
  1. Failing tests: timecode conversion table (0, fps-1, fps, 1 h boundaries, each of 24/25/30); golden file for a 2-scene, 3-clip timeline at 24 fps and one at 25 fps (header, event lines, `* FROM CLIP NAME:`, `* LOC:` markers); reel is exactly 8 chars and unique per take; 1000 clips → two files, second continues record TC.
  2. Implement `writeEdl`.
- **Acceptance:** goldens match byte-for-byte; record timecodes are contiguous (record out of event n = record in of event n+1); the manual Resolve/Premiere check list of Gate P-2 is part of slice verification.
- **Test:** `pnpm --filter @kine/core test -- media/edl` → pass; `pnpm verify` green.
- **Review:** light.
- **Commit:** `feat: export edl timeline`
- **Known questions:** Q-4-4, Q-4-5, Q-4-19.

### Task 4.05 — FCPXML export

- **Implements:** `10-storage-media.md:118`: "**FCPXML** (version **UNVERIFIED**: target the newest version accepted by both Final Cut Pro and DaVinci Resolve — confirm in slice 4) referencing exported clips by relative path, scenes as markers". `14-testing.md` §6: "FCPXML additionally against DTD where available". Open items 10 S-2, 14 T-2.
- **Exact values:** all from Q-4-6 (answered): `<fcpxml version="1.10">` > `resources` (`format id frameDuration width height`; one `asset id name format start="0s" duration hasVideo="1" hasAudio` per clip with child `media-rep kind="original-media" src="./<fileName>"`) > `event` > `project` > `sequence format="<format id>" duration tcStart="0s" tcFormat="NDF"` > `spine` > one `asset-clip ref="<asset id>" name offset start="0s" duration tcFormat="NDF"` per clip; `library` omitted (optional). Scene markers: `<marker start duration value="<scene label>"/>` inside the first `asset-clip` of each scene, at the clip's local start (not in spine/sequence). Times are rational seconds reduced in frame units: `frameDuration="1/<fps>s"`, e.g. 48 frames at 24 fps → `"2s"`, 50 frames at 24 → `"25/12s"`. fps = `ProjectSettings.timelineFps` (Q-4-4). Relative `src` VERIFIED for FCP (https://developer.apple.com/tutorials/data/documentation/professional-video-applications/media-rep.json), Resolve UNVERIFIED (Gate P-2). DTD 1.10 is published at https://developer.apple.com/documentation/professional-video-applications/document-type-definition with no redistribution license: never committed. Attribute sets per Q-4-27.
- **Interfaces:** `writeFcpxml(input: FcpxmlInput) → string`, `FcpxmlInput = { projectName: string, fps: 24 | 25 | 30, width: number, height: number, clips: { name: string, relSrc: string, durationFrames: number, hasAudio: boolean, sceneIndex: number, sceneLabel: string }[] }`; XML text escaping helper inside the module (names come from user data: `&`, `<`, `"` escaped).
- **Depends on:** none in-slice (pure).
- **Owns:** see Files per combined wave, G1/4.05.
- **Needs deps:** none. DTD validation uses the system `xmllint --noout --dtdvalid "$KINE_FCPXML_DTD" <file>` from the test only, and runs only when `KINE_FCPXML_DTD=<local path to the 1.10 DTD>` is set (else the case is skipped with reason "DTD not provided" and reported NOT RUN); any npm validator would be a parent wave-prep dependency (NEEDS_CONTEXT, never `pnpm add`).
- **Files:** Owns only.
- **Steps:**
  1. Failing tests: golden FCPXML (version 1.10) for the same 2-scene, 3-clip timeline as 4.04 at 24 and 25 fps; structural assertions (`version="1.10"`; every `asset` has `media-rep` with `./` `src`; `tcFormat="NDF"` on sequence and clips; every `asset-clip` has explicit `duration`; `hasAudio` follows the input; `sequence` has `format`; every `asset-clip` has `ref` to an existing asset; offsets contiguous; one `marker` per scene inside that scene's first `asset-clip`); rational reduction table; escaping of `&`, `<`, `"` in names; DTD validation gated on `KINE_FCPXML_DTD`.
  2. Implement `writeFcpxml`.
- **Acceptance:** golden matches; structural assertions pass; DTD 1.10 validation passes when `KINE_FCPXML_DTD` is set (otherwise NOT RUN, stated in the report); FCP/Resolve import is in Gate P-2.
- **Test:** `pnpm --filter @kine/core test -- media/fcpxml` → pass; `pnpm verify` green.
- **Review:** light.
- **Commit:** `feat: export fcpxml timeline`
- **Known questions:** Q-4-4, Q-4-6, Q-4-19, Q-4-27.

### Task 4.06 — Export dialog + progress/cancel

- **Implements:** `13-ui.md` §3: "Export dialog | Scope (project/scene/selection), format (MP4 H.264/H.265, MOV ProRes 422/422 HQ), timeline (EDL/FCPXML), destination | `export.takes`, `export.timeline`, progress via `export.progress`"; 13 §3 root canvas "Top bar: … Export"; 13 §6 overlay action "Export"; 10 §7 "background, cancellable"; 10 §11 "Disk check … before each … export"; 13 §7 "Volatile progress events go to a separate tiny `progress` slice".
- **Exact values:** command payloads from 4.03; timeline handler semantics (Q-4-19); fps = `ProjectSettings.timelineFps` 24|25|30, default 24, shown and editable in the dialog and saved through the existing project settings update path (Q-4-4); destination = DL-35: no folder picker, a **Reveal** button after the job; job end states from persisted `export.updated` (Q-4-2a). Disk pre-check: `disk.ts` from 4.08 — `export.takes` fails with `disk_full` when free < `pauseFreeBytes` (Q-4-11, Q-4-24).
- **Interfaces:** renderer `ExportDialog` (scope prefilled from caller: project toolbar action `canvas/project-toolbar/ExportAction.tsx` → project / current scene; overlay action `overlay/actions/ExportTakeAction.tsx` (`{ order, Action }`) → `{type:'selection', takeIds:[takeId]}`; canvas selection → selection), `ExportJobsPanel` (job rows from store entity `store/entities/exportJobs.ts` fed by `export.updated`, progress bars from the progress slice, Cancel → `export.cancel`, Reveal → `media.reveal` on the first exported clip asset); chains `export.timeline` when the clips job reports `done`. Core: `buildTimelineInputs(params: ExportJobParams, fps) → { edl: EdlInput, fcpxml: FcpxmlInput }` (`core/media/timeline-build.ts`), handler `core/commands/export/timeline.ts`; one call to 4.08's disk check in `export/takes.ts`.
- **Depends on:** 4.03, 4.04, 4.05, 4.08 (all G1); B.01a `timelineFps` (Q-GB-9).
- **Owns:** see Files per combined wave, G2/4.06.
- **Needs deps:** none.
- **Files:** Owns + reads the project-toolbar convention (3.00c), the overlay actions convention (Q-GB-13), the store entity convention (R-P13).
- **Steps:**
  1. Failing core tests: `buildTimelineInputs` from a fixture `ExportJobParams` (names, frame counts at 24/25/30, scene markers); `export.timeline` rejects a non-`done` clips job, writes the `.edl`/`.fcpxml` into the clips folder atomically, creates an `export_job` row; `export.takes` returns `disk_full` under the threshold (fake statfs).
  2. Failing vitest component tests: dialog sends `export.takes` with the chosen scope/format; timeline choice triggers `export.timeline` after the `done` event; progress bar follows `export.progress`; Cancel sends `export.cancel`.
  3. Playwright `export-dialog.spec.ts` (fake provider, imported take or seeded ready take): open from the project toolbar, export ProRes 422, see progress reach 100 and a done state, cancel a second export mid-way.
  4. Add `ExportAction.tsx` (project toolbar) and `ExportTakeAction.tsx` (overlay) as new files; no edit to toolbar, overlay or store index files.
- **Acceptance:** export runs in the background while the user keeps working (canvas interactive), shows per-job progress, can be cancelled, and writes the chosen timeline next to the clips; reopening the dialog after a reconnect shows job end states (via `export.updated`).
- **Test:** `pnpm --filter @kine/core test -- media/timeline-build commands/export-timeline`, `pnpm --filter @kine/desktop test -- export`, `pnpm --filter @kine/desktop e2e -- export-dialog.spec.ts` → pass; `pnpm verify` green.
- **Review:** light.
- **Commit:** `feat(desktop): add export dialog`
- **Known questions:** Q-4-2, Q-4-3 (DL-35), Q-4-4, Q-4-7, Q-4-19, Q-4-25.

### Task 4.07 — Storage usage + cleanup

- **Implements:** `10-storage-media.md` §11 lines 166-171 (Usage; Delete unselected takes; Purge proxies; Orphan scan; Clean tmp; Settings). `13-ui.md` §3: "Storage tool | Bytes by category (`storage.usage`), per scene; delete unselected takes; purge proxies | `storage.scan`, `storage.deleteUnselectedTakes`, `storage.purgeProxies`". `03-api-contract.md:96,113`. `01-architecture.md:50` `shell.trashItem` via host RPC.
- **Exact values:** settings keys (Q-4-11: `storage.warnFreeBytes` 20e9, `storage.pauseFreeBytes` 2e9, `storage.proxyLongEdge` 1280/960); proxy rule "long edge 1280 px (960 if source ≤ 720p)" (`10-storage-media.md` §5) — with the setting at 960 the long edge is 960 for every source; protection and scope rules (Q-4-20, Q-4-21); purge + lazy regen (Q-4-22); usage categories (Q-4-23). Payloads:
  ```ts
  storage.scan {}                                   → { orphans: { relPath, bytes }[], tmpCleanedBytes: number }
  storage.deleteUnselectedTakes { scope: { type:'project' } | { type:'scene', sceneId } } → { takeCount, bytes }
  storage.purgeProxies {}                           → { assetCount, bytes }
  storage.resolveOrphans { items: { relPath: string, action: 'trash' | 'adopt' }[] } → { trashed: number, adopted: ULID[] }
  storage.usage (query) {} → { total, byCategory: { originals, imports, proxies, postersFrames, exports, tmp, backups }, perScene: { sceneId, bytes }[], reclaimable: { unselectedTakes: { total, perScene: { sceneId, bytes }[] } }, freeBytes, warn: boolean }
  ```
- **Interfaces:** `computeUsage(db, fs, root)` (`usage.ts`), `selectUnselectedTakes(db, scope)` + `deleteTakes(...)` (`cleanup.ts`), `scanOrphans(db, fs, root)` (`orphans.ts`); command/query handlers; Settings → Storage section (`settings/storage/*`, section module `index.tsx` exporting `{ id, order, title, Page }`, Q-GB-17): bytes by category and per scene, free space with warn state, "Delete unselected takes" (scope picker, bytes to free, confirm), "Purge proxies" (confirm), "Clean tmp", orphan list with Trash / Adopt per item (`storage.resolveOrphans`), the three settings fields.
- **Depends on:** slice 1 host RPC `shell.trashItem`, 1.29 proxy, 1.30 resolve; B.01a storage keys (Q-GB-19).
- **Owns:** see Files per combined wave, G1/4.07.
- **Needs deps:** none.
- **Files:** Owns + reads `packages/core/src/host/*`, asset/take/card tables.
- **Steps:**
  1. Failing unit tests (temp project, fake host trash recording calls): selection excludes selected/approved/protected/in-flight takes for both scopes; trash called with originals + sidecars only, derived files unlinked, rows soft-deleted; usage per category/scene from a seeded DB + files; reclaimable bytes equal what delete then frees; orphan scan finds an unreferenced file and ignores `.kine/`, `project.db*`; purge sets rows `deleted` and resolve enqueues regeneration; `resolveOrphans` rejects a path that is referenced or outside the root, trashes, and adopts with a probed asset row; `proxyLongEdge=960` changes the proxy scale arg.
  2. Implement core + handlers.
  3. Storage section UI + vitest component tests (confirm dialog shows bytes; commands sent).
- **Acceptance:** Storage tool shows usage by category and per scene; "Delete unselected takes" moves only eligible originals to the OS trash, shows the bytes before confirm, and those takes disappear from take strips; "Purge proxies" frees `proxies/` and proxies come back on hover/open.
- **Test:** `pnpm --filter @kine/core test -- storage/cleanup storage/usage storage/orphans`, `pnpm --filter @kine/desktop test -- settings/storage` → pass; `pnpm verify` green.
- **Review:** full (deletes user files; path containment; host RPC).
- **Commit:** `feat: add storage tool and cleanup`
- **Known questions:** Q-4-2c, Q-4-11, Q-4-20–Q-4-23.

### Task 4.08 — Disk-full pause

- **Implements:** `09-offline-errors.md:46` (Disk row, quoted in Global constraints); 09 §3 "Disk low | 'Disk almost full — downloads paused. [Open cleanup]' | once"; error taxonomy `disk_full | resource | resumes | ∞ | app (downloads+submits) | paused (disk_full) | "Disk full" | free space / cleanup` (`09-offline-errors.md:95`); `13-ui.md` §3 banner priority 1 "Disk full — downloads/submits paused · Open storage tool | `provider.status` / `project.paused_reason`"; 07 §6 "disk ok"; 10 §11 Disk check.
- **Exact values:** thresholds/keys (Q-4-11), mechanics and timers (Q-4-24), free bytes = `bavail * bsize` from `fsPromises.statfs(root, { bigint: false })` (Q-4-7, https://nodejs.org/docs/latest-v24.x/api/fs.html); Windows behaviour UNVERIFIED (unit tests stub statfs; Windows e2e is the check). Banner text verbatim from 09 §3 / 13 §3.
- **Interfaces:** `core/storage/disk.ts`: `DiskMonitor` (`check(root) → { ok, freeBytes, pauseBytes }`, `canStartDownload(root, contentLength)`, pause/resume transitions) and a `GateSource` for 3.00b's `core/tracker/gates.ts` (`canSubmit → 'disk_full'` while paused, `canDownload → false` while paused; 07 §6 "disk ok"); `core/storage/disk.module.ts` (convention-discovered engine module) registers the gate and runs the timers (60 s active / 30 s paused, fake-clock testable); `download.ts` consults `canStartDownload` (2 × Content-Length); `DiskBanner` reads `project.paused_reason === 'disk_full'` and links to Settings → Storage.
- **Depends on:** 3.00b gates, 3.00c banners convention, 1.28 download on `main`; B.01a storage keys.
- **Owns:** see Files per combined wave, G1/4.08 (incl. shared edits).
- **Needs deps:** none.
- **Files:** Owns + reads `packages/core/src/host/*` (FileSystem port for statfs), project table.
- **Steps:**
  1. Failing unit tests (fake statfs + fake clock): below threshold → waiting attempts become `paused`/`disk_full`, `project.paused_reason` set, one `paused` notification; downloads not started; `downloading` attempts untouched; generating jobs still polled; free space back → attempts `waiting` and reason cleared within 30 s; 2 × Content-Length rule; timer cadence 60 s / 30 s; `project.resume` path re-evaluates.
  2. Implement monitor + `GateSource`; register both in `disk.module.ts`; one call in `download.ts`. Edit `gates.ts` only if it has no registration API; never `scheduler.ts`.
  3. `banners/DiskBanner.tsx` (convention, no banner-list edit) + vitest test (text, link target).
- **Acceptance:** with free space under the pause threshold, no new submits or downloads start, the disk banner and one notification appear, nothing fails; when space is freed, work resumes by itself within 30 s.
- **Test:** `pnpm --filter @kine/core test -- storage/disk` and `pnpm --filter @kine/desktop test -- DiskBanner` → pass; `pnpm verify` green.
- **Review:** full (tracker).
- **Commit:** `feat: pause work when disk is full`
- **Known questions:** Q-4-7, Q-4-11, Q-4-24, Q-GB-16.

### Task 4.09 — Slice e2e

- **Implements:** `PLAN.md:283` "Import ProRes, export ProRes + EDL"; `14-testing.md` §7 row "Import ProRes MOV → proxy; export MP4/ProRes + EDL/FCPXML | 4"; isolation "Fresh `userData` and projects root per test via `KINE_USER_DATA` … no fixed ports".
- **Exact values:** lavfi test media `testsrc2=size=640x360:rate=24 -t 2` ProRes 422 HQ (14 §6), generated by the test with the app's bundled ffmpeg; HW-encoder cases per Q-4-26; file-dialog stubbing per the slice 1 e2e pattern (consumed contract).
- **Interfaces:** consumes the whole slice through the UI.
- **Depends on:** 4.01–4.08.
- **Owns:** see Files per combined wave, G3/4.09.
- **Needs deps:** none.
- **Files:** Owns + reads slice 1/3 e2e helpers.
- **Steps:**
  1. Write `export.spec.ts`: new project with one scene and one shot (seeded via the slice 1/3 helpers, fake provider + fake claude) → Import take (stubbed dialog returns the generated ProRes) → proxy poster visible, hover plays → select take → Export dialog: ProRes 422 + EDL (+ FCPXML) → wait for done → assert files `S001_SH01_T01.mov` (ffprobe `prores` `Standard`), `.edl` has `TITLE:`, `FCM: NON-DROP FRAME`, one event with reel `S0010101` starting at record `01:00:00:00`, `* FROM CLIP NAME: S001_SH01_T01.mov`, one `* LOC:` marker, `.fcpxml` present; MP4 H.264 export gated per Q-4-26; Storage tool shows exports bytes.
  2. Run on macOS; Windows run NOT RUN until K-4/P-1.
- **Acceptance:** the spec passes on macOS with a fresh `KINE_USER_DATA`; Windows result reported (or NOT RUN with reason).
- **Test:** `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop e2e -- export.spec.ts` → pass; `pnpm verify` green.
- **Review:** light.
- **Commit:** `test(e2e): cover import and export`
- **Known questions:** Q-4-5, Q-4-26, P-1, P-2.
