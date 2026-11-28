# Kine V1 — Technical Spec

Status: Draft v1 · 2026-11-27 · Source: [`docs/PRD.md`](../PRD.md) (Draft v0.1)

This spec turns the PRD into buildable decisions. Where it differs from the PRD, the **Decision log** below wins. No app code lives here.

## Index

| # | File | Covers |
|---|---|---|
| 01 | [01-architecture.md](01-architecture.md) | Processes, monorepo, package boundaries, V2 readiness |
| 02 | [02-domain-model.md](02-domain-model.md) | Entities, SQLite schema (drizzle), indexes, migrations |
| 03 | [03-api-contract.md](03-api-contract.md) | zod commands/queries/events, seq stream, IPC bridge, `app-media://` |
| 04 | [04-state-machines.md](04-state-machines.md) | Node, card/attempt, take, shot, scene states; node-first; locking; chaining |
| 05 | [05-provider-layer.md](05-provider-layer.md) | Provider clients, adapter interface, manifest schema, prompt formatter, pre-flight |
| 06 | [06-model-manifests.md](06-model-manifests.md) | The 24 V1 model manifests, with sources |
| 07 | [07-generation-tracker.md](07-generation-tracker.md) | Pollers, adaptive interval, batching, limiter, backoff, resume, unknown submits |
| 08 | [08-llm-backends.md](08-llm-backends.md) | Pluggable LLM backend layer; Claude Code CLI backend (V1): detection, auth check, flags; per-step schemas, context assembly, draft review |
| 09 | [09-offline-errors.md](09-offline-errors.md) | Connectivity, pause/resume, error taxonomy, retry UX |
| 10 | [10-storage-media.md](10-storage-media.md) | Folder layout, naming, atomic download, sidecars, ffmpeg, MOV/ProRes, export, cleanup |
| 11 | [11-skills.md](11-skills.md) | Agent Skills format, scopes, versioning, rewrite vs append-raw |
| 12 | [12-security.md](12-security.md) | Keys, renderer isolation, CSP, fuses, logs, CLI sandboxing |
| 13 | [13-ui.md](13-ui.md) | Screens, wizard, canvas nodes, form, overlay, store, React Flow rules, perf budgets |
| 14 | [14-testing.md](14-testing.md) | Unit, contract fixtures, e2e, seeded 2-hour perf project |
| 15 | [15-build-release.md](15-build-release.md) | electron-builder, signing, notarization, auto-update, CI |
| 16 | [16-studio.md](16-studio.md) | Studio: Home prompt box for standalone image/video generation, Claude enhancement, live history, favorites (Phase 3) |
| — | [PLAN.md](PLAN.md) | Spikes, slices, atomic tasks, critical path |

## Decision log (answers to PRD review, 2026-11-27)

| ID | Topic | Decision | Replaces PRD text |
|---|---|---|---|
| DL-01 | Claude access | Kine runs the user's **existing, unmodified** `claude` CLI as installed and signed in on their machine. Kine has no login, no API key field for Anthropic, never injects auth env vars, never reads credentials. By default it strips inherited `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` and ignores the user's CLAUDE.md, skills, hooks and MCP servers (both opt-in). Invocation: stream-json in/out, Kine-generated session IDs, `--resume` only for the invalid-output retry ([08](08-llm-backends.md)). *Amended by DL-28.* | — (confirms PRD) |
| DL-02 | Deprecated models | No deprecated or shut-down model ships. Dropped: `gpt-image-2` (shutdown 2027-02-10), `gemini-3-pro-image-preview`, `gemini-3.1-flash-image-preview` (shut down 2026-06-25), all Kling 2.x (`kling-v2-6`, `kling-v2-5-turbo`, `kling-v2-1`), `seedance-1-5-pro-251215`. | V1 models table |
| DL-03 | Model list | **24 models**: 11 image + 13 video (see [06](06-model-manifests.md)). Added: `gemini-3-pro-image`, `gemini-3.1-flash-image`, `gemini-nano-banana-2.1`, `kling-4.0`, `kling-4.0-flash`, `kling-3.0-turbo`. | "25 models" |
| DL-04 | Draft → final | Draft mode only where the model has a native draft (Seedance 2.5 today). Final is produced from the **detail overlay** ("Finalize") and references the draft task. Other models generate directly (no draft). | "draft … then final with same seed" |
| DL-05 | Character identity on Seedance | V1 supports **AI-generated characters only**. A locked look is registered in the BytePlus **private asset library** (needs ModelArk Advanced Creation Rights + Access Key/Secret Key); Seedance requests reference `asset://<id>`, never the sheet image/URL. Without asset-library access, the user picks another provider for shots with characters. | "Verify for Seedance: real actor + AI character" |
| DL-06 | Real actors | Real-person verification is **out of V1** (console-only flow, no API). Kept in [Open items](#open-items-global) for later. | Real actor flow |
| DL-07 | Per-model options | Every option, limit and rule is per model in its manifest. The form shows only that model's fields; no shared "generic" option is shown for a model that lacks it. | — |
| DL-08 | Limits | The app follows each provider's documented limits (RPM, concurrency, refs, durations); user can lower, never raise above documented maximum unless provider docs say the limit depends on the account (then user sets it). | Risk 4 wording |
| DL-09 | Chained shots | **Strict**: a chained shot cannot generate anything (keyframe, draft or final) until the previous shot has an approved **final** take. | — |
| DL-10 | Claude usage | Automatic draft review: on in autopilot, off for manual drafts, per-project toggle. Pre-flight: rule checks always (free); Claude checks (film-context contradiction, content-filter risk) only in autopilot or on "Check". | Pre-flight "at no cost" |
| DL-11 | Project duplicate | **Not in V1.** Approved script stays locked; changing the story after approval is a future feature (see open items). | "duplicate the project as a new version", home "duplicate" action |
| DL-12 | Engine host | Headless engine runs in an Electron **utilityProcess**, not the main process; main keeps windows, keychain, protocol, OS integration. | "Main hosts the headless engine" |
| DL-13 | State vocab | Node state machine and attempt (card) state machine are separate; badge is a projection. See [04](04-state-machines.md). | Three conflicting lists |
| DL-14 | Final prompt | Deterministic adapter formatter is the default; Claude rewrite only when a skill is set to "Rewrite with Claude". | — |
| DL-15 | Style & voices | Style block is a node in the Scenes-and-sheets stage; voice reference lives on the character (look) sheet. ElevenLabs is out of V1 (also removed from Settings → Providers). | Settings "then ElevenLabs" |
| DL-16 | Variants | `n` variants = `n` takes, each with its own attempts. | — |
| DL-17 | Spend | Show provider-reported usage units (tokens, images, seconds) and cost only when returned. Never estimate. | — |
| DL-18 | Window close | Closing the last window keeps the engine running in tray/menu bar while jobs are in flight; Quit asks if jobs are in flight. | — |
| DL-19 | Button name | "Create videos" everywhere. | "Generate videos" |
| DL-20 | Skills on sheets | Skill picker arrives with slice 7; earlier slices have an editable prompt only. | — |
| DL-21 | LLM backends | LLM work runs through a **pluggable backend layer** ([08](08-llm-backends.md)). V1 builds one backend, `claude-cli`: the creator's own Claude **subscription** via their CLI, chosen for creators' budgets (flat plan, no per-token API bill). Anthropic API key, Codex CLI, OpenAI-compatible APIs and local models are designed-for backends added later without changing steps, canvas, schema or engine. In V1, API-key users can still run through their own CLI (`inheritAuthEnv`). *Amended by DL-28.* | PRD "user's own Claude Code CLI" (generalized) |
| DL-22 | Parallel-friendly layout | Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs. Process: `docs/process/parallel-work.md`. | 01 "one handler file per command namespace" |
| DL-23 | Concurrent slices | Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS. All other slices stay one at a time. Project-level exception to the owner's global "finish one slice before the next" rule, requested 2026-11-27. | PLAN.md "one slice at a time" |
| DL-24 | Package manager | **pnpm 12** pinned via `packageManager: "pnpm@12.11.2"`; dependency build scripts allowed with `allowBuilds` in `pnpm-workspace.yaml`. Human decision 2026-11-27. | 01 "pnpm 9 workspaces" |
| DL-25 | Renderer origin | The packaged renderer loads only from a custom privileged **`app://`** scheme served by `protocol.handle`; `loadFile`/`file:` are never used. The `app://` origin is what main checks before handing the engine port to a window, and main sets the CSP header on `app://` responses (meta tag too). Human decision 2026-11-27. | 12 §3 "`app://` or `file` from asar" |
| DL-26 | Phase 0 spike scope | Spikes run with the resources available on 2026-11-27: **S1** scripts are written and dry-run but every paid run is NOT RUN (no BytePlus key); S1.1–S1.4 + S1.7 must run before slice 1 tasks 1.14/1.16 (PLAN PL-4). **S3.5** is a local ad-hoc hardened-runtime signing check; notarization and the clean-mac launch move to task 1.35. **S2.4** sample scripts come from a deterministic generator with ground truth, committed under `spikes/cli/fixtures/`. Windows halves and CI runs are NOT RUN (no Windows machine, no git remote) but their scripts/commands are committed. Human decisions 2026-11-27. | PLAN.md S1, S2.4, S3.5 acceptance as written |
| DL-27 | Long LLM outputs | `script.extract` is **chunked**: the script is pre-split deterministically on scene headings into chunks of at most **25 scenes**, chunks run through the 2-process queue, and subjects are merged and `missing[]` is **computed in code** (never trusted from the model). Scripts up to ~30 scenes stay one call. `script.write` stays one call with a **900 s** timeout and no target-length cap (instructions ask for about one page per minute of target length). New PLAN task 1.22a. Evidence: S2.4 (p50 754 s for 120 scenes, ~7 s/scene). Human decision 2026-11-28. | 08 §6 "extract/split 300 s", "text steps 180 s" for `script.write`; PLAN PL-2 |
| DL-28 | CLI login only | Kine uses only the creator's signed-in `claude` CLI login in V1. Before spawning, Kine strips every auth-overriding env var: `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_PROFILE` and federation vars, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`. The `inheritAuthEnv` opt-in is **removed**. Kine never stores, reads or injects any token. The Anthropic API (key) path is **out of V1** (no `anthropic-api` backend, no API-key route through the CLI). The Test ping fails when the CLI's `init.apiKeySource` is not `none`. Human decision 2026-11-28. | DL-01 "strips inherited `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` … (both opt-in)"; DL-21 "API-key users can still run through their own CLI (`inheritAuthEnv`)" |
| DL-29 | Unknown submits | A create call that ends in a definitive **4xx** is *rejected* (no task, not billed). A **5xx**, a **2xx without a task id**, or a **network error after the request was sent** is *unknown*: the attempt goes to `unknown`, is reconciled via the provider list (slice 3) or confirmed by the user, and a create is **never auto-retried**. Human decision 2026-11-28 (proposal S1.6). | 07 / 09 auto-retry of 5xx on submit |
| DL-30 | Distribution and updates | No Apple Developer ID, no app stores. Installers (`.dmg`, `.zip`, `.exe` NSIS) are published on **public GitHub Releases** of the Kine repo (made public before the first release) and linked from the marketing site. macOS builds are **ad-hoc signed** with **hardened runtime off** and are **not notarized**; Windows builds are **unsigned**. Users see Gatekeeper / SmartScreen first-launch warnings. Updates (task 9.10): both platforms check the public GitHub Releases API and show "Update available" with a download link; **no silent install**. Human decision 2026-11-28. | 15 §2–§4 signing, notarization, auto-update; PLAN 1.35 "signed/notarized", 9.10 "install on quit"; S3.5 option A/B |
| DL-31 | Proxy fallback | When no hardware H.264 encoder is available, Kine uses the `libvpx-vp9` software fallback (10 §5) **only if** the shipped ffmpeg build contains it and the GATE-WIN-MEDIA / CI measurement shows it at or above about 1× realtime; otherwise Kine makes **no proxy** and plays the original file. No extra libvpx build work in V1 (the CI builds of 2026-11-28 already contain `libvpx-vp9`: BtbN win64 lgpl-shared and the mac arm64 LGPL build; revisit for ProRes imports in slice 4). Human decision 2026-11-28. | 10 §5 VP9 fallback; PLAN PL-3 |
| DL-32 | Provider facts without a key | No BytePlus key exists yet. Provider tasks are built on official docs plus evidence observed in the owner's production integration (private codebase, observed 2026-11-28). Values neither source confirms stay **UNVERIFIED** in the manifest's `unverified[]`. The S1 live re-runs (and the audio-ref / first-last-frame probes) become **pre-release checks** run when a key exists. Human decision 2026-11-28. | DL-26 "S1.1–S1.4 + S1.7 must run before slice 1 tasks 1.14/1.16"; PLAN PL-4 |
| DL-33 | Dialogue and voices | After a scene is split into shots, **`ShotSpec.dialogue` is the source of truth** (edited via `shot.update`); `dialogue_line` rows record what extraction produced. A speaking character whose shot look has no voice reference falls back to the most recently set voice reference of another look of the same character, with a `PF-VOICE` warning; over-limit refs still block. Human decision 2026-11-28. | — (spec silent) |
| DL-34 | Seedance keyframes | When a start frame exists, Seedance requests use frame mode and **drop look reference images** (the frame already carries the character); the user can switch the card to omni-reference mode instead. In frame mode Kine **sets `ratio=adaptive` automatically** with a note (SE-2 becomes a `set` rule, not a block). Human decision 2026-11-28. | 06 SE-1/SE-2 as blocking rules |
| DL-35 | Export location | Exports always go to `<project>/exports/<timestamp>_<scope>/`; after a job the dialog offers **Reveal**. The user-chosen destination folder is parked (post-V1). Human decision 2026-11-28. | 10 §7 "or user-chosen folder via main dialog"; 13 Export dialog "destination" |
| DL-36 | Model visibility | Every manifest fact must be confirmed from **official provider docs** (or a recorded contract fixture). A model with a required fact that cannot be confirmed is **hidden**; an unconfirmed optional capability (e.g. `seed`) ships **off**. Human decision 2026-11-28. | 06 "not enabled by default" (undefined) |
| DL-37 | Soak test | The 8 h soak runs nightly on a **self-hosted macOS runner**; a 30-minute variant runs on GitHub-hosted runners (hosted jobs are capped at 6 h, https://docs.github.com/en/actions/reference/limits). Human decision 2026-11-28. | 14 / PLAN 9.12 "perf CI nightly" on hosted runners |
| DL-38 | Visual design | **Superseded by DL-48.** Kine V1 is **dark mode only**: no theme toggle, no light theme, no `prefers-color-scheme` branching (`color-scheme: dark`). Clean, quiet, dense desktop-tool style: neutral near-black surfaces, one accent (Kine brand purple `#5C2DFB` from `kine-logo.svg`), 1 px borders, no heavy shadows or gradients, one line-icon set (`lucide-react`). Design tokens (CSS custom properties in `renderer/styles/tokens.css`) are the only source of colour, radius, spacing and type; screens are built from `renderer/ui/*` primitives; plain CSS (CSS Modules + global tokens), no CSS-in-JS runtime, no Tailwind. App frame = left sidebar, top bar with project/canvas tabs, bottom status bar that carries the 09/13 status signals (banners only for urgent cases). Full rules: [13 §14](13-ui.md#14-visual-design). Colour values sampled by the owner from a reference desktop app (colours and layout style only, not a design to copy). Human decision 2026-11-28; closes 13 UI-4. **Amended 2026-11-28 (owner, typography):** UI font is **Geist** (variable woff2 bundled locally from `@fontsource-variable/geist`, OFL-1.1, no CDN), mono `"SF Mono"…` stack, body 13/20 px, size tokens `--text-3xs…--text-2xl` (10/11/12/13/14/16/18/20/24 px) as the only font sizes (13 §14.1); values taken by the owner from the reference app's shipped stylesheet. | 13 UI-4 "V1 dark first" (open); 13 §3 top bar "connectivity/provider banners" |
| DL-39 | Windows npm `claude.cmd` | On Windows, a `claude` resolved to an npm `.cmd`/`.bat` shim is **detected and auth-checked** (constant-argument `cmd.exe /d /s /c` wrapper, Q-1-67/Q-1-70) but **LLM steps do not run** through it: step arguments (`--json-schema`, prompts via flags) cannot be passed through `cmd.exe` safely. Detect reports the shim with the hint "LLM steps need the native Claude Code installer (claude.exe)" and a link to Anthropic's install docs; steps fail fast with `llm_incompatible`. Human decision 2026-11-28. | 08 §1 known path `%APPDATA%\npm\claude.cmd` (now detect-only) |
| DL-40 | Home = Studio | The Home screen no longer lists projects. Projects are listed and managed only in the sidebar (open, new, import, rename, export folder, trash, locate). Home shows the Studio ([16](16-studio.md)). Owner request 2026-11-28. | 13 §3 Home row, 13 §1 screen map |
| DL-41 | Studio library | Standalone (non-project) generations live in a built-in **Studio library** at `<projectsRoot>/_studio/`: same schema, migrations, engine, tracker, folder rules and `app-media://` as a project; registered in `app.db.projects` with `kind = 'studio'` and never shown as a project. Human decision 2026-11-28. | — |
| DL-42 | Studio prompt enhancement | On Studio submit, Claude (default LLM backend) enhances the prompt automatically via step `studio.enhancePrompt` when the "Enhance with Claude" toggle is on (default on); no review step. Backend unavailable, failed, timed out or interrupted → the raw prompt is sent and the item shows why. Human decision 2026-11-28. | — |
| DL-43 | Studio attachments | The Studio prompt box accepts image attachments (first/last frame, reference images) only in the roles and counts the selected model's manifest allows; studio images can be reused as inputs. Human decision 2026-11-28. | — |
| DL-44 | Studio models and options | The model dropdown lists only **usable** models (provider key valid, visible per DL-36, not deprecated) for the chosen type. Each manifest option is one chip under the prompt box; options a model lacks are never shown; advanced ones under "More". Human decision 2026-11-28. | — |
| DL-45 | Studio history | History filters: All · Images · Videos · Favorites. One history item per output (take); favorites mark a take. Item actions: re-run, edit & resubmit (fills the box only on this explicit action), download, reveal, delete, finalize (native draft), and all of them in the detail overlay. "Send to project" is not in scope. Human decision 2026-11-28. | — |
| DL-46 | Studio timing | The Studio is built **after Phase 2**, as unit H in Phase 3. Human decision 2026-11-28. | PLAN Phases |
| DL-47 | LLM command `backend` field; `app.ping` result | `llm.detect` / `llm.test` / `llm.openLogin` / `llm.setPath` take an **optional** `backend` (a registered `LlmBackend` id; omitted = the default backend, V1 `claude-cli`; an unregistered id → `invalid_request`). `app.ping` returns `{pong:true, at}` (`at` = engine epoch ms). Found by the slice-1 verification (V6): plan 1.06 / Q-1-42 shipped these shapes without recording the conflict. Numbered DL-40 on the Phase 2 branch, renumbered DL-47 when merged with the Studio decisions DL-40…46. Decided by the parent under the owner's session instruction to take recommended options (2026-11-28). | 03 §3 `{backend}` required; 03 §4 `app.ping` `{ok:true}` |
| DL-48 | Design system (supersedes DL-38) | The approved design handoff in `docs/kine-system-design-handoff/` (read-only) is the visual and behavioral source for the renderer: `design/reference/*.html` screens, then `design/components/bundle.css` + `design/tokens/tokens.css` as the **only** CSS vocabulary (`k-*` classes, imported once in the renderer entry), then `design/docs/behavior-and-motion.md` (IDs M/H/C/R/G). Dark is the default, set by `data-theme` on `<html>`; **light is supported**; theme follows the OS until the user overrides it (G7). Fonts: bundled Inter + JetBrains Mono (replace Geist). Icons: `lucide-react` `strokeWidth={1.75}` via the SCREEN-MAP table. Inline reference values with an exact token/type-class equivalent use it; otherwise the literal is copied with a `kine-allow: ref <file>` comment and listed in `MIGRATION.md`. Home variant **A**. Home Studio UI is built against fixtures only until unit H's backend exists. Presentation-only migration: no IPC, store, persisted-format or business-logic changes. Human decision 2026-11-28. | DL-38; 13 §14 (tokens table, Geist, CSS Modules + `renderer/ui/*` primitives) |

## PRD issues found (all resolved above or in a file's open items)

| Type | Issue | Resolved by |
|---|---|---|
| Contradiction | 3 different state lists (node / card / badge) | DL-13 |
| Contradiction | "Create videos" vs "Generate videos" | DL-19 |
| Contradiction | 4 canvas stages vs Style/Voices as numbered nodes | DL-15 |
| Contradiction | Script locked vs version history `v001/v002` | Versions only before approval ([04](04-state-machines.md#script-lock)) |
| Contradiction | ElevenLabs key in Settings vs out of V1; `Voice.providerVoiceId` | DL-15 |
| Contradiction | Two final-prompt paths | DL-14 |
| Contradiction | Skills on sheets (slice 2) vs skills slice 7 | DL-20 |
| Contradiction | 500+ nodes perf target vs per-scene sub-canvases | Budget applies to busiest single canvas ([13](13-ui.md)) |
| Contradiction | Main hosts engine vs UI speed first | DL-12 |
| Contradiction | Recommended 10–20 s shots vs models capped at 10–15 s | `recommended = min(15, model.max)` ([08](08-llm-backends.md)) |
| Docs conflict | Seedance draft "same seed"; real-person API; character library API | DL-04, DL-05, DL-06 |
| Docs conflict | 4 dead/deprecated IDs, Kling 2.1 gone, Seedance 1.5 unlisted | DL-02, DL-03 |
| Docs conflict | Providers "reject over limit" — BytePlus actually queues over concurrency | [07](07-generation-tracker.md) |
| Gap | Chained shots vs draft/final | DL-09 |
| Gap | Claude usage for review/pre-flight | DL-10 |
| Gap | Variants, spend units, window close | DL-16..18 |
| Gap | Undo scope, lock-file staleness, crash reports | [04](04-state-machines.md), [10](10-storage-media.md), [12](12-security.md) |

## Verification legend

- Facts about third-party APIs carry a source URL (checked 2026-11-27).
- **UNVERIFIED** = not confirmed on an official page; must be proven in a spike or contract test before code relies on it.
- Model IDs, limits and params live only in manifests ([06](06-model-manifests.md)); UI code never hard-codes them.

## Glossary

| Term | Meaning |
|---|---|
| Node | A canvas node (Idea, Script, Scenes, Sheet, Style, Shots). Has a node state. |
| Subject | A character, prop or location extracted from the script. |
| Look | A variant of a subject (e.g. "suit", "injured"). PRD also says "variant". One locked sheet per look. |
| Card | A generation slot on a node: sheet card (per look), keyframe card (start/end per shot), video card (per shot). |
| Take | One intended output of a card (a settings snapshot). Draft, final or standard. |
| Attempt | One submit try of a take. Failed tries are kept. |
| Job | The provider-side task of an attempt (provider job ID, poll state). |
| Asset | Any file the project owns (sheet, take, proxy, poster, frame, voice ref, import, export). Addressed by ID. |
| Identity | A provider-side registration of a locked look (BytePlus asset ID, Kling element ID). |
| Manifest | Data describing one model: capabilities, limits, params, rules. |
| ShotSpec | Structured shot fields written by Claude; adapters format them into a model prompt. |
| Engine | `packages/core` running headless in the utility process. |
| LLM backend | A plug-in that runs LLM steps (`claude-cli` in V1 only, DL-28; other CLIs or local models later). |

## Open items (global)

| # | Item | Owner / when |
|---|---|---|
| G-1 | Anthropic terms: re-read Claude Code legal & compliance page ("third-party developers … route requests through … plan credentials") against Kine's model (user's own unmodified CLI) before public release. Quote: https://code.claude.com/docs/en/legal-and-compliance.md | Before v1.0 release |
| G-2 | Real-person verification (console QR flow) — later version | Post-V1 |
| G-3 | Project duplicate / story versions after script lock — future or community | Post-V1 |
| G-4 | BytePlus asset library `CreateAsset` needs a public HTTPS URL (base64 not accepted: observed in the owner's production integration 2026-11-28); Kine has no public host. Default: lock-time registration from the fresh Seedream result URL (valid 24 h); trusted-output (05 §8 option c, UNVERIFIED) and the PL-1 switch are decided when the pre-release live checks run (DL-32). ([05](05-provider-layer.md#8-identity-registration), `docs/spikes/S1.md`) | Pre-release live checks (DL-32); slice 2 plan switch table |
| G-6 | User-chosen export destination (DL-35) | Post-V1 |
| G-7 | Code signing / notarization / silent auto-update if Kine ever gets an Apple Developer ID or a Windows certificate (DL-30) | Post-V1 |
| G-5 | Built-in editor (v1.1–1.2, OpenCut) — not specified here | v1.1 |
