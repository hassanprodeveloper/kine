# Slice 6 — Keyframes and continuity

> **Superseded (redesign, DL-49).** This plan predates the approved design. The canonical workflow is `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`; the work is planned in `docs/redesign/PLAN.final.md`. Do not execute tasks from this file as written. The scene shots canvas is superseded (W22). Keyframe cards are on hold: Unspecified (owner): U2/Q1.

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 6, rows 6.01–6.06 (`docs/spec/PLAN.md:315-320`). Schedule: `docs/spec/PLAN.md` § Group B combined waves (`docs/spec/PLAN.md:263-269`), which overrides any per-slice wave table (DL-23).
Branch: `slice/06-keyframes` (`docs/spec/PLAN.md` § Group B "Start") · Base: the `main` commit after slice 3 PASS and B.00 merge (pinned by the parent at refresh; planned against `9093a53`, which holds unit F only) · Max parallel: 4 group-wide (`docs/spec/PLAN.md` § Group B "Builders"; pending K-5)
Task branches / worktrees: `task/06/<id>` at `.worktrees/06-<id>`. `scripts/guard.sh` G8 strips leading zeros (`s#^slice/0*([0-9A-Za-z]+)-.*#\1#`, `scripts/guard.sh:56-58`), so both resolve to this file, `docs/plans/slice-6.md`.

## Goal

Slice 6 (`docs/PRD.md` slice 6: "start/end frames before video, last-frame chaining between shots"; PLAN rows 6.01–6.06). When this slice is done, a shot card on the scene shots canvas has `keyframe_start` and an optional `keyframe_end` card. The user generates them with an image model (Seedream 5.5 in Group B) and approves them. An approved keyframe goes to Seedance as `first_frame` / `last_frame`. When a video take is ready, ffmpeg captures its last frame from the downloaded original (Q-6-7; the provider-frame path is deferred). In frame mode the look and voice refs are dropped and `ratio` is auto-set to `adaptive` (DL-34). A shot flagged `chain_prev` cannot generate anything until the previous shot has an approved final (DL-09). Once the gate opens, its start frame is the last frame of that approved final. "Use last frame as next shot start" in the detail overlay copies a take's last frame into the next shot's start keyframe. When the previous shot's selected take changes after a dependent shot has generated, that shot gets a `stale_chain` warning, which the user can dismiss. The slice e2e (`apps/desktop/e2e/continuity.spec.ts`) covers the strict chaining gate and last-frame chaining with the fake provider (`docs/spec/14-testing.md` §7, "Strict chaining gate + last-frame chaining | 6").

## Global constraints

Decision log (copied verbatim, `docs/spec/README.md`):
- DL-04: Draft mode only where the model has a native draft (Seedance 2.5 today). Final is produced from the **detail overlay** ("Finalize") and references the draft task. Other models generate directly (no draft).
- DL-05: V1 supports **AI-generated characters only**. A locked look is registered in the BytePlus **private asset library** (needs ModelArk Advanced Creation Rights + Access Key/Secret Key); Seedance requests reference `asset://<id>`, never the sheet image/URL. Without asset-library access, the user picks another provider for shots with characters.
- DL-07: Every option, limit and rule is per model in its manifest. The form shows only that model's fields; no shared "generic" option is shown for a model that lacks it.
- DL-09: **Strict**: a chained shot cannot generate anything (keyframe, draft or final) until the previous shot has an approved **final** take.
- DL-12: Headless engine runs in an Electron **utilityProcess**, not the main process; main keeps windows, keychain, protocol, OS integration.
- DL-16: `n` variants = `n` takes, each with its own attempts.
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs. Process: `docs/process/parallel-work.md`.
- DL-23: Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS.

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events.
- Node-first rule: create and persist the node/card before starting its work.

Chaining rules (verbatim, `docs/spec/04-state-machines.md` §8, lines 184-192):

| Rule | Detail |
|---|---|
| Flag | `shot.chain_prev = true` → this shot's start frame = last frame of the previous shot's approved final take. |
| Gate | All cards of a chained shot (keyframes, video) stay `waiting` with `pause_reason='blocked_chain'` until previous shot is `approved`. |
| Frame source | `return_last_frame` where supported (Seedance: `content.last_frame_url`, https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api); otherwise ffmpeg extracts the last frame from the original. Stored as asset role `keyframe`. |
| Stale chain | If the previous shot's selected take changes after this shot generated, this shot gets a `stale_chain` warning; user re-generates or dismisses. |
| Model check | Chaining requires manifest `frames.first = true`; preflight blocks otherwise. |

Shared exact values (each with its source):
- Shot approved ⇔ "it has a selected take with `approved_at` and kind ∈ {`final`, `standard`}" (`docs/spec/04-state-machines.md` §5).
- Card kinds `sheet` | `keyframe_start` | `keyframe_end` | `shot_video`; UNIQUE(kind, shot_id) where not deleted (`docs/spec/02-domain-model.md:158` and the card table). `shot.chain_prev INTEGER (bool)` (`02-domain-model.md:132`). `attempt.pause_reason` ∈ `offline` | `provider_paused` | `disk_full` | `blocked_chain` | `limiter` (`02-domain-model.md:194`). Asset role `keyframe` (`02-domain-model.md:224`). `shot.stale_chain_at INTEGER NULL`: set when the previous shot's selected take changes after this shot generated, cleared on regenerate or dismiss. B.00 adds it (parent ruling R-P2, Q-6-6).
- Error code `dependency_blocked`: class domain, auto-retry "when dependency clears", attempt `waiting` (`blocked_chain`), UI "Blocked by SH02 (needs approved final)", action "approve previous shot" (`docs/spec/09-offline-errors.md:104`).
- Preflight `PF-CHAIN`: "`chain_prev` and the previous shot is not approved (DL-09); or the model lacks `frames.first`" → block. `PF-MODE`: "Not mixing `mutuallyExclusiveModes` (e.g. first-frame + reference images on Seedance/MiniMax)" → block (`docs/spec/05-provider-layer.md:358,363`).
- Reference assembly: "Keyframe start / end | Approved keyframe takes exist | `first_frame` / `last_frame`"; "Chain frame | `shot.chain_prev` (DL-09) | `first_frame`" (`05-provider-layer.md` §7). Ref order: "keyframes and chain frame, then characters …" (`05-provider-layer.md` §6 step 1). ShotSpec ref roles include `keyframe_start`, `keyframe_end`, `chain_frame` (`05-provider-layer.md:263`).
- Manifest capability fields: `frames: { first, last, lastOnly }`, `mutuallyExclusiveModes` over `'first_frame'|'first_last'|'references'|'elements'`, `lastFrameOutput: boolean` "provider can return last frame" (`05-provider-layer.md:194-205`). Rules DSL cond `{ mode: 'first_frame'|'first_last'|'references'|'elements' }` (`05-provider-layer.md` §4.3).
- Seedance 2.5: frames F/L ✓/✓ (`06-model-manifests.md:20`). Rules `SE-1` "Modes `first_frame`, `first_last`, `references` are mutually exclusive | block | all"; `SE-2` "2.5: frame modes require `ratio = adaptive` | block | 2.5, 2.5-flash" (`06-model-manifests.md:117-118`). `return_last_frame`: "fixed true (the API default is **false**, so Kine sends `true` explicitly; docs 2026-11-27, not exercised …)" (`06-model-manifests.md:104`). Result fields include `content.last_frame_url` (`06-model-manifests.md:127`).
- Seedance image content item and roles (**docs only, not exercised**; `docs/research/2026-11-27/Q-S-4.md` §1, source https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md): `{ "type": "image_url", "image_url": { "url": "..." }, "role": "..." }`; `url` accepts "a public URL, a Base64 data URI, or an `asset://` ID"; base64 form `data:image/<format>;base64,<data>` with a lowercase format; roles "`first_frame`, or blank: first-frame image-to-video"; "`first_frame` + `last_frame`: first-and-last-frame mode. Both are required"; "`reference_image`: required on every image in omni-reference mode"; counts "first frame 1, first+last 2"; "Image-to-video, reference-to-video, and mixed modes cannot be combined." Image limits: ratio w/h in [0.4, 2.5], sides 300–6000 px, each file <30 MB (SE-8, `06-model-manifests.md`).
- 04 §8 Frame source is built ffmpeg-only in slice 6 (Q-6-7; the parent updates 04 §8 and 07 §9).
- Production evidence (owner production integration, 2026-11-28): Seedance roles `first_frame`, `last_frame` (an end frame requires a start frame) and `reference_image`; frame mode and reference mode cannot be mixed (matches SE-1); `ratio:"adaptive"` is sent for frames on 2.5; `asset://` as `first_frame` was live-tested on 2.5 / 2.0 / 2.0 fast / 2.0 mini; `asset://` as `last_frame` is allowed but untested; `omni_reference_task_type` (`edit`|`extend`|`reference`) is required on the 2.5 family with reference media (5.03b adds it). **Not** production-observed: base64 data-URI frame images; `return_last_frame` / `last_frame_url` (never used in production).
- Decisions (human 2026-11-28): **DL-32**: no BytePlus key yet; live probes and gates PG-6-1/PG-6-2 become pre-release checks; slice 6 builds and verifies on docs + production evidence, with frame facts that are not production-observed listed in `manifest.unverified[]`. **DL-34**: Q-6-1 (a) frames win, Q-6-2 (a) SE-2 auto-sets adaptive, Q-6-5 (a). Exact DL text: `docs/spec/README.md` once the parent commits it.
- `return_last_frame` (**docs only**, Q-S-4 §2): "default **false**. When true the last frame is returned as a JPEG, no watermark, and is retrieved via the query API". GET field `content.last_frame_url` "(only if `return_last_frame` was true)"; `video_url` and `last_frame_url` "valid for 24 hours. 2.5 URLs can be downloaded at most 100 times" (Q-S-4 §3). Download: "When `return_last_frame` was requested, `content.last_frame_url` downloaded as asset role `keyframe` (24 h validity)"; "URLs | Kept in memory only (never DB, events or logs)" (`07-generation-tracker.md` §9).
- Finalize body = `{model, content:[{type:'draft_task', draft_task:{id}}], resolution}`; "omitted settings (`return_last_frame`, `output_format`, `watermark`) fall back to model defaults, not the draft's" (`05-provider-layer.md` §10, line 373). Consequence: Seedance 2.5 **final** takes carry no `last_frame_url` (see Q-6-a4).
- Last-frame fallback: "Last frame (chaining fallback) | PNG of last decodable frame (`-sseof -0.1 -update 1`) | `png`" (`10-storage-media.md:88`). Spawn rules: "`spawn(ffmpegPath, argsArray, {shell:false})` only; inputs/outputs validated to be inside the project root; `-nostdin -hide_banner -loglevel error -progress pipe:1` for progress; kill on project close" (`10-storage-media.md` §5). ffmpeg outputs: "ffmpeg writes `<target>.tmp.<ext>` → ffprobe check → rename" (`10-storage-media.md` §4).
- Keyframe file naming: `scenes/S{NNN}_{slug}/SH{NN}/keyframes/{start|end}_v{NN}.png` (`10-storage-media.md:59`). Last frame: `scenes/S{NNN}_{slug}/SH{NN}/keyframes/last_T{NN}.{jpg|png}` beside the source shot, original bytes (Q-6-4; the parent adds this row to 10 §3).
- Scheduling order: "scene `order_key` → shot `order_key` → card kind (`keyframe_start`, `keyframe_end`, `shot_video`) → take created_at"; "A chained shot's cards stay `waiting` with `pause_reason='blocked_chain'` until the previous shot is approved"; "Pre-flight rules run immediately before `submitting` … failure → `failed` with `preflight_failed`" (`07-generation-tracker.md` §6, lines 99-101).
- Commands (catalogue, `03-api-contract.md:90,92`): `shot.setChain`, `shot.preflight`; `take.select`, `take.approve`, `take.finalize {resolution}`, `take.useLastFrameAsNextStart`. Command payloads live in `packages/schema/src/commands/<namespace>.ts` (03 §3). Events: `shot.upserted`, `card.upserted`, `take.upserted`, `attempt.updated`, `asset.updated` (03 §2 catalogue). Provider raw data (URLs) "Never in events" (03 §2).
- UI: `ShotCardNode` holds "`keyframe_start`, `keyframe_end` (optional), `shot_video` cards; ShotSpec summary; model chip; chain marker; duration" (`13-ui.md:83`). Scene shots canvas: "shot cards in script order, chain arrows" (`13-ui.md:56`). Badge `waiting`: "Waiting · or "Blocked by SH02" / "Waiting for slot"" (`13-ui.md` §4). Overlay action "Use last frame as next shot start" (`13-ui.md:123`). Generation cards are "plain memoized components (`GenerationCard {cardId}`), not React Flow nodes"; node `data` = `{ id }` only (`13-ui.md` §4).
- Unfinished UI "Lands behind `settings.dev.flags.<flag>` until the slice's last task flips it on. Flags removed by the end of the slice" (`docs/spec/PLAN.md:20`). Flag for this slice: `keyframes` (Q-6-b7).
- Every task ends green on `pnpm verify` (= `turbo run lint typecheck test build && bash scripts/guard.sh`, root `package.json`) with one Conventional Commit and no AI attribution (AGENTS.md; `.githooks/commit-msg`). Model IDs only in manifests (`scripts/guard.sh` G4); tests and fixtures are exempt.

### Consumed contracts (not on `main` yet; parent re-checks the real paths and names at refresh)

Slice 1–3 and B.00 plans (`docs/plans/slice-1.md`, `slice-2.md`, `slice-3.md`, `slice-B.md`) were written alongside this one, so the paths below come from PLAN rows and DL-22 conventions. Where a real path differs after slices 1–3, the parent rewrites this plan's **Owns** lines at refresh and re-sends the Group B matrix row.

| Contract | Producer (PLAN row) | Spec name / definition | Used by |
|---|---|---|---|
| project.db tables `shot` (`chain_prev`, `order_key`, `folder_name`, `approved_at`, `settings_json`, `spec_json`), `card`, `take`, `attempt`, `job`, `asset` | 1.17 (all slice-1 tables, `PLAN.md:137`) |
| `shot.stale_chain_at INTEGER NULL` (column + drizzle schema + shot entity zod field + `shot.upserted` / `scene.snapshot` carrying it) | B.00 (parent ruling R-P2) | 04 §8 Stale chain; Q-6-6 | `docs/spec/02-domain-model.md` §3 | all |
| `card.generate` command (creates take(s) + attempt `waiting` before the limiter may submit) | 1.25 `core/commands/card/*` (`PLAN.md:145`), variants 3.07 | 03 §3 `card.generate (new take(s); variants)`; 04 §2 "Cards before jobs" | 6.01 |
| `core/domain/attempt.ts` transitions incl. `waiting` + `pause_reason` | 1.25 | 04 §3 | 6.04 |
| Manifest schema (`frames`, `mutuallyExclusiveModes`, `lastFrameOutput`, `rules`, `{mode}` cond) + rules evaluator | 1.16 `schema/manifest.ts`, `core/catalog.ts` (`PLAN.md:135`) | 05 §4.1, §4.3 | 6.02, 6.03, 6.04 |
| Seedance 2.5 manifest | 1.16 `core/providers/byteplus/models/seedance-2-5.ts` | 06 §3.1 | 6.02 |
| Seedance adapter `buildPayload` / `finalizeFromDraft` (+ `omni_reference_task_type` from 5.03b) | 1.26, 3.05, 5.03b `core/providers/byteplus/seedance.ts` (`PLAN.md:146,214`) | 05 §3 (`ProviderResult … lastFrameUrl?`), §10 | 6.02 |
| Seedream 5.5 adapter + manifest (sync image path through the limiter) | 2.05 `core/providers/byteplus/seedream.ts`, `models/seedream-5-5.ts` (`PLAN.md:184`) | 05 §3 `sync`; 06 §2.2 | 6.01 |
| Reference resolver | 2.12 `core/domain/refs.ts` (`PLAN.md:191`) | 05 §7 | 6.01 (if needed), 6.02 |
| Rule-based preflight | 2.13 `core/domain/preflight.ts` (`PLAN.md:192`) | 05 §9 | 6.04, 6.02 |
| ShotSpec + formatter | 3.01 `schema/shotspec.ts`, `core/providers/format/*` | 05 §5, §6 | 6.01 |
| Generation form (manifest-driven, model picker) | 3.04 `desk/renderer/form/*` (`PLAN.md:213`) | 13 §5 | 6.01 |
| Take commands `take.select`, `take.approve`, `take.finalize`, `take.delete` → `core/commands/take/{select,approve,finalize,delete}.ts` (DL-22 naming) | 3.05, 3.06 (`PLAN.md:214-215`) | 03 §3; 04 §4 | 6.01, 6.04, 6.05 |
| Script-order scheduler | 3.08 `core/tracker/scheduler.ts` (`PLAN.md:217`) | 07 §6 | 6.04 |
| Atomic download (`.part` → verify → rename) | 1.28 `core/storage/download.ts` (`PLAN.md:148`) | 07 §9; 10 §4 | 6.03 |
| ffmpeg runner + post-download media queue | 1.29 `core/media/ffmpeg.ts`, `core/media/proxy.ts` (`PLAN.md:149`) | 07 §10; 10 §5 | 6.03 |
| Frame samples module | 3.13 creates `core/media/frames.ts` (`PLAN.md:222`); 6.03 **extends** it | 10 §5 "Review frame samples" | 6.03 |
| Path resolver | slice 1 `core/storage/paths.ts` (10 §1 "resolved by `storage/paths.ts`") | 10 §1, §3 | 6.03 (read only, Q-6-b9) |
| `ShotCardNode`, `GenerationCard {cardId}` | 1.31 `desk/renderer/nodes/ShotCardNode.tsx` (`PLAN.md:151`) | 13 §4 | 6.01, 6.05 |
| Detail overlay actions area | 1.32 / 3.20 `desk/renderer/overlay/*` (`PLAN.md:229`) | 13 §6 | 6.05 |
| Dev flags `settings.dev.flags.<flag>` reader | slice 1 settings (`core/app/settings.ts`, 1.15) | PLAN Rules "Unfinished UI" | 6.01, 6.05, 6.06 |
| e2e harness: fake provider HTTP server + fake `claude`, `KINE_USER_DATA` isolation | 1.36 / 2.15 / 3.22 (`apps/desktop/e2e/`) | 14 §7 | 6.05, 6.06 |
| B.01a seams: `core/domain/refs-voice.ts` (`resolveVoiceRefs`, role `voice`, appended last in `refs.ts`), `core/providers/byteplus/seedance-audio.ts` (`audioContentItems`, `referenceTaskType` → `omni_reference_task_type: "reference"` only when `reference_*` items exist), `core/domain/preflight-audio.ts`, open dev-flag map | B.01a (filled by 5.03a/5.03b on `slice/05-voices`) | `docs/plans/group-B.md` Q-GB-1, Q-GB-3, Q-GB-8, Q-GB-11 | 6.01, 6.02, 6.06 |
| B.01b seams: overlay actions folder `apps/desktop/src/renderer/overlay/actions/*.tsx` (each exports `{ order, Action }`, `import.meta.glob`); e2e fake provider that records request bodies and serves a decodable video | B.01b | Q-GB-13, Q-GB-21 | 6.05, 6.06 |
| Engine modules discovered by convention (`core/engine.ts` globs `./**/*.module.ts`); `MediaQueue`; `asset.updated` listener pattern of `media.module.ts` | slice 1 (`slice-1.md:163,691`) | Q-GB-10 | 6.03 |
| Event emit helpers (`shot.upserted`, `take.upserted`, …) in the command transaction | 1.08 `core/events/*` | 03 §2; 04 intro "Every transition is persisted in the same transaction as its event" | all core tasks |

B.00 coordination (for the B.00 planner and the parent): slice 6 needs exactly one schema change, the column `shot.stale_chain_at INTEGER NULL` (parent ruling R-P2). B.00 adds it, together with the shot entity zod field, so that `shot.upserted` and `scene.snapshot` carry it. Slice 6 does not use `kv`. Per R-P1, `kv` is created by 1.17, with B.00 keeping it as an if-absent safety net.

## Waves

Schedule = PLAN.md § Group B combined waves. The parent's wave-prep for every combined wave: **no dependencies needed** by slice 6 (ffmpeg, undici and zod already come from slices 1–3). There is no DB-schema owner in slice 6 (B.00 handled the schema).

| Combined wave | Slice-6 tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| G0 | — | B.00, B.01a and B.01b merged to `main` (B.00: `shot.stale_chain_at`, R-P2. B.01a: refs-voice / seedance-audio / preflight-audio seams, open dev-flag map. B.01b: overlay actions folder, fake provider that records bodies and serves a decodable video; Q-GB-1). Cut `slice/06-keyframes`; refresh the Consumed-contracts paths | — |
| G1 | 6.01, 6.03, 6.02p | none (DL-32: the `spikes/byteplus/lib.ts` `CAP`/`ALLOC` edit happens at the pre-release probe run, not here). Parent links `docs/spikes/S1-frames.md` from `docs/spikes/S1.md` in its docs commit | Owns are disjoint (6.01: card/take-approve/refs/keyframe UI + Seedance custom form mode selector if absent; 6.03: media/frames + last-frame; 6.02p: new files under `spikes/byteplus/` + `docs/spikes/S1-frames.md`). Matrix: slice 5's probe must not own `spikes/byteplus/seedance.ts`, `lib.ts` or `docs/spikes/S1.md`; it should use its own new files. |
| G2 | 6.04 | none | Only slice-6 task. Edits `core/domain/preflight.ts` and `core/tracker/scheduler.ts`. Matrix check needed: 5.03 (G2) must not own `preflight.ts`. |
| G3 | 6.02, 6.05 | none (the overlay-actions conversion moved to B.01b, Q-GB-13) | 6.02: refs.ts / seedance.ts / seedance manifest (+ manifest.ts cond.) / preflight.ts / frame goldens. 6.05: take verbs / chain.ts / stale-chain.ts / ShotCardNode / ChainMarker / overlay action file / schema take+shot commands. Disjoint. After B.01a, slice 6 is the only Group B editor of `seedance.ts`, `refs.ts` and `seedance-2-5.ts`, so 6.02 no longer waits for slice 5 (Q-GB-11). |
| G4 | 6.06 | none | Slice e2e + flag removal. Then `kine-verify-slice` for slice 6. |

Dependencies inside the slice: 6.02p → none (spike; its live run is a pre-release check, DL-32). 6.04 → none (it reads only merged slice 1–3 contracts; in G2 by schedule). 6.02 → 6.01 (approved keyframe takes), 6.03 (`getLastFrameAsset`), 6.04 (`resolveChainSource`). 6.05 → 6.01, 6.03, 6.04. 6.06 → all.

Files slice 6 edits, per combined wave. This mirrors `docs/plans/group-B.md` (§ Shared seams and § Slice 6 tables; Q-GB rulings) exactly. "cond." means the task edits the file only if refresh shows it needs to, but the cell stays reserved.

| File | G1 | G2 | G3 | G4 |
|---|---|---|---|---|
| `packages/core/src/domain/keyframe.ts` (+test) | 6.01 | | | |
| `packages/core/src/commands/card/generate-keyframe.test.ts` | 6.01 | | | |
| `packages/core/src/commands/card/generate.ts` (B.01a seam on `main`) | 6.01 | | | |
| `packages/core/src/commands/take/reroll.ts` (cond.: bypasses `card.generate`) | 6.01 | | | |
| `packages/schema/src/commands/card.ts` | 6.01 (cond.) | | | |
| `packages/core/src/domain/stale-chain.ts` (+test) | 6.01 (stub) | | 6.05 | |
| `packages/core/src/commands/take/approve.ts` (+test) | 6.01 | 6.04 (cond.) | 6.05 | |
| `packages/core/src/domain/refs.ts` (+test) | 6.01 (cond.) | | 6.02 | |
| `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` | 6.01 | | 6.05 | 6.06 |
| `apps/desktop/src/renderer/nodes/shot/KeyframeSlots.tsx` (+test) | 6.01 | | | 6.06 |
| `apps/desktop/src/renderer/form/ModelPicker.tsx` | 6.01 (cond.) | | | |
| `seedance-omni-refs` custom form file in `apps/desktop/src/renderer/form/custom/` | 6.01 (cond.) | | | |
| `spikes/byteplus/frames.ts`, `spikes/byteplus/frames.test.ts`, `docs/spikes/S1-frames.md` | 6.02p | | | |
| `packages/core/src/media/frames.ts` (+test) | 6.03 | | | |
| `packages/core/src/media/last-frame.ts` (+test) | 6.03 | | | |
| `packages/core/src/media/last-frame.module.ts` | 6.03 | | | |
| `packages/core/src/domain/chain.ts` (+test) | | 6.04 | 6.05 | |
| `packages/core/src/tracker/scheduler.ts` (+ scheduler/chain test) | | 6.04 | | |
| `packages/core/src/domain/preflight.ts` (+test) | | 6.04 | 6.02 | |
| `packages/core/src/commands/shot/setChain.ts` (+test) | | 6.04 | | |
| `packages/schema/src/commands/shot.ts` | | 6.04 | 6.05 | |
| `packages/schema/src/manifest.ts` (+test) | | | 6.02 (cond.: Rule `set` action) | |
| `packages/core/src/providers/byteplus/models/seedance-2-5.ts` (+ manifest test) | | | 6.02 | |
| `packages/core/src/providers/byteplus/seedance.ts` | | | 6.02 | |
| `packages/core/src/providers/byteplus/seedance.frames.test.ts` | | | 6.02 | |
| `packages/core/test/fixtures/byteplus/seedance-2-5/{first-frame,first-last,chain-frame,first-frame-with-end}.json` | | | 6.02 | |
| `packages/core/src/commands/take/useLastFrameAsNextStart.ts` (+test) | | | 6.05 | |
| `packages/schema/src/commands/take.ts` | | | 6.05 | |
| `packages/core/src/commands/shot/dismissStaleChain.ts` (+test) | | | 6.05 | |
| `packages/core/src/commands/take/select.ts` | | | 6.05 | |
| `packages/core/src/commands/take/delete.ts` | | | 6.05 (cond.) | |
| `scene.snapshot` query file | | | 6.05 (cond.) | |
| `apps/desktop/src/renderer/nodes/shot/ChainMarker.tsx` (+test) | | | 6.05 | 6.06 |
| `apps/desktop/src/renderer/overlay/actions/UseLastFrameAction.tsx` | | | 6.05 | 6.06 |
| `apps/desktop/e2e/chain-ui.spec.ts` | | | 6.05 | |
| e2e fake provider (slice 1 harness files; B.01b on `main`) | | | 6.05 (cond.) | 6.06 (cond.) |
| `apps/desktop/e2e/continuity.spec.ts` | | | | 6.06 |

Fixture folder: `seedance-2-5/`, the manifest shortName (10 §2–§3 `model-short`; parent ruling 2026-11-28). This overrides the `seedance-2-5/` spelling in Q-GB-24 and in the group-B matrix row, which the parent aligns.

Files slice 6 never edits (Group B rulings):
- **Flags:** no dev-flag definition file (Q-GB-8). The `keyframes` flag name lives only in slice-6 components and e2e setup.
- **Audio seams:** `refs-voice.ts`, `seedance-audio.ts`, `preflight-audio.ts` (slice 5 fills the B.01a stubs, Q-GB-3, Q-GB-11).
- **Post-download pipeline:** `download.ts`, `proxy.ts`, `queue.ts`, `media.module.ts` (Q-GB-10).
- **Tracker gates:** `core/tracker/gates.ts` (Q-GB-16).
- **Split handler:** the split-shots handler owned by 5.02 (Q-GB-20).
- **Overlay and cards:** the overlay shell or actions registry (B.01b, Q-GB-13), and `cards/GenerationCard.tsx` (4.02, Q-GB-15).
- **Docs:** `docs/spec/**` and `docs/spikes/S1.md`. The parent edits them on `main`; the `S1-frames.md` link is added after slice 6 merges (Q-GB-22).

## Answers & rulings## Answers & rulings

Binding for every task. `[A]` = sourced, `[B]` = planner ruling (cost if wrong given). Human decisions (DL-32, DL-34) and round-2 parent rulings are at the end; nothing is open.

- Q-6-a1 [A] (asked by Task 6.04, 6.05) When a chained shot is blocked, does its attempt go to `paused` or stay `waiting`?
  → Stay **`waiting` with `pause_reason='blocked_chain'`**, error/label from `dependency_blocked` ("Blocked by SH02 (needs approved final)"). Source: `04-state-machines.md` §8 Gate, `07-generation-tracker.md:101`, `09-offline-errors.md:104`, `13-ui.md` §4 badge row `waiting`. **Spec conflict reported:** the 04 §3 state diagram lists `waiting --> paused: … blocked_chain`; the four sources above outrank that diagram line by detail and agree with each other. Parent confirmed 2026-11-28 [A]: the majority wins, and the parent fixes the diagram in its docs(spec) commit. Applies to: 6.04, 6.05, 6.06.
- Q-6-a2 [A] (6.04) "Previous shot approved"?
  → Shot `approved` ⇔ selected take with `approved_at` and kind ∈ {`final`,`standard`} on its **`shot_video`** card (04 §5; keyframe takes never count, see Q-6-a11). For Seedance 2.5 that means an approved **final**, not an approved draft (DL-04, DL-09). Applies to: 6.04, 6.05.
- Q-6-a3 [A] (6.01, 6.02) A chained shot with an approved `keyframe_start`: which one is the first frame?
  → The chain frame. 04 §8 Flag: "`chain_prev = true` → this shot's start frame = last frame of the previous shot's approved final take". While `chain_prev` is true, the `keyframe_start` card of that shot cannot be generated: `card.generate` rejects it with `invalid_request` and the UI hides the Generate button. Its existing takes stay in place but are ignored by refs. `keyframe_end` stays generatable, subject to the gate (04 §8 Gate). Applies to: 6.01, 6.02, 6.05.
- Q-6-a4 [A] (6.03) Do Seedance 2.5 **final** takes return `last_frame_url`?
  → No, not by Kine's design. The finalize body is `{model, content:[draft_task], resolution}` and omitted settings (incl. `return_last_frame`) "fall back to model defaults" (`05-provider-layer.md:373`), and the API default is `false` (`06-model-manifests.md:104`). So the provider path could never serve the take chaining uses (an approved Seedance 2.5 final). Together with the production evidence (`return_last_frame` never used), this makes ffmpeg the **primary and only built** path in slice 6 (Q-6-7). 6.03 must **not** add `return_last_frame` to `finalizeFromDraft`: the spec says the body is those three fields only, and acceptance is UNVERIFIED (parent agreed 2026-11-28 and parks it as a PLAN Open item). Applies to: 6.03.
- Q-6-a5 [A] (6.01) Which model generates keyframes?
  → The project/app **default image model** (`13-ui.md:44` "Default image + video model"); the form's model picker for a keyframe card lists only `modality: 'image'` manifests (05 §4.1 `modality`). In Group B this is Seedream 5.5 only (2.05; others arrive in slice 9). Param prefill follows `05-provider-layer.md` §4.2: "shot override → project defaults (`projectDefaultKey`) → manifest `default`". Seedream `size` defaults to the project aspect (`06-model-manifests.md` §2.2 `size` row). Applies to: 6.01.
- Q-6-a6 [A] (6.03) How is the captured last frame stored?
  → As an `asset` with role `keyframe` (04 §8, 07 §9), kind `image`, `parent_asset_id` = the take's original asset (02 asset table: "proxy/poster/frame → original"). `origin` = `derived` (ffmpeg PNG, Q-6-7). The provider URL stays in memory only (07 §9). File location: Q-6-4. Applies to: 6.03.
- Q-6-a7 [A] (6.04) Scheduling order across keyframe and video cards?
  → `keyframe_start` → `keyframe_end` → `shot_video` within a shot, after scene and shot `order_key` (07 §6.2). If 3.08 already implements this order, 6.04 only adds the gate. Applies to: 6.04.
- Q-6-a8 [A] (6.03) Exact ffmpeg arguments for the fallback?
  → argv = `['-nostdin','-hide_banner','-loglevel','error','-sseof','-0.1','-i', <original>,'-update','1', <target>.tmp.png]`, then ffprobe check, then rename (10 §4, §5; `-sseof` is an input option, so it goes before `-i`). Use the ffmpeg runner from 1.29 (`spawn(…, {shell:false})`, paths inside the project root, bounded queue). The integration test proves the extracted image equals the last decoded frame of a lavfi clip (14 §6 "tiny generated media"). If the test shows `-sseof -0.1` misses the last frame on a 24 fps lavfi clip, return `NEEDS_CONTEXT`: that becomes a class D spec change to 10 §5, not a silent flag change. Applies to: 6.03.
- Q-6-a9 [A] (6.02) Seedance frame payload shape?
  → Per the docs (Q-S-4 §1, see Global constraints): first frame = `{type:'image_url', image_url:{url:<data URI>}, role:'first_frame'}`; first+last = that plus `{… role:'last_frame'}`. Frame images are not `reference_image`. Frame items are ordered before any other content item, after the `text` item (05 §6 step 1 "keyframes and chain frame, then characters"). Roles, the end-needs-start rule and exclusivity are production-observed (owner production integration, 2026-11-28). The **data URI** transport for frame images is not (production sends https or `asset://`), so it goes into `manifest.unverified[]` and the pre-release probe 6.02p covers it (DL-32). Applies to: 6.02.
- Q-6-a10 [A] (6.04) Does PF-CHAIN's "model lacks `frames.first`" apply to keyframe cards?
  → No. `frames` describes video frame input (05 §4.1). Image manifests have no frame capability (06 §1 "Frames F/L" is "—" for image models). The model check runs only for the `shot_video` card. The approval gate (first half of PF-CHAIN) applies to **all** cards of the chained shot (04 §8 Gate; DL-09 "cannot generate anything (keyframe, draft or final)"). Applies to: 6.04.
- Q-6-a11 [B] (6.01) Approving a keyframe take must not approve the shot.
  → 6.01 guards shot-status updates in `take/approve.ts` (if `take/select.ts` also touches shot status, return `NEEDS_CONTEXT`: `select.ts` is 6.05's file in G3, per the group-B matrix) so that only `shot_video` takes change `shot.status` / `shot.approved_at` (04 §5). Before slice 6, shots had only video cards, so 3.06 may not have checked the kind. Cost if wrong: none (pure guard).
- Q-6-b1 [B] (6.04, 6.05) What is "the previous shot"?
  → The shot with the next-lower `order_key` in the **same scene** (excluding deleted shots). The first shot of a scene cannot chain. `shot.setChain {shotId, chainPrev:true}` on it → `invalid_request`. A `chainPrev:true` written by `shot.split` for the first shot is **normalised at read time** in `chain.ts`: `previousShot()` = null ⇒ the shot counts as unchained and its gate is open. 6.04 never edits the split handler owned by 5.02 (Q-GB-20; cost if wrong: a first shot shows `chain_prev=1` in the DB with no effect). Basis: chain arrows are drawn on the per-scene shots canvas (`13-ui.md:56`). The relation is evaluated live: reordering changes the previous shot, and Q-6-b6 stale detection handles the consequences. Cost if wrong: cross-scene chaining later = a change to the `previousShot()` query plus UI arrows across canvases.
- Q-6-b2 [B] (6.04) When exactly does the gate open?
  → Previous shot approved (Q-6-a2) **and** that approved take's last-frame asset is `ready` (`getLastFrameAsset` from 6.03), so the video card never submits without its chain frame. Keyframe-only cards (`keyframe_end`) need only the approval. If the frame capture failed, the gate stays closed and the shot card shows "Blocked by SHxx (last frame not ready)". 6.03 exposes `retryLastFrame(takeId)`; there is no extra UI beyond the label. Cost if wrong: small.
- Q-6-b3 [B] (6.03) Which takes get a last frame?
  → Every **video** take whose attempt reaches `ready`, as one extra ffmpeg job in the post-download media pipeline (07 §10). It runs after the original is committed and holds no limiter slot. This works offline and for finals. Cost if wrong: a little CPU/disk per draft.
- Q-6-b4 [B] (6.01) What is the keyframe prompt?
  → Prefilled with the deterministic formatter (05 §6) run on the shot's ShotSpec with the image manifest (its `prompt.maxChars`/`refSyntax`). There is no invented prefix text. The user edits it in the form ("Edit final prompt" stores it as the take's request prompt; `shot.prompt_override` is **not** touched, because it belongs to the video card). Refs: the shot's locked looks resolved by `refs.ts` for the image manifest (Seedream images: URL or base64, ≤ `refs.images`; 05 §7 transport table). `asset://` identities are not used for image models (DL-05 concerns Seedance). Cost if wrong: prompt text quality only; editable.
- Q-6-b5 [B] (6.01) Card creation.
  → `card.generate` accepts `{ shotId, kind: 'keyframe_start'|'keyframe_end', modelId, settings, variants? }`. If the payload already carries a `cardId`/`kind`, reuse that shape. The handler upserts the card row node-first in the same transaction as take + attempt (UNIQUE(kind, shot_id), 02). Keyframe takes have kind `standard` (04 §4: image models have draft kind `none`). The output file name follows `…/SH{NN}/keyframes/{start|end}_v{NN}.png` (10 §3), with `v{NN}` = take number. Cost if wrong: payload rename.
- Q-6-b6 [B] (6.05) How is stale-chain state kept and computed (implements the Q-6-6 answer)?
  → **Persisted** in `shot.stale_chain_at INTEGER NULL` (B.00, R-P2). `kv` is not used.
  → **Set:** whenever the previous shot's `shot_video` card `selected_take_id` changes (`take.select`, `take.approve`, `take.delete` of the selected take), recompute the **next** shot (Q-6-b1). The next shot is marked stale (set to `now`) only if it has a generated frame-dependent take: a `shot_video` take submitted with a chain frame, or a `keyframe_start` take created by `take.useLastFrameAsNextStart`, whose source take ≠ the new selected take. Then emit `shot.upserted`.
  → **Source take lookup:** frame asset → `asset.parent_asset_id` → the take whose `output_asset_id` is that parent. No extra column is needed.
  → **Clear** (set to `NULL`, emit `shot.upserted`) on `shot.dismissStaleChain {shotId}`, and on regenerate: a new `shot_video` take for that shot through `card.generate`/`take.reroll`, or a new `take.useLastFrameAsNextStart` into it.
  → **Never auto-regenerates** (SM-2).
  → Source: parent ruling R-P2 (2026-11-28); 04 §8 Stale chain. Cost if wrong: low.
- Q-6-b7 [B] (6.01, 6.05, 6.06) Feature flag?
  → `settings.dev.flags.keyframes` guards: keyframe slots on `ShotCardNode`, the chain marker/toggle, the stale warning and the overlay "Use last frame as next shot start" action. Engine code has no flag. The flag name lives only in slice-6 components and e2e setup. B.01a makes `dev.flags` an open map, so no slice-6 task edits a flag definition file, and 6.06 removes only the reads (Q-GB-8). Cost if wrong: rename.
- Q-6-b8 [B] (6.02, 6.04) Where do the chain-source helpers live?
  → `core/domain/chain.ts` (6.04) exports pure `previousShot(shots, shotId)`, `chainGate(state) → { open: true } | { open: false, reason: 'prev_not_approved'|'last_frame_pending', prevFolder }`, and `resolveChainSource(db, shotId) → { sourceTakeId, frameAssetId } | null`. 6.03's `core/media/last-frame.ts` exports `getLastFrameAsset(db, takeId)` and `captureLastFrame(takeId)`. 6.02 and 6.05 only import them. Cost if wrong: file moves.
- Q-6-b9 [B] (6.03) Path building.
  → 6.03 builds the last-frame path inside `core/media/last-frame.ts` from helpers that `core/storage/paths.ts` already exports, and does **not** edit `paths.ts`. In G1, slice 4/5 tasks (4.01 import, 4.03 export, 4.07 cleanup, 5.01 voice refs) are likely to touch it. If a needed helper is missing, return `NEEDS_CONTEXT`. Cost if wrong: one small helper duplicated until a later cleanup.
- Q-6-b10 [B] (all) Test layout follows Q-F-22: unit tests colocated `src/**/*.test.ts`. Contract fixtures go in `packages/core/test/fixtures/byteplus/seedance-2-5/<scenario>.json` (14 §4); the folder is the manifest shortName (10 §3 `model-short`, parent 2026-11-28, overriding Q-GB-24's `seedance-2-5/`). e2e in `apps/desktop/e2e/`. Cost if wrong: file moves.
- Q-6-b11 [B] (6.02) Frame image transport.
  → Base64 data URI produced by the existing worker-thread encoder (05 §7 "The engine encodes data URIs in a worker thread … downscales images to the provider's maximum side or byte size"; SE-8). Never a public URL; Kine has none. The format string is lowercase (`data:image/png;base64,` / `data:image/jpeg;base64,`, Q-S-4 §1). Cost if wrong: none.
- Q-6-b12 [B] (6.02) End frame without a start frame on a model with `frames.lastOnly = false` (Seedance: "Both are required", Q-S-4 §1).
  → `refs.ts` does not attach `keyframe_end` alone. Preflight adds a block in `preflight.ts` as part of PF-MODE, with message "<model> needs a start frame when an end frame is set". Cost if wrong: one rule.
- Q-6-b13 [B] (6.04) The `shot.setChain` command.
  → `shot.setChain {shotId, chainPrev: boolean}` (03 §3 name). One file `core/commands/shot/setChain.ts`; create it if slices 1–3 did not. On `true`, it validates Q-6-b1, sets `chain_prev`, re-runs preflight for the shot and emits `shot.upserted`. Turning chaining on or off never touches existing takes. Cost if wrong: payload rename.

- Q-6-4 [B] (asked by Task 6.03) Where are captured last frames stored, and in what format?
  → Option (a): `scenes/S{NNN}_{slug}/SH{NN}/keyframes/last_T{NN}.{jpg|png}` beside the **source** shot. `T{NN}` = source take number; the extension matches the actual bytes. In slice 6 that is always `.png` (ffmpeg, Q-6-7); `.jpg` is reserved for a later provider path. Chaining and `take.useLastFrameAsNextStart` reference the same asset by ID, with no copy. The parent adds the row to `10-storage-media.md` §3. Source: parent ruling 2026-11-28. Applies to: 6.03, 6.05. Cost if wrong: low.
- Q-6-6 [B] (asked by Task 6.05) Dismissing a stale-chain warning.
  → Parent ruling R-P2: B.00 adds `shot.stale_chain_at INTEGER NULL`. New command `shot.dismissStaleChain {shotId}` (the parent adds it to `03-api-contract.md` §3), one file `core/commands/shot/dismissStaleChain.ts`. No `kv`. Behaviour: Q-6-b6. Source: parent 2026-11-28. Applies to: 6.05, 6.06. Cost if wrong: low.

### Human decisions and parent rulings, round 2 (2026-11-28)

No open questions remain.

- Q-6-1 [D] (asked by Task 6.02, 6.01) Seedance frame modes vs auto-attached look refs (SE-1).
  → **(a) frames win** (human 2026-11-28, DL-34). When a start frame exists (chain frame or approved `keyframe_start`), `refs.ts` drops look `reference_image` refs **and `voice` refs** (Q-GB-23) from the request for models whose `mutuallyExclusiveModes` separates frames from references. The user can switch the shot to omni-reference mode in the form; that sends the look refs and drops the frames.
  → The mode choice is the `seedance-omni-refs` custom form's mode control (`13-ui.md` §5). If 3.04 built it, 6.02 reads its persisted value. If 3.04 did not, 6.01 adds the selector in G1 (cond. own), persisting `'frames'|'references'` with the shot settings the way 3.04 persists custom-form state; the parent pins the key at refresh.
  → The form shows "Character and voice refs not sent in first-frame mode" (Q-GB-23). Frame mode drops `voice` refs as well as look refs, because `reference_audio` is a reference-mode item.
  → Residual risk: a first-frame image showing an AI face may hit `PrivacyInformation`; the pre-release probe covers it (DL-32).
  → Applies to: 6.01, 6.02, 6.06.
- Q-6-2 [D] (6.02) SE-2 severity.
  → **(a)** SE-2 becomes `set: {ratio:'adaptive'}` in frame mode, with a note in the form (human 2026-11-28, DL-34; the parent edits 06 §3.1 and the 05 §4.3 example). 6.02 updates the rule in `models/seedance-2-5.ts`. Production evidence agrees: `ratio:"adaptive"` is sent for 2.5 frames (owner production integration, 2026-11-28). Applies to: 6.02.
- Q-6-3 [D] (6.02) Live verification of frame roles.
  → DL-32 (human 2026-11-28): no BytePlus key yet. Task 6.02p stays (probe written, no spend). Its live run and gates PG-6-1/PG-6-2 become **pre-release checks**. The `lib.ts` spend-cap edit happens at that pre-release run.
  → Slice 6 builds and verifies on docs + production evidence. Frame facts not production-observed go in `manifest.unverified[]`: data-URI frames, `last_frame` as `asset://`, and `omni_reference_task_type` in frame mode.
  → Slice-6 PASS does **not** wait for the probe. Applies to: 6.02, 6.02p.
- Q-6-5 [B] (6.05) `take.useLastFrameAsNextStart` semantics.
  → **(a)**, as recommended (parent ruling 2026-11-28, recorded with DL-34):
    - It works on any `ready` **video** take and targets the next shot in the same scene (Q-6-b1).
    - It creates a new `standard` take on that shot's `keyframe_start` card (card created node-first if missing), with `output_asset_id` = the source take's last-frame asset (no copy). The take is selected and approved at once, and `request_json` records `{ source: 'last_frame', sourceTakeId }`.
    - It does not set `chain_prev`.
    - It is disabled when there is no next shot, when the next shot has `chain_prev`, or while the last frame is not ready.
    - The stale rule (Q-6-b6) applies.
  → Applies to: 6.05, 6.06. Cost if wrong: one command handler.
- Q-6-7 [B, parent-directed] (6.03) Last-frame capture path.
  → **ffmpeg is the primary and only path built in slice 6.** `return_last_frame`/`last_frame_url` was never used in production (owner production integration, 2026-11-28), finals never return it (Q-6-a4), and the live check is pre-release (DL-32).
  → The provider-JPEG path (04 §8 "where supported", 07 §9 row) is **not built**: optional, UNVERIFIED, possible after the pre-release check.
  → 6.03 does not touch `seedance.ts`; the adapter's existing `return_last_frame:true` (06 fixed param, from 1.26) stays as-is.
  → Spec delta for the parent: 04 §8 "Frame source" and 07 §9 "Seedance last frame" should say ffmpeg is primary and the provider frame optional/UNVERIFIED.
  → Cost if wrong: low (the provider path is an add-on later).
- Q-6-8 [B] (6.02) `omni_reference_task_type` (2.5 family; production sends it with reference media, owner production integration, 2026-11-28).
  → The rule holds structurally (Q-GB-11). B.01a's seam `seedance-audio.ts` `referenceTaskType(content)`, filled by 5.03b, sends `omni_reference_task_type: "reference"` only when `reference_*` items are present. In frame mode, 6.02's `refs.ts` filter removes every reference item (looks and voices, Q-GB-23), so the field is never sent on frame-mode payloads. In reference/omni-reference mode it is sent as 5.03b defines.
  → 6.02 does not edit `seedance-audio.ts`.
  → "Frame mode without `omni_reference_task_type`" goes into `manifest.unverified[]`.
  → Every 5.03b golden passes unchanged, and no frame-mode golden carries the field (merge rule M-2).
  → Cost if wrong: one field; the async error would be `InvalidParameter.TaskTypeConstraint`, per the production error list.

### Group B matrix rulings (2026-11-28, `docs/plans/group-B.md`, accepted by the parent as class B)

Binding for slice 6. Applied in the tasks above and in § Waves:
- **Q-GB-1:** B.01a/B.01b seams on `main` in G0.
- **Q-GB-2:** `stale-chain.ts` stub by 6.01, filled by 6.05; 6.05 owns neither `generate.ts` nor `reroll.ts`.
- **Q-GB-4:** `take/approve.ts` across 6.01/6.04/6.05 is no clash.
- **Q-GB-8:** no flag definition file.
- **Q-GB-10:** `last-frame.module.ts`.
- **Q-GB-11:** slice 6 is the only Group B editor of `seedance.ts`/`refs.ts`/`seedance-2-5.ts`; no slice-5 dependency.
- **Q-GB-13:** overlay actions folder in B.01b.
- **Q-GB-15:** `ShotCardNode.tsx` is slice-6-only.
- **Q-GB-16:** 6.04 never edits `gates.ts`.
- **Q-GB-20:** read-time first-shot rule.
- **Q-GB-21:** fake provider.
- **Q-GB-22:** docs on `main`; `S1-frames.md` link after merge.
- **Q-GB-23:** frame mode also drops voice refs (the parent edits 06 SE-1).
- **Q-GB-24:** fixture folder, overridden by the parent to `seedance-2-5/` (Q-6-b10).
- Merge rule **M-2:** applies to 6.02.

## Tasks

### Task 6.01 — Keyframe cards (start/end)

- **Implements:** `13-ui.md:83` "`ShotCardNode` | `keyframe_start`, `keyframe_end` (optional), `shot_video` cards"; `docs/PRD.md:181` "**Keyframe:** generate and approve a start frame (and optionally an end frame) before generating video"; `02-domain-model.md` card table "kind … `keyframe_start` | `keyframe_end`"; `04-state-machines.md` §2 "Cards before jobs | `card.generate` commits take + attempt(`waiting`) before the limiter may submit"; 07 §6.2 card-kind order.
- **Exact values:** card kinds and UNIQUE(kind, shot_id) (02); take kind `standard` for image models (04 §4 `none` row); keyframe path `scenes/S{NNN}_{slug}/SH{NN}/keyframes/{start|end}_v{NN}.png` (10 §3); default image model (`13-ui.md:44`); prefill order (05 §4.2); Seedream params/limits only from `models/seedream-5-5.ts` (DL-07; G4 guard); flag `settings.dev.flags.keyframes` (Q-6-b7).
- **Interfaces:** consumes `card.generate` (1.25/3.07), Seedream adapter (2.05), formatter (3.01), `refs.ts` (2.12), `take.approve` (3.06), `GenerationCard {cardId}` (1.31), form (3.04). Creates `core/domain/keyframe.ts`: pure `keyframeRequestDefaults({ shot, spec, imageManifest, projectDefaults }) → { modelId, settings, prompt, refs }` and `canGenerateKeyframe({ kind, chainPrev }) → ok | { code: 'invalid_request', message }` (Q-6-a3).
- **Depends on:** none in slice (slice 1–3 + B.00 merged).
- **Owns:** `packages/core/src/domain/keyframe.ts`, `packages/core/src/domain/keyframe.test.ts`, `packages/core/src/commands/card/generate.ts` (keyframe kinds + one call to `clearStaleOnRegenerate` for `shot_video` takes, Q-GB-2), `packages/core/src/commands/card/generate-keyframe.test.ts`, `packages/core/src/domain/stale-chain.ts` + `stale-chain.test.ts` (**stub**: `clearStaleOnRegenerate(tx, shotId)`, no-op; 6.05 fills it, Q-GB-2), `packages/core/src/commands/take/reroll.ts` (only if reroll bypasses `card.generate`: the same stub call, Q-GB-2), `packages/schema/src/commands/card.ts` (only if the `card.generate` payload cannot already name a shot + kind), `packages/core/src/commands/take/approve.ts` + its test (Q-6-a11 guard), `packages/core/src/domain/refs.ts` + test (only if it cannot resolve refs for an image manifest), `apps/desktop/src/renderer/nodes/ShotCardNode.tsx`, `apps/desktop/src/renderer/nodes/shot/KeyframeSlots.tsx`, `apps/desktop/src/renderer/nodes/shot/KeyframeSlots.test.tsx`, `apps/desktop/src/renderer/form/ModelPicker.tsx` (only if it does not filter by card kind → `modality`), the `seedance-omni-refs` custom form file under `apps/desktop/src/renderer/form/custom/` (only if it has no frames/omni-reference mode selector, Q-6-1). No dev-flag definition file: B.01a makes flags an open map (Q-GB-8).
- **Needs deps:** none.
- **Files:** Owns + read: `models/seedream-5-5.ts`, `providers/format/*`, `tracker/scheduler.ts`, `storage/paths.ts`.
- **Steps:**
  - Failing tests first (`keyframe.test.ts`): defaults use the default image model; refuse `keyframe_start` when `chain_prev` (Q-6-a3); `keyframe_end` allowed; prompt = formatter output for the image manifest (Q-6-b4).
  - Failing tests (`generate-keyframe.test.ts`, temp project DB): `card.generate` for `keyframe_start` creates the card row once (second call reuses it, UNIQUE), commits take(kind `standard`) + attempt `waiting` in one transaction before any submit, and emits `card.upserted`/`take.upserted`/`attempt.updated`; a video model id on a keyframe card → `invalid_request`.
  - Failing test: approving a keyframe take sets the take's `approved_at` but leaves `shot.status`/`shot.approved_at` unchanged; approving a `shot_video` take still approves the shot (Q-6-a11).
  - Create the stub `core/domain/stale-chain.ts` `clearStaleOnRegenerate(tx, shotId)` (no-op, with a test that it is called once per new `shot_video` take, in the take/attempt transaction) and call it from `generate.ts`, and from `take/reroll.ts` only if reroll bypasses `card.generate` (Q-GB-2).
  - Implement; then `KeyframeSlots.tsx` (two `GenerationCard`s, End labelled optional, Generate opens the form for that card, hidden Generate on start when `chain_prev`) mounted from `ShotCardNode` behind the flag; component test with a mocked store.
- **Acceptance:** (1) a keyframe start, and optionally end, can be generated through `card.generate` with the image model and approved through `take.approve`, proven by unit tests; (2) node-first: the card + take + attempt rows exist before the limiter sees the job; (3) approving a keyframe never approves the shot; (4) `keyframe_start` is refused on a chained shot; (5) with the flag on, `ShotCardNode` renders the start/end slots with badges from attempt state; with the flag off, it renders nothing new.
- **Test:** `pnpm --filter @kine/core exec vitest run src/domain/keyframe.test.ts src/commands/card src/commands/take` → all pass; `pnpm --filter @kine/desktop exec vitest run src/renderer/nodes/shot` → pass; `pnpm verify` → green.
- **Review:** full (command payload/protocol, card generation path feeding the tracker).
- **Commit:** `feat: generate shot keyframes`
- **Known questions:** Q-6-a3, Q-6-a5, Q-6-a11, Q-6-b4, Q-6-b5, Q-6-b7, Q-6-1 (mode selector only; ref dropping is 6.02).

### Task 6.02 — First/last frame roles

- **Implements:** `05-provider-layer.md` §7 "Keyframe start / end | Approved keyframe takes exist | `first_frame` / `last_frame`"; "Chain frame | `shot.chain_prev` (DL-09) | `first_frame`"; §6 step 1 ref order; `06-model-manifests.md:117-118` SE-1, SE-2; `05-provider-layer.md:358` PF-MODE; `14-testing.md` §4 "Request goldens".
- **Exact values:** content item shape and roles, counts, and the "cannot be combined" rule (Q-S-4 §1; roles, end-needs-start and exclusivity also production-observed, owner production integration, 2026-11-28); `ratio` value `adaptive` (06 §3.1 `ratio` row; production-observed for 2.5 frames); SE-2 = `set {ratio:'adaptive'}` in frame mode (Q-6-2, DL-34); frame mode drops look refs (Q-6-1, DL-34); `omni_reference_task_type` per Q-6-8; data URI form `data:image/<format>;base64,` lowercase (Q-S-4 §1); image limits ratio 0.4–2.5, sides 300–6000 px, <30 MB (SE-8); `frames.lastOnly=false` for Seedance (Q-S-4 "Both are required"; manifest). `manifest.unverified[]` (05 §4.1) must list: data-URI frame images, `asset://` as `last_frame`, `omni_reference_task_type` in frame mode (Q-6-3, DL-32).
- **Interfaces:** consumes `chain.ts` `resolveChainSource` (6.04), `last-frame.ts` `getLastFrameAsset` (6.03), approved keyframe takes (6.01), rules evaluator `{mode}` cond (1.16). Adds to `refs.ts`: `deriveFrameMode(refs) → 'first_frame'|'first_last'|'references'|null` and keyframe/chain ref resolution with roles `keyframe_start`, `keyframe_end`, `chain_frame`. Seedance `buildPayload` maps them to `first_frame`/`last_frame`.
- **Depends on:** 6.01, 6.03, 6.04. No dependency on slice 5: after B.01a, slice 6 is the only Group B editor of `seedance.ts`, `refs.ts` and `seedance-2-5.ts`, and 5.03b fills the B.01a stubs `refs-voice.ts`/`seedance-audio.ts` (Q-GB-11). 6.02 must not edit `refs-voice.ts`, `seedance-audio.ts` or `preflight-audio.ts`. Expected merge order: if slice 6 rebases after slice 5, every 5.03b golden passes byte-for-byte, the `unverified[]` entries of both slices are kept as a union, and no frame-mode golden carries `omni_reference_task_type` (group-B.md merge rule M-2).
- **Owns:** `packages/core/src/domain/refs.ts` + `refs.test.ts` (frame refs; frame-mode filter drops look **and voice** refs, Q-6-1, Q-GB-23), `packages/core/src/providers/byteplus/seedance.ts`, `packages/core/src/providers/byteplus/seedance.frames.test.ts` (new contract test), `packages/core/test/fixtures/byteplus/seedance-2-5/first-frame.json`, `first-last.json`, `chain-frame.json`, `first-frame-with-end.json` (new request goldens), `packages/core/src/providers/byteplus/models/seedance-2-5.ts` + manifest test (SE-2 → `set`, Q-6-2; `unverified[]` entries; SE-1/`frames` if missing), `packages/schema/src/manifest.ts` + test (only if the Rule schema lacks a `set` action, DL-34, Q-GB-11), `packages/core/src/domain/preflight.ts` + test (mode → rules input; end-without-start block, Q-6-b12).
- **Needs deps:** none.
- **Files:** Owns + read: `domain/chain.ts`, `media/last-frame.ts`, `domain/keyframe.ts`, `catalog.ts`.
- **Steps:**
  - Failing contract tests (`MockAgent`, 14 §4): request body for (i) approved `keyframe_start` only → one `first_frame` item; (ii) start + end → `first_frame` + `last_frame`; (iii) `chain_prev` with approved previous final → chain frame as `first_frame`, any `keyframe_start` take ignored (Q-6-a3); (iv) end without start → preflight block, nothing sent. Each equals its golden JSON.
  - Failing unit tests: `deriveFrameMode`; frame mode drops look `reference_image` refs and `voice` refs (so no `reference_audio` and no `omni_reference_task_type`), and the user's omni-reference choice drops frames and keeps looks and voices (Q-6-1, Q-GB-23, Q-6-8); SE-2 sets `ratio:'adaptive'` with a rule note, no block (Q-6-2); `omni_reference_task_type` per Q-6-8, with 5.03b goldens unchanged; frame data URI downscaled within SE-8.
  - Implement in `refs.ts` → `seedance.ts`; update the manifest only where needed.
- **Acceptance:** goldens (i)–(iv) match; frame mode sends no look or voice refs, and omni-reference mode sends no frames (Q-6-1, Q-GB-23); 6.02 edits none of `refs-voice.ts`, `seedance-audio.ts`, `preflight-audio.ts`; ratio is auto-set to adaptive in frame mode (Q-6-2); `omni_reference_task_type` preserved for reference requests (Q-6-8); PF-MODE still blocks a manual mix; draft and finalize bodies unchanged for shots without frames (existing goldens from 1.26/3.05 still pass); the three not-production-observed frame facts listed in `unverified[]` (DL-32).
- **Test:** `pnpm --filter @kine/core exec vitest run src/providers/byteplus src/domain/refs.test.ts src/domain/preflight.test.ts` → all pass, incl. the earlier Seedance goldens; `pnpm verify` → green.
- **Review:** full (provider adapter, payload).
- **Commit:** `feat: send keyframes as first and last frames`
- **Known questions:** Q-6-a3, Q-6-a9, Q-6-b8, Q-6-b11, Q-6-b12, Q-6-1, Q-6-2, Q-6-3, Q-6-8. PG-6-2 is a pre-release check (DL-32), not a slice gate.

### Task 6.02p — Seedance frame-role probe (spike, no spend)

Kept per DL-32 (human 2026-11-28): probe written now with no spend; its live run is a pre-release check, not a slice-6 gate. Throwaway spike code under `spikes/`, never imported by the app (PLAN § Spikes header).

- **Implements:** PLAN PL-4/PL-11 pattern (script + dry-run now, live run when the key exists, DL-26, DL-32); pre-release check PG-6-2. Probe targets are what production has not shown (owner production integration, 2026-11-28): data-URI frame images, ratio enforcement, an AI-face frame (`PrivacyInformation`), and `omni_reference_task_type` in frame mode.
- **Exact values:**
  - Content item and roles (Q-S-4 §1, docs only, see Global constraints).
  - Body base copied from S1.1's dry-run (`docs/spikes/S1.md` §S1.1): model id from `lib.ts`, `resolution:'480p'`, `duration:4`, `generate_audio:false`, `return_last_frame:true`, `watermark:false`, `execution_expires_after:3600`, but with `ratio:'adaptive'`.
  - Frame images: the S1.7 Seedream outputs under `$KINE_SPIKE_OUT/byteplus/S1.7/` as lowercase data URIs (Q-S-4 §1).
  - Three submits:
    - (1) `first_frame` only, adaptive;
    - (2) `first_frame` + `last_frame`, adaptive;
    - (3) `first_frame` with `ratio:'16:9'`, which records whether SE-2 is enforced at create. A 4xx-rejected submit does not count in the ledger (S1.2 rule in `docs/spikes/S1.md`).
  - Ledger task id `S1.8` (allocation added by the parent's wave-prep).
  - Error to watch: 400 `Input*SensitiveContentDetected.PrivacyInformation` → `real_person_detected` (`05-provider-layer.md` §8).
- **Interfaces:** CLI `node spikes/byteplus/frames.ts run|--dry-run`. With no key, it prints `NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset` and exits 0 (S1 convention). It imports `lib.ts` helpers (ledger, redaction, fixtures) read-only.
- **Depends on:** none (G1). `lib.ts` `CAP`/`ALLOC` for ledger task `S1.8` are added at the pre-release run (DL-32). Until then, `run` without a key prints NOT RUN, and the dry-run needs no ledger entry.
- **Owns:** `spikes/byteplus/frames.ts`, `spikes/byteplus/frames.test.ts`, `docs/spikes/S1-frames.md` (new; the parent links it from `S1.md` in wave-prep).
- **Needs deps:** none.
- **Files:** Owns + read: `spikes/byteplus/lib.ts`, `seedance.ts`, `assets.ts`, `docs/spikes/S1.md`.
- **Steps:** write the failing `node --test` checks for the three body builders (roles, ratio, item order text → frames, data-URI form, `return_last_frame:true`); implement; record the redacted `--dry-run` output, the facts table (all NOT RUN), the exact re-run command and the spend in `docs/spikes/S1-frames.md`.
- **Acceptance:** `node --test spikes/byteplus/frames.test.ts` green; `node spikes/byteplus/frames.ts run` without a key prints the NOT RUN line and exits 0; `--dry-run` output recorded; `node spikes/byteplus/check-fixtures.ts` → `clean`. **Pre-release live run (DL-32):** (1) and (2) reach `succeeded`, or the failure is recorded with HTTP status/code/message; (3)'s outcome recorded; ≤2 billed Seedance tasks; facts it proves are removed from `seedance-2-5.ts` `unverified[]` in a follow-up commit.
- **Test:** `node --test spikes/byteplus/frames.test.ts`; `node spikes/byteplus/frames.ts --dry-run`; `pnpm verify` → green (spikes are outside the workspace).
- **Review:** light.
- **Commit:** `chore(spike): probe seedance first and last frame roles`
- **Known questions:** Q-6-3, Q-6-a9, Q-6-8.

### Task 6.03 — Last-frame capture

- **Implements:** `04-state-machines.md` §8 Frame source ("… otherwise ffmpeg extracts the last frame from the original. Stored as asset role `keyframe`"); `07-generation-tracker.md` §10 post-download pipeline; `10-storage-media.md:88` "Last frame (chaining fallback) | PNG of last decodable frame (`-sseof -0.1 -update 1`)". Per Q-6-7, the ffmpeg path is the **primary and only** path built here. The provider-frame branch of 04 §8 / 07 §9 is deferred (`return_last_frame` never used in production, owner production integration, 2026-11-28; UNVERIFIED; pre-release, DL-32).
- **Exact values:** ffmpeg argv (Q-6-a8); `.tmp.png` → ffprobe → rename (10 §4); asset role `keyframe`, kind `image`, `origin:'derived'`, parent = take original (Q-6-a6); finals included (Q-6-a4); file `scenes/S{NNN}_{slug}/SH{NN}/keyframes/last_T{NN}.png` beside the source shot (Q-6-4), built in one function in `last-frame.ts` (Q-6-b9).
- **Interfaces:** creates `core/media/last-frame.ts`:
  - `captureLastFrame(ctx, takeId): Promise<AssetId>` (ffmpeg on the committed original);
  - `getLastFrameAsset(db, takeId): Asset | null`;
  - `retryLastFrame(ctx, takeId)`.
  Extends `core/media/frames.ts` with `extractLastFrame(ffmpeg, inPath, outPath)`. `last-frame.module.ts` enqueues one `last_frame` job on `MediaQueue` when a video take's original becomes `ready` (Q-6-b3, Q-GB-10).
- **Depends on:** none in slice.
- **Owns:** `packages/core/src/media/frames.ts`, `packages/core/src/media/frames.test.ts`, `packages/core/src/media/last-frame.ts`, `packages/core/src/media/last-frame.test.ts`, `packages/core/src/media/last-frame.module.ts` (new engine module, discovered by `core/engine.ts`'s `./**/*.module.ts` glob; listens for the video original's `asset.updated` → `ready` like `media.module.ts`, and enqueues the `last_frame` job on the existing `MediaQueue`; Q-GB-10). It never edits `download.ts`, `proxy.ts`, `queue.ts` or `media.module.ts` (Q-GB-10), and touches no provider files (Q-6-7).
- **Needs deps:** none.
- **Files:** Owns + read: `storage/paths.ts` (read only, Q-6-b9), `media/ffmpeg.ts`, `media/proxy.ts`, `tracker/*`.
- **Steps:**
  - Failing integration test (`frames.test.ts`, real bundled ffmpeg, 14 §6):
    - lavfi `testsrc2=size=640x360:rate=24 -t 2` → `extractLastFrame` → PNG equals frame 47 extracted with a `select` filter (byte or pixel compare);
    - output stays inside the project root, and a path outside is rejected;
    - an undecodable input → `failed` asset + error, no partial file left.
  - Failing unit tests (`last-frame.test.ts`, temp project, fake ffmpeg runner):
    - (i) video take `ready` → one `last_frame` job → `keyframe` asset `ready` with parent = take asset, `asset.updated` emitted;
    - (ii) Seedance 2.5 final take → same path;
    - (iii) `getLastFrameAsset` returns null until `ready`;
    - (iv) image takes → no job;
    - (v) `retryLastFrame` after a failure → new job, same target path;
    - (vi) the attempt reaches `ready` before the job runs (not delayed).
  - Implement; `last-frame.module.ts` subscribes to the original's `asset.updated` → `ready` (07 §10), with no edit to existing pipeline files (Q-GB-10).
- **Acceptance:**
  - Every video take reaching `ready` gets exactly one `keyframe` asset (ffmpeg PNG), drafts and finals alike.
  - ffmpeg is spawned with `shell:false` and contained paths.
  - Failures are retryable and surface as the gate label "last frame not ready" (Q-6-b2).
  - No provider URL is involved.
- **Test:** `pnpm --filter @kine/core exec vitest run src/media/frames.test.ts src/media/last-frame.test.ts` → pass; `pnpm verify` → green.
- **Review:** full (post-download pipeline hook, ffmpeg spawn).
- **Commit:** `feat: capture last frame of takes`
- **Known questions:** Q-6-a4, Q-6-a6, Q-6-a8, Q-6-b3, Q-6-b9, Q-6-4, Q-6-7. PG-6-1 is a pre-release check, not a gate for this task.

### Task 6.04 — Strict chaining

- **Implements:** DL-09; `04-state-machines.md` §8 Gate + Model check; §5 shot `ready_to_generate --> blocked: chain_prev and previous shot not approved`, `blocked --> ready_to_generate: previous shot approved (final)`; `07-generation-tracker.md:99-101`; `05-provider-layer.md:363` PF-CHAIN; `09-offline-errors.md:104` `dependency_blocked`; 03 §3 `shot.setChain`.
- **Exact values:** `pause_reason='blocked_chain'` with attempt state `waiting` (Q-6-a1); `dependency_blocked` message "Blocked by SH02 (needs approved final)" with the real previous `folder_name` (09); gate definition (Q-6-a2, Q-6-b2); previous shot (Q-6-b1); PF-CHAIN model check only for `shot_video` (Q-6-a10).
- **Interfaces:** creates `core/domain/chain.ts` (pure `previousShot`, `chainGate`, plus `resolveChainSource`, Q-6-b8). Edits the scheduler so that candidates (07 §6.1 "chain gate open") exclude gated attempts and set or clear `pause_reason` with `attempt.updated`; re-evaluates on approval and un-approval of the previous shot and on last-frame `ready`. Adds PF-CHAIN to `preflight.ts`. Creates `shot.setChain` (Q-6-b13).
- **Depends on:** none in slice (uses 6.03's `getLastFrameAsset`, merged in G1).
- **Owns:** `packages/core/src/domain/chain.ts`, `packages/core/src/domain/chain.test.ts`, `packages/core/src/tracker/scheduler.ts`, `packages/core/src/tracker/scheduler.test.ts` (or the chain-specific `scheduler.chain.test.ts`), `packages/core/src/domain/preflight.ts`, `packages/core/src/domain/preflight.test.ts`, `packages/core/src/commands/shot/setChain.ts` + `setChain.test.ts` (new if absent), `packages/schema/src/commands/shot.ts` (setChain payload if absent), `packages/core/src/commands/take/approve.ts` (only if the scheduler cannot observe approvals through the event layer; one wake-up call).
- **Needs deps:** none.
- **Files:** Owns + read: `domain/attempt.ts`, `media/last-frame.ts`, `events/*`.
- **Steps:**
  - Failing exhaustive tests for `chainGate` (first shot with `chain_prev=1` written by `shot.split` → unchained, gate open (read-time normalisation, Q-GB-20); prev missing, prev in review, prev draft approved only, prev final approved + frame pending, prev final approved + frame ready, prev standard approved) and `previousShot` (ordering, deleted shots skipped).
  - Failing scheduler tests (fake clock): chained shot's keyframe and video attempts stay `waiting` + `blocked_chain` while gate closed, are emitted once, never submitted; opening the gate clears `pause_reason` and submits in 07 §6.2 order; un-approving the previous shot before submit re-blocks; non-chained shots run in parallel unaffected.
  - Failing preflight tests: PF-CHAIN blocks a gated shot; blocks a chained `shot_video` on a manifest with `frames.first=false`; ignores keyframe cards for the model check.
  - Failing command test: `shot.setChain` true on first shot → `invalid_request`; on others sets the flag + `shot.upserted`.
  - Implement.
- **Acceptance:** DL-09 holds: no attempt of a chained shot reaches `submitting` before the previous shot has an approved final (or standard) take with a ready last frame; blocked attempts show `waiting`/`blocked_chain`; gate opening resumes automatically; PF-CHAIN implemented; `shot.setChain` works.
- **Test:** `pnpm --filter @kine/core exec vitest run src/domain/chain.test.ts src/tracker src/domain/preflight.test.ts src/commands/shot` → pass; `pnpm verify` → green.
- **Review:** full (tracker/scheduler).
- **Commit:** `feat: chain shots on approved finals`
- **Known questions:** Q-6-a1, Q-6-a2, Q-6-a7, Q-6-a10, Q-6-b1, Q-6-b2, Q-6-b8, Q-6-b13.

### Task 6.05 — Use last frame as next start + stale chain

- **Implements:** `03-api-contract.md:92` `take.useLastFrameAsNextStart`; `13-ui.md:123` overlay action "Use last frame as next shot start"; `04-state-machines.md` §8 Stale chain; open item SM-2 "V1 warns only"; `13-ui.md:83` "chain marker", `13-ui.md:56` "chain arrows"; badge "Blocked by SH02" (`13-ui.md` §4).
- **Exact values:** semantics per Q-6-5 (a); column `shot.stale_chain_at INTEGER NULL` set/cleared per Q-6-b6 (B.00, R-P2); command `shot.dismissStaleChain {shotId}` (Q-6-6; the parent adds it to 03 §3); flag `keyframes` (Q-6-b7); V1 never auto-regenerates (SM-2).
- **Interfaces:**
  - New `core/commands/take/useLastFrameAsNextStart.ts` (payload `{ takeId }`, result `{ shotId, cardId, takeId }`) and new `core/commands/shot/dismissStaleChain.ts`.
  - `chain.ts` gets `recomputeStaleChain(tx, shotId, now)`, which sets `stale_chain_at` per Q-6-b6. Take select/approve/delete call it for the **next** shot.
  - 6.05 **fills** the 6.01 stub `core/domain/stale-chain.ts` `clearStaleOnRegenerate(tx, shotId)`, which nulls `stale_chain_at` and emits `shot.upserted`. It is already called from `card.generate` (and `take.reroll` if that bypasses it), so 6.05 edits neither file (Q-GB-2). `useLastFrameAsNextStart` and `shot.dismissStaleChain` call it too.
  - The renderer reads `stale_chain_at` from the shot entity (field added by B.00).
  - Renderer: `ChainMarker.tsx` (chain toggle → `shot.setChain`, "Blocked by SHxx" label from attempt `pause_reason`, stale warning with Regenerate / Dismiss) and `UseLastFrameAction.tsx`, which exports `{ order, Action }` in the B.01b overlay actions folder (Q-GB-13).
- **Depends on:** 6.01, 6.03, 6.04.
- **Owns:** `packages/core/src/commands/take/useLastFrameAsNextStart.ts` + test, `packages/schema/src/commands/take.ts`, `packages/core/src/commands/shot/dismissStaleChain.ts` + test, `packages/schema/src/commands/shot.ts`, `packages/core/src/domain/chain.ts` + `chain.test.ts`, `packages/core/src/domain/stale-chain.ts` + `stale-chain.test.ts` (fills the 6.01 stub, Q-GB-2), `packages/core/src/commands/take/select.ts`, `packages/core/src/commands/take/approve.ts` + test, `packages/core/src/commands/take/delete.ts` (only if it changes `selected_take_id`), the `scene.snapshot` query file (only if it selects shot columns explicitly and B.00 left `stale_chain_at` out), `apps/desktop/src/renderer/nodes/ShotCardNode.tsx`, `apps/desktop/src/renderer/nodes/shot/ChainMarker.tsx` + `ChainMarker.test.tsx`, `apps/desktop/src/renderer/overlay/actions/UseLastFrameAction.tsx` (one file in the B.01b overlay actions folder; no registry edit, Q-GB-13), `apps/desktop/e2e/chain-ui.spec.ts` (new Playwright), the e2e fake provider (only if B.01b's version cannot serve a decodable video or record request bodies, Q-GB-21). It does **not** own `card/generate.ts` or `take/reroll.ts` (Q-GB-2).
- **Needs deps:** none.
- **Files:** Owns + read: `media/last-frame.ts`, `domain/keyframe.ts`, `store/*`.
- **Steps:**
  - Failing unit tests: `useLastFrameAsNextStart` per Q-6-5 (creates the keyframe_start take with the source frame asset, selected + approved, rejects when there is no next shot, next shot is chained, frame not ready, or the take is not video); idempotent via `commandId` replay (03 §1).
  - Failing unit tests on `stale_chain_at`: chained shot generated from take A, previous shot selects take B → set; `shot.dismissStaleChain` → NULL; previous selects C → set again; regenerate via `card.generate` → NULL; a select before the shot generated anything → stays NULL; reorder that changes the previous shot → recomputed. Each change emits `shot.upserted`.
  - Fill `stale-chain.ts` `clearStaleOnRegenerate` (null `stale_chain_at`, emit `shot.upserted`); its existing call sites in `generate.ts`/`reroll.ts` stay untouched (Q-GB-2).
  - Implement core; then the UI behind the flag; Playwright `chain-ui.spec.ts` with seeded DB/fake provider: toggle chain, see "Blocked by SH01", trigger the overlay action, see the stale warning, dismiss it.
- **Acceptance:** action works per Q-6-5 and is disabled in the listed cases; the stale warning appears exactly when 04 §8 says and clears on regenerate or dismiss; no automatic regeneration (SM-2); chain toggle and blocked label visible with the flag on.
- **Test:** `pnpm --filter @kine/core exec vitest run src/commands/take src/commands/shot src/domain/chain.test.ts` → pass; `pnpm --filter @kine/desktop exec vitest run src/renderer/nodes/shot` → pass; `KINE_USER_DATA=$PWD/.kine-test-data pnpm --filter @kine/desktop e2e -- e2e/chain-ui.spec.ts` → pass; `pnpm verify` → green.
- **Review:** full (new commands = protocol change).
- **Commit:** `feat: reuse last frame and flag stale chains`
- **Known questions:** Q-6-b1, Q-6-b6, Q-6-b7; Q-6-4, Q-6-5, Q-6-6.

### Task 6.06 — Slice e2e

- **Implements:** `14-testing.md` §7 scenario "Strict chaining gate + last-frame chaining | 6"; PLAN Rules "Unfinished UI … Flags removed by the end of the slice".
- **Exact values:** fakes per 14 §7 ("Local fake provider HTTP server (base-URL override honored **only** when `KINE_TEST_MODE=1` compiled into test build) + fake `claude`"; isolation via `KINE_USER_DATA`, "no fixed ports"). The fake Seedance needs no `last_frame_url` (Q-6-7: last frames come from ffmpeg on the downloaded fake video, which must therefore be a real decodable MP4, e.g. a lavfi clip). It must record request bodies so the test can assert `first_frame` items, `ratio:'adaptive'`, and that look and voice refs are absent in frame mode (Q-6-1, Q-GB-23). The fake Seedream returns an image.
- **Interfaces:** none new.
- **Depends on:** 6.01–6.05.
- **Owns:** `apps/desktop/e2e/continuity.spec.ts` (new); the e2e fake provider files (only if still missing after B.01b and 6.05, Q-GB-21); flag-read removal in `apps/desktop/src/renderer/nodes/ShotCardNode.tsx`, `apps/desktop/src/renderer/nodes/shot/KeyframeSlots.tsx`, `apps/desktop/src/renderer/nodes/shot/ChainMarker.tsx` and `apps/desktop/src/renderer/overlay/actions/UseLastFrameAction.tsx`. No dev-flag definition file (Q-GB-8).
- **Needs deps:** none.
- **Files:** Owns.
- **Steps:**
  - Scenario: one scene, SH01 and SH02 (SH02 `chain_prev`). Generate and approve SH01's `keyframe_start` (fake Seedream). Generate SH01's video; assert SH02's video and `keyframe_end` show "Blocked by SH01". Run SH01 draft → Finalize → approve the final; assert the ffmpeg last frame asset is ready, SH02 submits, and the fake server recorded a `first_frame` item. Assert SH02's request has `ratio:'adaptive'` (Q-6-2) and no `reference_image` look refs and no `reference_audio` (Q-6-1, Q-GB-23). Select another SH01 take; assert SH02 shows the stale warning; dismiss it. Use "Use last frame as next shot start" on a SH02 take for SH03 (non-chained); assert SH03's start keyframe is set.
  - Remove the `keyframes` flag and its checks; run the whole e2e suite.
- **Acceptance:** scenario green on macOS (Windows via CI when a remote exists; otherwise recorded "not run" per K-4); no `keyframes` flag left (`grep -rn "flags.keyframes" apps packages` → no hits).
- **Test:** `KINE_USER_DATA=$PWD/.kine-test-data pnpm --filter @kine/desktop e2e -- e2e/continuity.spec.ts` → pass; `pnpm --filter @kine/desktop e2e` → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `test(e2e): cover keyframes and chaining`
- **Known questions:** Q-6-a4, Q-6-b7.

## Pre-build gates

Only PG-6-0 blocks slice 6. PG-6-1 and PG-6-2 are pre-release checks (DL-32).

| Gate | Blocks | Check | Status |
|---|---|---|---|
| PG-6-0 | all | Slice 3 verified + merged; B.01a and B.01b merged (Q-GB-1); B.00 merged, incl. `shot.stale_chain_at` (R-P2) and the `kv` if-absent safety net (R-P1: `kv` is created by 1.17; slice 6 does not use it); parent refresh rewrites the Consumed-contracts paths and the conditional Owns lines above into concrete ones | pending (Phase 2) |
| PG-6-1 | nothing in slice 6 (pre-release, DL-32) | Only needed if the deferred provider-frame path (Q-6-7) is ever built: PL-4 re-run of S1.1 shows `content.last_frame_url` present and downloadable for `return_last_frame:true`: `node spikes/byteplus/seedance.ts models && node spikes/byteplus/seedance.ts roundtrip && node spikes/byteplus/check-fixtures.ts` (`docs/spikes/S1.md` §S1.1) | pre-release check, NOT RUN (no key, DL-32) |
| PG-6-2 | nothing in slice 6 (pre-release, DL-32); its results prune `seedance-2-5.ts` `unverified[]` | Probe from Task 6.02p: `node spikes/byteplus/frames.ts run && node spikes/byteplus/check-fixtures.ts` proves data-URI `first_frame` and `first_frame`+`last_frame` with `ratio:'adaptive'`, records the 16:9 outcome, an AI-face frame (`PrivacyInformation`) and `omni_reference_task_type` in frame mode. `lib.ts` `CAP`/`ALLOC` updated at that run | probe written in G1 (6.02p); live run pre-release, NOT RUN (no key, DL-32) |
