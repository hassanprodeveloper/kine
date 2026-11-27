# Slice 9 — More models + release hardening

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 9 (rows 9.01–9.13, `docs/spec/PLAN.md:363-387`).
Branch: `slice/09-more-models` · Base: `main` after slices 1–3 and Group B (4–8) are merged (planned against `9093a53`; the parent re-bases the plan at the refresh step) · Max parallel: 3 (pending K-5)
Task branches / worktrees: `task/09/<id>` at `.worktrees/09-<id>` (`scripts/guard.sh` G8 derives `docs/plans/slice-9.md` from `slice/09-…` / `task/09/…`, `scripts/guard.sh:56-58`).

## Goal

From `docs/spec/PLAN.md` § Slice 9 and the dependency table (`PLAN.md:72`, "9 | 3–8 (manifests/forms stable) | release"): the remaining 21 of the 24 V1 models (DL-03) become usable end to end — 4 more Seedance and 3 more Seedream manifests on the existing BytePlus adapters; new provider clients, adapters and manifests for OpenAI GPT Image (4), Google Gemini image (3), Kling (6, with batch polling, `external_task_id` reconcile and Kling elements as an identity with its own custom form) and MiniMax H3 (2, with list + time-window reconcile). Removed/deprecated models are detected and their cards flagged with a replacement offer. Models whose required facts cannot be confirmed from official provider docs are hidden (DL-36). The desktop app gains an update checker (public GitHub Releases, "Update available" + download link, no silent install, DL-30), data-honesty copy in the README and an About/licenses screen (third-party notices, ffmpeg source offer), a nightly 8-hour soak test, and a release checklist that includes the G-1 Anthropic legal review. The Script node gains a skill picker for `script.write` (9.15, from slice 8 Q-8-4). After a content-filter rejection Claude proposes a rewritten prompt the user can accept, edit and resubmit (9.16), and after a reject with a reason Claude proposes a film lesson that reaches `film.md` only when approved (9.17) (both from slice 3 Q-3-5). Slice e2e: "Each additional provider thin path" (`docs/spec/14-testing.md` §7).

## Global constraints

Decision log (verbatim, `docs/spec/README.md`):
- DL-02: No deprecated or shut-down model ships. Dropped: `gpt-image-2` (shutdown 2027-02-10), `gemini-3-pro-image-preview`, `gemini-3.1-flash-image-preview` (shut down 2026-06-25), all Kling 2.x (`kling-v2-6`, `kling-v2-5-turbo`, `kling-v2-1`), `seedance-1-5-pro-251215`.
- DL-03: **24 models**: 11 image + 13 video (see [06](06-model-manifests.md)). Added: `gemini-3-pro-image`, `gemini-3.1-flash-image`, `gemini-nano-banana-2.1`, `kling-4.0`, `kling-4.0-flash`, `kling-3.0-turbo`.
- DL-04: Draft mode only where the model has a native draft (Seedance 2.5 today). … Other models generate directly (no draft).
- DL-05: … Seedance requests reference `asset://<id>`, never the sheet image/URL. Without asset-library access, the user picks another provider for shots with characters.
- DL-07: Every option, limit and rule is per model in its manifest. The form shows only that model's fields; no shared "generic" option is shown for a model that lacks it.
- DL-08: The app follows each provider's documented limits (RPM, concurrency, refs, durations); user can lower, never raise above documented maximum unless provider docs say the limit depends on the account (then user sets it).
- DL-16: `n` variants = `n` takes, each with its own attempts.
- DL-17: Show provider-reported usage units (tokens, images, seconds) and cost only when returned. Never estimate.
- DL-18: Closing the last window keeps the engine running in tray/menu bar while jobs are in flight; Quit asks if jobs are in flight.
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs.
- DL-24: **pnpm 12** pinned via `packageManager: "pnpm@12.11.2"`.
- DL-30: No Apple Developer ID, no app stores. Installers (`.dmg`, `.zip`, `.exe` NSIS) are published on **public GitHub Releases** of the Kine repo (made public before the first release) and linked from the marketing site. macOS builds are **ad-hoc signed** with **hardened runtime off** and are **not notarized**; Windows builds are **unsigned**. Users see Gatekeeper / SmartScreen first-launch warnings. Updates (task 9.10): both platforms check the public GitHub Releases API and show "Update available" with a download link; **no silent install**. Human decision 2026-11-28.
- DL-32: No BytePlus key exists yet. Provider tasks are built on official docs plus evidence observed in the owner's production integration (private codebase, observed 2026-11-28). Values neither source confirms stay **UNVERIFIED** in the manifest's `unverified[]`. The S1 live re-runs (and the audio-ref / first-last-frame probes) become **pre-release checks** run when a key exists. Human decision 2026-11-28.
- DL-36: Every manifest fact must be confirmed from **official provider docs** (or a recorded contract fixture). A model with a required fact that cannot be confirmed is **hidden**; an unconfirmed optional capability (e.g. `seed`) ships **off**. Human decision 2026-11-28.
- DL-37: The 8 h soak runs nightly on a **self-hosted macOS runner**; a 30-minute variant runs on GitHub-hosted runners (hosted jobs are capped at 6 h, https://docs.github.com/en/actions/reference/limits). Human decision 2026-11-28.

AGENTS.md "Fixed architecture" + grounding (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events.
- Model IDs, limits and params live only in manifests (`packages/core/src/providers/*/models/`). UI and engine read them from there. (Enforced by `scripts/guard.sh` G4, `scripts/guard.sh:41-44`: regex covers `dreamina-seedance-`, `dola-seedream-`, `seedream-5-0-`, `gpt-image-2.`, `gemini-3(.1)?-(pro|flash)-image`, `gemini-nano-banana`, `MiniMax-H3`, `'kling-<digit|o1>`; allowed only under `providers/*/models/`, `*.test.*`, `*.spec.*`, `fixtures/`.)
- Anything not confirmed stays marked **UNVERIFIED** in the spec and gets a contract test or spike task before code depends on it.

Provider-layer rules every provider task obeys (`docs/spec/05-provider-layer.md`):
- "One `ProviderClient` instance per provider per engine. It gets the key through `SecretStore.get(provider, kind)` on demand and caches it in memory. Keys never leave the engine" (05 §1, `05-provider-layer.md:29`).
- "HTTP goes through `undici` with per-provider timeouts: connect 10 s; read 30 s for async-task submit and status; **180 s for sync image calls**" (05 §1, `:30`).
- "Every response passes through `mapError(raw) → KineError` (§2) before anything else sees it." "Before the request is sent, the client tags failures as `phase: 'before_send'` … or `'after_send'`." (`:31-32`). "Unknown codes map to `provider_error` and are logged with the provider code for triage." (`:126`)
- "Adapters are pure apart from `submit/getStatus/list/cancel` … One adapter class per **provider family** … parameterized by manifest. Model-specific quirks are manifest rules (§4.3), not `if (model === …)`." (05 §3, `:166`)
- Adding a model: "Add `core/src/providers/<provider>/models/<id>.ts` exporting a manifest (zod-validated in a unit test) … Add a contract fixture … No change to canvas, tracker, schema or store." (05 §11, `:375-380`)
- Contract tests: "undici `MockAgent`; no network in CI"; fixtures `packages/core/test/fixtures/<provider>/<model>/<scenario>.json`; "Request goldens: For each model manifest + representative params, the built request body must equal a golden JSON"; scenarios list; "Freshness: Fixtures carry `recordedAt`" (14 §4). Coverage: "adapters: every manifest has request golden + every mapped error" (14 §9).
- 06 intro: "Values marked **UNVERIFIED** go into `manifest.unverified[]` and must be confirmed by the named spike or contract test before the model is enabled by default. Facts were checked on 2026-11-27." (`06-model-manifests.md:3`)
- No provider keys in CI (15 §6). Live calls happen only in the named gates below, run by a maintainer with a key.

### Pre-build gates (parent, before the named tasks start)

| Gate | Before | What | Who |
|---|---|---|---|
| **GATE-R (refresh)** | 9.00–9.08b, 9.10a | 06's facts were checked 2026-11-27; slice 9 builds months later. Dispatch `kine-researcher` (`kine-external-facts`) to confirm **every** manifest fact from **official provider docs** (DL-36): model ID still listed and not deprecated/shut down (DL-02), limits, durations, resolutions, ratios, ref limits, prompt limits, param names/paths, endpoints, auth, status vocabulary, error codes; plus the Q-9-5 / Q-9-6 briefs (incl. the production-observed facts in Q-9-5 item 6, which must still be confirmed against official docs). Output per model: each **required** fact (Q-9-30) confirmed with URL, or not → that model is **hidden** (its manifest is not shipped; 06 records it as hidden with the reason); each optional capability confirmed or shipped **off** in `unverified[]`. Diffs → `kine-spec-change` (06/05/07, DL for drops) **before** the dependent task is dispatched; the task's Exact values are re-read from the updated spec. | parent → `kine-researcher`; human for DL changes |
| **GATE-C (contracts refresh)** | every task | `kine-build-slice` refresh: re-check every name under "Consumed contracts" against real code on `main` (slices 1–8 merged); pin real file paths where this plan says "pinned at refresh". | parent |
| **GATE-L-<provider> (live record)** | not blocking merge | Maintainer with a key runs the recorder (`KINE_RECORD=1 pnpm test:contract --provider <p>`, 14 §4) for `byteplus` (DL-32: pre-release check once a key exists), `openai`, `google`, `kling`, `minimax`; recorded fixtures replace synthetic ones. A recorded fixture counts as confirmation (DL-36): it can turn an optional capability on or un-hide a model, each via `kine-spec-change`. | human/maintainer |
| **GATE-CI** | 9.12, 9.14 acceptance on CI | Git remote + GitHub Actions available (K-4). Without it: 9.12 nightly runs and 9.14 Windows e2e are NOT RUN; code still merges on local tests. | human (K-4) |
| **GATE-RUNNER** | 9.12 nightly 8 h acceptance | The human registers a **self-hosted macOS runner** for the repo with the label `soak` (DL-37). Self-hosted job limit 5 days; `GITHUB_TOKEN` lasts ≤24 h (`docs/research/2026-11-28/Q-4-7-Q-9-8.md`, https://docs.github.com/en/actions/reference/limits). Without it the 8 h job queues and the 30-min hosted variant is the only run. | human |
| **GATE-PUBLIC** | 9.10a live check, first release | The Kine repo is public with at least one published release, and its `owner/repo` is set in root `package.json` `repository` (DL-30). Without it 9.10a is verified with the fake Releases server only. | human |
| **GATE-G1** | 9.13 sign-off | Human re-reads https://code.claude.com/docs/en/legal-and-compliance.md against Kine's model (README G-1). | human |

### Consumed contracts (from units not built yet; names exactly as in the spec — re-checked by GATE-C)

| Contract | Spec definition | Producing task |
|---|---|---|
| `ModelManifest`, `ParamSpec`, `Cond`, `Rule` zod schemas in `@kine/schema/manifest.ts` (fields `id, provider, providerModelId, endpoint, displayName, family, modality, status, shutdownDate, capabilities{durations, resolutions, aspectRatios, sizes, refs{images,videos,audios,elements,total,imageMaxBytes,requestMaxBytes,videoTransport,imageTransport}, frames, mutuallyExclusiveModes, nativeAudio, draft, seed, negativePrompt, prompt{maxChars,recommendedChars,refSyntax}, identity, variants, lastFrameOutput}, limits{rpm,concurrencyDefault,concurrencyMax,dependsOnAccount}, latency{baseSec,perOutputSec,byResolution}, params, rules, customForm, sources, unverified`) | `05-provider-layer.md:170-241` | 1.16 (`schema/manifest.ts`) |
| Catalog + manifest discovery by convention; queries `catalog.models` ("all manifests (+ availability per saved key)"), `catalog.modelForm {modelId, context}` | `03-api-contract.md:111-112`; DL-22 | 1.16 (`core/catalog.ts`) |
| `ModelAdapter` interface (`validate`, `formatPrompt`, `buildPayload`, `submit`, `getStatus`, `listForReconcile?`, `cancel?`, `extractResult`, `finalizeFromDraft?`), `ProviderStatus`, `ProviderResult`, `Mode` | `05-provider-layer.md:130-159` (`core/src/providers/types.ts`) | 1.26 |
| BytePlus `ProviderClient` + `mapError` pattern, test-key, base-URL override under `KINE_TEST_MODE=1` | 05 §1; 14 §7 "base-URL override honored **only** when `KINE_TEST_MODE=1`" | 1.14 (`core/providers/byteplus/client.ts`, `errors.ts`) |
| `SecretStore.get(provider, kind)` over host RPC | `01-architecture.md:122`; `05-provider-layer.md:29` | 1.10 |
| `provider.saveKey`, `provider.testKey`, `provider.removeKey`, `provider.updateSettings`, `provider.resume`; `provider_settings(provider, concurrency, account_tier, enabled)`; `provider.status` event | `03-api-contract.md:82`, `:66`; `02-domain-model.md:256` | 1.10, 1.15, 3.09, 3.11 |
| Limiter (provider×model slots + provider RPM bucket; lowering slots on Kling `1303` / BytePlus queued `QuotaExceeded`), poller per provider with batch status + token-bucket budget, backoff with `Retry-After` | `07-generation-tracker.md` §1, §3, §5, §7 | 1.27 (`core/tracker/*`) |
| Reconciler (unknown submits; Kling exact by `external_task_id`; BytePlus/MiniMax time-window heuristic) | 07 § Unknown submits (`07-generation-tracker.md:126-137`) | 3.12 (`core/tracker/reconcile.ts`) |
| Recovery on restart; provider pause/resume | 07 §11; 09 | 1.33 (`core/tracker/recover.ts`), 3.11 (`core/tracker/provider-state.ts`) |
| Seedance adapter (`SeedanceAdapter`, draft/finalize, audio refs, first/last frames) and `models/seedance-2-5.ts` | 05 §3, §10; 06 §3.1 | 1.16, 1.26, 3.05, 5.03, 6.02 (`core/providers/byteplus/seedance.ts`) |
| Seedream adapter (sync) and `models/seedream-5-5.ts` | 06 §2.2 | 2.05 (`core/providers/byteplus/seedream.ts`) |
| Prompt formatter `formatPrompt(spec, ctx)` with `refSyntax` `image_n_text` / `bracket_image_n` / `at_name` / `none` | `05-provider-layer.md:271-289` | 3.01 (`core/providers/format/*`) |
| Generation form rendered from manifest; custom forms keyed by `customForm` (`seedance-omni-refs`, `kling-elements`) under `desk/renderer/form/custom/` | `13-ui.md:101-114`; 05 §11 step 2 | 3.04 (`desk/renderer/form/*`) |
| `identity` table (`id, look_id, provider, kind, external_id, external_group_id, status, source_asset_id, error_json, created_at, updated_at`, UNIQUE(look_id, provider, kind)); `identity.updated` event; command `look.registerIdentity`; identity commands | `02-domain-model.md:89-101`; `03-api-contract.md:57`, `:86` | 2.02, 2.11 (`core/commands/identity/*`) |
| `look.panel_crops_json` ("front/back/headshot crop boxes on the sheet (for Kling elements, Gemini refs)") + crop helper | `02-domain-model.md:87` | 2.09 (`core/media/crops.ts`) |
| Reference assembly / auto-attach (`core/domain/refs.ts`), pre-flight (`core/domain/preflight.ts`) with `PF-ID-1`, `PF-MODEL` | 05 §7, §9 | 2.12, 2.13, 5.03, 6.02 |
| `ShotCardNode` (shot cards) and sheet card UI | 13 §4 | 1.31, 2.03, 6.01, 6.05 |
| app.db `settings` (key PK, value_json) — holds `model_health:<id>` (Q-9-2) and `updates.channel` (Q-9-7a); app.db has no `kv` table (02 §4) | `02-domain-model.md:255` | 1.07 |
| Packaging: `apps/desktop/electron-builder.yml`, `.github/workflows/release.yml` (mac dmg+zip ad-hoc signed, hardened runtime off, not notarized; win NSIS unsigned; draft GitHub release, DL-30) | PLAN 1.35; 15 §1; DL-30 | 1.35 |
| App version reaching the engine (main passes `app.getVersion()` at engine spawn) and an "open external link" path with an allow-list (PL-6, 12 §3) | `01-architecture.md:50`; PLAN PL-6 | 1.06, slice 1 (pinned at GATE-C) |
| Perf harness: `tooling/seed/*` (seeded 2-hour project), `apps/desktop/e2e/perf/*`, 100 in-flight simulation | PLAN 1.34, 3.21; 14 §8 | 1.34, 3.21 |
| Fake provider HTTP server + fake `claude` for e2e | 14 §7 | slice 1 (1.36) |
| Tray / in-flight job count and Quit confirmation in main | DL-18; `13-ui.md` §12 | slice 1 (task pinned at refresh) |
| Contract-test recorder `KINE_RECORD=1 pnpm test:contract --provider <p>` with redaction | 14 §4 | slice 1 (pinned at refresh; if absent, GATE-L stays manual) |

## Waves

Verified per `docs/process/parallel-work.md`: dependencies in earlier waves (or earlier slices); Owns pairwise disjoint per wave (each provider has its own folder; one file per manifest); one DB/manifest-schema owner per wave (9.00 in wave 1, nobody else edits `schema/manifest.ts`); hot files (deps, lockfile, root configs) only in wave-prep. PLAN rows 9.03, 9.04, 9.08, 9.09 and 9.10 are split (client vs adapter+manifests; core vs UI) and Tasks 9.00 (manifest contract), 9.14 (slice e2e) 9.15 (script.write skill picker, parent), 9.16 and 9.17 (`content.rewrite`, `lesson.propose`, parent) are added — Q-9-11, Q-9-12, Q-9-13, Q-9-25.

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| 1 | 9.00, 9.02, 9.03a, 9.04a, 9.05, 9.08a, 9.10a, 9.12 | GATE-R and GATE-C done. Cut `slice/09-more-models` from `main`. No new dependencies (DL-30 drops `electron-updater`, Q-9-31). | **Widest wave: 8 tasks, cap 3.** Dispatch order: 9.00 first (wave-2 contract), then 9.05, 9.03a, 9.04a, 9.08a, 9.02, 9.10a, 9.12. 9.00 is the only manifest-schema owner. Integrate in plan order. |
| 2 | 9.01, 9.03b, 9.04b, 9.06, 9.08b, 9.09a, 9.11 | none (no new deps; 9.11 uses Node built-ins only, Q-9-17) | 9.01 and 9.09a need 9.00; 9.03b/9.04b/9.06/9.08b need their client task. 9.11 owns `ci.yml`/`release.yml` edits (no wave-mate touches them, precedent Q-F-11). |
| 3 | 9.07, 9.09b, 9.10b, 9.15, 9.16, 9.17 | none | 9.07: Kling folder + `form/custom/KlingElements.tsx` + `core/domain/refs.ts` + preflight; 9.09b: `ShotCardNode.tsx` + card-flag UI; 9.10b: About channel toggle + `core/app/update-check.ts`; 9.15: `ScriptGenerateSlot.tsx` + its tests; 9.16: `content-rewrite` step + `FailedEditor.tsx` + `take.detail` + attempt-failure hook; 9.17: `lesson-propose` step + `lesson` commands + `take/reject.ts` + `LessonsPanel` + root-canvas mount (9.15–9.17 have no slice-9 dependency; placed here to keep waves 1–2 small). 6 tasks, cap 3: dispatch 9.07 first (critical chain), then 9.16, 9.17, 9.09b, 9.10b, 9.15. If GATE-C shows the renderer store registration is one central file, 9.09b (model-health slice) and 9.17 (`lessons` entity) would share it: the parent adds both registrations in wave-3 prep instead. If GATE-C shows 9.07's identity UI and 9.09b's sheet-card flag share one file, 9.09b moves to wave 4. |
| 4 | 9.13, 9.14 | none | 9.13 doc only; 9.14 slice e2e (owns fake-provider server extensions). |

Critical chain: 9.05 → 9.06 → 9.07 → 9.14.

## Answers & rulings

Class A (sourced) and B (rulings, binding for every task):

- Q-9-11 [B] (planner) PLAN rows too big for one commit → split: 9.03 → 9.03a (OpenAI client, errors, key test, models list) + 9.03b (adapter + 4 manifests); 9.04 → 9.04a/9.04b (same for Gemini); 9.08 → 9.08a/9.08b (MiniMax); 9.09 → 9.09a (core health) + 9.09b (card flag + Replace model UI); 9.10 → 9.10a (engine-side update checker + banner, DL-30) + 9.10b (beta channel toggle in About, needs 9.11's About screen). Kling is already split by PLAN (9.05 client/tasks/poller, 9.06 adapter + manifests, 9.07 elements). Mirrors slice 1 (1.14 client → 1.16 manifest → 1.26 adapter). Commit lines: `a` keeps a `feat(core): add <provider> client` line, `b` keeps PLAN's commit line. Cost if wrong: two commits instead of one per provider.
- Q-9-12 [B] (planner) Task **9.00** "Manifest contract for slice 9" is added in wave 1 because two wave-2 tasks need manifest-schema changes (9.01 resolution-scoped limits, Q-9-1; 9.09a `successor`, Q-9-2) and `schema/manifest.ts` must have one owner ("Contracts first", parallel-work). Both are now answered with a schema change (Q-9-1 → `limits.byResolution`, Q-9-2 → `successor`), so 9.00 stays. Cost if wrong: one extra commit.
- Q-9-13 [A] (planner) Slice 9 has no e2e row, but 14 §7 lists "Each additional provider thin path | 9" and the slice DoD requires "slice e2e on macOS + Windows CI" (`PLAN.md:21`). → Task **9.14** added (wave 4). Parent adds the row to PLAN.md § Slice 9 when committing this plan. Source: `docs/spec/14-testing.md` §7; `docs/spec/PLAN.md:21`.
- Q-9-14 [B → superseded in part by DL-36] (all provider tasks) **Unconfirmed facts.** An unconfirmed *optional* capability (count, option, `seed`, omni endpoint, `thinkingLevel`, quality tiers) ships **off** (ref count 0, option absent, `seed.supported=false`, endpoint unused) and its JSON path goes in `unverified[]`. An unconfirmed *required* fact (Q-9-30), e.g. Kling `settings.aspect_ratio` / `settings.duration` paths, means the model is **hidden** (DL-36): its manifest file is not created and its task drops it (recorded in 06 + the task report). Never invent a value to fill a gap. Cost if wrong: a model or capability added later by one manifest file / line + golden update.
- Q-9-15 [B] (all provider tasks) **Fixtures without a key.** Contract tests use hand-written response fixtures built only from shapes quoted in the spec (or in GATE-R research), stored at `packages/core/test/fixtures/<provider>/<model>/<scenario>.json` with `"recordedAt": null, "synthetic": true`. Request goldens are pure (adapter `buildPayload` output) and need no key. GATE-L replaces synthetic fixtures with recorded ones. A response field the spec does not quote is a class C question, never a guess. Cost if wrong: fixture rewrite at GATE-L.
- Q-9-16 [B] (all provider tasks) No vendor SDKs: every new client uses `undici` like the BytePlus client (05 §1 "HTTP goes through `undici`"). Each client honours the `KINE_TEST_MODE=1` base-URL override exactly as 1.14 does (14 §7). Provider poll configuration (batch size, status QPS budget) is declared in the provider folder and registered by convention the same way 1.27 registers BytePlus; if GATE-C finds 1.27 keeps it in a central list, the parent adds the Kling/MiniMax entries in wave-prep. Cost if wrong: one wave-prep commit.
- Q-9-17 [B] (Task 9.11) Third-party notices are generated by a Node script with no new dependency (`tooling/licenses/notices.mjs`, reads `license`/`licenses` fields and LICENSE files of production deps resolved from `apps/desktop`), writing `licenses/THIRD_PARTY_NOTICES.txt`; the same script with `--check` exits non-zero on GPL/AGPL (15 §8 "CI license check fails"). If GATE-R confirms `pnpm licenses list --prod --json` (Q-9-6 item 6), the script may consume that output instead. Cost if wrong: script rewrite, no product impact.
- Q-9-18 [B] (Task 9.07) Kling `element_name` (≤20 chars, 05 §8) = `<subject slug>_<look slug>` truncated to 20 chars, de-duplicated within the project with a numeric suffix; prompt token `@<element_name>` (05 §6 `at_name`). `frontal_image` = headshot crop, `refer_images` = 1–3 crops (front body, back) from `look.panel_crops_json` (05 §8). Cost if wrong: re-registration of elements created during development only.
- Q-9-19 [B] (Task 9.13) The release checklist enumerates every Open item across `docs/spec/*.md`, `README.md` G-items and `PLAN.md` PL-items with a "release blocker? (proposed)" column and evidence link; the human confirms the blocker set and signs G-1. The task cannot itself close blockers; its acceptance is "every item listed with status and owner, no blocker without owner". Cost if wrong: checklist edit.
- Q-9-20 [A] (Task 9.10a) Superseded by DL-30: no silent install; updates are "Update available" + download link on both platforms. 15 §4's `electron-updater` flow (install on quit) no longer applies. Source: DL-30.
- Q-9-21 [A] (Tasks 9.03b, 9.04b) Sync image providers: "Submit blocks until the image arrives. The limiter still counts it as a running job. A crash mid-request → `unknown` with no reconcile; the user confirms resubmit" (05 §3 table); OpenAI output "always `b64_json`" (06 §2.1); Gemini result "`inlineData` parts" (05 endpoints table); timeouts 180 s (05 §1). Source: cited lines.
- Q-9-22 [B] (Task 9.06) Kling endpoint selection follows 06 §3.2 literally: "no image refs → `/text-to-video/{m}`; first or first+last frame only → `/image-to-video/{m}`; elements or reference images/video → `/omni-video/{m}` (3.0-omni, o1; 4.0/4.0-flash omni UNVERIFIED)", plus KL-8 ("I2V on 3.0: ≤3 elements") meaning kling-3.0 sends elements on `/image-to-video/kling-3.0`. Manifest `endpoint` stores the default path (`/text-to-video/{providerModelId}` for 3.0/3.0-turbo/4.0/4.0-flash, `/omni-video/{providerModelId}` for 3.0-omni/o1); the adapter derives the mode path from the request mode. 4.0/4.0-flash omni disabled per Q-9-14. If GATE-R finds 3.0-omni/o1 lack text-to-video, the adapter always uses omni for them. Cost if wrong: adapter table + goldens.

Parent answers 2026-11-28 (binding):

- Q-9-1 [B] (asked by Task 9.01, 9.00) Seedance 2.0 at 4K ("SE-7 | 4K → limiter concurrency 1, RPM 15 | set | 2.0", 06 §3.1; 07 §5 "Seedance 2.0 @ 4K | **1** | 1 | 15 RPM"); the manifest schema has one `limits` object per model and `Rule.set` covers params only (05 §4.1, §4.3).
  → (a): add optional `limits.byResolution: Record<string, {rpm: number|null, concurrencyMax: number}>` to `ModelManifest`; the limiter gives jobs whose resolution has an entry their own provider×model×resolution slot pool and RPM bucket with those caps. Limits stay in manifests (DL-07, DL-08). Task 9.00 owns the schema + limiter change; 9.01 fills `seedance-2.0`'s `byResolution['4k'] = {rpm: 15, concurrencyMax: 1}`. Parent records the spec change (05 §4.1, 07 §5). Source: parent ruling 2026-11-28. Applies to: 9.00, 9.01. Cost if wrong: low.
- Q-9-2 [B] (asked by Task 9.09a/b) Model retirement (09 §4 `successor` missing from 05 §4.1; no flag carrier; MiniMax 2069 mapping conflict).
  → (a) with one change: app.db has no `kv` table (02 §4), so per-model health is stored in app.db **`settings`** (key PK, value_json; `02-domain-model.md:255`) under key `model_health:<manifestId>`, value `{state: 'ok'|'retired'|'not_enabled', shutdownDate: string|null, source: string, checkedAt: number}`. Manifest gains `successor: z.string().nullable()` (Task 9.00). Health is exposed as a `health` field on `catalog.models` and an app-stream event `catalog.updated {modelId, health}`; the renderer derives the card flag from the card's model + health (no project.db migration). MiniMax `2069` and OpenAI models past their `shutdown_date` map to **`model_unavailable`** (09 wording wins over 05 for retirement); `model_not_enabled` keeps meaning "not activated". Checks run on key test and every 24 h while the engine runs. Parent edits 05 §2/§4.1, 09 §4 and the 03 event catalogue. Source: parent ruling 2026-11-28. Applies to: 9.00, 9.03a, 9.08a, 9.09a, 9.09b. Cost if wrong: low.
- Q-9-3 [B] (asked by Tasks 9.03b, 9.04b, 9.06, 9.08b) Concurrency defaults conflict (06 §1 vs 07 §5).
  → (a): `limits.concurrencyDefault` = 07 §5 "Default slots" (OpenAI 3, Gemini 3, Kling 3, MiniMax 10; Seedream 4; Seedance tier 3/10); `limits.concurrencyMax` = the documented maximum (DL-08): MiniMax 30, Seedream 16; `null` + `dependsOnAccount: true` where the docs say account-dependent (OpenAI tier IPM, Gemini user-set, Kling resource pack). Parent fixes 06 §1 text. Source: parent ruling 2026-11-28. Applies to: 9.03b, 9.04b, 9.05, 9.06, 9.08b. Cost if wrong: low (user can raise to the documented max).
- Q-9-5 [B] (GATE-R research list; asked by Tasks 9.03a–9.08b) → Not researched at planning time: GATE-R at the slice-9 refresh does it (facts researched now would be stale by then). The list below is the GATE-R brief for `kine-researcher`, from the official pages already cited in 05/06/07; each answer enters 05/06/07 with its URL via `kine-spec-change` before the dependent task starts; anything still unclear stays UNVERIFIED under Q-9-14. Source: parent ruling 2026-11-28. Applies to: 9.01–9.08b.
  1. All providers: each 06 §1 model ID still listed, not deprecated (DL-02), limits unchanged (re-verify every row 1–24 except 5 and 12, which slices 1/2 own).
  2. OpenAI: `/images/edits` JSON body shape for `images[]` items (`image_url` data URL vs multipart), `usage` field names, `quality` `xhigh`/`max` on 2.6 (M-6), IPM for 2.6 and 2.5-flare (M-6), error `code`/`type` strings for org-not-verified 403 and `moderation_blocked`, `GET /v1/models` item field `shutdown_date` format, which model(s) the deprecation notices name `gpt-image-2.6-sunburst` as successor for (feeds `successor`, Q-9-2).
  3. Gemini: request part shape for inline images (`inlineData {mimeType, data}` vs snake_case), response `candidates[].content.parts[].inlineData`, `finishReason`/`blockReason` locations, `thinkingLevel` path (M-7), seed (M-7), inline request size cap (05 §7 UNVERIFIED), IPM per tier, exact error strings (P-6), Interactions API vs `generateContent` (P-3 — confirm `generateContent` still supported).
  4. Kling: request body for each endpoint (prompt field, first/last frame fields, `refer_image`/element items), `settings.aspect_ratio`/`settings.duration` paths (06 UNVERIFIED), `GET /tasks?task_ids=` and `?external_task_ids=` response shape and status strings (06 says `submitted, processing, succeeded, failed`; 05 §8 says elements poll "until `succeed`"), base64 image acceptance (P-4), duplicate `external_task_id` behaviour (T-3), elements endpoint path (`/v1/general/advanced-custom-elements` vs the new API's non-`/v1` paths) and get-element path, 4.0/4.0-flash endpoints/omni/ref split/prompt limit/audio param (M-3), 3.0-turbo elements and I2V audio (M-4), whether result download needs headers (results "hotlink-protected", 06 §3.2), `GET /account/costs` response, whether 3.0-omni/o1 accept text-only on `/omni-video`.
  5. MiniMax: V2 create body (content item roles for first/last frame, `reference_image`/`reference_video`/`reference_audio`, text item), query/list response shape and status strings, list `page_size` max (T-2, M-5), result URL TTL (M-5), H3-Max RPM/in-flight (M-5), whether `GET /v2/query/video_generation?page_size=1` is free (05 §1 UNVERIFIED).
  6. **Production-observed, confirm against official docs** (owner production integration, 2026-11-28; DL-32; per DL-36 official docs still decide visibility): Seedance IDs `dreamina-seedance-2-5-flash-261115`, `dreamina-seedance-2-0-260128`, `dreamina-seedance-2-0-fast-260128`, `dreamina-seedance-2-0-mini-260615` in production (they match 06 rows 13–16); native draft only on 2.5 (and the DL-02-dropped `seedance-1-5-pro-251215`), not on 2.5 Flash or 2.0 (matches DL-04; production finalizes 2.5 at `1080p` only while 06 lists `1080p`/`4k` — slice 3's concern, report it); MiniMax `POST /v2/video_generation`, content items `{type:'text'}`, `{type:'image_url', image_url:{url}, role:'first_frame'|'last_frame'|'reference_image'}`, `{type:'video_url', …, role:'reference_video'}`, `{type:'audio_url', …, role:'reference_audio'}`, poll status `succeeded|success` → `task.content.url`, `failed|cancelled|expired` → `task.error{code,message}`, error codes `1026` / `1027`; Kling in production uses **JWT HS256 auth** (AK/SK) with `/v1/videos/image2video`, `/v1/videos/text2video`, `/v1/videos/omni-video`, `model_name` in the body and `data.task_status` `succeed` — this **conflicts** with 05 §1 / 06 §3.2 (new API, Bearer API key, `/text-to-video/{model}` paths, "legacy AK/SK JWT is **not used**"): GATE-R must establish from official docs which API the 06 models are served on; if the official docs require the legacy API or AK/SK for any of them, that is class D (spec change to 05 §1 and 9.05); OpenAI `POST /v1/images/generations` (JSON) and `/v1/images/edits` (production sends **multipart** `image[]` parts, vs 05 §7 data-URL JSON), response `data[].b64_json`; Gemini `generateContent` with `generationConfig.imageConfig.imageSize` (production sends lowercase `1k|2k|4k` vs 06 `1K|2K|4K`, and `responseModalities: ['TEXT','IMAGE']` vs 06 `['IMAGE']`); production still uses the DL-02-dropped `*-preview` Gemini IDs, so the non-preview IDs in 06 rows 9–11 must be confirmed as GA from official docs or those models are hidden.
- Q-9-6 [B] (asked by Tasks 9.10a/b, 9.11) → Researched at GATE-R, like Q-9-5. GATE-R brief (updated for DL-30): (1) GitHub REST API for releases of a public repo: `GET /repos/{owner}/{repo}/releases/latest` and `GET /repos/{owner}/{repo}/releases` (fields `tag_name`, `name`, `html_url`, `prerelease`, `draft`, `published_at`, `assets[].browser_download_url`), whether `latest` excludes prereleases and drafts, unauthenticated rate limit and its headers, required `Accept` / `X-GitHub-Api-Version` / `User-Agent` headers; (2) pnpm 12 `pnpm licenses list --prod --json` availability and output shape. `electron-updater`, `crossOriginHeaders`, channel files and update signature checks are no longer needed (DL-30). Source: parent rulings 2026-11-28. Applies to: 9.10a, 9.10b, 9.11.
- Q-9-25 [A] (parent, from slice 8 Q-8-4; narrowed 2026-11-28 to match 08 §9) New Task **9.15** — skill picker **only** on the `script.write` step (tag `script`), mounted in the Script node's generate slot, using slice 7's `skill.select {projectId, nodeId, stepId, skills|null}` (parent ruling on Q-7-1) and `StepSkillPicker`. `idea.expand` gets no skills: 08 §9 lists only "idea fields" (`08-llm-backends.md:351`), while `script.write` gets "idea + synopsis + acts, skills" (`:352`). No `STEP_SKILL_TAGS` change, no spec change. Parent adds PLAN rows 9.00, 9.14, 9.15. Source: parent messages 2026-11-28; `docs/plans/slice-8.md` Q-8-4. Applies to: 9.15.

- Q-9-27 [A] (parent, from slice 3 Q-3-5) Tasks **9.16 `content.rewrite`** and **9.17 `lesson.propose`** are added: both steps are defined in the spec but no PLAN row builds them. `08-llm-backends.md:285` "`content.rewrite` | after `content_rejected` | none | 3 | medium | `{spec: ShotSpec, prompt, changeNote}`"; `08:287` "`lesson.propose` | after reject with reason | none | 2 | low | `{lesson: string \| null}`"; `08:361` context "content.rewrite | ShotSpec, provider rejection message | —"; `08:344` "Lessons | `lesson.propose` → `lesson(status=proposed)`; appended only on `lesson.approve`"; `09-offline-errors.md:175` "Content rejection | If CLI ready: Claude step `content.rewrite` proposes a rewritten prompt shown as a diff; user accepts/edits then retries. Never auto-submitted."; `09:87` `content_rejected` user action "accept/edit Claude rewrite → Retry"; `02-domain-model.md:241` "`lesson` | id, take_id, text, status (`proposed`\|`approved`\|`dismissed`) | Lessons → film.md only when approved"; `03-api-contract.md:98` "`context` | `filmContext.update`, `lesson.approve`, `lesson.dismiss`"; PRD `docs/PRD.md:376` "Lessons learned from rejected takes are added only when the user approves, so the file doesn't bloat." The `lesson` table is created complete by 1.17 (slice 1 Q-1-17 / R-P1; `docs/plans/slice-2.md` C3). Parent adds PLAN rows 9.16, 9.17. Source: parent message 2026-11-28. Applies to: 9.16, 9.17.
- Q-9-28 [B] (Task 9.16) `content.rewrite` plumbing the spec leaves open:
  - **Trigger:** automatically, once per attempt that ends `failed` with `content_rejected` (not `real_person_detected`, whose action is identity/provider, 09:88), only when the default LLM backend's `llm.status` is `signed_in` ("If CLI ready", 09:175). Also when the take used `prompt_override`. Never in autopilot's submit path: the result is never submitted automatically (09:175), autopilot included.
  - **Link:** project `kv` key `contentRewrite:<attemptId>` = `llmRunId` (project.db `kv` exists, created by 1.17; app.db has none). `take.detail` gains `contentRewrite?: {attemptId, runId, status, output?}` for the latest failed attempt.
  - **Accept:** no new command. "Use rewrite" fills the overlay's failed-state editor (3.20b `FailedEditor`) with `output.spec` and `output.prompt` (as the final-prompt override) and shows `changeNote` and a line diff of old vs new prompt; the user edits and presses **Submit with changes** (`attempt.retry {changes}`, 03:93). "Dismiss" hides it (kv value set to `dismissed`).
  - **Rerun:** none in V1 (if the run fails, the overlay shows the run error; the user edits by hand). Cost if wrong: one command later.
  - The `take.detail` field addition is recorded in 03 by the parent (same pattern as Q-9-2). Cost if wrong: low.
- Q-9-29 [B] (Task 9.17) `lesson.propose` plumbing the spec leaves open:
  - **Trigger:** after `take.reject` with a reason (08:287), when the default backend is `signed_in`; otherwise skipped silently. One run per rejected take.
  - **Context** (08 §9 has no row for this step): ShotSpec, reject reason + note, the current "Lessons" section of `context/film.md` (so it does not repeat a lesson); instruction: propose one general, reusable rule for this film, or `null` when the rejection is specific to this take. No images, tools none, max turns 2, effort low (08:287).
  - **Output:** non-null `lesson` → insert `lesson(id, take_id, text, status='proposed')`; null → nothing.
  - **Read path / events:** new persisted event `lesson.upserted {id, take_id, text, status}` (new per-entity event file, R-P11 convention) and `project.snapshot` gains `lessons` (status `proposed`) via a new snapshot contributor file; recorded in 03 by the parent.
  - **Commands:** `lesson.approve {lessonId}` appends `- <text>` to the "Lessons" section of `film.md` through 2.14's `writeFilmContext(markdown, 'user')` (new `film_context_rev`, history file) and sets status `approved`; `lesson.dismiss {lessonId}` sets `dismissed`. Both reject non-`proposed` lessons with `invalid_request`. Edits to `lesson` text before approval: none in V1.
  - **UI:** a `LessonsPanel` in the film-context area lists proposed lessons with Approve / Dismiss; mounted next to `FilmContextReview` (2.14) on the root canvas. Cost if wrong: low (UI placement, one event).

Human decisions 2026-11-28 (relayed by the parent; binding):

- Q-9-4 [D] → **DL-36**: "Confirm everything from provider official docs and if any model is not confirmed from official resources then hide those models." GATE-R confirms every manifest fact from official provider docs (or a recorded fixture); a model with any **required** fact not confirmable is **hidden** (not shipped, not listed); an unconfirmed optional capability ships **off**. Applies to: all provider tasks, 9.00, 9.09a. Source: human 2026-11-28, DL-36.
- Q-9-7 [D] → **DL-30**: releases on the **public GitHub repo's Releases** (repo made public before the first release); updates are **notify + download link** on both platforms (no silent install; mac ad-hoc signed, hardened runtime off, no notarization; Windows unsigned). 9.10a becomes an update checker (GitHub Releases API, semver compare, "Update available" + link; beta = include prereleases); `electron-updater` is dropped. Applies to: 9.10a, 9.10b, 9.11, 9.13. Source: human 2026-11-28, DL-30.
- Q-9-8 [D] → **DL-37**: self-hosted macOS runner for the nightly 8 h soak + a 30-minute GitHub-hosted variant (PRs labelled `perf` and nightly). 9.12 owns the workflow; the human registers the runner (GATE-RUNNER); `GITHUB_TOKEN` ≤24 h. Applies to: 9.12, 9.13. Source: human 2026-11-28, DL-37; `docs/research/2026-11-28/Q-4-7-Q-9-8.md`.

Rulings that follow from them:

- Q-9-30 [B] (DL-36; all provider tasks, 9.00) **Required vs optional manifest facts.** Required (unconfirmed → model hidden): `providerModelId` and its GA/not-deprecated status; endpoint path(s) the model is submitted on; auth scheme; every param the provider requires to submit (name, payload path, allowed values: durations, resolutions/sizes, ratios); prompt length limit **or** an official statement that only a recommendation exists (then `prompt.recommendedChars` = the recommendation and `maxChars` = the same value with severity warn — cost if wrong: one rule severity); ref-count limits for every reference kind the manifest enables; status vocabulary and result field of the provider; documented concurrency/RPM **or** an official "depends on account/tier" statement (then `null` + `dependsOnAccount`). Optional (unconfirmed → off, listed in `unverified[]`): `seed`, extra quality tiers, `thinkingLevel`, omni / element / reference endpoints beyond the base mode, native-audio param, last-frame output, latency seeds (06 §4 placeholders by design), per-tier IPM when concurrency is confirmed. 9.00 encodes this split as `OPTIONAL_UNVERIFIED_PATHS` in `@kine/schema/manifest.ts`, and a manifest whose `unverified[]` contains any other path **fails validation** (so a hidden model can never ship by accident). Cost if wrong: a list edit + re-run of manifest tests.
- Q-9-31 [B] (DL-30; Tasks 9.10a/b) **Update checker plumbing.** The check runs in the **engine** (`packages/core/src/app/update-check.ts`): HTTP via `undici` like every engine call (05 §1), so main stays free (01 §2 table: main does no HTTP to providers). Source `GET https://api.github.com/repos/<owner>/<repo>/releases` (exact endpoint, fields and headers from Q-9-6 item 1); `<owner>/<repo>` parsed from root `package.json` `repository` (GATE-PUBLIC). The app version reaches the engine at spawn from main (`app.getVersion()`, consumed contract). Compare with a local semver comparator (`packages/core/src/app/semver.ts`, SemVer 2.0 precedence incl. prerelease identifiers; no new dependency). Drafts are ignored; prereleases are considered only when app setting `updates.channel` = `beta` (default `latest`). Schedule: at engine start and every 6 h (cadence kept from 15 §4). Result → app-stream event `app.updateAvailable {version, url, prerelease, publishedAt}` and the same object on `app.snapshot` (`update`); the renderer shows a dismissible "Update available — v<x>" banner whose button opens the release `html_url` through the existing open-external path (allow-list gains `https://github.com/<owner>/<repo>/releases/`). Failures (offline, rate-limited) are silent and retried at the next tick; no user data is sent (only the GitHub request). 9.10b's toggle writes `updates.channel` via `settings.update`; the engine checker reads the setting directly, so **no new host RPC**. The parent records the event + snapshot field in 03 and replaces 15 §4. Cost if wrong: low (event rename / checker move).

## Tasks

### Task 9.00 — Manifest contract for slice 9 (resolution-scoped limits, successor, DL-36 visibility)

- **Implements:** contract prerequisite for 9.01–9.09a (Q-9-12). `06-model-manifests.md` §3.1 "SE-7 | 4K → limiter concurrency 1, RPM 15 | set | 2.0"; `07-generation-tracker.md` §5 "Seedance 2.0 @ 4K | **1** | 1 | 15 RPM"; `09-offline-errors.md` §4 "'Replace model' opens form prefilled with the manifest's `successor` (if any)"; DL-36 "A model with a required fact that cannot be confirmed is **hidden**; an unconfirmed optional capability (e.g. `seed`) ships **off**."
- **Exact values:** `limits.byResolution?: Record<string, {rpm: number|null, concurrencyMax: number}>` (optional; Q-9-1); `successor: z.string().nullable().default(null)` (Q-9-2; existing manifests need no edit); `OPTIONAL_UNVERIFIED_PATHS` = the optional list of Q-9-30 (`capabilities.seed`, `capabilities.refs.*` of non-base modes, `capabilities.lastFrameOutput`, `capabilities.nativeAudio`, `latency.*`, `limits.rpm` when `dependsOnAccount`, `params.<key>` for optional params such as `quality`, `thinkingLevel`) — `ModelManifest` refinement: every `unverified[]` entry must match one of them, else validation fails ("required fact unconfirmed: model must be hidden", DL-36). No model values — those land in the manifests. Starts after the parent's spec changes for Q-9-1/Q-9-2/DL-36 are on the slice branch.
- **Interfaces:** extends `ModelManifest` (`@kine/schema/manifest.ts`); limiter slot key becomes provider×model×(resolution bucket when `byResolution[resolution]` exists); catalog boot check: a manifest failing the DL-36 refinement is a build/test failure, never silently hidden at runtime (hidden models are simply not shipped, Q-9-14).
- **Depends on:** 1.16, 1.27 merged on `main`; parent's spec changes (05 §4.1, 07 §5, 06 intro for DL-36).
- **Owns:** `packages/schema/src/manifest.ts`, `packages/schema/src/manifest.test.ts`, the limiter file(s) under `packages/core/src/tracker/` that compute slot keys (pinned at GATE-C, e.g. `core/tracker/limiter.ts` + its test), the catalog manifest-validation test (pinned at GATE-C, e.g. `core/catalog.test.ts`); existing manifests only if their current `unverified[]` entries fail the new refinement (then GATE-R decides: confirm, turn off, or hide — reported, not guessed).
- **Needs deps:** none.
- **Files:** Owns + read `docs/spec/05-provider-layer.md` §4, `07` §5, DL-36.
- **Steps:** (1) failing zod round-trip tests for `byResolution` and `successor` (optional, absent = old behaviour); (2) failing refinement tests: `unverified: ['capabilities.seed']` passes, `unverified: ['capabilities.durations']` or `['providerModelId']` fails with the DL-36 message; (3) implement; (4) failing limiter test (fake clock): two 4K jobs on a model with `byResolution['4k'].concurrencyMax=1` → second waits, 720p jobs unaffected; RPM bucket 15 for the 4K bucket; (5) implement; (6) every manifest already on `main` validates (`seedance-2.5`'s `seed` entry is optional → passes).
- **Acceptance:** existing manifests validate unchanged (or a GATE-R report explains each that does not); limiter enforces `byResolution` caps separately; a manifest with an unconfirmed required fact cannot pass `pnpm verify`; no model ID literal outside manifests (G4).
- **Test:** `pnpm --filter @kine/schema test`, `pnpm --filter @kine/core test -- tracker catalog`; `pnpm verify` green.
- **Review:** full (tracker + schema contract).
- **Commit:** `feat(core): add resolution-scoped limits, model successor and visibility checks to manifests`
- **Known questions:** Q-9-1, Q-9-2, Q-9-12, Q-9-30, DL-36.

### Task 9.01 — Remaining Seedance manifests (2.5 flash, 2.0, 2.0 fast, 2.0 mini)

- **Implements:** `06-model-manifests.md` §3.1 and §1 rows 13–16; "Adding a model" (05 §11).
- **Spec rows read (GATE-R):** 06 §1 rows 13–16; §3.1 common params table, rules SE-1…SE-9, per-manifest table; §4 "Seedance 2.x | 60 | 8 | 480p 0.5 · 720p 1 · 1080p 1.8 · 4k 3.5"; 07 §5 Seedance rows; 05 §2 BytePlus rows. Sources: https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/seedance-2-5 · https://docs.byteplus.com/en/docs/modelark/model-list · https://docs.byteplus.com/en/docs/modelark/video-generation-tutorial.
- **Exact values (06, checked 2026-11-27; re-read after GATE-R):**

  | Manifest | providerModelId | Durations | Resolutions | Refs img/vid/aud | Limits |
  |---|---|---|---|---|---|
  | `seedance-2.5-flash` | `dreamina-seedance-2-5-flash-261115` | 4–30 / auto | 480p, 720p | 10/5/5 | RPM 180/600; conc 3/10 |
  | `seedance-2.0` | `dreamina-seedance-2-0-260128` | 4–15 / auto | 480p, 720p, 1080p, 4k | 9/3/3 | same; 4K: RPM 15, conc 1 |
  | `seedance-2.0-fast` | `dreamina-seedance-2-0-fast-260128` | 4–15 / auto | 480p, 720p | 9/3/3 | same |
  | `seedance-2.0-mini` | `dreamina-seedance-2-0-mini-260615` | 4–15 / auto | 480p, 720p | 9/3/3 | same |

  All: endpoint `/contents/generations/tasks`; ratios `21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive`; frames first ✓ / last ✓; audio optional (default on, `generate_audio` true); draft none (DL-04); seed off (`seed.supported=false`, P-5); identity `byteplus_asset`; prompt max UNVERIFIED (use the same `prompt` values and `unverified` entry as `seedance-2-5.ts`); `return_last_frame` fixed true; `watermark` fixed false; `output_format` (mp4, mov) **2.5 series only** → present on 2.5-flash only; `omni_reference_task_type` (auto, reference) 2.5 series only → 2.5-flash only; `execution_expires_after` int 3600–259200 default 172800 (all, advanced); `draft` param absent (2.5 only). Rules: SE-1 all; SE-2 "2.5: frame modes require `ratio = adaptive`" → 2.5-flash only; SE-4 "Audio refs require ≥1 image or video ref" → 2.0 series; SE-5 video refs 2–30 s total ≤30 s (2.5) / 2–15 s total ≤15 s (2.0), ≤200 MB; SE-6 audio wav/mp3 ≤15 MB each 2–30 s (2.5) / 2–15 s (2.0); SE-7 4K → conc 1 / RPM 15 on 2.0 (encoded per Q-9-1); SE-8 image ratio 0.4–2.5, sides 300–6000 px, <30 MB, body ≤64 MB; SE-9 PF-ID-1 warn. Custom form `seedance-omni-refs`. `limits.dependsOnAccount` = true (tier individual 3 / enterprise 10, 06 §1 note). Latency seed per §4 above. Sources array = the four URLs above.
- **Interfaces:** four `ModelManifest` exports consumed by the existing `SeedanceAdapter` (1.26/3.05/5.03/6.02); no adapter change. SE-5/SE-6 durations encoded exactly as `seedance-2-5.ts` encodes them (Q-9-23 below if 1.16 did not).
- **Depends on:** 9.00 (`limits.byResolution`; `seedance-2.0` sets `byResolution: {'4k': {rpm: 15, concurrencyMax: 1}}`, Q-9-1), GATE-R rows above.
- **Owns:** `packages/core/src/providers/byteplus/models/seedance-2-5-flash.ts`, `seedance-2-0.ts`, `seedance-2-0-fast.ts`, `seedance-2-0-mini.ts` (file naming follows `seedance-2-5.ts`), one test per manifest `…/models/seedance-2-5-flash.test.ts` etc., fixtures `packages/core/test/fixtures/byteplus/<manifest-id>/*.json` (request goldens + synthetic responses, Q-9-15).
- **Needs deps:** none.
- **Files:** Owns + read `core/providers/byteplus/seedance.ts`, `models/seedance-2-5.ts`.
- **Steps:** (1) failing test per manifest: zod-valid, defaults satisfy rules (14 §2 "every shipped manifest passes zod + self-consistency"), catalog lists it; (2) write manifests; (3) request goldens per manifest: text-only, first_last (2.0: ratio free; 2.5-flash: ratio adaptive), references with audio (2.0: audio-only → SE-4 block), 4K on 2.0 → limiter bucket per 9.00; (4) contract scenarios from 14 §4 that differ by model (model-not-open `ModelNotOpen` → `model_not_enabled`).
- **Acceptance:** "Per-model limits/rules incl. 4K concurrency 1" (PLAN); every manifest has a request golden; `catalog.models` returns all five Seedance models; no `draft`/`output_format`/`omni_reference_task_type` on 2.0 series (DL-07 golden).
- **Test:** `pnpm --filter @kine/core test -- providers/byteplus`; `pnpm verify`.
- **Review:** full (provider adapters/manifests).
- **Commit:** `feat: add remaining seedance models`
- **Known questions:** Q-9-1, Q-9-4, Q-9-14, Q-9-15. (Q-9-23 [B]: if `seedance-2-5.ts` does not encode SE-5/SE-6 ref-media durations, 9.01 encodes them the same way the 5.03 pre-flight reads them — pinned at GATE-C; cost if wrong: manifest edit.)

### Task 9.02 — Remaining Seedream manifests (5.0 pro, 5.0 lite, 5.0 flash)

- **Implements:** `06-model-manifests.md` §2.2 and §1 rows 6–8.
- **Spec rows read (GATE-R):** 06 §1 rows 6–8; §2.2 param table + rules SD-1, SD-2; §4 "Sync image | 20 … 4K ×2"; 07 §5 Seedream row. Sources: https://docs.byteplus.com/en/docs/modelark/image-generation-api · https://docs.byteplus.com/en/docs/modelark/model-list.
- **Exact values:**

  | Manifest | providerModelId | Sizes | Refs | Notes |
  |---|---|---|---|---|
  | `seedream-5.0-pro` | `dola-seedream-5-0-pro-260628` | 1K, 1.5K, 2K, custom (921,600–4,624,220 px) | 10 | `background` auto/opaque/transparent, default opaque |
  | `seedream-5.0-flash` | `dola-seedream-5-0-flash-260915` | same as 5.0 pro | 10 | `background` as pro |
  | `seedream-5.0-lite` | `seedream-5-0-260128` | 2K, 3K, 4K, custom (3,686,400–16,777,216 px) | 14 (in+out ≤15) | no `background`; `sequential_image_generation` fixed `disabled` (V1) |

  All: endpoint `/images/generations` (sync); `size` default 2K (pro, flash), lite `2048x2048` → project aspect; `output_format` png/jpeg default png; `watermark` default **false**; `response_format` fixed `url`; seed none (SD-2); 500 IPM (`ModelAccountIpmRateLimitExceeded`); concurrency default 4, max 16 (07 §5); prompt max UNVERIFIED → same `prompt` values + `unverified` entry as `seedream-5-5.ts`; identity none; `variants.max` as `seedream-5-5.ts`.
- **Interfaces:** manifests for the existing Seedream adapter (2.05). No adapter change; if lite's in+out ≤15 rule cannot be expressed in the DSL, ask (NEEDS_CONTEXT) rather than branch on model.
- **Depends on:** 2.05; GATE-R.
- **Owns:** `packages/core/src/providers/byteplus/models/seedream-5-0-pro.ts`, `seedream-5-0-flash.ts`, `seedream-5-0-lite.ts`, their `*.test.ts`, fixtures `packages/core/test/fixtures/byteplus/seedream-5.0-{pro,flash,lite}/*`.
- **Needs deps:** none.
- **Steps:** failing manifest tests (zod, self-consistency, catalog) → manifests → request goldens (default, custom size at range edges, 10/14 refs, `background` absent on lite) → SD-1 block at 11 (15 on lite) refs.
- **Acceptance:** three manifests in `catalog.models`; goldens show `watermark:false`, `response_format:"url"`; lite has no `background`.
- **Test:** `pnpm --filter @kine/core test -- providers/byteplus`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat: add remaining seedream models`
- **Known questions:** Q-9-4, Q-9-14, Q-9-15.

### Task 9.03a — OpenAI client, error map and key test

- **Implements:** 05 §1 OpenAI row; 05 §2 OpenAI rows; 06 §2.1 "Boot check: if `GET /v1/models` returns a `shutdown_date` for an ID, the model is marked `deprecated` with that date (PF-MODEL)".
- **Spec rows read (GATE-R):** 05 §1 (`05-provider-layer.md:24`), §2 (`:111-116`), endpoints table (`:43`); 06 §2.1 sources: https://developers.openai.com/api/docs/models · https://developers.openai.com/api/reference/resources/images/methods/generate · …/edit · https://developers.openai.com/api/docs/guides/image-generation · https://developers.openai.com/api/docs/deprecations · https://developers.openai.com/api/reference/resources/models/methods/list · https://developers.openai.com/api/docs/guides/error-codes.
- **Exact values:** base `https://api.openai.com/v1`; auth `Authorization: Bearer <API key>`; test-key `GET /models` (also returns `shutdown_date`); timeouts connect 10 s, read 180 s (sync image). Error map: 401 → `auth_invalid`; 429 `credit_balance_exhausted`, `*_spend_limit_exceeded`, `organization_usage_limit_exceeded`, type `insufficient_quota` → `quota_exhausted`; 429 "Rate limit reached…", `slow_down` → `rate_limited`; 503 `server_is_overloaded` → `provider_overloaded`; other 5xx → `provider_error`; `moderation_blocked` (type `image_generation_user_error`) → `content_rejected`; 403 org not verified → `permission_denied` ("verify the organization"); a request for a model past its `shutdown_date` → `model_unavailable` (Q-9-2); unknown → `provider_error`. Exact string fields per Q-9-5 item 2.
- **Interfaces:** `OpenAiClient` (`request`, `testKey`, `listModels(): {id, shutdownDate?}[]`), `mapOpenAiError(raw): KineError`; registered as the `openai` provider client by convention (Q-9-16).
- **Depends on:** 1.10, 1.14 (pattern); GATE-R item 2.
- **Owns:** `packages/core/src/providers/openai/client.ts`, `errors.ts`, `client.test.ts`, `errors.test.ts`, fixtures `packages/core/test/fixtures/openai/_client/*.json`.
- **Needs deps:** none.
- **Steps:** failing contract tests (MockAgent) for test-key ok/401/429-quota/429-rate/403-org/503, `before_send` vs `after_send` tagging, `Retry-After` passthrough, `listModels` parsing `shutdown_date` → mapper → client.
- **Acceptance:** each mapped error has a fixture; key never appears in logs/errors (scrubber test as in 1.14); base-URL override only with `KINE_TEST_MODE=1`.
- **Test:** `pnpm --filter @kine/core test -- providers/openai`; `pnpm verify`.
- **Review:** full (keys, provider adapter).
- **Commit:** `feat(core): add openai client`
- **Known questions:** Q-9-2, Q-9-5, Q-9-15, Q-9-16.

### Task 9.03b — OpenAI GPT Image adapter + 4 manifests

- **Implements:** 06 §2.1; PLAN "generations/edits sync; no seed; moderation mapping".
- **Spec rows read (GATE-R):** 06 §1 rows 1–4; §2.1 param table, rules OA-1…OA-3, manifest extras; 05 §7 OpenAI transport (`05-provider-layer.md:309`); 07 §5 OpenAI row; 06 §4 sync image latency.
- **Exact values:** manifests `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare`, `gpt-image-2.5-sunburst` (snapshot `-2026-09-08`, IPM 20/150/250 Build/Launch/Grow), `gpt-image-2.5-flare` (snapshot `-2026-09-08`); providerModelId = manifest id (06 §1). Params: `size` enum auto, 1024x1024, 1536x1024, 1024x1536, custom (default from project aspect, 16:9 → custom 2560x1440 capped by OA-3); `quality` low, medium, high, auto (+ `xhigh`, `max` on 2.5 only; 2.6 UNVERIFIED → omitted per Q-9-14) default auto; `complexity` low/medium/high default high; `n` 1–10 default 1 (each output = one take, DL-16); `output_format` png/jpeg/webp default png; `background` auto/opaque/transparent default opaque (transparent needs png/webp); `moderation` auto/low default auto. Rules: OA-1 refs > 0 → `/images/edits` with `images[]` (1–16); OA-2 no seed (`seed.supported=false`); OA-3 custom size: both edges multiples of 16, ratio 1:3–3:1, ≤3840 per edge, 655,360–8,294,400 px; >2560×1440 experimental (warn). Refs 16/0/0/0; prompt max 32,000; refSyntax `none`; negativePrompt `none`; identity none; imageTransport `data_uri` (data URL ≤20,971,520 chars); output `b64_json`; usage input/output tokens (shown raw, DL-17); latency base 20 (OpenAI ≤120) ×2 at 4K; `concurrencyDefault` 3, `concurrencyMax` null, `dependsOnAccount` true (Q-9-3: "tier IPM-derived", 07 §5); RPM/IPM per tier → `limits.rpm` null (2.5-sunburst IPM 20/150/250 by tier recorded in help text only).
- **Interfaces:** `GptImageAdapter implements ModelAdapter` (`mode: 'sync'`); OA-3 arithmetic lives in the adapter's family-level `validate()` (applies to all four, no model branch).
- **Depends on:** 9.03a; 3.01 formatter (`none` refSyntax); GATE-R.
- **Owns:** `packages/core/src/providers/openai/gpt-image.ts`, `gpt-image.test.ts`, `packages/core/src/providers/openai/models/gpt-image-2-6-sunburst.ts`, `gpt-image-2-6-flare.ts`, `gpt-image-2-5-sunburst.ts`, `gpt-image-2-5-flare.ts` (+ one `*.test.ts` each), fixtures `packages/core/test/fixtures/openai/<manifest-id>/*`.
- **Needs deps:** none.
- **Steps:** failing manifest tests → manifests → failing goldens (generations text-only; edits with 3 refs; custom 2560x1440; `n=4` → 4 takes) → adapter → contract scenarios (success b64 + usage, moderation → `content_rejected`, 403 org, quota, 429 Retry-After, timeout after send → `unknown`, crash mid-request → `unknown` always-ask per 07 Unknown submits).
- **Acceptance:** "generations/edits sync; no seed; moderation mapping" (PLAN); overlay never shows a seed for these models (OA-2, via `seed.supported=false`).
- **Test:** `pnpm --filter @kine/core test -- providers/openai`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat: add openai gpt image models`
- **Known questions:** Q-9-3, Q-9-4, Q-9-5, Q-9-14, Q-9-21.

### Task 9.04a — Gemini client, error/safety map and key test

- **Implements:** 05 §1 Gemini row; 05 §2 Gemini rows; decision "Gemini uses `generateContent`" (05 `:50`).
- **Spec rows read (GATE-R):** 05 `:25`, `:44`, `:117-126`; P-3, P-6. Sources: https://aistudio.google.com/api-reference/models · https://aistudio.google.com/api-reference/generate-content · https://aistudio.google.com/docs/api-errors · https://aistudio.google.com/docs/deprecations.
- **Exact values:** base `https://generativelanguage.googleapis.com/v1beta`; auth header `x-goog-api-key: <key>`; test-key `GET /models`; timeouts connect 10 s, read 180 s. Error map: 429 `rate_limit_exceeded`/`too_many_requests` (legacy `RESOURCE_EXHAUSTED`) → `rate_limited`; 429 `quota_exceeded` (daily) → `quota_exhausted`; 400 `failed_precondition` (billing) → `quota_exhausted`; 400 `invalid_request`/`INVALID_ARGUMENT` → `invalid_request`; 403 `permission_denied` → `permission_denied`; 503 → `provider_overloaded`; 504 → `timeout`; `finishReason` ∈ SAFETY, PROHIBITED_CONTENT, IMAGE_SAFETY, IMAGE_PROHIBITED_CONTENT, IMAGE_RECITATION, or `blockReason` set → `content_rejected`; `finishReason` NO_IMAGE / IMAGE_OTHER → `provider_error` (auto ≤1, UNVERIFIED that a retry helps). Exact strings UNVERIFIED (P-6) → fixtures synthetic until GATE-L.
- **Interfaces:** `GeminiClient` (`request`, `testKey`), `mapGeminiError(raw)`, `mapGeminiFinish(response)`; the API key header must be redacted in any recorded fixture and log (12 §5).
- **Depends on:** 1.10, 1.14; GATE-R item 3.
- **Owns:** `packages/core/src/providers/google/client.ts`, `errors.ts`, `client.test.ts`, `errors.test.ts`, fixtures `packages/core/test/fixtures/google/_client/*`.
- **Needs deps:** none.
- **Steps:** failing contract tests for every mapped row + header redaction → mapper → client.
- **Acceptance:** each row of 05 §2 Gemini has a fixture; `x-goog-api-key` value never in fixtures/logs.
- **Test:** `pnpm --filter @kine/core test -- providers/google`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat(core): add gemini client`
- **Known questions:** Q-9-5, Q-9-15, Q-9-16.

### Task 9.04b — Gemini image adapter + 3 manifests

- **Implements:** 06 §2.3; PLAN "generateContent; imageConfig; safety mapping".
- **Spec rows read (GATE-R):** 06 §1 rows 9–11; §2.3; 05 §7 Gemini transport; 07 §5 Gemini row; M-7. Sources: https://aistudio.google.com/docs/models · https://aistudio.google.com/docs/image-generation · https://aistudio.google.com/api-reference/generate-content · https://aistudio.google.com/docs/rate-limits.
- **Exact values:** manifests `gemini-3-pro-image`, `gemini-3.1-flash-image`, `gemini-nano-banana-2.1` (providerModelId = id); endpoint `/models/{providerModelId}:generateContent` (sync). `aspectRatio` (`generationConfig.imageConfig.aspectRatio`): 1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9; plus 1:4, 4:1, 1:8, 8:1 on 3.1 Flash and 2.1 only; default project aspect. `imageSize` (`generationConfig.imageConfig.imageSize`): 1K, 2K, 4K; `512` only on 3.1 Flash; 2.1 has no 512; default 2K. `thinkingLevel` path UNVERIFIED → param omitted (Q-9-14), listed in `unverified`. Fixed `responseModalities: ['IMAGE']`. Rules GM-1 ref slots (3 Pro: ≤6 object + ≤5 character + ≤3 style; 3.1 Flash / 2.1: ≤10 object + ≤4 character; character refs use headshot crops, 05 §7); GM-2 total ≤14. Seed UNVERIFIED → `seed.supported=false`. Prompt max UNVERIFIED (65,536 input tokens on 3 Pro; 131,072 tokens on 3.1 Flash) → `unverified`; refSyntax `none`; imageTransport `inline`; identity none; usage includes `usageMetadata.thoughtsTokenCount` (shown raw); SynthID noted in displayName help only if the form has a help slot. `concurrencyDefault` 3, `concurrencyMax` null, `dependsOnAccount` true (Q-9-3; 07 §5 "user-set"); RPM UNVERIFIED → `rpm` null.
- **Interfaces:** `GeminiImageAdapter implements ModelAdapter` (`mode: 'sync'`); GM-1 slot assignment uses ref roles (character → character slot, prop/location → object, style → style) — role-to-slot mapping is adapter family code, slot counts are manifest data.
- **Depends on:** 9.04a; 2.09 (headshot crops); GATE-R.
- **Owns:** `packages/core/src/providers/google/gemini-image.ts`, `gemini-image.test.ts`, `packages/core/src/providers/google/models/gemini-3-pro-image.ts`, `gemini-3-1-flash-image.ts`, `gemini-nano-banana-2-1.ts` (+ tests), fixtures `packages/core/test/fixtures/google/<manifest-id>/*`.
- **Needs deps:** none.
- **Steps:** failing manifest tests → manifests → goldens (text-only 16:9 2K; 5 character + 6 object refs on 3 Pro; 512 on 3.1 Flash; 1:8 rejected on 3 Pro) → adapter → contract scenarios (success inline image + usage, each safety finishReason, NO_IMAGE auto ≤1).
- **Acceptance:** PLAN; per-model option lists differ exactly as 06 §2.3 (DL-07 goldens).
- **Test:** `pnpm --filter @kine/core test -- providers/google`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat: add gemini image models`
- **Known questions:** Q-9-3, Q-9-4, Q-9-5, Q-9-14, Q-9-21.

### Task 9.05 — Kling client + batch poller

- **Implements:** 05 §1 Kling row; 05 endpoints Kling row; 05 §2 Kling rows; 07 §2 Kling row, §3 budget/batching, §5 Kling row, Unknown submits Kling row; T-3, P-4.
- **Spec rows read (GATE-R):** `05-provider-layer.md:22`, `:41`, `:94-103`; `07-generation-tracker.md` §2, §3, §5, `:132`. Sources: https://kling.ai/document-api/api/get-started/authentication · https://kling.ai/document-api/api/assets/account-usage · https://kling.ai/document-api/api/get-started/error-codes · https://kling.ai/document-api/api/get-started/concurrency-rules · https://kling.ai/document-api/api/video/3-0-omni/video-omni.
- **Exact values:** base `https://api-singapore.klingai.com`; auth `Authorization: Bearer <API key>` (legacy AK/SK JWT **not used**); test-key `GET /account/costs` (≤1 QPS). Status batch `GET /tasks?task_ids=a,b` (batch size 50 ids, budget ≤2 QPS, "query calls use no concurrency"); reconcile `GET /tasks?external_task_ids=<idem_key>` — exact; "Not found after 2 checks 30 s apart → safe to resubmit automatically … the same `idem_key` is reused on resubmit" (07). No cancel endpoint. Statuses `submitted`, `processing`, `succeeded`, `failed` (06 §3.2) → `ProviderStatus.state` queued/running/succeeded/failed. Result URLs kept 30 days, hotlink-protected. Error map: 401 / 1000–1004 → `auth_invalid`; 429 / 1100, 1101, 1102 → `quota_exhausted`; 403 / 1103 → `permission_denied`; 400 / 1200, 1201; 404 / 1202 → `invalid_request`; 404 / 1203 → `model_not_enabled`; 400 / 1300, 1301 → `content_rejected`; 429 / 1302 → `rate_limited`; 429 / 1303 → `rate_limited` + lower limiter concurrency by 1 (min 1, session); 429 / 1304 → `permission_denied`; 500 / 5000 → `provider_error`; 503 / 5001 → `provider_overloaded`; 504 / 5002 → `timeout`. Kling slots: `concurrencyDefault` 3, `concurrencyMax` null, `dependsOnAccount` true (resource pack; Q-9-3, 07 §5). Response shapes per Q-9-5 item 4.
- **Interfaces:** `KlingClient` (`request`, `testKey`), `mapKlingError`, and the network half of the adapter in `kling/tasks.ts`: `submitTask(path, body, {idemKey, signal})` (sets `options.external_task_id = idemKey`), `getStatuses(ids)` (batch), `findByExternalId(idemKey)`, `extractResult(status)`; Kling poll config (batch 50, 2 QPS) registered per Q-9-16. Consumed by 9.06's `KlingAdapter`.
- **Depends on:** 1.10, 1.14, 1.27, 3.12; GATE-R item 4.
- **Owns:** `packages/core/src/providers/kling/client.ts`, `errors.ts`, `tasks.ts`, `poll-config.ts` (name pinned at GATE-C to match 1.27's convention), their tests, fixtures `packages/core/test/fixtures/kling/_client/*`.
- **Needs deps:** none.
- **Steps:** failing contract tests (each error row; batch status of 3 ids in one call; `external_task_id` reconcile found / not found twice → resubmit-safe; 1303 lowers slots) → client/errors → tasks → poll config; fake-clock test that 120 due jobs produce 3 batch calls within the 2 QPS budget.
- **Acceptance:** "API-key auth; `/tasks` batch; external_task_id reconcile" (PLAN); 1303 lowers the model's slots by 1 for the session.
- **Test:** `pnpm --filter @kine/core test -- providers/kling tracker`; `pnpm verify`.
- **Review:** full (tracker, provider, keys).
- **Commit:** `feat: add kling client`
- **Known questions:** Q-9-3, Q-9-5, Q-9-15, Q-9-16.

### Task 9.06 — Kling adapter + 6 manifests

- **Implements:** 06 §3.2; 06 §1 rows 17–22.
- **Spec rows read (GATE-R):** 06 §1 rows 17–22; §3.2 name mapping, endpoint selection, param table, rules KL-1…KL-8, manifest table; §4 Kling latency; M-3, M-4. Sources: https://kling.ai/document-api/guides/capability-map/video · https://kling.ai/document-api/api/video/3-0-omni/video-omni · https://kling.ai/document-api/api/video/3-0-omni/text-to-video.md · https://kling.ai/document-api/api/video/3-0-turbo · https://kling.ai/document-api/api/video/o1/video-omni.md · https://kling.ai/document-api/api/video/4-0/text-to-video.md · https://kling.ai/document-api/api/get-started/concurrency-rules.
- **Exact values:**

  | Manifest | providerModelId | Durations | Resolutions | Ratios | Audio options | Refs | Frames | Prompt |
  |---|---|---|---|---|---|---|---|---|
  | `kling-4.0` | `kling-4.0` | 3–30 | 720p, 1080p, 4k (+10-bit HDR) | 21:9, 16:9, 1:1, 9:16, 4:3, 3:4, adaptive | yes, param UNVERIFIED → off-only until verified | omni ≤15 assets split UNVERIFIED → 0 | ✓/✓ | 3,072 (rec. 2,500) UNVERIFIED |
  | `kling-4.0-flash` | `kling-4.0-flash` | 3–20 | 720p | as 4.0 (UNVERIFIED) | UNVERIFIED | UNVERIFIED → 0 | ✓/✓ UNVERIFIED | 3,072 UNVERIFIED |
  | `kling-3.0` | `kling-3.0` | 3–15 | 720p, 1080p, 4k | 16:9, 9:16, 1:1 | native, off | I2V: frames + ≤3 elements | ✓/✓ | 3,072 (rec. 2,500) |
  | `kling-3.0-omni` | `kling-3.0-omni` | 3–15 | 720p, 1080p, 4k | 16:9, 9:16, 1:1 | native, original, off | images+elements ≤7 (no ref video); ≤4 with ref video; ≤3 elements with first frame; 1 ref video | ✓/✓ (no last-only) | 3,072 (rec. 2,500) |
  | `kling-3.0-turbo` | `kling-3.0-turbo` | 3–15 | 720p, 1080p | 16:9, 9:16, 1:1 | yes (T2V); I2V audio UNVERIFIED | first frame only; elements UNVERIFIED → 0 | ✓/✗ | 3,072 (rec. 2,500) |
  | `kling-o1` | `kling-o1` | 3–10 | 720p, 1080p | 16:9, 9:16, 1:1 | original, off (**none** native) | omni refs + elements | ✓/✓ | 2,500 |

  Aliases (display/import): `kling-v3` → `kling-3.0`, `kling-v3-omni` → `kling-3.0-omni`, `kling-video-o1` → `kling-o1` (05 §4.1 has no `aliases` field → Q-9-24 [B]: aliases are not encoded in V1 manifests; `displayName` uses the new names; import mapping is out of slice 9. Cost if wrong: one optional schema field + six manifest lines). Params: `resolution` → `settings.resolution` default 1080p; `aspect_ratio` → `settings.aspect_ratio` (UNVERIFIED path) default project aspect, required without first frame / ref video; `duration` → `settings.duration` (UNVERIFIED path) default shot duration; `audio` → `settings.audio` default native if dialogue present else off (o1: original/off); `watermark` fixed false → `options.watermark_info.enabled`; `external_task_id` hidden = `job.idem_key` → `options.external_task_id`. Rules KL-1 no last-frame-only (all, block); KL-2 3.0-omni ref limits incl. ref video 3–15.5 s ≤200 MB; KL-3 `base_video` → no frames, no native audio (3.0-omni); KL-4 prompt ≤3,072 block / >2,500 warn (o1: 2,500); KL-5 3.0-turbo first frame only; KL-6 o1 `audio=native` not allowed; KL-7 negative → inline "Avoid: …" (`negativePrompt: 'inline'`); KL-8 3.0 I2V ≤3 elements. No seed, `cfg_scale`, `camera_control`. refSyntax `at_name`; identity `kling_element` (3.0-turbo: none); customForm `kling-elements` (not on 3.0-turbo); `concurrencyDefault` 3, `concurrencyMax` null, `dependsOnAccount` true, `rpm` null (Q-9-3; "no QPS limit", 07 §5); latency base 90, per-output 10, 720p 1 · 1080p 1.5 · 4k 3. Endpoint selection per Q-9-22. Image transport: URL or base64 UNVERIFIED (P-4) → whichever GATE-R confirms; image ≤10 MB.
- **Interfaces:** `KlingAdapter implements ModelAdapter` (`mode: 'async'`): `validate`, `formatPrompt` (via 3.01 formatter, `at_name`), `buildPayload` (endpoint + body), `submit`/`getStatus`/`listForReconcile` delegating to 9.05 `tasks.ts`; no `cancel`.
- **Depends on:** 9.05; 3.01; GATE-R item 4.
- **Owns:** `packages/core/src/providers/kling/adapter.ts`, `adapter.test.ts`, `packages/core/src/providers/kling/models/kling-4-0.ts`, `kling-4-0-flash.ts`, `kling-3-0.ts`, `kling-3-0-omni.ts`, `kling-3-0-turbo.ts`, `kling-o1.ts` (+ tests), fixtures `packages/core/test/fixtures/kling/<manifest-id>/*`.
- **Needs deps:** none.
- **Steps:** failing manifest tests → manifests → failing goldens per model (T2V; first frame; first+last; 3.0 I2V with 2 elements on `/image-to-video`; 3.0-omni with ref video + 4 images; o1 audio=original) → adapter → contract scenarios (submit ok, status transitions, success URL, KL rules block cases, 1303).
- **Acceptance:** "contract golden" (PLAN) per manifest; no `negative_prompt` field in any golden (KL-7); `external_task_id` = idem key in every submit golden.
- **Test:** `pnpm --filter @kine/core test -- providers/kling`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat: add kling video models`
- **Known questions:** Q-9-3, Q-9-4, Q-9-5, Q-9-14, Q-9-22.

### Task 9.07 — Kling elements identity + custom form

- **Implements:** 05 §8 "Kling elements | `POST /v1/general/advanced-custom-elements`, `reference_type: image_refer`, `frontal_image` = headshot crop, `refer_images` = 1–3 crops (front body, back), `element_name` ≤20 chars. Async: poll get until `succeed`. Referenced in prompt as `@name`."; 05 §7 "Kling: element (`type:'element'`) if one exists, else `refer_image`"; "Panel crops … Model has a character-slot limit (Gemini) or needs a Kling element | Headshot crop goes first"; 05 §9 "PF-ID-2 | Kling + character with no element: falls back to plain ref image | warn"; 13 §5 custom form "`kling-elements` (element pick from registered identities + images, per-model element limits)"; 06 §3.2 "Custom form: `kling-elements` (element picker from looks with active `kling_element` identities, shown as `@name`)"; 07 §2 "Kling elements (identity) | async | `GET /v1/general/advanced-custom-elements/{id}`".
- **Spec rows read (GATE-R):** above + source https://kling.ai/document-api/api/video/3-0-omni/elements.md; P-4.
- **Exact values:** endpoint/paths and field names above (path prefix and status string `succeed` re-verified in Q-9-5 item 4); identity row `provider='kling'`, `kind='kling_element'`, `external_id` = element_id, statuses `pending|processing|active|failed` (02); element naming per Q-9-18; per-model element limits from manifests (`capabilities.refs.elements`, KL-2, KL-8).
- **Interfaces:** `registerKlingElement(look)` in `kling/elements.ts` (create + poll via `KlingClient`); hooked into `look.registerIdentity {lookId, provider:'kling'}` (03 `:86`) through 2.11's identity seam (exact file pinned at GATE-C; if 2.11 hard-wired BytePlus, this task adds the provider dispatch in that handler file and owns it); refs auto-attach `type:'element'` for Kling when an active element exists (`core/domain/refs.ts`); `PF-ID-2` in pre-flight; renderer `KlingElements.tsx` reads identities from `project.snapshot` (03 `:107`) and limits from `catalog.modelForm`; sheet UI "Register for Kling" action next to the existing register action (13 §4 sheet node "identity status (Seedance asset / Kling element)").
- **Depends on:** 9.05, 9.06; 2.02, 2.09, 2.11, 2.12, 2.13, 3.04, 5.03, 6.02.
- **Owns:** `packages/core/src/providers/kling/elements.ts`, `elements.test.ts`, fixtures `packages/core/test/fixtures/kling/_elements/*`, `packages/core/src/domain/refs.ts` (+ its test), `packages/core/src/domain/preflight.ts` (+ test) or the PF-rule file pinned at GATE-C, the identity-dispatch handler file pinned at GATE-C, `apps/desktop/src/renderer/form/custom/KlingElements.tsx` (+ `.test.tsx`), the sheet identity-action component file pinned at GATE-C, `apps/desktop/e2e/kling-elements.spec.ts`.
- **Needs deps:** none.
- **Steps:** (1) failing contract tests: create element with headshot + 2 crops → poll → `active`; failure → identity `failed` with `error_json`; (2) elements.ts; (3) failing unit: refs for a Kling shot with an active element → `type:'element'` + `@name` token; without → `refer_image` + PF-ID-2 warn; (4) refs/preflight; (5) KlingElements form (no model-ID literals, G4) with Playwright test: pick element → token `@name` appears in the prompt preview, count vs limit; (6) register action UI.
- **Acceptance:** "Element from panel crops; `@name` refs" (PLAN): registering a locked look creates an `identity` row that reaches `active` (fake server), Kling shot payload golden contains the element and `@<element_name>` in the prompt; PF-ID-2 shown when missing.
- **Test:** `pnpm --filter @kine/core test -- kling domain`; `pnpm --filter @kine/desktop test`; `pnpm --filter @kine/desktop e2e -- kling-elements`; `pnpm verify`.
- **Review:** full (identity, provider, refs).
- **Commit:** `feat: register looks as kling elements`
- **Known questions:** Q-9-5, Q-9-18.

### Task 9.08a — MiniMax client, task API and reconcile

- **Implements:** 05 §1 MiniMax row, endpoints row, §2 MiniMax rows; 07 §2 MiniMax row, Unknown submits MiniMax row; T-2.
- **Spec rows read (GATE-R):** `05-provider-layer.md:23`, `:42`, `:104-110`; 07 §2, §3, §5, `:134`; M-5. Sources: https://platform.minimax.io/docs/api-reference/video-generation-v2-create · …-v2-query · …-v2-list · …-v2-delete · https://platform.minimax.io/docs/api-reference/errorcode · https://platform.minimax.io/docs/guides/rate-limits.
- **Exact values:** base `https://api.minimax.io`; `Authorization: Bearer <API key>`, no GroupId; test-key `GET /v2/query/video_generation?page_size=1` (UNVERIFIED as free); submit `POST /v2/video_generation`; status `GET /v2/query/video_generation/{task_id}`; list `GET /v2/query/video_generation?filter.task_ids=…` (7 days; `page_size` max UNVERIFIED → use 20; batch 20; status budget ≤2 QPS); cancel `DELETE /v2/video_generation/{task_id}` (queued only, no charge); result `task.content.url` (TTL UNVERIFIED; re-query for a fresh URL). Reconcile: `GET /v2/query/video_generation?filter.model=…` (last 7 days), time window `[submit_started_at − 5 s, submit_started_at + 120 s]` + params match; exactly one unclaimed candidate → match; 0 → ask; >1 → ask (same heuristic as BytePlus, 3.12). Errors: 401 `authorized_error` (1004), 2049 → `auth_invalid`; 402 `insufficient_balance_error` (1008) → `quota_exhausted`; 422 `unprocessable_entity_error` (1026, 1027) → `content_rejected`; 429 `rate_limit_error` (1002), 1045 → `rate_limited`; 400 `bad_request_error` (2013) → `invalid_request`; 2069 "model no longer available" → `model_unavailable` (Q-9-2; 09 wording wins); 529 → `provider_overloaded`; 500 → `provider_error`. RPM 300; in-flight cap 30.
- **Interfaces:** `MiniMaxClient`, `mapMiniMaxError`, `minimax/tasks.ts` (`submitTask`, `getStatuses`, `listForReconcile`, `cancel`, `extractResult`), poll config (Q-9-16).
- **Depends on:** 1.10, 1.14, 1.27, 3.12; GATE-R item 5.
- **Owns:** `packages/core/src/providers/minimax/client.ts`, `errors.ts`, `tasks.ts`, `poll-config.ts` (name per GATE-C), tests, fixtures `packages/core/test/fixtures/minimax/_client/*`.
- **Needs deps:** none.
- **Steps:** failing contract tests (each error, status transitions, list-by-ids batch of 20, reconcile 0/1/many, cancel queued vs running) → implementation.
- **Acceptance:** "V2 endpoints; reconcile heuristic" (PLAN).
- **Test:** `pnpm --filter @kine/core test -- providers/minimax tracker`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat(core): add minimax client`
- **Known questions:** Q-9-2, Q-9-5, Q-9-15, Q-9-16.

### Task 9.08b — MiniMax H3 adapter + 2 manifests

- **Implements:** 06 §3.3, §1 rows 23–24.
- **Spec rows read (GATE-R):** 06 §1 rows 23–24; §3.3 param table, rules MM-1…MM-5, notes; §4 MiniMax latency; 05 §7 MiniMax transport. Sources: https://platform.minimax.io/docs/api-reference/video-generation-v2-create · https://platform.minimax.io/docs/guides/video-generation · https://platform.minimax.io/docs/guides/rate-limits.
- **Exact values:** `minimax-h3` → `MiniMax-H3`: durations 4–15, resolutions 480P, 768P, 2K; `minimax-h3-max` → `MiniMax-H3-Max`: durations 5–15, resolutions 480P, 768P. Both: endpoint `/v2/video_generation`; `resolution` (required) default 768P; `duration` (required) default shot duration; `ratio` adaptive, 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 (T2V needs concrete; I2V always adaptive) default project aspect; `generate_audio` bool default true; Max only: `prompt_expansion_mode` → `extra.prompt_expansion_mode` disabled/balanced/quality default disabled. Refs 9/3/3/0 (≤12 mixed); frames first ✓ last ✓ last-only ✓; audio optional; seed no; prompt max 7,000; draft none; `rpm` 300 (Max UNVERIFIED → listed in `unverified`); `concurrencyDefault` 10, `concurrencyMax` 30, `dependsOnAccount` false (Q-9-3); transport public URL, `mm_file://`, or data URI (images ≤ body 64 MB; video ≤50 MB; audio ≤15 MB); identity none; latency base 60, per-output 8, 480P 0.6 · 768P 1 · 2K 2. Rules MM-1 frame roles vs reference roles exclusive (block); MM-2 ≤9 images, ≤3 videos (2–15 s, total ≤15 s, ≤50 MB), ≤3 audios (total ≤15 s, ≤15 MB), ≤12 mixed (block); MM-3 exactly one non-empty text item ≤7,000 chars (block); MM-4 T2V requires ratio ≠ adaptive (block); MM-5 I2V forces adaptive (set). Excluded: `-MG`/`-NC` variants. 480P on H3 "served by RunningHub" (info only).
- **Interfaces:** `MiniMaxAdapter implements ModelAdapter` (`mode: 'async'`), delegating network calls to 9.08a `tasks.ts`.
- **Depends on:** 9.08a; 3.01; 5.03 (audio refs); GATE-R.
- **Owns:** `packages/core/src/providers/minimax/adapter.ts`, `adapter.test.ts`, `packages/core/src/providers/minimax/models/minimax-h3.ts`, `minimax-h3-max.ts` (+ tests), fixtures `packages/core/test/fixtures/minimax/<manifest-id>/*`.
- **Needs deps:** none.
- **Steps:** failing manifest tests → manifests → goldens (T2V 16:9; I2V first+last → adaptive; references 3 img + 1 audio; Max prompt_expansion_mode) → adapter → MM rule block cases.
- **Acceptance:** both models in `catalog.models`; goldens show `ratio` adaptive on I2V and concrete on T2V; `extra.prompt_expansion_mode` only on Max.
- **Test:** `pnpm --filter @kine/core test -- providers/minimax`; `pnpm verify`.
- **Review:** full.
- **Commit:** `feat: add minimax h3 models`
- **Known questions:** Q-9-3, Q-9-4, Q-9-5, Q-9-14.

### Task 9.09a — Model removed / deprecated detection (core)

- **Implements:** 09 §4 "Model retired | Detected by `model_unavailable`/`model_not_enabled` errors or by `GET /v1/models` `shutdown_date` (OpenAI …) on key test / daily. Affected cards flagged; 'Replace model' opens form prefilled with the manifest's `successor` (if any) and re-validates refs."; 06 §2.1 boot check; 05 §9 PF-MODEL "Model status not `deprecated` past `shutdownDate`, and enabled on the account (last test) | block"; PRD `docs/PRD.md:478`.
- **Spec rows read (GATE-R):** 06 §2.1 boot check + deprecations source https://developers.openai.com/api/docs/deprecations; 09 §4; DL-02.
- **Exact values:** app.db `settings` key `model_health:<manifestId>`, value `{state: 'ok'|'retired'|'not_enabled', shutdownDate: string|null, source: string, checkedAt: number}`; checks on key test and every 24 h; `successor` from manifest; `catalog.models` item field `health`; app-stream event `catalog.updated {modelId, health}`; `model_unavailable` (MiniMax 2069, OpenAI past `shutdown_date`) → `retired`; `model_not_enabled` → `not_enabled` (Q-9-2). No model ID literal in `health.ts` (G4): everything comes from manifests and provider responses.
- **Interfaces:** `core/catalog/health.ts` (`ModelHealth`, `recordError(modelId, KineError)`, `applyProviderModelList(provider, items)`, `getHealth()`); feeds PF-MODEL; exposed as `catalog.models` `health` field + `catalog.updated` event (Q-9-2).
- **Depends on:** 9.00 (successor), 9.03a (`listModels` with `shutdown_date`), 1.16, 2.13; parent's spec change for Q-9-2 (05/09/03).
- **Owns:** `packages/core/src/catalog/health.ts`, `health.test.ts`, the `catalog.models` query handler file (pinned at GATE-C) for the `health` field, the event schema file entry for `catalog.updated` in `packages/schema/src/` (pinned at GATE-C; one file per event if DL-22 layout), the PF-MODEL rule file if separate from `preflight.ts` (else 9.09a edits `preflight.ts` — no wave-2 mate owns it; 9.07 owns it in wave 3).
- **Needs deps:** none.
- **Steps:** failing unit tests (fake clock): OpenAI list with past `shutdown_date` → retired; future date → `deprecated` with date, still usable; `model_unavailable` error → retired; `model_not_enabled` → not_enabled; health survives restart (`settings` row); PF-MODEL blocks a retired model → implement → event + query field.
- **Acceptance:** "Flags cards; offers replacement" (PLAN) — core half: health state persisted and emitted; PF-MODEL blocks submit on a retired model. Visibility: DL-36-hidden models are never shipped (9.00), so the catalog holds only confirmed models; a **retired** model stays in `catalog.models` (with `health: retired`) so existing cards can render and be flagged, but the model picker filters it out (13 §5 "deprecated never listed"), and `successor` must point to a shipped model (unit test over all manifests).
- **Test:** `pnpm --filter @kine/core test -- catalog`; `pnpm verify`.
- **Review:** full (protocol/event addition).
- **Commit:** `feat(core): track model health and retirement`
- **Known questions:** Q-9-2.

### Task 9.09b — Flag removed models on cards and offer replacement (UI)

- **Implements:** 09 taxonomy "`model_unavailable` … `failed`; cards flagged | 'Model retired by provider' | pick replacement"; 09 §4 "Replace model".
- **Exact values:** user message "Model retired by provider" (09 taxonomy); "Model not activated on your account" for `model_not_enabled`; replacement = manifest `successor` (Q-9-2); when `successor` is null the form opens with no model preselected. No model ID literal (G4).
- **Interfaces:** reads `catalog.models` health + `catalog.updated` (9.09a); opens the generation form (3.04) with the successor model and re-validates refs (form switch-model behaviour, 13 §5).
- **Depends on:** 9.09a; 1.31, 3.04.
- **Owns:** `apps/desktop/src/renderer/nodes/ShotCardNode.tsx` (+ test), the sheet-card status component file (pinned at GATE-C; moves 9.09b to wave 4 if shared with 9.07), the renderer store slice file that keeps model health (pinned at GATE-C).
- **Needs deps:** none.
- **Steps:** failing vitest: card of a retired model shows the flag and "Replace model"; clicking opens form with successor and the dropped-fields diff → implement; one Playwright check with the fake server returning `model_unavailable`.
- **Acceptance:** flag visible on affected shot and sheet cards; one status update still re-renders exactly 1 card (13 §10 budget, perf test unchanged).
- **Test:** `pnpm --filter @kine/desktop test`; `pnpm --filter @kine/desktop e2e -- model-retired`; `pnpm verify`.
- **Review:** light.
- **Commit:** `feat: flag removed models and offer replacement`
- **Known questions:** Q-9-2.

### Task 9.10a — Update checker (GitHub Releases, notify + download link)

- **Implements:** DL-30 "Updates (task 9.10): both platforms check the public GitHub Releases API and show 'Update available' with a download link; **no silent install**."; Q-9-31 (plumbing); 15 §4 cadence "at start + every 6 h" (kept); 12 §1 threat row "Update channel | Malicious update" → mitigated by never downloading or executing anything: the user downloads from the release page in their browser.
- **Exact values:** Releases endpoint, response fields and request headers per Q-9-6 item 1 (GATE-R; no field used that GATE-R did not confirm); `<owner>/<repo>` from root `package.json` `repository` (GATE-PUBLIC); interval 6 h + check at start; channel setting `updates.channel` ∈ `latest|beta`, default `latest` (read here, toggle in 9.10b); drafts ignored; prereleases only on `beta`; event `app.updateAvailable {version, url, prerelease, publishedAt}`; `app.snapshot.update` (Q-9-31); banner copy "Update available — v<version>" + "Download" (opens `html_url`).
- **Interfaces:** `packages/core/src/app/update-check.ts` (`startUpdateCheck({appVersion, repo, getChannel, clock, http})`, `checkNow()`), `packages/core/src/app/semver.ts` (`compareSemver(a, b)`); event schema `packages/schema/src/events/app-update.ts`; renderer `UpdateBanner`; external link via the existing open-external path with the releases URL allow-listed.
- **Depends on:** 1.06 (app version at spawn, pinned at GATE-C), 1.07 (`settings`), 1.08 (app stream), open-external path (slice 1, PL-6); GATE-R Q-9-6 item 1.
- **Owns:** `packages/core/src/app/update-check.ts` (+ test, MockAgent + fake clock), `packages/core/src/app/semver.ts` (+ test), `packages/schema/src/events/app-update.ts` (+ test), the `app.snapshot` contributor/handler file for the `update` field (pinned at GATE-C), `apps/desktop/src/renderer/app/UpdateBanner.tsx` (+ test), the app-shell file that mounts banners (edit: mount, pinned at GATE-C), the open-external allow-list file (edit: releases URL, pinned at GATE-C), the engine-spawn file in main only if the app version is not yet passed (edit, pinned at GATE-C), one-line union-barrel addition `packages/schema/src/events/index.ts`.
- **Needs deps:** none (no `electron-updater`, Q-9-31).
- **Files:** Owns + read `apps/desktop/src/main/engine-supervisor.ts`, `docs/spec/12-security.md` §3.
- **Steps:** (1) failing semver tests (SemVer 2.0 precedence: `1.2.0 > 1.2.0-beta.2 > 1.2.0-beta.1`, `1.10.0 > 1.9.9`, build metadata ignored); (2) failing checker tests with MockAgent: newer stable → event once (not repeated for the same version); same/older → nothing; prerelease newer → only on `beta`; draft → ignored; 403/429/offline → silent, retried next tick; check at start and after 6 h (fake clock); no request body, no user data, no auth header; (3) implement; (4) banner component test: shows version, Download opens the URL via the open-external path, dismiss hides it until a newer version.
- **Acceptance:** with a fake Releases server, a newer release shows "Update available" with a working download link on mac and win; nothing is downloaded or installed by the app; the check never blocks startup; live check against the public repo after GATE-PUBLIC (NOT RUN before).
- **Test:** `pnpm --filter @kine/core exec vitest run src/app/update-check src/app/semver`; `pnpm --filter @kine/schema test -- app-update`; `pnpm --filter @kine/desktop test -- UpdateBanner`; `pnpm verify`.
- **Review:** full (network + external link + update channel, 12 §1).
- **Commit:** `feat: check for updates on github releases`
- **Known questions:** Q-9-6, Q-9-20, Q-9-31, DL-30.

### Task 9.10b — Beta update channel toggle (Settings → About)

- **Implements:** 15 §4 "Channels | `latest` (stable) and `beta` (opt-in in Settings → About)"; DL-30 (beta = include prereleases); Q-9-31.
- **Exact values:** app setting `updates.channel` ∈ `latest|beta`, default `latest`, written with `settings.update` (03 §3 `app`); label "Include beta versions"; no host RPC.
- **Interfaces:** About-screen toggle → `settings.update {updates.channel}` → the engine checker (9.10a) reads the setting on each check and runs `checkNow()` once after a change.
- **Depends on:** 9.10a, 9.11.
- **Owns:** `apps/desktop/src/renderer/settings/about/UpdateChannel.tsx` (+ test), `apps/desktop/src/renderer/settings/about/About.tsx` (mount only), `packages/core/src/app/update-check.ts` (+ test: re-check on setting change), the settings key registration file if settings keys are schema-validated (pinned at GATE-C).
- **Needs deps:** none.
- **Steps:** failing tests: toggle sends `settings.update`; checker uses `beta` on the next check and immediately after the change; default `latest` → implement.
- **Acceptance:** switching to beta persists across restart and makes prereleases eligible (unit + fake Releases server); switching back hides a pending prerelease banner.
- **Test:** `pnpm --filter @kine/desktop test -- UpdateChannel`; `pnpm --filter @kine/core exec vitest run src/app/update-check`; `pnpm verify`.
- **Review:** light (no protocol change beyond 9.10a's).
- **Commit:** `feat(desktop): add beta update channel`
- **Known questions:** Q-9-31.

### Task 9.11 — Data-honesty copy + licenses screen

- **Implements:** PRD `docs/PRD.md:37` "Data honesty. Nothing reaches us, but prompts and reference images go to the chosen providers and Anthropic. The README and onboarding must say so plainly."; 12 §8 table (destinations, what is sent, when — copy verbatim into README); 13 §2 Settings "About / licenses (third-party notices, ffmpeg source offer)"; 15 §5 "Compliance | Ship LGPL text, configure flags, exact source tarball link/offer in `licenses/ffmpeg/`; About box mention"; 15 §8 "App | MIT"; "Third-party notices | Generated at build … into `licenses/THIRD_PARTY_NOTICES.txt`; shown in About"; "Disallowed | GPL/AGPL deps in the shipped app (CI license check fails)".
- **Exact values:** FFmpeg 9.1 source `https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz`, SHA-256 `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433` (15 §5; `tooling/ffmpeg/build-mac.sh:7-8`); libvpx v1.17.0 `https://github.com/webmproject/libvpx/archive/refs/tags/v1.17.0.tar.gz` (SHA-256 `1020f184046187baa2985dbde38e0691f49c44088bca7a1842b0236c6081dc0a`) when bundled; configure flags from the build provenance printed by `tooling/ffmpeg/build-mac.sh:85-90`; Windows BtbN asset per 15 §5 (pinning open, B-5 — listed in 9.13). Data-honesty rows verbatim from 12 §8; no telemetry, crash uploads off (12 §5). Install section per DL-30: downloads from the public GitHub Releases page; macOS builds are ad-hoc signed and not notarized, Windows builds are unsigned, so Gatekeeper / SmartScreen show a first-launch warning — the README explains how to open the app anyway (exact OS steps are a class C fact for GATE-R if the builder needs them); updates are announced in-app with a download link, never installed silently.
- **Interfaces:** `licenses/` folder (shipped via `extraResources`, 15 §1); About screen reads the notices through an engine/host query or bundled asset (pinned at GATE-C: whichever 1.35 ships); `tooling/licenses/notices.mjs [--check]` (Q-9-17).
- **Depends on:** 1.35 (extraResources), 1.29 (ffmpeg bundle layout, PL-10 `bin/`+`lib/`), 3.09/7.02 (settings shell).
- **Owns:** `README.md` (new, repo root), `LICENSE` (MIT, new, if absent), `licenses/ffmpeg/` texts (LGPL-2.1 text, source offer, configure flags), `tooling/licenses/notices.mjs` (+ test), `apps/desktop/src/renderer/settings/about/About.tsx`, `apps/desktop/src/renderer/settings/about/Licenses.tsx` (+ tests), `apps/desktop/package.json` (`scripts` field only: `licenses`), `.github/workflows/ci.yml` (license `--check` step), `.github/workflows/release.yml` (notices generation step before packaging).
- **Needs deps:** none (Q-9-17).
- **Steps:** failing test for `notices.mjs --check` with a fixture dep tree containing a GPL package → script → README (data honesty, install, providers, keys stay local, MIT) → About + Licenses screens (Playwright: open About, see notices and ffmpeg offer) → CI/release steps.
- **Acceptance:** "Third-party notices, ffmpeg source offer" (PLAN); README contains the 12 §8 table; CI fails on a GPL/AGPL prod dep; human review of copy (PLAN test "review").
- **Test:** `node tooling/licenses/notices.mjs --check`; `pnpm --filter @kine/desktop test`; `pnpm --filter @kine/desktop e2e -- about`; `pnpm verify`.
- **Review:** light (+ human copy review).
- **Commit:** `docs: add data use and license notices`
- **Known questions:** Q-9-6(6), Q-9-17.

### Task 9.12 — Perf soak sign-off

- **Implements:** 14 §1 "Soak | Playwright, 8 h | memory, leaks | nightly"; 14 §8 "Soak (nightly) | Renderer + engine memory after 8 h of simulated jobs | renderer < 1.5 GB, no monotonic growth in engine timers/listeners"; 07 §12 "Soak test: 8 h with 100 jobs in flight, engine RSS growth < 50 MB"; 13 §10 "Renderer memory after 8 h soak with 100 in flight | < 1.5 GB"; DL-37 "The 8 h soak runs nightly on a **self-hosted macOS runner**; a 30-minute variant runs on GitHub-hosted runners (hosted jobs are capped at 6 h, https://docs.github.com/en/actions/reference/limits)."
- **Exact values:** 8 h (`KINE_SOAK_MINUTES=480`) and 30 min (`KINE_SOAK_MINUTES=30`); 100 jobs in flight; renderer < 1.5 GB; engine RSS growth < 50 MB; no monotonic growth in engine timer/listener counts. Limits (`docs/research/2026-11-28/Q-4-7-Q-9-8.md`, https://docs.github.com/en/actions/reference/limits): GitHub-hosted job execution limit 6 h; self-hosted 5 days; `GITHUB_TOKEN` ≤24 h (the soak job uses it only for checkout/artifact upload at its start and end). Workflow: job `soak-8h` on `runs-on: [self-hosted, macOS, soak]` (label `soak`, GATE-RUNNER), `schedule` nightly + `workflow_dispatch`, explicit `timeout-minutes: 600` (do not rely on a default); job `soak-30m` on `macos-15` (15 §6 runner) for `pull_request` labelled `perf` and nightly, `timeout-minutes: 60`. Both upload the memory samples as an artifact.
- **Interfaces:** reuses the seeded project (`tooling/seed`, 1.34) and the 100-in-flight simulator (3.21) with the fake provider server; engine exposes timer/listener counts only in test builds (`KINE_TEST_MODE=1`), via whatever probe 3.21 uses (pinned at GATE-C).
- **Depends on:** 1.34, 3.21; DL-37; GATE-CI (both jobs), GATE-RUNNER (8 h job).
- **Owns:** `apps/desktop/e2e/perf/soak.spec.ts`, `apps/desktop/e2e/perf/soak-sampler.ts` (+ test), `.github/workflows/soak.yml` (new file).
- **Needs deps:** none.
- **Steps:** failing unit test for the sampler's growth detector (synthetic series: flat → pass, monotonic → fail) → sampler → soak spec (samples every 5 min; 1 min for the 30-min variant) → workflow with both jobs.
- **Acceptance:** "8 h soak within memory budget" (PLAN): a 30-min local run passes (recorded); `soak-30m` passes on a hosted runner (GATE-CI); `soak-8h` passes once on the self-hosted runner (GATE-RUNNER; NOT RUN until then).
- **Test:** `pnpm --filter @kine/desktop test -- soak-sampler`; `KINE_SOAK_MINUTES=30 pnpm --filter @kine/desktop e2e -- perf/soak`; `pnpm verify`.
- **Review:** light.
- **Commit:** `test(perf): add soak test`
- **Known questions:** Q-9-8 (DL-37).

### Task 9.13 — Release checklist incl. G-1 legal review

- **Implements:** README G-1 "Anthropic terms: re-read Claude Code legal & compliance page ('third-party developers … route requests through … plan credentials') against Kine's model (user's own unmodified CLI) before public release. Quote: https://code.claude.com/docs/en/legal-and-compliance.md | Before v1.0 release"; 15 §6 release flow ("Draft GitHub release with artifacts + `latest*.yml` + SHA-256 sums; a maintainer publishes after smoke test"); 15 §7 release-please.
- **Exact values:** every open item ID from `docs/spec/*.md` Open items, README G-1…G-5, PLAN PL-1…PL-n, with status at the time of writing; known release-relevant ones: G-1, G-7 (DL-30 post-V1 signing), B-5, repo public + `package.json` `repository` set (GATE-PUBLIC, DL-30), self-hosted `soak` runner registered (GATE-RUNNER, DL-37), DL-32 pre-release checks (S1 live re-runs, audio-ref / first-last-frame probes, PL-4/PL-11), DL-36 hidden-model list from GATE-R, M-1…M-9, P-1…P-8, T-1…T-5 (07), GATE-L per provider, Q-9-8 soak run, 9.10 manual update test.
- **Interfaces:** none (doc).
- **Depends on:** all other slice-9 tasks merged (statuses reflect them).
- **Owns:** `docs/release-checklist.md`.
- **Needs deps:** none.
- **Steps:** collect open items (grep `## Open items` tables) → table (ID, item, release blocker? proposed, owner, evidence, status) → release steps (version, release-please, tag, CI release, smoke test, publish) → G-1 section with the quote and a human sign-off line.
- **Acceptance:** "All open release blockers closed" (PLAN) — per Q-9-19: every blocker listed with owner and status; G-1 sign-off line present; human review.
- **Test:** review (human); `pnpm verify` (guard).
- **Review:** light.
- **Commit:** `docs: add release checklist`
- **Known questions:** Q-9-19.

### Task 9.14 — Slice e2e: each additional provider thin path

- **Implements:** 14 §7 "Each additional provider thin path | 9" (Q-9-13).
- **Exact values:** a fake GitHub Releases route (newer stable release → "Update available" banner, DL-30); fake provider routes for OpenAI (`POST /images/generations`, `/images/edits`), Gemini (`POST /models/{m}:generateContent`), Kling (`POST /text-to-video/{m}` etc., `GET /tasks`, elements), MiniMax (`POST /v2/video_generation`, `GET /v2/query/video_generation/{id}`), Seedance/Seedream new models — responses shaped like the 9.0x synthetic fixtures; base-URL override only with `KINE_TEST_MODE=1` (14 §7); isolation via `KINE_USER_DATA`.
- **Interfaces:** extends the slice-1 fake provider server (file pinned at GATE-C).
- **Depends on:** every slice-9 task except 9.13.
- **Owns:** `apps/desktop/e2e/more-models.spec.ts`, the fake-provider route files for the four new providers and a fake GitHub Releases route (new files under the fake server's folder, pinned at GATE-C; the Releases base URL override is honoured only with `KINE_TEST_MODE=1`, 14 §7).
- **Needs deps:** none.
- **Steps:** per provider: save key → test key → pick model → generate one card → take downloaded → proxy/thumbnail shown; Kling with an element; one retired-model flag case (if not covered by 9.09b).
- **Acceptance:** all paths pass on mac and win CI (GATE-CI; locally on mac otherwise).
- **Test:** `pnpm --filter @kine/desktop e2e -- more-models`; `pnpm verify`.
- **Review:** light.
- **Commit:** `test(e2e): cover additional provider thin paths`
- **Known questions:** Q-9-13.

### Task 9.15 — Skill picker on the script.write step

Proposed PLAN row (parent adds it to `PLAN.md` § Slice 9, wave 3):

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 9.15 | Skill picker on the script.write step | `desk/renderer/nodes/script/slots/ScriptGenerateSlot.tsx` | Picker on the Script node's generate slot for `script.write` (tag `script`); selection stored via `skill.select`; `script.write` runs append the selected skills and record `skill_use` (mode `system`) | unit (FakeBackend runner) + vitest component + Playwright | `feat: add skill picker to script writing` |

- **Implements:** Q-9-25 as narrowed (from `docs/plans/slice-8.md` Q-8-4); `08-llm-backends.md` §9 "script.write | idea + synopsis + acts, skills" (`08-llm-backends.md:352`); `11-skills.md` § LLM steps "Selected skills (bodies, in order, each headed `## Skill: <name> (v<n>)`) are appended to the step's system prompt file. Mode recorded as `system`." (`11-skills.md:97-99`); resolution order (`11-skills.md:88-93`). `idea.expand` gets **no** skills: 08 §9 lists "idea fields" only (`08-llm-backends.md:351`). No spec change.
- **Exact values:** command `skill.select {projectId, nodeId, stepId, skills: string[] | null}` (`null` = back to defaults; parent ruling on Q-7-1); `stepId: 'script.write'` (`08-llm-backends.md:277`); tag `script` (already in `STEP_SKILL_TAGS`, slice 7 Q-7-3; tag vocabulary `11-skills.md:38`); `nodeId` = the script node id (the run's node: `script.generate {scriptNodeId}`, slice 8 Q-8-r10), so a run started from the Idea node's "Write script" button uses the same selection; flags `settings.dev.flags.skills` and `settings.dev.flags.ideaNode` are already removed by 7.08 / 8.04.
- **Interfaces:** consumes slice 7's `StepSkillPicker` (7.04a, `apps/desktop/src/renderer/skills/StepSkillPicker.tsx`), runner skill hook (Q-7-16), `skill_use` provenance (Q-7-15), `skills.list` `selections` (Q-7-1); slice 8's `ScriptGenerateSlot` (8.02/8.04). No change to `STEP_SKILL_TAGS` or the runner.
- **Depends on:** slices 7 and 8 merged (7.04a, 7.08, 8.02, 8.04). No slice-9 dependency.
- **Owns:** `apps/desktop/src/renderer/nodes/script/slots/ScriptGenerateSlot.tsx` (mount), its component test (`ScriptGenerateSlot.test.tsx`), `packages/core/src/llm/runner.skills.test.ts` (adds the `script.write` case only, if 7.04a did not already cover it), `apps/desktop/e2e/script-skills.spec.ts`. Q-9-26 [B]: step defaults for `script.write` come from slice 7's `DefaultsPanel` (7.06); 9.15 adds the in-node picker only. Cost if wrong: one more row in `DefaultsPanel` later.
- **Needs deps:** none.
- **Files:** Owns + read `core/llm/runner.ts`, `core/skills/{step-tags,selection,defaults,system-append}.ts`, `core/llm/steps/script-write.ts`, `apps/desktop/src/renderer/skills/*`.
- **Steps:**
  1. Failing runner test (FakeBackend), if not already present: a `script.write` run with 2 selected skills on the script node → `LlmRequest.system` ends with the two headed blocks in order, `llm_run.skills_json` holds both, 2 `skill_use` rows with mode `system`.
  2. Failing component test: the slot renders `StepSkillPicker` with `stepId 'script.write'`, tag `script` (untagged skills listed, "Show all" toggle), and a selection sends `skill.select` with the script node id; `null` resets to defaults.
  3. Mount the picker in `ScriptGenerateSlot`.
  4. Playwright with fake claude: select a skill → Generate → `skill_use` row on the `script.write` run.
- **Acceptance:** the picker is visible on the Script node's generate slot; the selection persists across reopen; `script.write` runs append the selected skills and record `skill_use` (mode `system`); no selection and no defaults → system prompt unchanged; the Idea node has no picker and `idea.expand` runs carry no skills.
- **Test:** `pnpm --filter @kine/core exec vitest run src/llm/runner.skills`; `pnpm --filter @kine/desktop exec vitest run src/renderer/nodes/script`; `pnpm --filter @kine/desktop e2e -- script-skills`; `pnpm verify`.
- **Review:** light (UI mount; the shared runner is not edited).
- **Commit:** `feat: add skill picker to script writing`
- **Known questions:** Q-9-25, Q-9-26.

### Task 9.16 — `content.rewrite` after a content rejection

Proposed PLAN row (parent adds it to `PLAN.md` § Slice 9, wave 3):

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 9.16 | Claude rewrite after content rejection | `core/llm/steps/content-rewrite.ts`, `schema/llm/content-rewrite.ts`, `desk/renderer/overlay/ContentRewritePanel.tsx` | After `content_rejected` (CLI ready) a rewrite is proposed; overlay shows the diff + change note; user accepts/edits and submits with changes; never auto-submitted | unit (FakeBackend) + Playwright | `feat: rewrite prompts after content rejection` |

- **Implements:** `08-llm-backends.md:285` "`content.rewrite` | after `content_rejected` | none | 3 | medium | `{spec: ShotSpec, prompt, changeNote}`"; `08:361` "content.rewrite | ShotSpec, provider rejection message | —"; `09-offline-errors.md:175` "Content rejection | If CLI ready: Claude step `content.rewrite` proposes a rewritten prompt shown as a diff; user accepts/edits then retries. Never auto-submitted."; `09:87` "`content_rejected` | content | **never** | 0 | — | `failed` | provider reason | accept/edit Claude rewrite → Retry"; `08:268` "Every step starts a **fresh session** (`--session-id`); only the invalid-output retry resumes."
- **Exact values:** step id `content.rewrite`; tools none; max turns 3; effort `medium`; timeout text step 180 s (`08:263`); output `{spec: ShotSpec, prompt: string, changeNote: string}` with `ShotSpec` from `@kine/schema` (05 §5) and `prompt.maxLength` = the take model's `prompt.maxChars` set per call (same pattern as `scene.splitShots` `maximum`, `08:325`); context = ShotSpec + provider rejection message (`KineError.providerMessage`/`providerCode`, 03 §8) + capability card (`08:363`, so the prompt respects the model's syntax and limit); plumbing per Q-9-28.
- **Interfaces:** `contentRewriteStep` (`core/llm/steps/content-rewrite.ts`), `ContentRewriteOutputSchema` (`schema/llm/content-rewrite.ts`); trigger `scheduleContentRewrite(attemptId)` called where an attempt turns `failed` with `content_rejected` (tracker failure path, pinned at GATE-C; via a failure hook if 1.27/1.33 exposes one); `take.detail` `contentRewrite` field; renderer `ContentRewritePanel` mounted in 3.20b's `FailedEditor`.
- **Depends on:** 1.21 runner + FakeBackend, 1.33 failure path, 3.01 (formatter/capability card), 3.03 context builder, 3.20b (`FailedEditor`, `attempt.retry {changes}`); Q-9-28.
- **Owns:** `packages/schema/src/llm/content-rewrite.ts` (+ test incl. JSON-schema snapshot, 14 §3), `packages/core/src/llm/steps/content-rewrite.ts` (+ test), `packages/core/src/llm/triggers/content-rewrite.ts` (+ test: trigger + kv link), the attempt-failure file that calls the trigger (one-line edit, pinned at GATE-C), the `take.detail` query handler file (edit, pinned at GATE-C), `apps/desktop/src/renderer/overlay/ContentRewritePanel.tsx` (+ test), `apps/desktop/src/renderer/overlay/FailedEditor.tsx` (edit: mount + "Use rewrite" fill), fake-claude `content.rewrite` scenario fixture (slice 1's per-slice fixture location, e.g. `tooling/fake-claude/fixtures/slice-9/content-rewrite.json`), `apps/desktop/e2e/content-rewrite.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns + read `core/llm/runner.ts`, `core/llm/context.ts`, 3.20b overlay files.
- **Steps (TDD for core/schema):**
  1. Schema round-trip + JSON-schema snapshot; `prompt.maxLength` replaced per call.
  2. Failing step test (FakeBackend): request has stepId `content.rewrite`, effort medium, max turns 3, user text contains the ShotSpec and the provider message, not film.md; invalid output → one retry (runner rule).
  3. Failing trigger tests: `content_rejected` + `signed_in` → one run, kv link written; `signed_out` → no run; `real_person_detected` → no run; a second failure on the same attempt → no duplicate; no attempt or take state changes (never auto-submitted).
  4. `take.detail` returns `contentRewrite`.
  5. Renderer panel: diff, change note, "Use rewrite" fills the editor, "Dismiss"; Playwright with the fake provider returning a content rejection and fake claude returning a rewrite → accept → Submit with changes → new take.
- **Acceptance:** after a content rejection with the CLI signed in, the failed overlay shows Claude's rewritten prompt as a diff with its change note; accepting fills the editor and nothing is submitted until the user presses Submit with changes; with the CLI signed out the overlay shows only the provider reason; no vendor names outside `llm/backends/` (G3).
- **Test:** `pnpm --filter @kine/schema test -- content-rewrite`; `pnpm --filter @kine/core exec vitest run src/llm/steps/content-rewrite src/llm/triggers`; `pnpm --filter @kine/desktop e2e -- content-rewrite`; `pnpm verify`.
- **Review:** full (LLM step + tracker failure path).
- **Commit:** `feat: rewrite prompts after content rejection`
- **Known questions:** Q-9-27, Q-9-28.

### Task 9.17 — `lesson.propose` from rejected takes

Proposed PLAN row (parent adds it to `PLAN.md` § Slice 9, wave 3):

| ID | Goal | Files | Acceptance | Test | Commit |
|---|---|---|---|---|---|
| 9.17 | Propose film lessons from rejected takes | `core/llm/steps/lesson-propose.ts`, `schema/llm/lesson-propose.ts`, `core/commands/context/lesson-approve.ts`, `lesson-dismiss.ts`, `desk/renderer/film-context/LessonsPanel.tsx` | Reject with reason → proposed lesson (or none); Approve appends it to film.md "Lessons" (new revision); Dismiss hides it; nothing reaches film.md without approval | unit (FakeBackend) + Playwright | `feat: propose film lessons from takes` |

- **Implements:** `08-llm-backends.md:287` "`lesson.propose` | after reject with reason | none | 2 | low | `{lesson: string \| null}`"; `08:336` film.md section "Lessons | approved lessons only"; `08:344` "Lessons | `lesson.propose` → `lesson(status=proposed)`; appended only on `lesson.approve`"; `08:339-342` film.md rules (size target < 2,000 words, warn > 2,500; history `context/history/NNN.md` + `film_context_rev`); `02-domain-model.md:241` `lesson` table; `03-api-contract.md:98` `lesson.approve`, `lesson.dismiss`; PRD `docs/PRD.md:376`.
- **Exact values:** step id `lesson.propose`; tools none; max turns 2; effort `low`; timeout 180 s (`08:263`); output `{lesson: string | null}`; `lesson.status` ∈ `proposed|approved|dismissed` (`02:241`); reject reasons `face|action|camera|lighting|voice|other` + note (slice 3 Q-3-r17); film.md section heading "Lessons" (`08:336`, slice 2 2.14 sections); plumbing, context and commands per Q-9-29.
- **Interfaces:** `lessonProposeStep` (`core/llm/steps/lesson-propose.ts`), `LessonProposeOutputSchema` (`schema/llm/lesson-propose.ts`); trigger from `take.reject` (3.06 `core/commands/take/reject.ts`, one-line call); handlers `lesson.approve {lessonId}` / `lesson.dismiss {lessonId}` (payloads added to `schema/commands/context.ts`, 2.14); event `lesson.upserted` (`schema/events/lesson.ts`); `lessons` snapshot contributor; uses 2.14's `writeFilmContext(markdown, 'user')`; renderer `LessonsPanel`.
- **Depends on:** 1.17 (`lesson` table), 1.21 runner + FakeBackend, 2.14 (film-context history, `FilmContextReview`, `schema/commands/context.ts`), 3.06 (`take.reject`); Q-9-29.
- **Owns:** `packages/schema/src/llm/lesson-propose.ts` (+ test incl. JSON-schema snapshot), `packages/schema/src/commands/context.ts` (edit: two payloads, + test), `packages/schema/src/events/lesson.ts` (+ test), `packages/core/src/llm/steps/lesson-propose.ts` (+ test), `packages/core/src/commands/context/lesson-approve.ts`, `packages/core/src/commands/context/lesson-dismiss.ts` (+ tests), `packages/core/src/commands/take/reject.ts` (edit: trigger, + test case), the `lessons` project-snapshot contributor file (new, path per slice 1's contributor convention, pinned at GATE-C), `apps/desktop/src/renderer/film-context/LessonsPanel.tsx` (+ test), the root canvas component that mounts `FilmContextReview` (edit: mount, pinned at GATE-C), the renderer store entity registration for `lessons` (pinned at GATE-C), fake-claude `lesson.propose` scenario fixtures (lesson and null), `apps/desktop/e2e/lessons.spec.ts`. One-line additions to the union barrels `packages/schema/src/events/index.ts` / `commands/index.ts` (`merge=union`).
- **Needs deps:** none.
- **Files:** Owns + read `core/context/film-history.ts`, `core/llm/steps/film-context.ts`, `core/llm/runner.ts`.
- **Steps (TDD for core/schema):**
  1. Schema round-trips (output, payloads, event) + JSON-schema snapshot.
  2. Failing step test (FakeBackend): stepId `lesson.propose`, effort low, max turns 2, user text has the ShotSpec, reason + note and the current Lessons section; `{lesson: "…"}` → one `lesson` row `proposed` + `lesson.upserted`; `{lesson: null}` → no row.
  3. Failing trigger test: `take.reject {reason}` with backend `signed_in` → one run; `signed_out` → none; the reject itself never waits for or fails because of the run.
  4. Failing command tests: approve appends `- <text>` under "Lessons" in `film.md`, writes a new `film_context_rev` + history file, status `approved`; dismiss → `dismissed`; both on a non-proposed lesson → `invalid_request`; size warning > 2,500 words surfaces as in 2.14.
  5. Renderer: `LessonsPanel` lists proposed lessons with Approve / Dismiss; Playwright: reject a take with reason → lesson appears → Approve → film.md contains it.
- **Acceptance:** a reject with reason yields at most one proposed lesson; `film.md` changes only on Approve (new revision in history); Dismiss removes it from the panel; nothing runs when the CLI is signed out; no vendor names outside `llm/backends/` (G3).
- **Test:** `pnpm --filter @kine/schema test -- lesson context`; `pnpm --filter @kine/core exec vitest run src/llm/steps/lesson-propose src/commands/context src/commands/take/reject`; `pnpm --filter @kine/desktop e2e -- lessons`; `pnpm verify`.
- **Review:** full (LLM step + protocol: new event and commands).
- **Commit:** `feat: propose film lessons from takes`
- **Known questions:** Q-9-27, Q-9-29.
