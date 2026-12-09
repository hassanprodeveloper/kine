# Delivery plan — Kine V1

> **2026-12-03:** rows not yet built and the open items below were audited against the code and carried into [`docs/film-workflow/`](../film-workflow/README.md) slices V13 (foundations), V14 (production features), V15 (release hardening) and V16 (export and import). Slice 10 (editor), the mobile remote and Layer 2 stay out. New open items go to the active plan's `OPEN.md`; this file is kept for row IDs.

Slice 10 (editor) is v1.1 and not planned here.

## Phases

| Phase | What | Who | Done when |
|---|---|---|---|
| **0 — Foundation ∥ Spikes** | Unit **F** = tasks 1.01–1.05 (✅ verified 2026-11-27, `docs/verification/slice-F.md`) (monorepo, CI, schema/core bases, secure Electron shell) and unit **S** = spikes S1–S3 (✅ verified 2026-11-28, `docs/verification/slice-S.md`; live runs NOT RUN per DL-26/Q-S-17, see PL-4, PL-11), built at the same time | 2 planners, then builders | Both verified and merged to `main` |
| **1 — Plan everything** | One `kine-planner` per unit in parallel: `1` (1.06–1.36), `2`, `3`, `B` (B.00), `4`–`9`; then the Group B ownership matrix (✅ planned 2026-11-28: `docs/plans/slice-1…9.md`, `slice-B.md`, `group-B.md`; decisions DL-27…DL-37). One batched round of human questions | Parent + planners (`kine-plan-all`) | All plans committed on `main`, no OPEN questions |
| **2 — Build** | 1 → 2 → 3 → B.00 → **Group B (4 ∥ 5 ∥ 6 ∥ 7 ∥ 8, DL-23)** → 9; parallel waves inside each; each unit refreshes its plan first | Builders in temporary worktrees, reviewers, verifier | Each unit verified and merged |
| **3 — Studio** | *Superseded by the redesign (DL-57): home generation is built as slice S5 of `docs/redesign/PLAN.final.md`, after the canvas rework and remaining canvas features.* Unit **H** = Home Studio ([16-studio.md](16-studio.md), DL-40…DL-46): standalone image/video generation from Home with Claude enhancement and live history; projects move to the sidebar. Planned by one `kine-planner` (unit `H`), built and verified like any unit | Planner, builders, reviewers, verifier | `docs/verification/slice-H.md` PASS, merged |


## Rules

| Rule | Detail |
|---|---|
| Vertical slices | Each slice ends with a working end-to-end feature in the desktop app. One slice at a time, except **Group B** (slices 4, 5, 6, 7, 8 run concurrently, DL-23). |
| Atomic tasks | Each task = one commit (Conventional Commits). `pnpm turbo run lint typecheck test build` green after every task; e2e green at slice end. |
| Unfinished UI | Lands behind `settings.dev.flags.<flag>` until the slice's last task flips it on. Flags removed by the end of the slice. |
| Definition of done (slice) | All tasks committed · `kine-verify-slice` report PASS in `docs/verification/slice-<N>.md` (gates, slice e2e on macOS + Windows CI, every acceptance line, drift, grounding) · open items of touched spec files updated · one Traject task logged. |
| Parallelism | Tasks inside a slice run in **waves** (table under each slice): disjoint owned files, worktree per builder, integration one merge at a time in plan order. Slices stay sequential except Group B, which runs five slice branches at once on **combined waves** with cross-slice disjoint ownership. See `docs/process/parallel-work.md`. |
| Agent workflow | Parent (Opus) runs the phases with `kine-plan-all`: Opus `kine-planner`s write plans in parallel; `kine-build-slice` runs Sonnet `kine-builder`s in temporary worktrees (deleted right after each merge); `kine-verify-slice` runs the Opus `kine-verifier`. See `docs/process/README.md`. |
| Task IDs | `S1.3` (spike), `1.07` (slice.task). Files are paths from repo root; `core/` = `packages/core/src/`, `schema/` = `packages/schema/src/`, `desk/` = `apps/desktop/src/`. |

## Dependency graph & critical path

```mermaid
flowchart LR
  S1[S1 BytePlus spike]:::crit --> SL1
  S2[S2 Claude CLI spike]:::crit --> SL1
  S3[S3 ffmpeg/protocol spike]:::crit --> SL1
  SL1[1 Thin path]:::crit --> SL2[2 Characters & identity]:::crit
  SL2 --> SL3[3 Shot planning]:::crit
  SL1 --> SL4[4 MOV & export]
  SL3 --> SL5[5 Voices]
  SL3 --> SL6[6 Keyframes & continuity]:::crit
  SL3 --> SL7[7 Skills]
  SL1 --> SL8[8 Idea node]
  SL6 --> SL9[9 More models + release hardening]:::crit
  SL7 --> SL9
  SL4 --> SL9
  SL5 --> SL9
  SL8 --> SL9
  SL9 --> REL([v1.0 release]):::crit
  subgraph GB[Group B — concurrent after slice 3]
    SL4
    SL5
    SL6
    SL7
    SL8
  end
  classDef crit fill:#fde2e2,stroke:#c0392b,stroke-width:2px
```

**Critical path:** S1 ∥ S2 ∥ S3 → 1 → 2 → 3 → 6 (inside Group B) → 9 → release.

**Run order:** S → 1 → 2 → 3 → **Group B** (4 ∥ 5 ∥ 6 ∥ 7 ∥ 8) → 9. Group B starts when slice 3 is verified, because 5, 6 and 7 need it (4 and 8 need only slice 1). Slice 9 starts when all five are merged. Each Group B slice keeps its own branch, plan, verification report and Traject entry.

| Slice | Hard dependencies (spec) | Unblocks |
|---|---|---|
| 1 | S1, S2, S3; [01](01-architecture.md)–[04](04-state-machines.md), [07](07-generation-tracker.md), [08](08-llm-backends.md), [10](10-storage-media.md) | everything |
| 2 | 1; identity strategy from S1 ([05](05-provider-layer.md#8-identity-registration)) | 3 |
| 3 | 2 (auto-attached refs), [05](05-provider-layer.md), [09](09-offline-errors.md) | 5, 6, 7, 9 |
| 4 | 1 (ffmpeg, assets) | 9 |
| 5 | 3 (ShotSpec dialogue, Seedance 2.5 audio refs) | 9 |
| 6 | 3 (draft/final, approvals) | 9 |
| 7 | 3 (rewrite path in form) | 9 |
| 8 | 1 (CLI runner) | 9 |
| 9 | 3–8 (manifests/forms stable) | release |

---

## Spikes (timeboxed; output = `docs/spikes/<id>.md` with findings + recorded fixtures; throwaway code under `spikes/`, never imported by app)

### S1 — BytePlus ModelArk (3 days)

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| S1.1 | Seedance 2.5 create/get/list/delete round trip with a real key | `spikes/byteplus/seedance.ts`, `docs/spikes/S1.md` | Task reaches `succeeded`; video downloaded; statuses & `usage` recorded | Manual run; fixtures saved redacted to `spikes/byteplus/fixtures/` | `chore(spike): exercise seedance task lifecycle` |
| S1.2 | Draft → final flow | same | Draft 480p → final 1080p via `draft_task`; resending seed errors as documented; `draft_task_id` + expiry fields captured | Manual | `chore(spike): verify seedance draft to final flow` |
| S1.3 | Reconcile lost submit via list | same | Document list item fields; decide match heuristic (created_at window + params) works on 10 tasks | Manual script | `chore(spike): test seedance list reconciliation` |
| S1.4 | Seed on 2.x honoured? | same | Two runs same seed compared (frame hash) → set manifest `seed.supported` | Manual | `chore(spike): check seed support on seedance 2.x` |
| S1.5 | Asset library with AK/SK | `spikes/byteplus/assets.ts` | Signed `CreateAssetGroup`/`CreateAsset` (from Seedream output URL)/`GetAsset`→`Active`; `asset://` accepted by Seedance; error shape without Advanced Creation Rights recorded | Manual | `chore(spike): register ai character in asset library` |
| S1.6 | Uploaded-sheet path (G-4) | same | Decide: (a) trusted-output route (unedited Seedream output, base64) accepted? (b) needs public URL? Result written into [05](05-provider-layer.md#8-identity-registration) open items | Manual | `docs(spike): record identity registration findings` |
| S1.7 | Seedream sync generation | `spikes/byteplus/seedream.ts` | Sizes, `watermark:false`, b64 vs url, refs ≤10, `usage` fields confirmed | Manual | `chore(spike): exercise seedream generation` |

### S2 — Claude Code CLI (2 days)

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| S2.1 | Find `claude` from a GUI-launched Electron app (mac + win) | `spikes/cli/detect.ts` | Resolves via login shell & known paths on both OS, ≤5 s | Manual on both OS | `chore(spike): resolve claude cli path from gui app` |
| S2.2 | Auth status & failure outputs | `spikes/cli/auth.ts`, `docs/spikes/S2.md` | `claude auth status` JSON/exit codes for signed-in/out captured; `-p` output when signed out captured (fixtures) | Manual | `chore(spike): capture cli auth and error outputs` |
| S2.3 | Flag combo works | `spikes/cli/run.ts` | Flag set from [08 §4](08-llm-backends.md#4-invocation) (stream-json in/out, `--session-id`, `--json-schema`, `--tools`, `--disallowedTools`, `dontAsk`, `--safe-mode --strict-mcp-config`, `--effort`, `--append-system-prompt-file`) returns `structured_output`; write attempt denied; stripped `ANTHROPIC_API_KEY` keeps subscription auth | Manual | `chore(spike): validate headless flag combination` |
| S2.4 | Scene extraction reliability | `spikes/cli/extract.ts`, 3 sample scripts | 5 runs × 3 scripts (5 min, 30 min, 120 min): ≥95 % schema-valid first try; no invented fields; latency recorded; chunking decision for long scripts | Manual | `chore(spike): measure scene extraction reliability` |
| S2.5 | Image review via Read | `spikes/cli/review.ts` | Claude reads 4 frames + sheet from cwd; returns review schema | Manual | `chore(spike): test draft frame review` |
| S2.7 | Stream, resume, config dir | `spikes/cli/stream.ts` | stream-json + `--json-schema` together OK (else fall back to `json`); `--resume <id>` retry turn works after a print run; `CLAUDE_CONFIG_DIR` passthrough works; stream event fixtures recorded | Manual | `chore(spike): verify stream-json sessions and resume` |
| S2.6 | Set minimum CLI version | `docs/spikes/S2.md` | Min version stated in [08](08-llm-backends.md) | — | `docs(spike): set minimum claude cli version` |

### S3 — ffmpeg & media protocol (3 days)

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| S3.1 | LGPL ffmpeg builds | `tooling/ffmpeg/build-mac.sh`, `.github/workflows/ffmpeg.yml` | mac arm64 + x64 LGPL (no gpl/nonfree) with videotoolbox, prores_ks, libvpx?; win BtbN `lgpl-shared`; `ffmpeg -buildconf` attached | CI job artifacts | `build(ffmpeg): add lgpl build workflow` |
| S3.2 | ProRes MOV → H.264 proxy (HW) | `spikes/media/proxy.ts` | 1 min ProRes 422 HQ → proxy on mac (videotoolbox) & win (mf); timing recorded; fallback encoder decided | Manual both OS | `chore(spike): transcode prores to proxy` |
| S3.3 | Export encodes | same | prores_ks 422/HQ MOV plays in QuickTime/Resolve; H.265 HW mp4 plays | Manual | `chore(spike): verify prores and hevc export` |
| S3.4 | `app-media://` range playback | `spikes/protocol/` | `<video>` seeks instantly on a 2 GB file via 206 responses in Electron 45 | Manual | `chore(spike): stream media over custom protocol` |
| S3.5 | Sign/notarize with bundled ffmpeg | `spikes/package/` | Notarized dmg with ffmpeg dylibs launches on clean mac. **Phase 0 scope (DL-26):** local ad-hoc hardened-runtime signing check only; notarization + clean-mac launch NOT RUN until task 1.35 has Apple credentials | Manual | `chore(spike): notarize app with bundled ffmpeg` |

---

**Spikes ✅ verified 2026-11-28** (`docs/verification/slice-S.md`). **Spike waves:** S1 ∥ S2 ∥ S3 run as three parallel builders (each spike's tasks sequential inside it). Branch `slice/S-spikes`, plan `docs/plans/slice-S.md`. Spikes that need real provider keys read them from env vars the human sets; agents never print them.

## Slice 1 — Thin path

**✅ verified 2026-11-28** (`docs/verification/slice-1.md`; PASS after fix wave 1). NOT RUN: PRE-RELEASE-S1 (no BytePlus key), Mac VP9 timing, Gatekeeper first launch, `pnpm dev` CSP launch, perf.yml in CI.

Onboarding (CLI check, BytePlus key, default models) → new project → paste script → `claude -p` extracts scenes → open one scene → one shot with a manual prompt → Seedance 2.5 → take downloaded → proxy plays on the canvas.

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 1.01 ✅ | Monorepo scaffold | `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `tooling/eslint/` | `pnpm i && pnpm turbo run lint typecheck test build` green with empty packages; root `pnpm verify` = `turbo run lint typecheck test build && bash scripts/guard.sh`; `prepare` script runs `git config core.hooksPath .githooks` | CI smoke | `chore: scaffold pnpm turbo monorepo` |
| 1.02 ✅ | CI pipeline | `.github/workflows/ci.yml` | `pnpm verify` (incl. `scripts/guard.sh`) on ubuntu; build on macos-15 + windows | CI run | `ci: add lint typecheck test build workflow` |
| 1.03 ✅ | Schema package base | `schema/envelope.ts`, `schema/errors.ts`, `schema/ids.ts` | Envelope + KineError zod types exported | vitest round-trip | `feat(schema): add envelope and error types` |
| 1.04 ✅ | Core package base + boundaries | `core/index.ts`, `.dependency-cruiser.cjs` | Importing `electron` in core fails CI | dep-cruiser test | `feat(core): add engine entry and import boundaries` |
| 1.05 ✅ | Electron shell, secure defaults | `desk/main/index.ts`, `desk/preload/index.ts`, `desk/renderer/main.tsx`, `apps/desktop/electron.vite.config.ts` | Window opens; `KINE_USER_DATA` overrides userData (DL-22); contextIsolation/sandbox/CSP per [12](12-security.md); nav + window-open blocked | Playwright smoke launch | `feat(desktop): add secure electron shell` |
| 1.06 | Engine utilityProcess + port broker | `desk/main/engine-supervisor.ts`, `desk/engine/index.ts`, `schema/client.ts` | Renderer `KineClient.query('app.ping')` answered by engine; restart on crash | e2e ping; unit for client correlation | `feat(desktop): host engine in utility process` |
| 1.07 | app.db + migrations runner | `core/app/db.ts`, `core/app/schema.ts`, `migrations/app/0000_*.sql` | Engine creates/migrates app.db at start | unit with temp dir | `feat(core): add app database and migrations` |
| 1.08 | Event log, seq, frames, replay | `core/events/*`, `schema/events.ts` | Events persisted with seq; frames ≤250 ms; `subscribe(afterSeq)` replays; `stream.reset` on compaction | unit (fake clock) | `feat(core): add resumable event stream` |
| 1.09 | Renderer store + applyFrame | `desk/renderer/store/*` | One `set()` per frame; `app.snapshot` loaded | vitest store tests | `feat(desktop): add normalized store with frame apply` |
| 1.10 | Host RPC + SecretVault | `desk/main/host-rpc.ts`, `desk/main/secret-vault.ts`, `core/host/*` | `safeStorage` async encrypt/decrypt; engine gets key via RPC; renderer cannot | unit (mock safeStorage) + e2e asserts no key in renderer | `feat(desktop): add secret vault over host rpc` |
| 1.11 | `LlmBackend` interface + registry; claude-cli `detect` | `core/llm/backend.ts`, `core/llm/registry.ts`, `core/llm/backends/claude-cli/detect.ts`, `schema/commands/llm.ts` | `llm.detect` finds binary + version (login-shell PATH, known paths, override) | unit with fake fs/process | `feat(core): add llm backend interface and detect claude cli` |
| 1.12 | CLI auth check & test (claude-cli backend `checkAuth`/`test`) | `core/llm/backends/claude-cli/auth.ts` | `llm.status` event: signed_in / signed_out / not_installed; never reads credential files | unit with fake `claude` script | `feat(core): check claude cli auth status` |
| 1.13 | Wizard: welcome + CLI step | `desk/renderer/onboarding/*` | Detected/signed-out/not-installed states; open-terminal button; Recheck; Skip | Playwright w/ fake claude | `feat(desktop): add onboarding cli step` |
| 1.14 | BytePlus client + test key | `core/providers/byteplus/client.ts`, `errors.ts`, fixtures | `GET /api/v3/models` test; error mapper for 401/403/429 | contract tests (MockAgent) | `feat(core): add byteplus client with key test` |
| 1.15 | Wizard: providers/models/storage/done | `desk/renderer/onboarding/*`, `core/app/settings.ts` | Key saved (last4 shown), Test; default models from unlocked manifests; projects folder + free space | Playwright | `feat(desktop): complete onboarding wizard` |
| 1.16 | Manifest schema + Seedance 2.5 manifest | `schema/manifest.ts`, `core/providers/byteplus/models/seedance-2-5.ts`, `core/catalog.ts` | `catalog.models` returns it; rules DSL validates | unit | `feat(core): add model manifest schema and seedance 2.5` |
| 1.17 | Project create/open + folder + lock | `core/project/*`, `migrations/project/0000_*.sql` | Folder tree created; `.kine/lock` heartbeat; second open blocked; migration `0000` holds every slice-1 project table (single DB-schema owner, DL-22) | unit + temp dirs | `feat(core): create and open projects with lock file` |
| 1.18 | Home screen | `desk/renderer/home/*` | List/create/open/rename/trash | Playwright | `feat(desktop): add projects home screen` |
| 1.19 | Root canvas + node-first infra | `core/domain/node.ts`, `desk/renderer/canvas/*` | Nodes from DB; idem_key dedupe; positions persist | unit (dedupe) + Playwright | `feat(desktop): add root canvas with node-first creation` |
| 1.20 | Script node: paste + approve/lock | `core/commands/script/*`, `desk/renderer/nodes/ScriptNode.tsx` | `script/v001.md` written atomically; approve locks; edits rejected after | unit + Playwright | `feat: paste and approve script` |
| 1.21 | Backend-agnostic step runner | `core/llm/runner.ts`, `core/llm/steps/`, `core/llm/backends/fake/` | Capability matching per [08](08-llm-backends.md#llm-backend-layer); runner does llm_run rows, zod validation, retry once, node states; no vendor code outside `backends/` (dep-cruiser rule) | unit with `FakeBackend` | `feat(core): run llm steps through backend interface` |
| 1.21b | `claude-cli` backend | `core/llm/backends/claude-cli/*` | Flag set + env rules from [08](08-llm-backends.md) (strip API-key env, session UUID, stream-json); `continue` via `--resume`; passes conformance suite | conformance suite with fake claude (ok, invalid→ok, signed out, limit, timeout) | `feat(core): add claude code cli backend` |
| 1.22 | `script.extract` (scenes) → scenes node | `core/llm/steps/script-extract.ts`, `schema/llm/script-extract.ts` | Approve → scenes node (preparing→working→ready); missing fields flagged; `context/film.md` v1 written | unit + fake claude | `feat: extract scenes from approved script` |
| 1.23 | Scenes node UI | `desk/renderer/nodes/ScenesNode.tsx` | *Superseded by `docs/redesign/PLAN.final.md` S2-T09, S2-T11a, S2-T11b: each scene is approved on its own in the scene review panel (W17–W19, DL-53); no list approval.* Edit/add/remove/reorder (fractional keys), approve; virtualized list | Playwright | `feat(desktop): edit and approve scene list` |
| 1.24 | *Superseded by `docs/redesign/PLAN.final.md` S2-T04b, S2-T12, S2-T14: Generate videos → one Shots node per scene on the root canvas (W20, W22, DL-52, DL-55); no shots sub-canvas.* Create videos → shots sub-canvas | `core/commands/scene/*`, `desk/renderer/canvas/SceneCanvas.tsx` | Shots node per scene (node-first); manual shot with prompt + duration | Playwright | `feat: open scene shots canvas with manual shot` |
| 1.25 | card.generate → take/attempt/job | `core/commands/card/*`, `core/domain/attempt.ts` | Rows committed before submit; attempt `waiting` | unit transitions | `feat(core): create takes and attempts for generation` |
| 1.26 | Seedance adapter submit | `core/providers/byteplus/seedance.ts` | Payload golden JSON for text-only shot; job saved with idem_key before HTTP | contract tests | `feat(core): submit seedance 2.5 jobs` |
| 1.27 | Limiter + BytePlus poller | `core/tracker/*` | Concurrency per account tier; adaptive interval; coalesced updates | unit fake clock | `feat(core): poll byteplus jobs adaptively` |
| 1.28 | Atomic download | `core/storage/download.ts` | `.part` → verify → rename; asset ready; retry | unit with MockAgent | `feat(core): download results atomically` |
| 1.29 | ffmpeg runner + proxy + poster | `core/media/ffmpeg.ts`, `core/media/proxy.ts`, `apps/desktop/resources/ffmpeg/*` | Proxy + poster for take; bounded queue | integration with lavfi test media | `feat(core): create proxies and posters` |
| 1.30 | `app-media://` with Range | `desk/main/media-protocol.ts` | 206 seeks; 404/403 rules; no paths leaked | unit (handler) + e2e video seek | `feat(desktop): serve media by id with range support` |
| 1.31 | *Superseded by `docs/redesign/PLAN.final.md` S2-T15: video card in the Shots strip (W22, W24).* Shot card UI | `desk/renderer/nodes/ShotCardNode.tsx` | Badge from attempt state; elapsed; poster; hover plays proxy muted; ≤4 players | Playwright | `feat(desktop): show shot card status and preview` |
| 1.32 | Minimal detail overlay | `desk/renderer/overlay/*` | Large player, prompt, model, timing, provider job id, Reveal | Playwright | `feat(desktop): add take detail overlay` |
| 1.33 | Errors + Retry + restart resume | `core/tracker/recover.ts`, `core/providers/byteplus/errors.ts` | Card failed with reason; Retry new attempt; relaunch resumes polling; submitting→unknown (manual confirm) | unit + e2e kill engine mid-job | `feat: retry failed generations and resume after restart` |
| 1.34 | Seeded perf project + perf CI (baseline) | `tooling/seed/*`, `apps/desktop/e2e/perf/*` | 2-hour seed generated; 500-node canvas pan FPS & single-card re-render measured; budgets from [13](13-ui.md) enforced as warnings | CI perf job | `test(perf): add seeded two-hour project and canvas budget` |
| 1.35 | Package desktop builds and publish to GitHub Releases (DL-30) | `apps/desktop/electron-builder.yml`, `.github/workflows/release.yml` | mac dmg+zip ad-hoc signed, hardened runtime off, not notarized; unsigned win NSIS; bundled ffmpeg `bin/`+`lib/` runs from the packaged app (GATE-PACKAGED); `resources/` shipped and `directories.buildResources` = `apps/desktop/build` (PL-9); fuses flipped; release.yml publishes to GitHub Releases | CI artifacts | `build: package desktop builds for github releases` |
| 1.36 | Thin-path e2e + flag flip | `apps/desktop/e2e/thin-path.spec.ts` | Full path with fake provider + fake claude on mac & win | e2e | `test(e2e): cover thin path end to end` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 1.01 | **Phase 0, unit F** (plan `slice-F.md`): scaffold; everything depends on it |
| 2 | 1.02, 1.03, 1.04, 1.05 | **Phase 0, unit F**: separate roots: CI, `packages/schema`, `packages/core`, `apps/desktop`. Unit `1` (plan `slice-1.md`) starts at wave 3 |
| 3 | 1.06, 1.07, 1.08, 1.11, 1.14, 1.16, 1.29 | 1.07 owns app.db schema; core subfolders disjoint (`app/`, `events/`, `llm/`, `providers/byteplus/` client vs `models/`, `media/`) |
| 4 | 1.09, 1.10, 1.12, 1.17 | **1.17 owns the whole slice-1 project.db schema** (nodes, script_version, scenes, shots, cards, takes, attempts, jobs, assets, llm_run, event) so later waves never touch migrations |
| 5 | 1.13, 1.18, 1.19, 1.21, 1.25, 1.28, 1.30, 1.35 | Renderer areas disjoint (onboarding, home, canvas); 1.30 needs the assets table from 1.17; 1.35 packaging config only |
| 6 | 1.15, 1.20, 1.21b, 1.26, 1.34 |  |
| 7 | 1.22, 1.27 |  |
| 8 | 1.23, 1.33 |  |
| 9 | 1.24 |  |
| 10 | 1.31, 1.32 | Shot card vs overlay: disjoint component folders |
| 11 | 1.36 | Slice e2e |

Critical chain: 1.01 → 1.04 → 1.17 → 1.19 → 1.20 → 1.22 → 1.23 → 1.24 → 1.31 → 1.36.

**Phase 1 refinements (2026-11-28).** `docs/plans/slice-1.md` is authoritative for task sections and waves 3–11. Splits: 1.08 → 1.08a/1.08b, 1.15 → 1.15a/1.15b. New rows (Files, acceptance and tests in the plan):

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 1.08b | App stream wiring, command replay, app.snapshot | see plan | see plan | unit | `feat(core): serve app stream and snapshot` |
| 1.15a | Provider key test + settings commands | see plan | see plan | unit + contract | `feat(core): test provider keys and save settings` |
| 1.22a | Chunked scene extraction (DL-27, PL-2) | see plan | ≤25 scenes per call; subjects merged and `missing[]` computed in code | unit + fake claude | `feat(core): extract long scripts in chunks` |
| 1.29b | Proxy fallback when no hardware encoder (DL-31; branch set by GATE-WIN-MEDIA) | see plan | VP9 if present and ≥~1× realtime, else no proxy, play original | integration | `feat(core): add proxy fallback for missing hardware encoders` |
| 1.37 | Guard + boundary hardening, CI fixes (PL-8, PL-5, red CI); first commit of slice 1 | `scripts/guard.sh`, `.github/workflows/ci.yml`, boundary tests | G1 catches side-effect imports; depcruise fixture tests for schema/renderer; boundary test no longer times out on CI; CI runs `.githooks/commit-msg` over pushed commits | CI | `ci: harden import guards and fix boundary test timeout` |
| 1.38 | Design tokens + UI primitives, dark only (DL-38) | `desk/renderer/styles/{tokens,base}.css`, `desk/renderer/ui/*`, `desk/renderer/App.tsx`, `scripts/guard.sh` (G10) | `color-scheme: dark`, no light/toggle code; every 13 §14.1 token defined once; primitives render; body bg `rgb(28, 29, 28)`; app-frame + empty-state screenshot; G10 passes | Playwright + guard | `feat(desktop): add dark design tokens and ui primitives` |
| 1.39 | Geist typography tokens (DL-38 typography amendment) | `desk/renderer/styles/{tokens,base}.css`, `desk/renderer/ui/*`, `scripts/guard.sh` (G10 font-size/line-height), `apps/desktop/resources/licenses/fonts/Geist-OFL.txt` | body Geist 13/20; every `--text-*` size token exact; `document.fonts.check('13px Geist')`; no off-origin font request; old `--font-size-*` tokens removed | Playwright + guard | `feat(desktop): bundle geist and set typography tokens` |

## Slice 2 — Characters and identity

**⏸ Paused 2026-11-28 for the UI redesign** — waves 1–2 merged (2.02–2.07, 2.10, 2.11), not verified; 2.01/2.08/2.09 parked as WIP branches. Status and resume steps: `docs/PHASE-2-STATUS.md`.

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 2.01 | Extract subjects (done by redesign S4-T01) | `core/llm/steps/script-extract.ts`, `schema/llm/*` | Characters/props/locations with fields; missing flagged; nothing invented | unit fake claude | `feat: extract characters props and locations` |
| 2.02 | Subjects & looks domain | `core/commands/subject/*`, migration | CRUD subject/look; soft delete blocked when used | unit | `feat(core): add subjects and looks` |
| 2.03 | Sheet nodes on canvas | `desk/renderer/nodes/SheetNode.tsx` | One node per subject; looks list; fields form | Playwright | `feat(desktop): show sheet nodes` |
| 2.04 | *Superseded by `docs/redesign/PLAN.final.md` S2-T02: there is no Style node (W1, DL-51); style data and commands kept, editing Unspecified (owner): U25/Q2.* Style node | `core/commands/style/*`, `desk/renderer/nodes/StyleNode.tsx` | Style block saved; scene override; injected by formatter | unit formatter | `feat: add project style block` |
| 2.05 | Seedream 5.5 adapter (sync) | `core/providers/byteplus/seedream.ts`, `models/seedream-5-5.ts` | Sync job path through limiter; b64/url saved atomically | contract tests | `feat(core): generate images with seedream 5.5` |
| 2.06 | sheet.generate (three-view template) | `core/llm/templates/sheet.ts`, `core/commands/sheet/*` | Claude writes the sheet prompt from name, description, refs and skills; editable before Generate sheet (W12, DL-54; `docs/redesign/PLAN.final.md` S4-T03). | unit | `feat: generate character prop and location sheets` |
| 2.07 | sheet.upload | `core/commands/sheet/*` | File copied into `sheets/...`; asset + take | unit | `feat: upload existing sheet images` |
| 2.08 | Lock look + derived look | `core/domain/lock.ts` | Lock rules per [04](04-state-machines.md#look-sheet-lock) | unit | `feat(core): lock looks and derive new looks` |
| 2.09 | Panel crops | `core/media/crops.ts`, `desk/renderer/sheets/CropEditor.tsx` | Default thirds; user adjust; saved in `panel_crops_json`. *Redesign: crops may stay engine-only for provider refs; a crop UI is not in the design (W10). Unspecified (owner): U10/Q7.* Built by V14-T03 (`look.setCrops`, crop editor; reference use waits for the adapters, A-V14-T03-4). | unit | `feat: crop sheet panels` |
| 2.10 | BytePlus AK/SK credential + signer | `core/providers/byteplus/signer.ts`, settings UI | Signed control-plane call works; keys in vault | contract tests (signature golden) | `feat(core): sign byteplus control plane requests` |
| 2.11 | Identity registration | `core/providers/byteplus/assets.ts`, `core/commands/identity/*` | "Register for Seedance" → group/asset → poll `Active` → `identity` row; failures surfaced | contract + unit | `feat: register locked looks in byteplus asset library` |
| 2.12 | Auto-attach refs to shots | `core/domain/refs.ts`, `core/commands/shot/*` | `shot_look` picks look; Seedance payload uses `asset://` for registered looks | contract golden | `feat: auto-attach locked looks to shots` |
| 2.13 | Pre-flight rules v1 | `core/domain/preflight.ts` | Refs within limits; locked looks; identity-missing warning | unit | `feat(core): add rule-based preflight` |
| 2.14 | film.md update after sheets | `core/llm/steps/film-context.ts` | Diff shown, saved with history | unit | `feat: update film context after sheet approval` |
| 2.15 | Slice e2e | `apps/desktop/e2e/characters.spec.ts` | Extract → generate → lock → register → shot uses asset id | e2e | `test(e2e): cover characters and identity` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 2.02, 2.04, 2.05, 2.10 | **2.02 owns slice-2 DB changes** (subject, look, identity, scene_subject, shot_look) |
| 2 | 2.01, 2.03, 2.06, 2.07, 2.11 | 2.06/2.07 are separate command files (`commands/sheet/generate.ts`, `upload.ts`, DL-22) |
| 3 | 2.08, 2.09, 2.14 |  |
| 4 | 2.12, 2.13 |  |
| 5 | 2.15 | Slice e2e |

**Phase 1 refinements (2026-11-28).** `docs/plans/slice-2.md` is authoritative for task sections and waves (2.12 → wave 3, 2.14 → wave 4). New row:

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 2.11a | Re-render sheet and lock as new look (G-4: stale or uploaded sheets) | see plan | `look.rerender` → derived look with fresh Seedream sheet; registration at lock | unit + Playwright | `feat: re-render sheets to register identity` |

## Slice 3 — Shot planning

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 3.01 | ShotSpec schema + formatter (Seedance) | `schema/shotspec.ts`, `core/providers/format/*` | Deterministic prompt within maxChars; priority truncation; ref tokens | unit golden | `feat(core): format shot specs into model prompts` |
| 3.02 | `scene.splitShots` step | `core/llm/steps/split-shots.ts` | Durations ≤ model max; recommended ≤15 s | unit fake claude | `feat: split scenes into shots with claude` |
| 3.03 | `shot.writePrompts` step | `core/llm/steps/write-prompts.ts`, `core/llm/context.ts` | Per-call context assembly per [08](08-llm-backends.md); ShotSpec per shot | unit | `feat: write structured shot prompts` V13-T02: step `core/llm/steps/shot-write-prompts.ts`, command `shot.writePrompts`, `ShotSpecSchema` in `schema/src/shotspec.ts`. |
| 3.04 | Generation form from manifest | `desk/renderer/form/*` | Fields only from that model's params; rules errors inline; prefill order | vitest + Playwright | `feat(desktop): render generation form from manifest` |
| 3.05 | Native draft + Finalize | `core/commands/take/*`, `seedance.ts` | Draft 480p; Finalize in overlay (1080p/4k), expiry warning day 12, disabled after 14 | contract + unit | `feat: finalize seedance drafts from overlay` |
| 3.06 | Takes history, select, approve, reject reasons | `core/commands/take/*`, overlay | Take strip, arrow keys, compare side-by-side | Playwright | `feat: manage takes with approve and reject reasons` — *compare, accept and restore fold into redesign S20 (DL-99); the strip is built* |
| 3.07 | Variants (n takes) | `core/commands/card/*` | n=1..manifest max → n takes | unit | `feat(core): create one take per variant` |
| 3.08 | Batch drafts per scene + script-order scheduler | `core/tracker/scheduler.ts` | Drafts for all cards; script order; limiter respected | unit fake clock | `feat: batch drafts per scene in script order` |
| 3.09 | Provider concurrency settings | `core/app/provider-settings.ts`, Settings UI | Tier + concurrency ≤ documented max | unit | `feat: configure provider concurrency` (Done V14-T09: `provider_settings`, `provider.updateSettings`, tracker limiter reads it.) |
| 3.10 | Connectivity monitor + offline pause | `core/connectivity/*`, banner | Confirmed offline pauses polls/submits/downloads; resumes after stable 5 s | unit fake net + e2e | `feat: pause and resume on connectivity loss` |
| 3.11 | Provider pause/resume (quota/auth) | `core/tracker/provider-state.ts` | Quota/auth pause that provider only; Resume re-tests key | unit | `feat: pause provider on quota or auth errors` |
| 3.12 | Unknown-submit reconcile | `core/tracker/reconcile.ts` | Heuristic auto-match or user confirm UI | unit with list fixtures | `feat: reconcile unconfirmed submits` (V13-T09: also runs from `attempt.confirmUnknown {action:'check'}` and on recovery of `unknown` attempts; card Resubmit checks first) |
| 3.13 | Frame samples + Claude draft review | `core/media/frames.ts`, `core/llm/steps/draft-review.ts` | Review on demand only (W21, DL-50); flag on card | unit | `feat: review drafts with claude` |
| 3.14 | Revise after reject | `core/llm/steps/revise.ts` | Reason → revised ShotSpec → reroll | unit | `feat: revise prompt from rejection reason` |
| 3.15 | Claude pre-flight check | `core/llm/steps/preflight-check.ts` | "Check" button, on demand only (W21, DL-50) | unit | `feat: add claude preflight check` Done (V14-T10). |
| 3.17 | Resume buttons + home paused state | `core/commands/project/*`, home UI | Project/scene Resume from first unfinished card. *Redesign: engine resume stays; UI placement Unspecified (owner): U19 (home is generation, DL-57). V13-T13 built `project.resume` / `scene.resume` (`{resumed}`) and the row button.* | unit | `feat: resume project and scene work` |
| 3.18 | Notifications as events | `core/events/notify.ts`, main notifier | "Drafts ready" OS notification | unit | `feat: notify when drafts are ready` Done (V14-T08). |
| 3.19 | Spend log | `core/spend.ts`, overlay, scene/project totals | Only provider-reported usage | unit | `feat: show provider-reported usage` Done (V14-T07). |
| 3.20 | Full detail overlay | overlay | All PRD fields/actions incl. errors, Retry as is / Submit with changes | Playwright | `feat(desktop): complete detail overlay` — *Submit with changes = `take.revise` in S20 (DL-99)* |
| 3.21 | Perf budgets enforced | `apps/desktop/e2e/perf/*` | 100 in-flight simulated; budgets fail CI | perf CI | `test(perf): enforce generation tracking budgets` (budgets enforced by V15-T04, `docs/film-workflow/tasks/V15-T04.md`) |
| 3.22 | Slice e2e | `e2e/shot-planning.spec.ts` | Generate drafts, finalize, approve; offline mid-run | e2e | `test(e2e): cover shot planning` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 3.01, 3.02, 3.04, 3.07, 3.09, 3.10, 3.18, 3.19 | 3.09 owns app.db `provider_settings` change; ShotSpec contract (3.01) lands here for wave 2 |
| 2 | 3.03, 3.05, 3.06, 3.11, 3.12, 3.13 | 3.06 owns take strip/compare; overlay shell untouched until 3.20 |
| 3 | 3.08, 3.14, 3.15, 3.20 |  |
| 4 | 3.17, 3.21 | 3.16 (scene autopilot) removed: no autopilot (W21, DL-50) |
| 5 | 3.22 | Slice e2e |

**Phase 1 refinements (2026-11-28).** `docs/plans/slice-3.md` is authoritative (new wave 0). Splits: 3.04 → 3.04a/3.04b, 3.20 → 3.20a/3.20b. New rows:

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 3.00a | Slice-3 API contracts (schemas) | see plan | see plan | unit | `feat(schema): add shot planning command contracts` |
| 3.00b | Core and main seams for slice 3 | see plan | see plan | unit | `refactor(core): add pause gates and seams for shot planning` |
| 3.00c | Renderer slots for slice 3 | see plan | see plan | vitest | `feat(desktop): add banner and toolbar slots for shot planning` |

## Group B — slices 4, 5, 6, 7, 8 (concurrent, DL-23)

| Item | Decision |
|---|---|
| Start | After slice 3 is verified and merged. Five branches cut from that `main`: `slice/04-mov-export`, `slice/05-voices`, `slice/06-keyframes`, `slice/07-skills`, `slice/08-idea`. |
| Plans | One plan per slice (`docs/plans/slice-4.md` …) plus `docs/plans/group-B.md` with the combined waves and the cross-slice ownership check. |
| Ownership | **Owns** sets are disjoint across all tasks of a combined wave, not only within a slice. Group-wide DB changes are made once, by task B.00. |
| Builders | Max parallel 4 across the group (plan header can lower it). |
| Integration | Each task integrates into its own slice branch (rebase → ff → `pnpm verify`), one merge at a time group-wide. |
| Verification | `kine-verify-slice` per slice as soon as that slice's tasks are done; the others keep building. |
| Merge to main | In order of PASS: rebase the slice branch onto `main`, re-run `pnpm verify` + that slice's e2e, fast-forward. A conflict here = an ownership miss; the slice's builder resolves it, then a scoped re-verify. |

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| B.00 | Group B schema in one migration | `core/**/schema*.ts`, `migrations/{app,project}/*` | Every table/column slices 4, 5, 6, 7, 8 need that does not exist yet (e.g. `export_job`, `dialogue_line` if absent, `skill_version`, `project_skill_version`, `skill_use`) added in one migration per DB; list derived by `kine-slice-plan` from [02](02-domain-model.md) | migration fixture test (previous version → migrate → zod-validate) | `feat(core): add group b schema` |
| B.01a | Group B core/schema seams | `schema/manifest.ts`, `core/providers/byteplus/models/seedance-2-5.ts`, ProjectSettings + AppSettings zod, `core/domain/{refs,refs-voice,preflight,preflight-audio}.ts`, `core/providers/byteplus/{seedance,seedance-audio}.ts`, `core/skills/apply.ts`, `core/commands/card/generate.ts`, `schema/commands/card.ts` (cond.) | `refs.audio` in manifest schema + Seedance 2.5 values; `timelineFps`, `dialogueLanguage`, storage settings with defaults; flags an open map; stubs wired with no behaviour change (existing goldens unchanged); form-skill fields in `GenerationRequest` (cond.) | vitest schema + core, all contract goldens unchanged | `feat(core): add group b seams` |
| B.01b | Group B desktop extension points | `desk/renderer/overlay/actions/*`, `desk/renderer/settings/<section>/index.tsx` registry, `desk/renderer/nodes/script/slots/*` + `ScriptNode.tsx`, host `dialog.*` RPC (cond.), `tooling/fake-provider/*` (cond.) | Overlay actions, settings sections and script slots discovered by convention; existing UI unchanged; file dialogs over host RPC (cond.); fake provider records request bodies, serves MP4 with audio (cond.) | vitest + Playwright smoke of existing overlay/settings/script e2e | `feat(desktop): add group b extension points` |

**Combined waves** (B.00 lands on `main` first, before the five slice branches are cut; this table, not the per-slice wave tables, is the schedule inside Group B):

| Wave | Slice 4 | Slice 5 | Slice 6 | Slice 7 | Slice 8 | Notes |
|---|---|---|---|---|---|---|
| G0 | — | — | — | — | — | B.00, B.01a, B.01b (3 slots; disjoint, no import between them; Q-GB-1) |
| G1 | 4.01, 4.03, 4.04, 4.05, 4.07, 4.08 | 5.01, 5.02 | 6.01, 6.03 | 7.01 | 8.01 | 12 tasks; no DB-schema owner (B.00 did it) |
| G2 | 4.02, 4.06 | 5.03, 5.04 | 6.04 | 7.02, 7.03, 7.04, 7.06, 7.07 | 8.02, 8.03 | 12 tasks; 6.02 deliberately held to G3 because it and 5.03 both edit the Seedance payload builder |
| G3 | 4.09 (e2e) | 5.05 (e2e) | 6.02, 6.05 | 7.05 | 8.04 (e2e) | Slices 4, 5, 8 go to verification after G3 |
| G4 | — | — | 6.06 (e2e) | 7.08 (e2e) | — | Slices 6, 7 to verification |

Cross-slice hot spots to check in `group-B.md`: generation form (4.02 import, 5.03 audio refs, 7.05 skills), detail overlay (4.02, 5.04), `core/domain/refs.ts` (5.03 in G2, 6.02 in G3), Seedance adapter payload (5.03 in G2, 6.02 in G3), `ShotCardNode` (6.01 in G1, 6.05 in G3), take commands (6.05 `take/useLastFrameAsNextStart` vs 4.02 import — separate verb files), scheduler (6.04 only), settings screens (7.02 skills manager vs 4.07 storage tool — separate folders).

**Phase 1 refinements (2026-11-28).** `docs/plans/group-B.md` (227-row ownership matrix, every cell ≤1 task) and the five slice plans are authoritative for Group B waves and Owns. Splits: 5.01 → 5.01a/5.01b, 5.03 → 5.03a/5.03b, 7.02 → 7.02a/7.02b, 7.04 → 7.04a/7.04b, 7.05 → 7.05a/7.05b; new task 6.02p (slice 6). Moves: 5.01b → G2; 7.02b, 7.04b → G3. Combined waves: G0 3 tasks, G1 13, G2 14, G3 9, G4 2.

## Slice 4 — MOV and export

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 4.01 | Media import (MOV/ProRes/MP4/images) | `core/commands/media/*`, `core/media/probe.ts` | Copied untouched; ffprobe meta; proxy (done V14-T06) | integration lavfi ProRes | `feat: import mov prores mp4 and images` |
| 4.02 | Import as take or reference | same, UI | Import into a card as take, or as shot ref (done V14-T06; look refs V14-T18) | unit | `feat: use imported media as takes or references` |
| 4.03 | Export clips (done V16: core runner, V16-T08) | `core/media/export.ts`, `export_job` | MP4 H.264/H.265 HW, MOV ProRes 422/HQ; `S{scene}_SH{shot}_T{take}` | integration | `feat: export selected takes` |
| 4.04 | EDL export (done V16: job runner, V16-T08) | `core/media/edl.ts` | CMX3600 imports in Resolve/Premiere (manual check list) | golden file | `feat: export edl timeline` |
| 4.05 | FCPXML export (done V16: job runner, V16-T08) | `core/media/fcpxml.ts` | Imports in Final Cut/Resolve | golden file + DTD validate | `feat: export fcpxml timeline` |
| 4.06 | Export dialog + progress/cancel (done: V16-T03) | renderer | Background progress, cancel | Playwright | `feat(desktop): add export dialog` |
| 4.07 | Storage usage + cleanup | `core/storage/cleanup.ts`, Storage tool UI | Usage by category; delete unselected → OS trash; purge proxies | unit | `feat: add storage tool and cleanup` (done V14-T12: `storage.usage`, dry-run commands, Settings Storage section) |
| 4.08 | Disk-full pause | `core/storage/disk.ts` | Pause downloads/submits under threshold; resume | unit | `feat: pause work when disk is full` (done V14-T12: `disk_full` tracker pause, check before each download and every 60 s) |
| 4.09 | Slice e2e (done: replaced by headless tests, V16-T03) | `e2e/export.spec.ts` | Import ProRes, export ProRes + EDL | e2e | `test(e2e): cover import and export` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 4.01, 4.03, 4.04, 4.05, 4.07, 4.08 | **4.03 owns `export_job` table**; EDL and FCPXML are separate modules |
| 2 | 4.02, 4.06 |  |
| 3 | 4.09 | Slice e2e |

## Slice 5 — Voices

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 5.01 | Voice ref upload/record | `core/commands/subject/*`, `desk/renderer/sheets/VoiceRef.tsx` | WAV/MP3/M4A/recording 2–15 s converted to WAV and stored as `sheets/characters/<subject>/<look>/voice_ref_vNN.wav` (10 §3); mic permission only for this | unit + Playwright *Built by V14-T04 (`look.setVoiceRef`, `VoiceRef.tsx`).* | `feat: add character voice references` |
| 5.02 | Dialogue lines per shot | `core/commands/shot/*` | Lines from extraction mapped to shots; editable | unit *Built by V14-T04: no new command, dialogue is edited through `shot.update` (DL-33).* | `feat: attach dialogue lines to shots` |
| 5.03 | Audio refs in requests | `core/domain/refs.ts`, seedance adapter | Speaking characters' refs attached within limits (2.5: ≤10, total ≤30 s) | contract golden *Built by V14-T04 (`voiceRefsForShot`; no caller until the shot-request assembly exists, A-V14-T04-2). The manifest limit wins over this row (2.5: ≤10 refs).* | `feat: send voice references to native-audio models` |
| 5.04 | Voice compare in overlay | overlay | A/B reference vs take audio; "voice" reject reason | Playwright *Built by V14-T04 (`TakeCompare` voice A/B and reject reasons; not yet wired in the overlay, A-V14-T04-3).* | `feat(desktop): compare take voice with reference` |
| 5.05 | Slice e2e | `e2e/voices.spec.ts` | | e2e | `test(e2e): cover voices` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 5.01, 5.02 |  |
| 2 | 5.03, 5.04 |  |
| 3 | 5.05 | Slice e2e |

## Slice 6 — Keyframes and continuity

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 6.01 | *Built by V14-T01 (film-workflow). Held by `docs/redesign/PLAN.final.md`: keyframes Unspecified (owner): U2/Q1.* Keyframe cards (start/end) | `core/commands/card/*`, `ShotCardNode` | Generate/approve start (and optional end) with image model | unit | `feat: generate shot keyframes` |
| 6.02 | First/last frame roles (built by V14-T01) | adapters | Seedance first/last frame payloads; rules (ratio adaptive) | contract golden | `feat: send keyframes as first and last frames` |
| 6.03 | Last-frame capture | `core/media/frames.ts` | `return_last_frame` where supported else ffmpeg | unit | `feat: capture last frame of takes` (done: V14-T02) |
| 6.04 | Strict chaining | `core/domain/chain.ts`, scheduler | Blocked until previous final approved (DL-09) | unit | `feat: chain shots on approved finals` |
| 6.05 | *Stale-chain half built by V14-T01. Held by `docs/redesign/PLAN.final.md`: Unspecified (owner): U3; chaining stays (6.04, W23).* Use last frame as next start + stale chain | take commands, UI | Action + warning | unit + Playwright | `feat: reuse last frame and flag stale chains` |
| 6.06 | Slice e2e | `e2e/continuity.spec.ts` | | e2e | `test(e2e): cover keyframes and chaining` |

**Waves** inside Group B: see the combined table in § Group B (6.02 runs in G3 there).

**Phase 1 refinements (2026-11-28).** New row (plan `docs/plans/slice-6.md`):

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 6.02p | Seedance frame-role probe (spike, no spend; live run pre-release, DL-32) | `spikes/byteplus/frames.ts`, `docs/spikes/S1-frames.md` | dry-run bodies for first / first+last / 16:9 cases | node --test | `chore(spike): probe seedance first and last frame roles` |

## Slice 7 — Skills

> **Superseded by DL-68 (2026-12-02).** Skills are built by the redesign cards S6-T07, T09, T15–T17 and S6-T23–T29 (`docs/redesign/tasks/`); rows 7.01–7.08 and 9.15 below are history.

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 7.01 | Skill store + validation + versions | `core/skills/*` | Spec rules; app/project scope; `.history` versions | unit | `feat(core): store and version skills` |
| 7.02 | Skill manager UI | `desk/renderer/settings/skills/*` | List/search/filter, editor + preview, frontmatter form | Playwright | `feat(desktop): add skill manager` |
| 7.03 | Import/export | `core/skills/io.ts` | Folder/zip; zip-slip safe; caps | unit | `feat: import and export skills` |
| 7.04 | Pickers on LLM steps | step UIs, runner | Appended to system prompt; `skill_use` rows | unit | `feat: apply skills to claude steps` |
| 7.05 | Form skills: rewrite / append raw | form, `core/llm/steps/rewrite.ts` | Rewrite within maxChars, preview before submit; append only if fits; no CLI → append only | unit | `feat: apply skills in generation forms` |
| 7.06 | Defaults per step/model/project | `core/skills/defaults.ts` | Resolution order applied | unit | `feat: set default skills` |
| 7.07 | Starter skills | `apps/desktop/resources/skills/*` | 5 skills copied on first run | unit | `feat: ship starter skills` |
| 7.08 | Slice e2e | `e2e/skills.spec.ts` | | e2e | `test(e2e): cover skills` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 7.01 | Skill store contract first |
| 2 | 7.02, 7.03, 7.04, 7.06, 7.07 |  |
| 3 | 7.05 |  |
| 4 | 7.08 | Slice e2e |

## Slice 8 — Idea node

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 8.01 | Idea node + `idea.expand` | `core/llm/steps/idea-expand.ts`, `IdeaNode.tsx` | Logline, synopsis, acts. Done in V14-T05 (`idea.expand` command, premise form, skill picker) | unit | `feat: expand idea into synopsis` |
| 8.02 | `script.write` | `core/llm/steps/script-write.ts` | Full script v001 from idea; inline edit; regenerate (new version). Done in V14-T05 (command `script.generate`, each run a new `generated` version) | unit | `feat: write script from idea` |
| 8.03 | Skip to paste | Idea node | Skip opens Script in paste mode. Done in V14-T05 (`idea.skip`; renderer unit test, e2e skipped by owner rule) | Playwright | `feat: skip idea to paste script` |
| 8.04 | Slice e2e | `e2e/idea.spec.ts` | | e2e | `test(e2e): cover idea to script` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 8.01 |  |
| 2 | 8.02, 8.03 |  |
| 3 | 8.04 | Slice e2e |

## Slice 9 — More models + release hardening

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 9.01 | Remaining Seedance manifests (2.5 flash, 2.0, 2.0 fast, 2.0 mini) | `byteplus/models/*` | Per-model limits/rules incl. 4K concurrency 1 | unit + contract | `feat: add remaining seedance models` |
| 9.02 | Remaining Seedream manifests (5.0 pro, 5.0 lite, 5.0 flash) | same | | contract | `feat: add remaining seedream models` |
| 9.03 | OpenAI client + 4 manifests | `core/providers/openai/*` | generations/edits sync; no seed; moderation mapping | contract | `feat: add openai gpt image models` Done (V18-T02) |
| 9.04 | Gemini client + 3 manifests | `core/providers/google/*` | generateContent; imageConfig; safety mapping | contract | `feat: add gemini image models` Done (V18-T03) |
| 9.05 | Kling client + batch poller | `core/providers/kling/*` | API-key auth; `/tasks` batch; external_task_id reconcile | contract | `feat: add kling client` Done (V18-T04) |
| 9.06 | Kling 6 manifests | `kling/models/*` | | contract golden | `feat: add kling video models` Done (V18-T05) |
| 9.07 | Kling elements identity + custom form | `kling/elements.ts`, `form/custom/KlingElements.tsx` | Element from panel crops; `@name` refs. Create/poll and identity row built by V14-T03; `@name` refs wait for the Kling adapter (Q-V14-2). | contract + Playwright | `feat: register looks as kling elements` |
| 9.08 | MiniMax client + 2 manifests | `core/providers/minimax/*` | V2 endpoints; reconcile heuristic | contract | `feat: add minimax h3 models` Done (V18-T06) |
| 9.09 | Model removed / deprecated detection | `core/catalog/health.ts` | Flags cards; offers replacement | unit | `feat: flag removed models and offer replacement` (built V14-T11) |
| 9.10 | Update check (DL-30) | split 9.10a/9.10b, see plan | Public GitHub Releases checked; "Update available" + download link; no silent install; beta channel includes prereleases | manual + unit | `feat: check for updates on github releases` |
| 9.11 | Data-honesty copy + licenses screen | README, About | Third-party notices, ffmpeg source offer | review | `docs: add data use and license notices` |
| 9.12 | Perf soak sign-off | perf CI nightly | 8 h soak within memory budget | perf | `test(perf): add soak test` (workflow and sampler by V15-T04, `docs/film-workflow/tasks/V15-T04.md`) |
| 9.13 | Release checklist incl. G-1 legal review | `docs/release-checklist.md` | All open release blockers closed | review | `docs: add release checklist` |

**Waves** (parallel within a wave, max 3 builders; [parallel-work](../process/parallel-work.md)). `kine-slice-plan` verifies disjoint **Owns** per wave.

| Wave | Tasks | Notes |
|---|---|---|
| 1 | 9.01, 9.02, 9.03, 9.04, 9.05, 9.08, 9.09, 9.10, 9.11 | Widest wave: each provider is its own folder; manifests are one file per model |
| 2 | 9.06, 9.12 |  |
| 3 | 9.07, 9.13 |  |

**Phase 1 refinements (2026-11-28).** `docs/plans/slice-9.md` is authoritative (4 waves). Splits: 9.03, 9.04, 9.08, 9.09, 9.10 → a/b. New rows:

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 9.00 | Manifest contract for slice 9: resolution-scoped limits, successor, DL-36 visibility | see plan | see plan | unit | `feat(core): add resolution-scoped limits, model successor and visibility checks to manifests` |
| 9.14 | Slice e2e: each additional provider thin path (14 §7) | see plan | see plan | e2e | `test(e2e): cover additional provider thin paths` |
| 9.15 | Skill picker on the `script.write` step | `desk/renderer/nodes/script/slots/ScriptGenerateSlot.tsx` | selection via `skill.select`; runs record `skill_use` (mode `system`) | unit + Playwright | `feat: add skill picker to script writing` |
| 9.16 | `content.rewrite` after a content rejection (08 §7) | see plan | rewrite proposed, user accepts/edits, never auto-submitted | unit + Playwright | `feat: rewrite prompts after content rejection` Done (V14-T10). |
| 9.17 | *Replaced by DL-100 (scoped lessons, redesign S21): lessons are never appended to film.md* | — | — | — | — |

## Phase 3 — Studio (unit H)

*Superseded by the redesign (DL-57): home generation is built as slice S5 of `docs/redesign/PLAN.final.md`, not after Phase 2.* Spec: [16-studio.md](16-studio.md). Plan file `docs/plans/slice-H.md`, branch `slice/H-studio`. Reuses the tracker, adapters, manifests, formatter, LLM runner, overlay and media pipeline built in Phase 2.

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| H.01 | Studio schema | `migrations/app/*`, `migrations/project/*`, `core/app/schema.ts`, `core/project/schema.ts` | `app.db.projects.kind`; `studio_submission` + indexes; `take.favorite`; `node.type`/`card.kind` accept `studio` (16 §4) | migration fixture test (previous version → migrate → zod-validate) | `feat(core): add studio schema` |
| H.02 | Schema contracts | `schema/commands/studio.ts`, `schema/queries/studio.ts`, `schema/events/studio.ts` | Every command/query/event in 16 §8 with zod payloads; `attempt.updated.providerStatus`, `take.upserted.favorite` | vitest round-trip | `feat(schema): add studio contracts` |
| H.03 | Studio library bootstrap | `core/studio/library.ts` | `_studio/` created/opened at engine start, registry row `kind='studio'`, fixed `studio` node, lock; project commands and lists ignore it | unit (temp dirs) | `feat(core): open the studio library at startup` |
| H.04 | Provider status passthrough | `core/tracker/*` (status emit) | `providerStatus` emitted on change for every provider; never URLs/bodies | unit + provider fixtures | `feat(core): emit provider status strings` |
| H.05 | Refinement step | `core/llm/steps/studio-refine-prompt.ts`, `schema/llm/studio-refine-prompt.ts` | 16 §7: capability card, maxChars, 60 s timeout, raw-prompt fallback with note for off/unusable/invalid/timeout/interrupted | conformance with fake backend | `feat: enhance studio prompts with claude` |
| H.06 | Attachments | `core/commands/studio/attach.ts`, `core/studio/inputs.ts` | Copy into `_studio/inputs/`, probe dims, roles/counts validated against the manifest; studio image reusable as input | unit | `feat: attach images to studio prompts` |
| H.07 | Generate + preflight | `core/commands/studio/generate.ts`, `core/commands/studio/preflight.ts` | Node-first tx (submission, card, n takes, attempts) before enhancement; hand-off to tracker; shared provider limiter; preflight rules from 05 §9 that apply without a shot | unit + e2e fake provider | `feat: submit studio generations` |
| H.08 | History, item, models queries + favorite/rerun/delete/download | `core/queries/studio/*`, `core/commands/studio/{favorite,rerun,delete,download}.ts` | Cursor paging, filters All/Images/Videos/Favorites, usable-model list with resolved chip specs (DL-44), soft delete + OS trash + cancel rules | unit | `feat: query and manage studio history` |
| H.09 | Sidebar projects | `desk/renderer/sidebar/*` | Projects list + New/Import + row menu (rename, export folder, trash, locate) per 16 §3.1; Home has no project grid; Studio library never listed | Playwright | `feat(desktop): list projects in the sidebar` |
| H.10 | Prompt box | `desk/renderer/studio/PromptBox/*` | Type segment, usable-model dropdown, one chip per manifest option (+More), draft/variants chips, attach with roles, Refine with Claude toggle, live preflight, ⌘/Ctrl+Enter, prompt and references kept after send (H7), settings memory; empty state without usable models | vitest + Playwright | `feat(desktop): add studio prompt box` |
| H.11 | History grid + live cards | `desk/renderer/studio/History/*` | Virtualized grid, filters, card status labels per 16 §5 (Refining prompt → Submitting → Waiting for a free slot → Generating → Downloading → Ready …, H8), favorite star, card menu | Playwright + store test (1 re-render per update) | `feat(desktop): show live studio history` |
| H.12 | Overlay studio mode | `desk/renderer/overlay/studio/*` | 16 §3.4: prompts, options, attachments, status timeline, usage, job id, actions incl. Finalize, Retry as is / Submit with changes, ←/→ through filtered history | Playwright | `feat(desktop): add studio detail overlay` |
| H.13 | Onboarding + launch | `desk/renderer/onboarding/steps/Done.tsx`, launch routing | Ready step "Open Kine" lands on Home (Studio), no project created (DL-58, DL-63); app launches on Home | Playwright | `feat(desktop): land on studio after onboarding` |
| H.14 | Perf | `tooling/seed/*`, `apps/desktop/e2e/perf/studio.*` | `--studio 10000` seed; budgets of 16 §10 enforced | perf CI | `test(perf): add studio history budget` |
| H.15 | Unit e2e | `apps/desktop/e2e/studio.spec.ts` | All 16 §11 e2e scenarios on macOS + Windows CI | e2e | `test(e2e): cover studio` |

**Waves** (verified by the unit H planner per [parallel-work](../process/parallel-work.md); H.01 is the only DB-schema owner):

| Wave | Tasks | Notes |
|---|---|---|
| 1 | H.01, H.02 | Contracts and schema first |
| 2 | H.03, H.04, H.05, H.06, H.09 | Core areas disjoint; sidebar needs only existing `project.*` |
| 3 | H.07, H.08, H.13 | |
| 4 | H.10, H.11, H.12 | Renderer folders disjoint (`PromptBox/`, `History/`, `overlay/studio/`) |
| 5 | H.14, H.15 | |

## Open items

- Film brain follow-ups (DL-134 to DL-137, `docs/spec/18-film-brain.md`): more than one session per film; a chat or agent layer reading the turn journal; live model discovery from a CLI; skill sources and backends for Codex CLI and ACP agents (Gemini CLI, Droid, OpenCode, Antigravity); an LLM-written journal summary on rebuild (V1 builds it in code).
- FB2 drift (not built, `docs/spec/18-film-brain.md`): first-user-message fallback for a pack too large for `--append-system-prompt-file` (§3); compaction detection (UV-FB-8) and a set `BRAIN_TOKEN_CAP` (§4.4, waits for FB0-T02); the `replay`-backend journal transcript and `brain.switch` divider turn (§5, FB3).
- Native multi-cut input per manifest (Q-V7-1, DL-113): no manifest declares one, so every model gets the cuts in one prompt; a native form needs a `kine-researcher` file first.
- Auto-attaching locked look sheets to shot requests (Q-V7-9, DL-113): `card.generate` sends only start/end keyframes and the chain frame (05 §7).
- More prompt-lint languages (Q7, DL-113): word lists are English only, in `packages/core/src/lint/data/prompt.en.json`; another language is a new data file.
- Title entity and title hold data source (Q-V12-4, DL-118): the one timeline has no title entity, so the minimum title hold has no source until one exists.
- Reading rates beyond `en` (Q-V12-5, DL-118): `packages/core/src/lint/data/reading.json` holds `en` only; other languages are data additions.
- Timeline on probed take durations (Q-V12-4, DL-118): `readTimeline` uses planned durations; probed take durations need an owner decision.
- Treatment input to `director.review` (Q-V12-2, DL-118): done in V5 (DL-121); the step reads the treatment summary.
- Persisting dismissed review items (Q-V12-6, DL-118): `director.review` keeps no table, so dismissed fixes return on the next run.
- Sound plan at sequence level (Q-V12-1, DL-118): the plan is per scene; it moves up once `sequence` exists.
- Packing at split time (Q-V8-1, DL-119): `scene.pack` merges take-less shots after the split; packing while `scene.splitShots` writes the shots would avoid the merge step and needs an owner decision.
- UI for `carryContinuity` (Q-V8-4, DL-119): `project.setCarryContinuity` exists and the default is on; no settings control sends it yet.
- Per-model `PACK_MAX_CUTS` (Q-V8-2, DL-119): `packages/core/src/pack/limits.ts` holds one cut cap for every model; V10 measures it per model.
- QC thresholds per video type (Q-V9-3, DL-117): `packages/core/src/qc/thresholds.ts` holds one universal set; a per-type override reads the director profile (V3-T08) and needs a spec change.
- QC on every ready take (Q-V9-3, DL-117): QC runs only on `take.runQc`; running it automatically after each take becomes ready needs an owner decision (DL-50).
- Contact sheet as review input (Q-V9-4, DL-117): the sheet and strips are shown to the user but not sent to `take.review`; sending them needs a measured gain (V10).
- `take.review` SKILL.md (Q-V9-2, DL-117): instructions are inline in `packages/core/src/llm/steps/take-review.ts`; move them to a `take-review/SKILL.md` if V10 shows they are too short.
- `card.cancel` and `card.delete` (A-V17-2, DL-122): not built; a provider cancel needs per-provider facts not yet sourced; 04 §3 `generating → cancelled` is unreachable from the UI.
- `storage.scan` and `storage.resolveOrphans` (A-V17-1): not built; the Storage tool uses `storage.usage`, `storage.deleteUnselectedTakes`, `storage.purgeProxies`.
- `llm.setDefault` and `llm.updateSettings` (A-V17-1): not built; V1 has one backend (`claude-cli`).
- Step `prompt.rewriteWithSkills` (A-V17-1, DL-14): not built; the deterministic formatter is the only final-prompt path.
- `studio.preflight` (A-V17-1): not built; the Studio box has no live pre-flight query.
- Auto-run of `filmContext.update` after script, sheet or scenes approval (A-V17-3): not built; the Film context dialog runs it on press (DL-50).
- OS-theme window background (A-O5): `apps/desktop/src/main/window-background.ts` does not follow the OS theme; needs an owner decision.
- Persisted undo across sessions (PRD asks for it; spec 04 §9 and Q-V14-9 keep undo per project session, not persisted): needs an owner decision and a spec change.
- Undo/redo toolbar buttons: decided in V17 (A-V17-5, DL-90 amended); built by V17-T19.

| # | Item |
|---|---|
| PL-1 | Task estimates are not given; spikes are timeboxed only. **After S1 (2026-11-27):** S1 ran docs-only (DL-26, no key). S1.6 proposes lock-time asset-library registration, with trusted-output (05 §8 option c, UNVERIFIED) as fallback or default if the probe passes. Re-plan slice 2 tasks 2.10–2.12 **after the PL-4 probes** (`spikes/byteplus/assets.ts trusted-output`, `assets.ts register`), not before. Evidence: `docs/spikes/S1.md` § G-4 analysis. |
| PL-2 | **After S2.4 (2026-11-27):** 13/13 runs schema-valid first try (5-min 5/5, 30-min 5/5, 120-min 3/5, rest stopped by owner, Q-S-17); latency p50 35.5 s / 212 s / 754 s, so the 300 s extract timeout is crossed at about 40 scenes. Provisional recommendation: add task **1.22a** (chunk at most 25 scenes per call, merge subjects in code, compute `missing[]` in code). Decide in the Phase 1 batch (class D). Evidence: `docs/spikes/S2.md` § S2.4. |
| PL-3 | **After S3.2 (2026-11-27):** mac VideoToolbox H.264 proxy runs at about 7× realtime (Intel x64). Windows `h264_mf` and the VP9 fallback were NOT RUN (no Windows machine, local build has no libvpx). Decision on the slice 1 VP9/software fallback task waits for the `media-spike-windows` CI job (needs a git remote): keep VP9 if it is present and at or above ~1× realtime, else bundle libvpx or play the original. Evidence: `docs/spikes/S3.md` § S3.2. |
| PL-4 | S1 ran without a BytePlus key in Phase 0 (DL-26): scripts exist, runs NOT RUN. Before slice 1 tasks 1.14 and 1.16 start, the human sets `KINE_SPIKE_BYTEPLUS_API_KEY` and S1.1–S1.4 + S1.7 are re-run (follow-up commits on a short `slice/S-…` re-run branch using `docs/plans/slice-S.md`), within the Phase 0 spend caps (≤10 Seedance tasks, ≤10 Seedream images). Owner-run procedure with per-check caps: `docs/release/live-checks.md` (V15-T06). |
| PL-5 | Commitlint in CI (15 §7 says CI enforces Conventional Commits; task 1.02 only runs `pnpm verify`; locally `.githooks/commit-msg` enforces it). Parked from plan F (Q-F-17). |
| PL-6 | From 1.05 (Q-F-25): `shell.openExternal` host allow-list (12 §3 names categories, not hosts); `requestSingleInstanceLock` compatible with parallel `KINE_USER_DATA` e2e runs; audio `media` permission (slice 5). |
| PL-7 | `pnpm dev` (electron-vite HMR) under the strict CSP may need a dev-only CSP relaxation; not part of unit F acceptance (Q-F-26). |
| PL-8 | From 1.04 review: `scripts/guard.sh` G1 matches only `from '…'`/`require(…)`, so a bare side-effect `import 'electron'` in core/schema slips past G1 (ESLint `no-restricted-imports` and dependency-cruiser still fail it). Also add fixture tests for the schema and renderer dependency-cruiser rules once `apps/desktop/src/renderer` code exists. Needs a task that lists `scripts/guard.sh` in its Owns (G8). |
| PL-9 | App icons (13 §13, owner request 2026-11-27): `apps/desktop/resources/icon.png` is resolved at runtime via `?asset` to `<app>/resources/icon.png`, not copied into `out/`; task 1.35 must ship `resources/` with the packaged app (electron-builder `files`/`extraResources`) and set `directories.buildResources` to `apps/desktop/build`. |
| PL-10 | Spike decision queue for the Phase 1 human batch (proposals, none applied): S1 (07 unknown-submit rule, 09 E-2 wording), S2 (auth-overriding env vars beyond DL-01, `--bare` watch, probe handling of unlisted flags, `missing[]` in code, exit-code keying, extract timeout), S3 (`Cache-Control: no-store` on `app-media://` errors, HEVC bit depth, H.265 "same" bitrate/audio, `+faststart`, ffmpeg bundle layout `bin/`+`lib/`, signing option A vs B for 1.35, renderer `fetch()` of `app-media://`, BtbN pinning). Each item: `docs/spikes/S<n>.md` § Proposed spec deltas (parent). |
| PL-11 | Live runs skipped in Phase 0, to re-run before the slice that depends on them: S1 all live runs (PL-4, key); S2.4 120-min runs 4–5, S2.5 image review, S2.7 `--resume` retry + `CLAUDE_CONFIG_DIR` in `-p` (Q-S-17, owner), expired-login markers (S2.2); Windows halves of S2.1/S3.2/S3.3 and the ffmpeg CI workflow (no Windows, no remote); S3.5 notarization (task 1.35, Apple credentials). Exact commands: each `docs/spikes/S<n>.md` § To run later / Deferred. |
| | **Phase 1 accounting (2026-11-28)** — every PL item is assigned, gated or parked: |
| PL-1 → | Slice 2: default lock-time registration from the fresh Seedream URL (production: CreateAsset needs a public URL, base64 refused); task 2.11a re-renders stale/uploaded sheets; trusted-output switch decided at the pre-release S1 run (DL-32), a DL-05 amendment if accepted (`docs/plans/slice-2.md`). |
| PL-2 → | Task 1.22a (DL-27). |
| PL-3 → | Task 1.29b + GATE-WIN-MEDIA (DL-31). ffmpeg.yml run 46059308952: encoders present (BtbN win64 `h264_mf`, `hevc_mf`, `prores_ks`, `libvpx-vp9`; mac arm64 `libvpx-vp9`), Windows timings NOT RUN (spike entry guard never matches Windows paths): fix guard, re-run before slice 1 media tasks. |
| PL-4 → | DL-32: no key; gates become **pre-release** checks (PRE-RELEASE-S1 in slices 1–3, PG-6-1/PG-6-2, Q-5-7 audio probe, 6.02p frames probe, S1.2 4k finalize probe); builds use official docs + owner's production evidence with UNVERIFIED values in manifest `unverified[]`. |
| PL-5 → | Task 1.37 (CI runs `.githooks/commit-msg` over pushed commits; 15 §7 reworded). |
| PL-6 → | `shell.openExternal` https host allow-list: task 1.10 (Q-1-4, Q-1-29); `requestSingleInstanceLock` is scoped to userData (Electron docs, Q-1-3) so parallel `KINE_USER_DATA` runs are fine; audio `media` permission: task 5.01b. |
| PL-7 → | Ruled in `docs/plans/slice-1.md` (dev-only CSP relaxation, never in packaged builds). |
| PL-8 → | Task 1.37 (owns `scripts/guard.sh`). |
| PL-9 → | Task 1.35 acceptance. |
| PL-10 → | All spike deltas ruled (B, recorded in the owning plan) or decided by the human (DL-27…DL-35); none dropped. |
| PL-11 → | S2.4/S2.5/S2.7/S2.2 → GATE-S2 before 1.21b/1.22/1.22a and S2.5 before 3.13; Windows S2.1/S3.2/S3.3 → GATE-WIN-MEDIA / GATE-PACKAGED before 1.29/1.35; S3.5 notarization dropped (DL-30); S1 live runs → pre-release (DL-32). |
| PL-12 | Seedance finalize with `return_last_frame` untested (slice 6 uses ffmpeg capture); check at the pre-release S1.2 run. |
| PL-13 | *Promoted to V1 by DL-101 (user-chosen export destination; redesign S22, built with export).* |
| PL-14 | Tray/menu-bar keep-alive e2e (DL-18 vs 14 §7): no slice-1 row builds the tray; assign when the tray task is planned (slice 3 notifications or slice 9). Closed by V15-T05 except the e2e (owner rule: e2e skipped). |
| PL-15 | libvpx/VP9 proxy for ProRes imports on machines without HW encode — revisit in slice 4 if GATE-WIN-MEDIA keeps "play original" (DL-31). |
| PL-16 | Slice 9 GATE-R risks: production Kling uses JWT AK/SK (spec 05 says Bearer new API); production Gemini uses DL-02-dropped preview IDs — non-preview IDs hidden unless officially GA (DL-36). |
| PL-17 | First half closed by V15-T07 (4th crash in 60 s shows the `EngineStopped` screen). Open: engine transport keeps one active port (latest window wins). Revisit with the tray/multi-window work (PL-14). |
| PL-18 | From GATE-WIN-MEDIA (run 46066541157): `hevc_mf` fails on `windows-latest` (no HW HEVC MFT); slice 4 H.265 export needs a software or "not available" path on machines without an HEVC MFT. **Done (V16-T01: `checkEncoders`, no software fallback).** |
| PL-19 | **Done (V13-T05, re-pinned to `autobuild-2026-11-30-12-45`).** Parent, by 2026-12-10: re-pin BtbN from daily `autobuild-2026-11-27-12-42` (kept 14 days) to the November month-end autobuild (kept two years) in `provision.sh`/`ffmpeg.yml`/`release.yml`. Pre-release (human): optionally replace the pinned BtbN dated autobuild (Q-1-69) with a Kine-hosted release asset of the same SHA-256 if BtbN pruning becomes a risk. |
| PL-20 | PRE-RELEASE-S1 add: record what the BytePlus `content.video_url` returns after expiry (HTTP status / redirect), to replace the Q-1-94 refresh-on-403/404/410 heuristic with the documented signal. |
| PL-21 | From 1.18: the home e2e trashes into the real OS Trash via `shell.trashItem` (leaves a folder in the developer's Trash; headless Linux needs a trash backend). Revisit if Linux CI e2e is added. |
| PL-22 | LLM runner concurrency is fixed at 2 (DL-27); add an app setting (and Settings UI) if users need to change it. **Done (V14-T09):** app setting `llm.concurrency` (integer 1–4, default 2, Q-V14-7) and a Settings control; DL-27 holds at the default. |
| PL-23 | ~~Engine diagnostics: modules (tracker, downloader, journal) keep local scrubbed error counters; add an `EngineContext.diagnose` / logger port with 12 §5 redaction (Q-1-82) and route them there.~~ Closed by V15-T08: `diagnostics` service + `redact`; tracker and recover route counters through it. |
| PL-24 | Release CI rebuilds FFmpeg from source per mac job (slow); add a cache step once the cache action version is researched (kine-researcher). |
| PL-25 | **Closed (V15-T09, DL-116):** `forbiddenDebugSwitch` in `apps/desktop/src/main/security.ts` makes a packaged build exit 1 on a `--remote-debugging-*` or `--inspect*` switch (12 §4). The packaged launch check is not covered (owner rule: e2e skipped). |
| PL-26 | `scene.approved_at` (02) has no spec text saying what sets it; `scenes.approve` approves the node only (04 §7). Decide whether per-scene approval exists (spec change) — found in 1.23 review. **Closed:** per-scene approval exists (W17–W19, DL-53), built by `docs/redesign/PLAN.final.md` S2-T09. |
| PL-27 | **Closed (V15-T10).** Scene folder numbers: `scene.create` uses max(living)+1, so deleting the highest scene reuses its number while its folder may still exist on disk (10 §3). Track a high-water mark — found in 1.23 review. |
| PL-28 | **Closed (V15-T11):** core tests are platform-aware and CI job `core-windows` runs `pnpm --filter @kine/core test` on Windows. The first Windows run is pending GATE-CI. |
| PL-29 | Slice-1 offline e2e asserts only "no failure while the fake server is down, completion after restore"; the offline banner assertion is deferred to 3.22 (connectivity monitor 3.10) — 1.36 brief B ruling. |
| PL-30 | The Windows ffmpeg bundle ships `ffplay.exe`, which Kine never runs; drop it from `provision.sh` (size + LGPL notice surface) — slice-1 verification. |
| PL-31 | **Done (V13-T01):** count and per-file byte limits are enforced before send; ratio and pixel limits stay open. Seedream 5.5 per-reference image limits (count, size, ratio) are not enforced in slice 2 (Q-2-68); add them to the manifest refs limits once verified live. |
| PL-32 | Core tracker/llm-step tests time out at vitest's 5 s default under full-suite load (seen in slice-2 wave 1 reviews: `poller.test.ts`, `recover.test.ts`, llm steps). Raise per-file timeouts or reduce fake-timer waits.; also `llm/backends/claude-cli/run.test.ts:185` (slice-2 2.05 review). |
| PL-33 | **Done (V13-T14).** `queries/sheet-prompt-preview.ts` imports helpers from `commands/sheet/generate.ts`; move `loadLook`/`defaultSheetPrompt`/`resolveSheetModel` into `domain/sheet-prompt.ts` (2.06 review). |
| PL-34 | (done, V13-T15) Sheet UI polish (2.03 review): disable Regenerate on a locked look's sheet card; Lock dialog's ready-take list is a one-time snapshot; `Dialog` has no focus trap; Register identity shows an engine error instead of hiding without BytePlus access. |
| PL-35 | `e2e/shot-card.spec.ts:138` times out (90 s) when several builders run full e2e on one machine; it passes alone. Consider a lower per-spec worker count or a longer `generating` wait under load (slice-2 wave 2). |
| PL-36 | **Done (V13-T10).** `apps/desktop/tests/behavior/H10-hover-proxy-cap.spec.ts` (the "Create videos" row-button lookup) still clicks the row button named "Create videos"; the button is "Generate videos" since S2-T14 (S2-T14 review). |
| PL-37 | **Done (V13-T14).** Dead code from the removed Style node: `apps/desktop/src/renderer/nodes/style-fields.tsx`, `style-fields.module.css` and `style-fields.test.tsx` have no importer. Remove the three files together in a task that names the test. Parked from S2-T20. |
| PL-38 | **Done (V13-T06).** Backspace removes selected canvas nodes with no confirmation (React Flow default `deleteKeyCode`, not overridden in `RootCanvas.tsx`); C10 requires a confirmation dialog. Decide in S4-T18 (e.g. `deleteKeyCode={null}` until C10 Delete is specified). Found by the S3 slice verification, 2026-12-01. |
| PL-39 | Rewrite of a rough **script** (Q29, DL-68 (5)): step `script.write` now exists (V14-T05, command `script.generate`) and takes the 11 §5 skill picker like `studio.refinePrompt`; rewriting a rough pasted script is not built. |
| PL-40 | **Done (V13-T07).** Adding or deleting an element (character, location, prop) by hand on the Elements node (DL-70 (4)): cards come from script extraction only. Needs a design for the add flow and a delete rule (subjects used by approved scenes are refused today, `subject.delete`). |
| PL-41 | **Closed, not built.** A scene count on the Elements card (DL-70): left out; the Element panel's Scenes tab lists the scenes. |
| PL-42 | (done V14-T15) A canvas context menu entry for Tidy up (DL-74): only the toolbar button and ⇧T exist. |
| PL-43 | A List view of the project (DL-73): the Canvas/List switch was removed; the canvas is the only view. **Done in V14-T16** (read-and-open list, DL-114). |
| PL-44 | Converting older projects' per-subject `sheet` nodes to the Elements node (DL-70 (5)): not built, there are no real user projects. Such files still work: the Elements node is ensured on open and lists every live subject; their old `sheet` nodes stay in the file, hidden. |
| PL-45 | (done V14-T15) A node that grows (Elements gains subjects, Scenes rows, Shots cards) may overlap its neighbour until the next drag or Tidy up (DL-74 (3)); automatic re-placement on growth is not built. |
| PL-46 | The dev menu-bar name (DL-76 (4)) edits the dev Electron bundle's Info.plist, which is UNVERIFIED as a supported workflow; if a dev launch fails, run `node apps/desktop/scripts/dev-app-name.mjs --revert` and consider a dev launcher bundle instead. |
| PL-47 | *Resolved by DL-102 (Settings → Defaults).* |
| PL-48 | *Resolved by DL-102 (Settings → Storage).* |
| PL-49 | Optional mechanical rename of code identifiers `project` → `film` (commands, `packages/core/src/project/`, `project.db`, `projectId`). DL-96 keeps them; do it only as its own slice when no redesign rows are open. |
| PL-50 | A "style suffix" from the film guide for prompts typed by hand straight to a provider (no LLM in between), D9. DL-97 applies the guide only where Claude writes the prompt. |
| PL-51 | Cross-film learning (DL-100 (5)): an opt-in app.db `model_lesson` promoted by hand from film lessons ("model X tends to add captions"). Later phase. Built in V14-T17: `lesson.promoteToApp`, `lesson.setUseAppLessons`. |
| PL-52 | Settings sections not in DL-102: AI writing assistant (backend form) and About / licenses (13 §3). About built (V15-T01, A-V15-T01-1); the AI writing assistant section stays open. |
| PL-53 | S14 close follow-up (a): the renderer shows the first usable video model as "Default" on the chip and in the inspector (A-93). Before S17/S23 ship film and app defaults, give the renderer the resolved default (DL-93 (1)) and update A-93. Taken up by S23-T03. |
| PL-54 | **Done (V13-T10).** S14 close follow-up (b): DL-93 (3) ties each warning-row button to its case: "Choose model" only when the shot's model is unusable, "Open Providers" only when no video model is usable. Today both always show; add a `GenerationCard` test with `modelUnavailable: true`. |
| PL-55 | Applies to the V14-T01 cards (noted V13-T10). S14 close follow-up (c): a card that adds a keyframe or transition lists `M3` (and `M4`) on its IDs line, so the row gate runs the motion spec instead of the slice close finding it. |
| PL-56 | **Done (V13-T10).** S14 close follow-up (d): `apps/desktop/tests/visual/README.md:111` still quotes the old "1 of 64 all approved" Scenes footer. Cosmetic. |
| PL-57 | **Done (V13-T10).** S15 close follow-up: two e2e specs still set the dead `KINE_TEST_PROJECTS_ROOT` (DL-95 removed the chosen root). Remove when the e2e specs are next touched (owner rule: e2e is not run). |
| PL-58 | **Done (V13-T06; Locate… and Import film closed in V16-T10).** S16 close follow-up: the sidebar film row menu (A-98) shows Rename film, Export film folder and Move film to trash, all disabled because Home wires no handler (`Sidebar.tsx`, the film row menu items). `13-ui.md` (Sidebar · Films row) also listed "Locate…". Wire the actions or hide the menu until they work, and align `13-ui.md`. |
| PL-59 | **Done (V13-T06).** S16 close follow-up: DL-96 names a tab tooltip and a "Resume film" banner that the app does not have. Drop them from DL-96 through `kine-spec-change`, or build them. |
| PL-60 | S16 close follow-up: S16-T01 and S16-T03 commit bodies do not list the changed strings as the slice notes asked (history only; no rewrite). |
| PL-61 | **Done (V13-T06).** S17 close follow-up (spec drift, `kine-spec-change`): `03-api-contract.md:94` `project.create` lacks `defaultVideoModel?`; `03:52` `project.updated` lacks `brief`; DL-97 (3) says the sidebar "+" opens the New film dialog, but `DestinationShell` does not wire `onNewProject` (scope the DL to Home or wire it). |
| PL-62 | S17 close follow-up: one core test creating a film with `defaultVideoModel`, then `card.generate` on a model-less shot, to cover the S17-T02 acceptance line directly. |
| PL-63 | ~~S17 close follow-up: no gated live shot shows the Film node's "Edit brief" row (A-100); add a live frame or spec screenshot so the owner can sign it off visually.~~ Closed by the U12 close: live shot of the Film settings node (DL-132), listed in `docs/ui-kit/verification/U12.md`. |
| PL-64 | **Done (V13-T06).** S18 close follow-up (spec drift, `kine-spec-change`): record in DL-97 (2) and `13-ui.md` that the guide run is queued when a film opens (retried on each open, not at create) and runs on the root Film node (A-101); and either drop "its state" from the DL-97 (4) Guide dialog text or add a state line to `GuideDialog`. |
| PL-65 | **Done (V13-T14).** S18 close follow-up: `guide-template.ts` duplicates the guide headings, the word limit and `wordCount`; import `GUIDE_HEADINGS` and `GUIDE_MAX_WORDS` from `@kine/schema` and share one `wordCount`. |
| PL-66 | S18 close follow-up (**owner decision**): a briefed film opened without Claude Code installed shows a `failed` Film node at once, because the guide run fails. Keep that, or let the guide run wait quietly until Claude Code is available. |
| PL-67 | S18 close follow-up: `script.extract` gets `film.md` as well as the guide in its preamble; DL-97 (5) says film steps get the guide only. Leave `film.md` out, or record why it stays. |
| PL-68 | **Done (V13-T01).** S19 close finding (**owner decision**): no generation sends reference images. `tracker/submitter.ts` set `refs` to 0 and called `buildPayload(req, [])`, so `request_json.references` are dropped: sheet revise/extend (DL-98 (3): "the source version attached as the primary reference"), studio references, and anything S20 revise relies on. Either build reference upload in the submitter and adapters (its own slice; provider attachment facts through `kine-external-facts`) or amend DL-98 (3) to "references not sent yet". |
| PL-69 | **Done (V13-T06).** S19 close follow-up (`kine-spec-change`): DL-98 (1) says the version strip shows each version's prompt and model, but it shows no prompt (A-105); DL-98 (4)'s "mark for regeneration" in the relock dialog is not built. Record both or build them. |
| PL-70 | **Done (V13-T10).** S19 close follow-up: update A-104 to the 2026-12-03 ruling (ticked issue text folded into the revise instruction, no `issueIds` until S20). |
| PL-71 | **Done (V13-T10).** S19 close follow-up: add a `VariantSection`-level test that a companion version opens Compare without "Use this version". |
| PL-72 | **Done (V13-T05: the test fails in CI when `KINE_FFMPEG_DIR` is set and no binary is found).** S20 close finding (**owner action**): `packages/core/src/media/sample-frames.test.ts` skips when ffmpeg is not on PATH, and no machine that ran it had ffmpeg, so the S20 frame-sampler acceptance has never run. Run it once with ffmpeg installed, or make the test fail instead of skip in CI. |
| PL-73 | **Done (V13-T03):** S20 close finding A (**high; predates S20**): the Home studio sends its commands and queries on the `app` stream, so a real engine refuses them, including the new studio Report issue. Only the fixture stub accepts them. Route them to `project:<studio library id>`, or give core an app-stream studio handler, and add a test against the real engine dispatch, not the fixture stub. |
| PL-74 | **Done (V13-T10).** S20 close follow-up: amend A-109 to say issue edits are sent as `take.revise {issueEdits}` (S20-T10). |
| PL-75 | **Done (V13-T10).** S20 close follow-up: `DL99-studio-report.fixture.spec.ts` should assert the payload `takeId` equals `STUDIO_REPORT_TAKE_ID`. |
| PL-76 | S21 close finding A: no code emits `lesson.upserted`, and `03-api-contract.md:79` lists lesson statuses without `retired`. Emit it from the lesson commands, the `issue.remember`/`lesson.propose` writes and the auto-retire (and add `retired`), or drop the event from 03; then let the Film node lessons count refresh on it, so an auto-retire from `take.analyzeIssue` shows without a remount. **Done (V13-T04).** |
| PL-77 | S21 close finding B (predates S21): `03-api-contract.md:123` `project.snapshot` still lists `lessons`, but no snapshot contributor returns them (A-112 chose `lessons.list`). Add a contributor or remove `lessons` from the snapshot line. **Done (V13-T04).** |
| PL-78 | S21 close finding C (**owner decision**): lessons reach only `take.revise`, so regressions are counted only on revised takes. Decide whether first-generation steps should also receive lessons (a DL-100 follow-up). **Done (V13-T04).** |
| PL-79 | project.next: provider-readiness blocked reason (not built in V2). `project.next` blocks only on a missing or unconfirmed upstream stage (`script`, `scenes`, `scene`); a "no usable provider" reason needs a provider-state read and is open (V2-T18). |
| PL-80 | Scene row status `reopened` (04 §6): Done (V17-T04). `SCENE_ROW_STATUSES` and `sceneStatus` derive it from `approved_at IS NULL` and `stage_record.reopen_count > 0`; the reopen also shows through `reopened_at` and downstream `needs_review` badges (V2-T19). |
| PL-81 | V6 deferrals (V6-T08): (1) demo outputs `packages/core/src/llm/steps/scene-bible.demo.ts` and `scene-plan.demo.ts` and the V11-T02 walkthrough entries "write bible, write plan, confirm plan, reopen plan" (row V6-T07) wait for the V1 backfill, V1 being paused (see `docs/film-workflow/tasks/V1.md`); (2) the scene constants block (`sceneConstantsBlock` in `packages/core/src/scene/bible.ts`) is not yet inserted verbatim into provider prompts: V7-T03. |
| PL-82 | **Done (UI kit U9, U10-T04 record).** Desktop UX checklist open items (DL-127, `17-desktop-ux.md` Open items DUX-O1 … DUX-O10): owner calls on initial focus, chrome `user-select`, type-ahead, Home scroll restore, a loading threshold, crash reporting, a text-size test, ⌘, for Settings and a template tray icon; plus builder cards for behavior specs `DUX2` (dirty modal stays open on backdrop click) and `DUX5` (overlays and progress bars fit at 1100 by 700). Closed by DUX15–DUX21 (A-U9-2, DL-129) and the DUX2/DUX5 specs; DUX-O6 (crash reporting) and DUX-O7 (text-size test) stay Open (F10). |
- UI for the prompt switches (Q-V10-2, DL-120): `project.setPromptSwitches` has no UI; a settings control follows once the evaluation decides the defaults.
- H2 once look sheets are attached to shot requests (Q-V10-5, DL-120): the ownership hypothesis is not measurable until Generate sends character refs.
- Further eval settings (Q-V10-7, DL-120): `carryContinuity`, `PACK_MAX_CUTS` and the contact sheet as review input are later settings of the harness.
- V1 demo-engine run of the harness (Q-V10-4, DL-120): `ci` mode runs without the demo engine; running it against the demo engine waits for V1.
- Example input UI for the differ (Q-V5-8, DL-121): `treatment.differ` accepts an `example` treatment but no screen sends one; the Treatment dialog calls it with `{}` (compares against other films only).
- Sequence reorder as a whole (Q-V5-3, DL-121): sequences move only by `sequence.moveScene` per scene, split and merge; there is no command that moves a whole sequence.
- Walkthrough on the demo engine (Q-V11-1): `packages/core/src/walkthrough/walkthrough.test.ts` imports the fixture clip in place of generation; when V1 resumes, the demo engine replaces the imports and the `.demo.ts` backfill list in `FW/tasks/V1.md` is built.
- "Write manifest" control in the Credits dialog (Q-V11-3): `credits.writeManifest` runs after a delivered clips export and has no button yet.
- GPT Image fan-out (Q-V18-1): `n` is fixed at 1; one take per output for `n > 1` needs a tracker change (`C/tracker/submitter.ts`, `tracker.module.ts`).
- Look refs, crops and Kling elements in Generate (Q-V18-2): Generate attaches no look refs; `writeCropFiles` and `registerKlingElement` have no caller (adapters built in V18).
- Kling 1303 slot lowering (07 §5): not built (V18-T04).
- Kling element create (05 §8): `element_description` is not sent and the `element_image_list` nesting is unconfirmed; `createElement` posts flat `frontal_image`/`refer_images` (V18 drift).
- Film brain (18 §2): a `demo` backend in demo mode is not built; FB1 registers only `claude-cli` (FB1 drift sweep).
- TODO: Re-roll and Compare in the shot details panel (owner 2026-12-06): both buttons in the Takes section are hidden. Re-roll (`card.generate`, same request as a new take) did not work correctly and duplicates the pinned Regenerate button until its intended behavior (a fresh seed, or keeping the other takes) is decided. Compare opened the take comparison (`TakeCompare`, `take.select` on Accept) for the newest take against the selected one; it is hidden too until the owner wants it back. Both were wired in `apps/desktop/src/renderer/canvas/InspectorLive.tsx` (commit `7b1eeedc` has the code, with `comparePair` and its unit test `InspectorTakes.test.ts`); the behavior specs were in `W25-panel-takes-prompt.fixture.spec.ts`.
- TODO: Takes section and Move left / Move right in the shot details panel (owner 2026-12-06): the Takes section (T1, T2 thumbnails, which have no poster images) and the Move left / Move right buttons are hidden; Delete shot stays. `ShotActions` (`nodes/ShotsNode.tsx`) still draws Move left / Move right when given `onMove`, and `createShotEditing().move` (`shot.reorder`) is unchanged; `InspectorTakes` is still used by the canvas fixtures. Restore by rendering `<InspectorSection title="Takes">` in `canvas/InspectorLive.tsx` and passing `first`, `last` and `onMove` to `ShotActions` in `canvas/ShotVideoLive.tsx` (commit `14207d72` has both).
- TODO: U8 drift: take overlay (13 §6) image zoom/pan, video loop and the `,` `.` frame-step keys, and a virtualized take strip are specified but not built (kit `PlayerBar` and `GridList` cover transport and strip).
