# Verification: unit 1 (Thin path), tasks 1.06–1.39

**Verdict: FAIL** on V6 (two contract shapes differ from 03) and V9 (three UNVERIFIED markers that this slice settled were not updated). Every gate, unit, contract, e2e, packaging and perf check that was run passed. Both failures need only small spec or code edits (see "What a human should look at").

- Branch `slice/01-thin-path`, checked at `52731f3`; MERGE_BASE..HEAD = `1bf8164b..52731f3` (123 commits, 580 files, +52,668/−142). Run in the main checkout; the working tree stayed clean. Negative checks ran in a `git archive` export under the verifier's scratch dir.
- Environment: macOS 26 (Darwin 25.6.0), x86_64, pnpm 12.11.2. Local ffmpeg: `.spike-out/ffmpeg/darwin-x64` (ffmpeg 9.1, `h264_videotoolbox`, native `opus`, **no libvpx**). It was provisioned into `apps/desktop/resources/ffmpeg/darwin-x64` for the media runs and removed afterwards.
- NOT RUN, with reasons:
  - PRE-RELEASE-S1 (no BytePlus key, DL-32).
  - Mac VP9 timing (no local libvpx, Q-1-104).
  - Clean-Mac Gatekeeper first launch (manual).
  - `pnpm dev` launch under the relaxed dev CSP (1.09; manual GUI check).
  - perf.yml CI (GitHub: "workflow perf.yml not found on the default branch"; schedule/label triggers only).
  - Windows `media.spec.ts` (see D3).
  - Offline banner (deferred to 3.22, 1.36 brief) and tray keep-alive (NOT IN SCOPE, PL-14).

## Checklist

| # | Check | Result | Evidence |
|---|---|---|---|
| V1 | Gates | PASS | `pnpm verify` replayed fully from cache (`Cached: 10 cached`, and the log cited `.worktrees/01-1.31b`), so it was re-run forced. `pnpm install --frozen-lockfile` exit 0. `pnpm turbo run lint typecheck test build --force` exit 0: `Tasks: 10 successful`, `Cached: 0 cached`. depcruise: no violations (schema 189 modules, core 701, desktop 212). vitest: schema 141/141, desktop 224/224, core 1067 passed + 13 skipped (`test/media.integration.test.ts`, no `KINE_FFMPEG_DIR`). `bash scripts/guard.sh` exit 0: G1–G10 ok, `guards: PASS`. |
| V2 | Slice e2e | PASS | `KINE_TEST_MODE=1 pnpm --filter @kine/desktop build` exit 0, then `playwright test --reporter=line` gave **50 passed, 8 skipped (4.3m)**, exit 0. The skips are `media.spec.ts` ×2 (no `KINE_FFMPEG_DIR`) and `packaged.spec.ts` ×6 (no `KINE_PACKAGED_APP`). Re-run with ffmpeg provisioned and `KINE_FFMPEG_DIR` set: `media.spec.ts`, `thin-path.spec.ts`, `shot-card.spec.ts` and `overlay.spec.ts` gave **11 passed (1.7m)**, including the thin-path poster branch (`thin-path.spec.ts:265`). CI on HEAD, run 46130741978 (`ci`, `52731f3`): success. verify ok. macos-15 e2e 50 passed / 8 skipped and ffmpeg integration 72/72. windows-latest e2e 49 passed / 9 skipped and ffmpeg integration 72/72. `thin-path.spec.ts:192` passed on both runners, but without ffmpeg in the e2e step (D3). |
| V3 | Acceptance | PASS (NOT RUN items listed) | Per-task table below. |
| V4 | Drift | PASS, with divergences | D1–D9 below. The contract divergences are counted under V6. |
| V5 | Grounding | PASS | Model IDs appear in `src` only in `packages/core/src/providers/byteplus/models/seedance-2-5.ts:8`; the other hits are tests, fixtures and the fake provider (G4 ok). Manifest values trace to 06 row 12 / §3.1 (`06-model-manifests.md:20,129,139-142`). `sources[]` are the four 06 doc URLs (`seedance-2-5.ts:231-236`). `unverified[]` (`:237-246`) covers status, `prompt.maxChars`, seed, draft TTL, imageTransport, latency, `return_last_frame` and `execution_expires_after` (Q-1-6, DL-32). BytePlus fixtures are tagged 25 × `"production-observed 2026-11-28"` and 22 × `"docs, UNVERIFIED"` (Q-1-52). UNVERIFIED-dependent code has contract tests: MockAgent client/seedance/submitter suites, the CLI conformance suite, and the Windows `.cmd` wrapper (unit only, S2.1 Windows NOT RUN). Electron facts (Q-1-3) are proven by e2e: `vault.spec.ts:54` ("safeStorage async encryption is available") and `engine.spec.ts` (utilityProcess via `?modulePath`). The BtbN pin (`tooling/ffmpeg/provision.sh` tag, asset and SHA-256) matches Q-1-69. |
| V6 | Contract | **FAIL** | Tables: a scripted diff of the drizzle migrations against 02 §3/§4 finds no missing or extra columns for any of the 19 tables. The table set equals Q-1-17. Indexes equal 02 §5. Events: every 03 §2 slice-1 type plus `settings.updated` is registered, `z.strictObject` patches. Commands and queries: names match 03 §3/§4, including the rows added by rulings (`shell.openUrl`, `node.retry`, `script.versions`, `app.pickDirectory`). **Shape mismatches:** (a) `app.ping` returns `{pong:true, at}` (`packages/schema/src/queries/app.ts:7`), but 03 §4 says `{ok:true}` (`03-api-contract.md` table, added in `a2d1186` before the slice). (b) `llm.detect/test/openLogin/setPath` payloads have no `backend` (`packages/schema/src/commands/llm.ts:6-9`, non-strict `z.object`), but 03 §3 has `llm.detect {backend}` … `llm.setPath {backend, path}`. Plan 1.06 and Q-1-42 chose these shapes without a recorded conflict or spec edit. |
| V7 | Commits | PASS | All 41 task commit lines from the plan appear exactly once (1.06…1.39, incl. 1.08a/b, 1.15a/b, 1.21b, 1.22a, 1.29b). The other commits are wave-prep, `docs(plan|spec)` rulings, stubs, and named follow-ups (`fix(core): map kine error exceptions…`, `test(core): speed up event compaction test`, `ci: provision ffmpeg…`, `test(desktop): …` flake fixes), which kine-build-slice allows. `.githooks/commit-msg` over all 123 messages: 0 failures. One author; no trailers; a grep for co-authored/generated with/anthropic finds only the plan's own subject `feat(core): add claude code cli backend`. CI's commit check ran on HEAD with `BASE_SHA=b72cad2` (run 46130741978). |
| V8 | Rulings | PASS | Spot-checked in code; list below. Spec-changing answers have DL entries: DL-27…DL-39 present (`README.md`). DL-38 (Q-1-72/Q-1-88) and DL-39 (Q-1-87) were added in this range. The other spec-affecting rulings are recorded as fact-free spec edits (03 §2/§3/§4/§7, 05 §4, 08 §1–§3/§6, 09, 10 §5, 13 §14, 14 §5, 15 §1/§6). Q-1-18's 07 §3 wording (`settings`, not `kv`) is already in 07:51. |
| V9 | Open items | **FAIL** | The parking lot is complete: PL-12…PL-28 exist, incl. PL-14 (tray), PL-17, PL-19 (BtbN re-pin by 2026-12-10), PL-22…PL-28 (PL-28 = POSIX-only core suite, Q-1-117) (`docs/spec/PLAN.md:462-478`). **Stale markers this slice settled:** (1) `01-architecture.md:175` A-1 still says "Still open, for task 1.06: bundling the utilityProcess entry … and a non-empty sandboxed CJS preload". 1.06 proved both (`engine.spec.ts` 5/5; `window.kine` exposed by a non-empty sandboxed preload). (2) `01-architecture.md:52` says "availability in 45 specifically UNVERIFIED → unit + e2e in task 1.10". `vault.spec.ts:54` proves it on Electron 45.5.0 (mac local + CI). (3) `15-build-release.md:35` says "arm64 Macs … need at least an ad-hoc signature — UNVERIFIED here, task 1.35 checks on arm64". Release run 46113911291 mac-arm64 showed `codesign --verify --deep --strict` passing and the packaged app launching. Q-1-2's utility-process `.node` loading is proven by 1.06/1.10 e2e, but no spec line records it. The offline banner deferral to 3.22 appears only in the plan, not as a 14 §7 / PLAN open item. |
| V10 | Perf | PASS (warn-only budgets) | `pnpm --filter @kine/desktop e2e:perf`: 2 passed (38.9s), report `apps/desktop/test-results/perf/report.json`. Against 13 §10: open project → 500-node canvas **621 ms** (≤1500, ok); nodes re-rendered by one update **1** (=1, ok); pan frame p95 **18.6 ms**, pan DrawFrame p95 (CDP) **21.89 ms**, zoom p95 **18.5 ms**, all **over** 16.7 ms. These are warnings per 1.34 / Q-1-106; the gate comes with 3.21. The seed is deterministic (`seed.spec.ts:15` passed). `shot-card.spec.ts:234` ("one attempt update re-renders exactly one card") passed. `applyFrame` 200 ids: `apply-frame.test.ts` "budget: 200 changed ids" passed. Not measured in slice 1: overlay open <150 ms, scene open <300 ms, input latency, soak. perf.yml CI: NOT RUN (not on the default branch). |
| V11 | Clean workspace | PASS | `git worktree list`: the main checkout (`slice/01-thin-path` @ `52731f3`) plus `kine-desktop-studio-docs` (`docs/studio-home`, not this unit). `git branch --list 'task/*'`: empty. `git status --short`: empty after the run. |

## V3: acceptance per task

Unit-test evidence: every file named below exists and passed in the forced V1 run. e2e evidence is the local run (50/50 + 11/11 with ffmpeg) and CI run 46130741978.

- **1.06**: `client.test.ts` (correlation, 30 s timeout, port reset → pending rejected + resubscribe with last cursor). `engine.test.ts` ("answers app.ping…", invalid payload/envelope/unknown type → `invalid_request`, ">4 MB" rejected, "dependsOn order"). `engine-supervisor.test.ts` ("allows 3 restarts in 60 s and calls onFatal on the 4th", "never posts to a non-app origin"). `engine.spec.ts`: exactly three `window.kine` keys, ping within 5 s, kill → `onPortReset` → new ping with a new pid. Smoke 9/9. PASS.
- **1.07**: `migrate.test.ts` (empty → latest, second run no-op, `.bak-v<N>` keep 2, newer schema read-only). `app-db.module.test.ts`. Migration regeneration: `drizzle-kit generate` into a scratch copy of `migrations/app` gave "No schema changes" and `diff -r` was empty. app.db is created at engine start (`onboarding-cli.spec.ts:87`). PASS.
- **1.08a**: `stream-hub.test.ts` (≤250 ms batching, caller flush, replay without gap/dup, reset/compacted, volatile seq 0). `log.test.ts` (monotonic seq, listeners after commit, rollback publishes nothing). `sqlite-store.test.ts`. `events.test.ts`. PASS.
- **1.08b**: `app-stream.test.ts` (repeated commandId → same result, handler once, one event; concurrent duplicates; replay after restart; reconnect replay). `app-snapshot.test.ts`. No ciphertext (`credentials.test.ts` "list() exposes metadata only"). PASS.
- **1.09**: `apply-frame.test.ts` ("calls set exactly once per frame", identity kept, reset, progress routing, 200-id budget). The smoke CSP meta/header test passes on the built output. `pnpm dev` under the relaxed CSP: NOT RUN (manual). PASS.
- **1.10**: `secret-vault.test.ts` (unavailable → refuse, `shouldReEncrypt`). `host-rpc.test.ts` both sides. `external-links.test.ts`. `vault.spec.ts` 5/5: safeStorage async available on 45.5.0, saveKey returns last4 only and the key is absent from DOM/localStorage/store, two `KINE_USER_DATA` instances both launch, a second instance on the same userData quits. The Electron-ABI sqlite runs in the utilityProcess (all engine e2e). PASS.
- **1.11**: `detect.test.ts` (override → login shell → known paths, timeout fall-through, last line, 2.1.330 minimum). `probe.test.ts` (help fixture, `--max-turns` excluded, shorthand expansion). `node-process.test.ts`. `errors.test.ts` has the 30 codes. G3 ok. PASS.
- **1.12**: `env.test.ts` (DL-28 list deleted always, case-insensitive on win32, only `KINE_RUN_ID` added). `auth.test.ts` (exit 0/1, "never reads files under the Claude config dir"). Ping with `apiKeySource` ≠ none fails (`auth.ts:28-31` argv per Q-1-53). `login.test.ts`. `llm-commands.test.ts`. PASS.
- **1.13**: `onboarding-cli.spec.ts` 5/5 locally (Welcome + app.db; signed-in auto-advance; signed-out openLogin/Recheck/Skip; not-installed; unsupported version). On Windows the not-installed case skips by design (`:160`). PASS.
- **1.14**: `client.test.ts` (golden `GET /models`, Bearer, "no key in logs", key fetched once). `errors.test.ts`: one fixture per mapped code (31 error fixtures). PASS.
- **1.15a**: `test-key.test.ts` (200/401/403-overdue → valid/invalid/quota, events, `tested_at`). `app-commands.test.ts` (unknown/invalid keys rejected, `onboarding.complete`). `catalog.test.ts` ("availability flips…"). PASS.
- **1.15b**: `onboarding-providers.spec.ts:115` passed (key test, last4, defaults, storage + free space, first project, relaunch skips onboarding), local and CI mac+win. `steps.test.tsx`. PASS.
- **1.16**: `manifests.test.ts` (parses, self-consistent, headline values, `unverified[]`). `rules.test.ts` (SE-2 `set`, SE-3 block, SE-1). `catalog.test.ts` "catalog.models returns seedance-2.5 through the module and query". G4 ok. PASS.
- **1.17**: `service.test.ts` (folder tree, migrated project.db, registry row, hooks in tx). `lock.test.ts` (19 cases of 10 §9). `slug.test.ts`. `paths.test.ts` (escape/absolute/symlink rejected). `atomic.test.ts`. `project/schema.test.ts`. Project migration regeneration: no diff (same method as 1.07). PASS.
- **1.18**: `rename-trash.test.ts`. `home.spec.ts:72` "home: empty, create, rename, open, trash". PASS.
- **1.19**: `node.test.ts` (exhaustive transitions, idem_key dedupe, preparing → interrupted on open). `update.test.ts`. `canvas.spec.ts:78` (Script node visible, drag persists across relaunch). PASS.
- **1.20**: `script-commands.test.ts` (v001/v002 atomic with sha, edit v003, approve locks + scenes node, double approve → one, `locked` after approval, 4 MB). `script.spec.ts:81`. PASS.
- **1.21**: `runner.test.ts` (38 tests: llm_run rows, invalid → continue/fresh, capability missing, paused, interrupted never retried, concurrency 2). `llm-boundaries.test.ts` (vendor rule fixture). PASS.
- **1.21b**: conformance suite (`__conformance__/suite.ts:79-176`: success, invalid→valid via continue, invalid twice, signed out, limit, crash, cancel/timeout) run by both `claude-cli.test.ts` and `fake.test.ts`. `args.test.ts`, `run.test.ts`, `stream.test.ts`, `map-error.test.ts`. argv equals 08 §4 (`args.ts:19-40`). PASS.
- **1.22**: `script-extract.test.ts` (16 tests: scenes in order with fixed folders, film.md v1 + history 001, no dialogue rows, `missing[]` computed in code). `film.test.ts`, `order-key.test.ts`. `scenes.spec.ts` (fake claude). PASS.
- **1.22a**: `script-extract-chunks.test.ts` (120 scenes → 5 chunks ≤25; 30 headings one call; INT./EXT., I/E; Mara/MARA dedupe; recomputed `missing[]`; FIFO of 2; failed chunk 2 names it). PASS.
- **1.23**: `scene-commands.test.ts` (order keys, fixed folders, 04 §7 lock rules). `scenes.spec.ts:100,165`. PASS.
- **1.24**: `shot-commands.test.ts` (one shots node on repeat, shot+node+card in one tx, out-of-range duration refused). `shots.spec.ts:84`. PASS.
- **1.25**: `attempt.test.ts` (every state × event, fast-check properties). `generate.test.ts` (T01 + attempt waiting, one tx, listener sees committed rows). `take.test.ts`. PASS.
- **1.26**: `seedance.test.ts` "golden body for a text-only shot". `submitter.test.ts` (job row before HTTP, connect → waiting, reset after send → unknown, 4xx → failed, 5xx/2xx-no-id → unknown, no key in errors). PASS.
- **1.27**: `limiter.test.ts` (3 and 10 slots, 4K pool). `interval.test.ts` (20/30/10/4/15 s, ±10 %). `poller.test.ts` (one timer, batching). `flusher.test.ts` (last wins, one apply). `backoff.test.ts`. PASS.
- **1.28**: `download.test.ts` (37 tests: `.part` → verify → rename, sha, size mismatch retry, 206/200, non-https refused, expiry → lost, progress throttled). PASS.
- **1.29**: unit arg/queue tests. Integration with real ffmpeg: `KINE_FFMPEG_DIR=…/resources/ffmpeg/darwin-x64 vitest run test/media.integration.test.ts src/media` gave 5 files, 72/72 (H.264 proxy + aac + faststart, ProRes 1080p → 1280×720, 720p-class → 960, poster 640 px JPEG). `provision.sh darwin-x64` with `KINE_FFMPEG_DIR` laid out `bin/`+`lib/` and printed "relocatable: 9 Mach-O files … link only @rpath/@loader_path, /usr/lib, /System". CI mac/win ffmpeg step: 72/72. PASS.
- **1.29b**: `media.integration.test.ts:193,201,216` (no HW + no libvpx → `skipped_no_hw`, no row; forced-missing → VP9 if present, else none). `resolve.test.ts` (proxy → original fallback). `overlay.spec.ts:204` ("a take without a proxy plays the original"). Locally branch B (no libvpx); branch A is exercised only on CI builds that have libvpx. Mac VP9 timing NOT RUN. PASS.
- **1.30**: `media-protocol.test.ts` (13 cases: 200/206/416, malformed, cache headers). `resolve.test.ts` (prototype keys, symlink → permission_denied, not-ready base). `media.spec.ts` 2/2 with ffmpeg locally (206 seek, 404/403/416, no path leaked). "Windows via CI": NOT RUN (D3). PASS for mac.
- **1.31**: `GenerationCard.test.tsx` (every state), `player-pool.test.ts` (cap 4 LRU). `shot-card.spec.ts` 4/4 with ffmpeg (Submitted → Generating ticking → Ready with poster, hover plays the muted proxy, ≤4 players + one re-render, Needs check confirm). PASS.
- **1.32**: `take-detail.test.ts` (no absolute path/URL/key, recursive guard). `Overlay.test.tsx`. `overlay.spec.ts` 4/4 (Enter/double-click open, original toggle, Reveal, Esc). PASS.
- **1.33**: `recover.test.ts` (every state). `attempt-commands.test.ts` (n+1, unlimited, confirmUnknown). `recovery.spec.ts` (fail-401 → Retry → Ready; kill engine mid-generation → resumes and downloads; tx1/tx2 crash → unknown; drop-after-send → Needs check → Resubmit → Ready; fail-5xx → no auto-resubmit). PASS.
- **1.34**: `seed.spec.ts` (deterministic sha, 14 §8 counts). Perf spec prints all metrics (V10). perf.yml CI: NOT RUN. PASS.
- **1.35**: Release run 46113911291 (`acbdb4a`; no packaging-path file changed in `acbdb4a..HEAD`): mac-arm64, mac-x64 and win-x64 all success. `packaged.spec.ts` gave 6/6 on mac and 5 passed + 1 mac-only skip on win: icon/migrations/licenses/samples, bundled ffmpeg/ffprobe `-version`, fuses = release column, "release build has no test hooks", `codesign --verify --deep --strict`, app.db created + migrated. dmg+zip and NSIS built with SHA256SUMS. `draft-release` skipped (not a tag). Local package on this mac: not re-run (CI covers it). Clean-Mac Gatekeeper: NOT RUN. PASS.
- **1.36**: `thin-path.spec.ts:192` passed locally twice (without and with ffmpeg; the poster branch ran) and on CI macos-15 + windows-latest (poster branch skipped there, D3). `grep -rn "thinPath\|KINE_DEV_FLAGS" apps packages turbo.json` is empty. Full e2e green. Double Approve → one scenes node (`:228-237`). Provider drop → no failure → restore → Ready (`:254-263`). PASS.
- **1.37**: G1 negative check in a scratch export: appending `import 'electron';` to `packages/core/src/index.ts` gives `✗ G1 … guards: FAIL`. Fixture tests (`guard.test.ts`, `schema-boundaries.test.ts`, `renderer-boundaries.test.ts`) pass. The CI commit-message step runs (`ci.yml:39-47`). CI verify green. PASS.
- **1.38**: `ui.spec.ts` 5/5 (tokens defined once with spec values, body `rgb(28, 29, 28)`, color-scheme dark, frame + empty-state screenshot, primitives). `grep -rniE "prefers-color-scheme|light theme|theme toggle" apps/desktop/src` is empty. G10 negative check in the scratch export: a raw `#ff0000` in `ui/Button.module.css` gives `✗ G10: raw colour literal`. PASS.
- **1.39**: `ui.spec.ts:78` "Geist is bundled locally and the type scale renders at exact sizes". No `--font-size-` in `apps/desktop/src`. The woff2 is emitted as a file (`out/renderer/assets/geist-latin-wght-normal-*.woff2`) and no built CSS contains `data:font`. `resources/licenses/fonts/Geist-OFL.txt` is present. G10 negative check: `font-size: 13px` gives `✗ G10: literal font-size/line-height`. PASS.

## V8: rulings spot-checked (code refs)

| Rulings | Evidence |
|---|---|
| Q-1-17 / R-P1 | Tables per V6 |
| Q-1-18 | `tracker.latencyEwma` (`schema/settings.ts:37`, `tracker.module.ts:446-472`) |
| Q-1-20 | Manifest slots (`limiter.test.ts`) |
| Q-1-23 | `getRandomValues` ULID (`schema/ulid.ts:11`) |
| Q-1-25 / Q-1-26 | Hooks only under `__KINE_TEST_MODE__` (`main/index.ts:71`, `electron.vite.config.ts:27,41`); packaged "no test hooks" check. `KINE_TEST_BYTEPLUS_BASE_URL` / `KINE_TEST_PROJECTS_ROOT` are read only when `boot.testMode` (`byteplus.module.ts:48`, `pick-directory.ts:13`) |
| Q-1-4 | Host allow-list (`external-links.ts:4-6`) |
| Q-1-9 / Q-1-78 | Strip list (`claude-cli/env.ts:13-17`) |
| Q-1-53 | Ping argv (`auth.ts:28-31`) |
| Q-1-70 / Q-1-87 | Verbatim `cmd.exe`; DL-39 fail-fast (`run.ts:14-57`) |
| Q-1-76 | Fixed message (`secret-vault.ts:22`) |
| Q-1-79 | In-flight replay (`engine.ts:258`) |
| Q-1-81 | Gallery gated (`App.tsx:10`) |
| Q-1-89 | `__kineStore` test-only (`main.tsx:14`) |
| Q-1-93 | Script node seeded `ready` (`script-node.ts:19`) |
| Q-1-94 | `refreshUrl` (`download.ts:79,281`) |
| Q-1-97 | `nice -n 10` / `PRIORITY_BELOW_NORMAL` (`ffmpeg.ts:120,154`) |
| Q-1-98 | `LLM_RUN_STATUSES` (`runner.ts:45`) |
| Q-1-100 | Retry-After → waiting (`submitter.ts:89`) |
| Q-1-101 | `test-valid-*` (`server.mjs:25`) |
| Q-1-102 | Lazy editor (`ScriptNode.tsx:14`) |
| Q-1-107 | 404 only fatal (`tracker.module.ts:371`) |
| Q-1-108 | `ps -p … -o args=` (`runner.ts:147`) |
| Q-1-109 | No `publish` block (`electron-builder.yml:72`); `npmRebuild` false seen in the release log |
| Q-1-111 | `onSuccess` (`steps/define.ts:61`) |
| Q-1-114 | Headings (`script-extract-chunks.ts:11`); `runChunks` (`runner.ts:94`) |
| Q-1-116 | Layout constants (`layout.ts:7,10`) |
| Q-1-117 | Media-only Windows step (`ci.yml:88`) |
| Q-1-118 | `ready_to_generate` (`shot/create.ts:93`) |
| Q-1-120 | "This may charge twice" (`GenerationCard.tsx:342`) |
| Q-1-121 | Flag strings gone (grep) |
| P10-i | `no-store` (`media-protocol.ts:13`) |

## Divergences (V4)

- **D1** (V6): `app.ping` result `{pong:true, at}` (`schema/src/queries/app.ts:7`) vs 03 §4 `{ok:true}`. Plan 1.06 chose `{pong, at}` and nobody reported the conflict.
- **D2** (V6): `llm.detect/test/openLogin/setPath` take no `backend` field (`schema/src/commands/llm.ts:6-9`; also non-strict `z.object`, unlike every other command schema) vs 03 §3 `{backend}` / `{backend, path}`.
- **D3**: in CI the `build` job runs `pnpm turbo run build e2e` **before** the ffmpeg provisioning step (`ci.yml:73-88`), and the e2e step has no `KINE_FFMPEG_DIR`. As a result, `media.spec.ts` has never run in CI, so 1.30's "Windows via CI" is NOT RUN. The thin-path poster assertion (`thin-path.spec.ts:265-271`) is skipped on mac and win CI, so 1.36's "on mac & win" holds without media. The ledger flagged this at 1.30 ("wire after 1.29 provisioning") and it was not wired.
- **D4**: the Windows bundle ships `ffplay.exe` (release log `dist\win-unpacked\resources\ffmpeg\win32-x64\bin\ffplay.exe`). It is not needed by Kine and not in the P10-m layout `bin/{ffmpeg,ffprobe}`.
- **D5**: `app.snapshot` has no `update` field (03 §4 lists it; DL-30, task 9.10). This is acceptable as later-slice scope, but the 03 row does not say so.
- **D6**: Pan/zoom p95 is 18.5–21.9 ms against 16.7 ms on this Intel mac (warn-only, Q-1-106; gate at 3.21).
- **D7**: the badge shows "No takes" for a card without a take, a state 13 §4 does not list (`GenerationCard.tsx:165`). Harmless; no spec row.
- **D8**: the core unit suite does not run on Windows (Q-1-117, PL-28). Windows-only behaviour (`.cmd` wrapping, `taskkill`, `setPriority`) is unit-tested with fakes on POSIX only. S2.1 Windows is NOT RUN.
- **D9**: Screenshots `shot-card-ready.png` and `overlay-proxy.png` (viewed) follow 13 §14: dark token surfaces, accent primary buttons, success/danger badges, lucide icons, Geist. No light surfaces or raw colours were seen.

## What a human should look at

1. **V6**: rule on D1/D2. Either amend 03 §4 (`app.ping` → `{pong:true, at:number}`) and 03 §3 (`llm.*` take no `backend` in V1 with one backend), or change the schemas. A spec edit via kine-spec-change is the cheaper option.
2. **V9**: spec edits. Narrow or close `01-architecture.md:175` A-1 (1.06 proved the `?modulePath` engine entry and a non-empty sandboxed CJS preload). Drop the "availability in 45 … UNVERIFIED" clause at `01-architecture.md:52` (`vault.spec.ts:54`). Mark `15-build-release.md:35` arm64 ad-hoc launch as verified (release run 46113911291). Record that the Electron-ABI `better-sqlite3` loads in the utilityProcess (Q-1-2). Optionally add the 3.22 offline-banner deferral as an open item.
3. **D3**: move the ffmpeg provisioning ahead of `build e2e` in `ci.yml` and pass `KINE_FFMPEG_DIR` to e2e, so `media.spec.ts` and the thin-path poster run on mac and Windows CI.
4. **PL-19 deadline**: the BtbN daily pin `autobuild-2026-11-27-12-42` expires around 2026-12-11. Re-pin to the November month-end build.
5. perf.yml has never run; it needs `main` (or a `perf`-labelled PR) to trigger. Pan p95 overruns are recorded for the 3.21 gate.
6. Still NOT RUN for a human: PRE-RELEASE-S1 (BytePlus key), mac VP9 timing, Gatekeeper first launch, `pnpm dev` CSP launch.
