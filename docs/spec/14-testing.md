# 14 — Testing

## 1. Pyramid

| Layer | Tool | Scope | Runs |
|---|---|---|---|
| Unit | vitest | `@kine/core` domain, `@kine/schema` | every PR (ubuntu) |
| Contract | vitest + undici `MockAgent` + recorded fixtures | one suite per provider adapter, per model | every PR |
| Integration | vitest | engine with real SQLite (temp dir), fake `claude`, real ffmpeg | every PR (mac + win) |
| e2e | Playwright Electron | desktop app per slice scenario | every PR (mac + win) |
| Perf | Playwright + CDP on seeded 2-hour project | budgets from [13](13-ui.md#10-performance-budgets-checked-in-ci-14) | PR label `perf` + nightly |
| Soak | Playwright, 8 h | memory, leaks | nightly on a self-hosted macOS runner (DL-37); 30-min variant on hosted runners |

## 2. Unit (core)

| Area | Tests |
|---|---|
| State machines ([04](04-state-machines.md)) | Exhaustive transition table per machine (every state × event → expected state or error); fast-check property tests: no path reaches `ready` without `generating` (async) or `submitting` (sync); approved takes never mutate; recovery mapping is total |
| Node-first | Double command → one node; crash between insert and work → `interrupted` on open |
| Prompt formatter | Golden output per model for a fixed ShotSpec set; truncation priority respects `promptMaxChars`; reference token syntax per model |
| Manifest rules DSL | Each rule type; every shipped manifest passes zod + self-consistency (defaults satisfy rules) |
| Pre-flight | Each rule (ref counts, duration, missing character ref, unlocked look, missing identity, mutually exclusive modes, chain gate, prompt length) |
| Limiter / backoff | Concurrency per provider×model; RPM token bucket; `Retry-After` honored; jitter bounds |
| Adaptive interval | Fake clock: interval schedule across expected-finish phases; stops on terminal |
| Reconcile heuristics | Unknown submit: exact match (Kling `external_task_id`), single window candidate → auto-match, multiple → ask user |
| Events | seq monotonic; replay after N; compaction → `stream.reset`; volatile events never persisted; frame batching ≤ 250 ms |
| Commands | Idempotent replay via `command_log` returns same result, emits nothing |
| Migrations | Fixture DB at every previous schema version → migrate → zod-validate all JSON columns; backup file created |
| Storage | Atomic write, `.part` resume, path containment (no escape from project root) |

## 3. Schema tests

- zod round-trip for every entity, command, query, event.
- Every LLM step schema (`z.toJSONSchema`, `target: "draft-7"`, DL-67) is draft-07, has no root `$schema` after the claude-cli normalizer, and uses none of `oneOf`, `not`, `multipleOf` (unit test `steps/schemas.test.ts`). The real-CLI check (`claude -p --json-schema` over every step schema) ran once by hand on 2.1.332 (DL-67); it is not automated.
- Command/event catalogue snapshot test: breaking changes require a version note.

## 4. Contract tests (per adapter)

| Item | Decision |
|---|---|
| Transport mock | undici `MockAgent`; no network in CI |
| Fixtures | `packages/core/test/fixtures/<provider>/<model>/<scenario>.json` (request + response pairs) |
| Recorder | `KINE_RECORD=1 pnpm test:contract --provider byteplus` with a real key, run manually by a maintainer; writes fixtures after redaction |
| Redaction | Keys, `Authorization`, signatures, result URLs → `<URL>`, base64 payloads → `<B64:sha256>`, task IDs stable-hashed; recorder fails if any known secret pattern survives |
| Scenarios (each model where applicable) | submit ok · status transitions (queued→running→succeeded) · success result + usage · each mapped error code ([09](09-offline-errors.md)) · 429 with `Retry-After` · content rejection · auth invalid · quota · expired/lost URL · list/reconcile · cancel queued · draft → final (Seedance 2.5) |
| Request goldens | For each model manifest + representative params, the built request body must equal a golden JSON (catches param mix-ups between models, DL-07) |
| Live run | `KINE_LIVE_PROVIDERS=1` with `KINE_LIVE_<PROVIDER>_KEY`, `C/providers/<p>/live.test.ts`, owner-run, never in CI; writes redacted `live-*` fixtures |
| Freshness | Fixtures carry `recordedAt`; CI warns when > 90 days old |

## 5. LLM layer tests

**Backend conformance suite** (`core/llm/backends/__conformance__`): every backend runs the same scenarios against a fake transport (fake CLI or fake HTTP): success with structured output, invalid→valid retry (via `continue` or fresh run per `capabilities.sessions`), auth missing, usage limit with reset, timeout, cancel, capability missing (`vision=false` step rejected with `llm_capability_missing`). The step runner is tested once against a `FakeBackend` (in-memory) so steps never depend on a real backend. A new backend is mergeable only when the suite passes.

### `claude-cli` backend


Fake `claude` executable (`tooling/fake-claude`, Node script; `.cmd` shim on Windows) selected by `llm.setPath` in tests. Speaks stream-json (reads one user message on stdin, emits recorded NDJSON events from S2.7 fixtures) and honours `--session-id` / `--resume`. Emits recorded outputs by scenario env var:

| Scenario | Expected engine behavior |
|---|---|
| success with `structured_output` | run ok, zod-validated |
| invalid then valid | one retry via `--resume <same session-id>`, success |
| invalid twice | node `failed` with output attached |
| `Not logged in` | LLM paused, `llm.status` signed_out |
| usage limit with reset time | LLM paused with `resetAt` |
| process crash / SIGKILL | node `interrupted` |
| hang past timeout | killed, run `failed` with `llm_timeout`, node `failed` (retryable; 08 §6, 09 — Q-1-98) |
| argv assertions | flags exactly as [08](08-llm-backends.md); no secrets in argv/env additions |
| env assertions | every DL-28 variable (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_PROFILE`/federation, `CLAUDE_CODE_USE_BEDROCK/_VERTEX/_FOUNDRY`) always absent (no opt-in); `CLAUDE_CONFIG_DIR` only when set |
| user-config opt-in | `--safe-mode`/`--strict-mcp-config` absent only when `claude.inheritUserConfig` is on |

## 6. Media tests

- ffmpeg on tiny generated media (`-f lavfi -i testsrc2=size=640x360:rate=24 -t 2`), incl. ProRes 422/HQ encode and ProRes MOV decode → H.264 proxy (hardware encoder on mac/win runners; fallback path forced via flag).
- Poster and frame-sample extraction timestamps.
- EDL / FCPXML output validated against golden files (FCPXML additionally against DTD where available).
- `app-media://` handler: full GET, `Range: bytes=0-`, mid-range, suffix range, 416, 404 unknown id, 403 path escape.

## 7. e2e (Playwright Electron)

| Item | Decision |
|---|---|
| Launch | `_electron.launch({ args: [appPath], env })` from `playwright`; experimental, Electron ≥ v21. https://playwright.dev/docs/api/class-electron |
| Build | Test build with `EnableNodeCliInspectArguments` fuse **on** (launch times out if off, same page); release build keeps it off ([15](15-build-release.md)) |
| Fakes | Local fake provider HTTP server (base-URL override honored **only** when `KINE_TEST_MODE=1` compiled into test build) + fake `claude` |
| Isolation | Fresh `userData` and projects root per test via `KINE_USER_DATA` (also what keeps parallel builder worktrees apart, DL-22); no fixed ports |

| Scenario | Slice |
|---|---|
| Onboarding: CLI states (signed in / out / missing), key test valid/invalid | 1 |
| Thin path: paste script → scenes → one shot → Seedance 2.5 → take downloaded → proxy plays | 1 |
| Double "Continue" → single node | 1 |
| Offline: drop fake server → banner, no failures → restore → syncing, completes | 3 (connectivity monitor is task 3.10; slice 1's e2e only asserts no failures while the fake server is down; ruling 2026-11-28) |
| Crash recovery: kill engine mid-generating → relaunch → reconciles and downloads | 1 |
| Unknown submit: response dropped after send → "Needs check" → resubmit/abandon | 1 |
| Unknown submit: list reconcile → auto-match or user match | 3 |
| Sheets generate + lock + identity registration (fake asset library) | 2 |
| Shot split + prompts + batch drafts + finalize | 3 |
| Import ProRes MOV → proxy; export MP4/ProRes + EDL/FCPXML | 4 |
| Voice ref attached as audio reference | 5 |
| Strict chaining gate + last-frame chaining | 6 |
| Skills: rewrite vs append raw; versions recorded on take | 7 |
| Idea → synopsis → script | 8 |
| Each additional provider thin path (`apps/desktop/e2e/providers.spec.ts`: key save, key test and model pick for every listed provider; generation to a thumbnail only for BytePlus Seedance, the only `ModelAdapter`, Q-V15-3) | 9 |
| Window close → tray keeps job running → completes | 1 |

## Demo mode (DL-108)

Demo mode runs the whole workflow with zero credits and zero network use. It is for development, tests, tutorials and trying Kine before connecting providers.

| Item | Decision |
|---|---|
| Switch | Setting `app.mode: 'live' \| 'demo'` (default `live`); changing it restarts the engine |
| Workspace | `<userData>/demo/` holds its own `app.db`, films root and media; live data is never touched |
| LLM | Backend id `demo`: deterministic text from the step input, validated against each step's output schema |
| Provider | Provider id `demo`; models `demo-image`, `demo-video`, `demo-video-draft` (`demo: true`) |
| Media | A synthesizer writes placeholder images and clips with a visible **DEMO** mark; exports keep the mark |
| Jobs | Stateless: the job id encodes creation time and a latency seed; status is computed from the id, so a restarted engine resumes the same job |
| Faults | Scenarios (timeout, content filter, quota, unknown submit) set by a setting or a prompt directive such as `[demo:fault=quota]` |
| Keys | The vault is never read and no key is needed |

**Walkthrough (V11).** While V1 (the demo engine) is paused, one headless core test (`packages/core/src/walkthrough/walkthrough.test.ts`) runs every stage through engine commands with the in-process fake LLM backend (`createFakeBackend`), a fake vault and `media.import` of the fixture clip `tooling/fake-provider/media/clip.mp4` in place of generation. A network guard on `fetch`, `http(s).request/get` and `net.connect` asserts zero outbound requests. The manifest `packages/core/src/walkthrough/manifest.ts` lists every stage with the commands and queries it walks (`WALKTHROUGH`, `walkedTypes`, `walkedQueries`; the run's recorded queries must equal that set) and every other command, excluded with a reason (`EXCLUDED`: spend, provider, OS dialog, data destroyed or moved outside the run, and external process, a handler that calls `host.process.spawn`, which the rig has none of), checked against `discoverCommands()` and `STAGE_ORDER`. Behavior IDs DM-11 (walkthrough) and DM-12 (manifest) are unit tests, no behavior spec files. The demo-engine run replaces the imports when V1 lands.

**What it cannot prove:** image or video quality, prompt adherence, real provider latency, real limits or error text. Those stay with recorded contract fixtures ([§4](#4-contract-tests-per-adapter)) and the owner's pre-release live checks.

**Kept out of release paths:** demo uses in-process adapters, so it needs **no base-URL override**; the `KINE_TEST_MODE` override of §7 stays test-build only and is not compiled into a release build. The `demo` ids are registered only when `app.mode` is `demo`; a live-mode registry contains none.

**Zero-outbound-request assertion:** a test that starts the demo engine installs a network guard on the engine and main processes and asserts it saw zero outbound provider or Anthropic requests; any request fails the test.

## 8. Seeded 2-hour perf project

`tooling/seed` generates a deterministic project (fixed PRNG seed):

| Entity | Count |
|---|---|
| scenes | 120 |
| shots | 1,500 |
| takes | 4,500 |
| attempts | ~9,000 |
| subjects / looks | 60 / 150 |
| media | shared tiny placeholder video/image files hard-linked/copied per asset + per-asset posters (64 px) |

| Perf test | Measure | Gate |
|---|---|---|
| Pan/zoom | CDP tracing FPS during scripted pan/zoom on a 500-node canvas | p95 frame ≤ 16.7 ms |
| Single update | React Profiler commit count for one `attempt.updated` | exactly 1 card component |
| Frame apply | 100 simulated in-flight jobs emitting updates; time `applyFrame` for 200 ids | ≤ 4 ms |
| Input latency | Typing in form while 100 jobs update | < 50 ms |
| Open project | Launch → root canvas interactive | < 1.5 s |
| Overlay open | Timing | < 150 ms |
| Soak (nightly) | Renderer + engine memory after 8 h of simulated jobs | renderer < 1.5 GB, no monotonic growth in engine timers/listeners; run by `.github/workflows/soak.yml`, numbers in `apps/desktop/e2e/perf/budgets.ts` |

## 9. CI gating & policy

| Rule | Decision |
|---|---|
| Required on PR | lint, typecheck, unit, contract, integration, e2e (mac + win) |
| Perf | Required on PRs labelled `perf` and on `main` nightly; regression > 10% vs baseline fails |
| Flakes | A test that fails then passes on retry is tagged and tracked; > 2 flakes/week → quarantined with an issue; quarantine max 14 days |
| Coverage | `core/src/domain` ≥ 85% lines; `core` overall ≥ 75%; adapters: every manifest has request golden + every mapped error |
| Determinism | Fake clock in core tests; no real timers or network |
| Windows | The `@kine/core` unit suite runs on Windows CI (job `core-windows`); POSIX signal asserts are platform-aware |

## 10. Studio (Phase 3)

Unit, contract, e2e and perf coverage for the Studio is listed in [16 §11](16-studio.md#11-tests-14); the e2e scenarios run headless as core tests (`studio/scenarios.test.ts`: send, refine on/off and fallback, references and roles, filters and favorites, restart mid-generation), and the history budget is a core query benchmark (`queries/studio-history.bench.test.ts`) on 10,000 items seeded by `tooling/seed/studio.ts`. A `--studio 10000` option on the seeded perf generator (§8) is not built.

## 11. Evaluation harness (V10)

DL-120; source `docs/film-workflow/OPEN.md` Q-V10-1 … Q-V10-8. It measures the prompt alternatives the spec leaves as hypotheses. It never calls a provider and never reads a key (DL-50, the key rule in AGENTS); the real run is the owner's, in the app.

- **Cell.** One case × one setting = one project folder `<outDir>/<caseId>__<settingId>/`, built in-process by the engine's own commands. `prepareRun` (`packages/core/src/eval/harness.ts`) writes the cells and `<outDir>/plan.md` (cells, the steps the owner presses, the quote). `collectRun` reads each cell's `project.db` (`readReviewRecord` per `shot_video` take) into `<outDir>/results.md`.
- **Entry.** `packages/core/src/eval/cli.eval.ts`, run through `packages/core/vitest.eval.config.ts` by `tooling/eval/run.sh <prepare|collect|ci> <config.json>` (core needs Vite globs; plain Node cannot run it). `ci` = prepare + formatter previews (`formatShotPrompt`) + collect on a temp dir, run in `pnpm verify` by `packages/core/src/eval/harness.test.ts`. Other files: `config.ts`, `table.ts`, `cases/*.json` (3 cases, written fresh; `takesPerCell` default 2).
- **Real run.** The owner imports each cell (`project.import`) and presses Generate, Review (`take.review`) and Run checks (`take.runQc`); then runs `collect`. The harness never generates.
- **Budget.** The run config holds `cap {amount, unit}` and `prices {<modelId>: {amount, unit, source}}` (https source). Quote = (video takes per cell + look-sheet takes for cells with style in asset images) × price. `checkBudget` (`eval/budget.ts`) makes `prepare` refuse, before writing anything, on a missing price, differing units, a quote over the cap, or a `--confirm <amount>` that is not the quote. Prices are owner-supplied facts and are never added to `PRICE_FACTS` (`packages/core/src/quotes/quote.ts`, `quoteFor`).
- **Settings.** `EVAL_SETTINGS` (`eval/settings.ts`): `baseline` (all on), `style_assets_only`, `style_video_only`, `style_none`, `ownership_off`, `constants_off`; each differs from `baseline` in one switch group (`stylePolicy` or `promptSwitches`).
- **Hypotheses.** H1 style placement (DL-104 (4)); H2 ownership sentences; H3 constants block. H2 is reported "not measurable" while Generate sends no character refs (Q-V10-5, Q-V7-9), and its decision defaults to `defer`.
- **What a fake cannot prove.** As in Demo mode (DL-108): `ci` shows that cells build and previews differ by setting, not that a model follows the prompt; only the owner's real run measures that.
- **Report.** `docs/eval/README.md` (procedure) and `docs/eval/REPORT-TEMPLATE.md`; one decision line per hypothesis (keep / change default / defer); filled copies `docs/eval/<YYYY-MM-DD>-report.md`. A changed default needs a new DL row. Behavior ID namespace `EV`: unit tests only, no behavior spec files.

## Open items

| # | Item |
|---|---|
| T-1 | Whether hardware H.264 encoders are available on GitHub-hosted Windows runners (else proxy tests use fallback encoder). |
| T-2 | Resolved 2026-11-28: FCPXML 1.10 DTD (Apple, no redistribution license) is **not committed**; validation runs only when `KINE_FCPXML_DTD=<local path>` is set, else reported NOT RUN. |
| T-3 | Maintainer cadence for re-recording provider fixtures (costs real credits). |
