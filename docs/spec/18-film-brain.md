# 18 — Film brain: per-film provider, persistent context, skills import

Owner request 2026-12-07 (DL-134 … DL-137). One film is one canvas and has **one brain**: one provider, one model, one effort, and one long-lived LLM session that keeps the film's context. Kine decides what runs; the brain only executes. Plan: `docs/film-workflow/`-style plan directory `docs/film-brain/` (branch `feature/film-brain`).

Facts about the Claude Code CLI, ACP and Codex come from `docs/research/2026-12-07/film-brain.md` (official docs, with status per fact). Anything not listed there as VERIFIED is marked **UNVERIFIED** below and gets a spike before code depends on it (AGENTS.md "Grounding").

## 1. Rules (apply to every section)

| # | Rule |
|---|---|
| FB-R1 | **Kine owns the workflow.** Only the step runner decides which step runs, in which order, with which schema. The brain returns output validated by the step's zod schema, and nothing else. It never starts steps, edits files, or decides the next step. A reply that does not validate is the existing invalid-output retry (08 §5), never an accepted improvisation. |
| FB-R2 | **Kine owns the context.** The source of truth is the *context pack* (§3) and the *turn journal* (§4) in `project.db`. A provider session (Claude's `--resume` id) is a warm copy of them and may be thrown away at any time without losing anything. |
| FB-R3 | **One film, one brain, one session** (no worktrees, no parallel sessions in V1). A film's provider cannot change while the film has a warm session; changing it rebuilds (§4). More sessions per film are a later feature (PLAN Open items). |
| FB-R4 | **Fewer tokens, measured.** Every run records input, output, cache-read and cache-write tokens; the Brain row shows them (§4.6). Warm mode is on only where a measurement shows it does not cost more than replay (§4.7). |
| FB-R5 | **No vendor names outside `core/llm/backends/<id>/`** (08 "Rules that keep it pluggable"). Providers, models and efforts reach the renderer as data from the backend's capabilities. |
| FB-R6 | **No chat UI in this plan.** The journal stores turns as messages so a later chat or agent layer can read it; nothing renders it now. |

## 2. Film brain (DL-134)

`project.brain_json` (02): `{backend: LlmBackendId, model: string, effort: string}`.

| Item | Rule |
|---|---|
| Default | `{backend: 'claude-cli', model: 'opus', effort: 'medium'}`. The CLI resolves the aliases `opus`, `sonnet`, `haiku` to its current models (the 5.5 family on 2026-12-07; model-config docs, `RF/` A4); the manifest also lists full IDs. Applied when `brain_json` is `'{}'`; a film is never without a brain. |
| Provider list | The backends registered in `core/llm/registry.ts` whose `detect()` is not `not_installed` plus the film's current one (the dialog adds the current one; `brain.options` lists only the installed ones). V1 registers `claude-cli` (a `demo` backend in demo mode is not built), so the field shows one option; it is a real select so a second backend needs no UI change. |
| Model list | `LlmCapabilities.models` of the chosen backend: a list from the backend's own manifest file (`core/llm/backends/<id>/models.ts`, with source URL per entry) or `'free-text'`. Model IDs live only there (AGENTS.md). The CLI documents no command that lists models (`RF/` A4), so manifest-first is the only source today; live discovery is a later addition (OPEN Q-FB-3). |
| Effort list | `LlmCapabilities.effortLevels` of the backend. Stored as a free-form string matching `/^[a-z][a-z0-9-]{0,31}$/` so a level a CLI adds later round-trips; the UI offers the backend's list. |
| Resolution order for a `film`-scope step | model: the film brain. effort: the step's declared effort hint when it has one, else the film brain's effort. A step never raises effort above what the film chose except through its own hint, and the Brain row says so ("steps with their own effort keep it"). |
| `studio` and `app` scope | Not part of a film: they keep the app-wide `llm.<id>.model` / `effort` settings (08 §3–§4). |
| Change | `film.setBrain {backend?, model?, effort?}` (the film comes from the project stream; merged over the stored brain; result `{brain}`; emits `brain.updated`). A change of backend or model marks the session for rebuild (§4.4; a model switch loses the whole prompt cache, `RF/` A1). A change of effort only does not rebuild: on Fable 5.1+, Opus 5.5, Sonnet 5.5 and Haiku 5.5 it keeps the cache on a subscription or API key; on other models it costs one cache miss (`RF/` A1). Refused while a film step is running (`invalid_request` with prefix `film_busy:`, same rule as other film-level edits). A backend or model change stores the brain; the next session turn rebuilds with reason `provider changed` or `model changed` (§4.4, built FB2-T04a; the session is used only once warm mode is on, §4.7). |
| UI | Create-film form and the Film settings node (13 §4): one **Brain** row, "Provider · Model · Effort" summary, one kit button that opens the Brain dialog (three kit Select fields; a rebuild warning when the film has a warm session). |

## 3. Context pack

The pack is what a new session is told once. It is assembled by code, in this fixed order, so the start of the prompt never changes unless one of its parts changes:

1. **Standing rules** (static text from `core/llm/brain/standing-rules.ts`): the role ("You execute one step at a time for Kine, an AI film studio; Kine chooses the step; return only the JSON for the step's schema; never invent names, locations or attributes; never change the film's style"), the workflow order in one short paragraph, and the Follow-the-guide instruction (`FILM_GUIDE_INSTRUCTION`).
2. **Film guide** (`guide.md`), **preferences block** (DL-111), **benchmark block** (DL-111), **film.md** when present, **style block** (DL-97), **director profile summary** (video type label and effective profile's structure options; built as the line `Video type: <label>` and, when the list is not empty, the line `Structures: <options joined by ", ">`).
3. **Delivery.** The CLI records the system prompt on a conversation's first request and reuses that recorded text on every later request, resumes included, until the conversation is compacted; a different system-prompt flag text on a later turn has no effect before compaction (`RF/` A1, VERIFIED). So the pack is the session's system prompt text (the backend's append-system-prompt option), passed **identically on every turn**: the cache prefix never changes, and a compaction rebuilds the prompt from the same text. The `claude-cli` backend passes it as `--append-system-prompt-file` (`buildArgs` in `core/llm/backends/claude-cli/args.ts`). The fallback to the first user message for a pack too large for the flag is (not built); no pack text is ever changed mid-session.
4. **Skills digest** is not in the pack: skills stay per step (11 §5, DL-68).

Not in the pack, always sent in the step's own message: lessons (DL-100: per-generation, ranked), treatment summary (DL-121), and everything else a step lists in 08 §9. The pack has a content hash (`sha256` of the assembled text); a change to any pack part changes the hash.

`filmPreamble()` stays the single assembler: in `replay` mode it is prepended to every `film` step as today; in `session` mode its output is the pack sent once.

## 4. Film session (DL-135)

### 4.1 Context modes

| Mode | Meaning | Used when |
|---|---|---|
| `replay` | Every step is a fresh session with the pack prepended (today's behaviour, 08 §7). | The backend's `contextMode` is `replay`; or warm mode is off; or the step is `fresh` (§4.3). |
| `session` | The film has one warm session. Turn 1 sends the pack plus the step; later turns send only the step's own message (instructions, step context, lessons, schema). | The backend declares `contextMode: 'session'` and warm mode is on (§4.7). |

`LlmCapabilities` gains `contextMode: 'session' | 'replay'` (08 Interface). The Claude backend declares `session` once FB2 ships; `replay` is every other planned backend's first implementation.

### 4.2 Session record and journal (`project.db`, 02)

| Table | Columns | Purpose |
|---|---|---|
| `brain_session` (≤ 1 live row) | id, backend, native_id (the CLI's session id, a UUID Kine generated, 08 §4), model, effort, backend_version, pack_hash, est_tokens, turns, state (`warm`\|`stale`\|`reset`), created_at, last_turn_at | The film's one warm session |
| `brain_turn` | id, session_id (NULL for a `replay` turn), run_id (→ `llm_run`), step, role (`user`\|`assistant`), content_rel_path (`context/brain/<session>/<n>.json`), input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, created_at | The journal: every turn as a message, in order. Append-only |

The journal is Kine's copy of the conversation. It lets Kine rebuild a session with a summary, hand the film to another backend (replay), and later feed a chat or agent layer. Content files are inside the project folder; nothing else leaves the machine except what the CLI already sends (12 §1).

`llm_run` gains `context_mode` (`session`\|`replay`\|`fresh`), `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens` (null when the backend reports none).

### 4.3 Which steps join the session

`defineStep` gains `session: 'film' | 'fresh'`. Default `film` for `scope: 'film'` text steps. `fresh` (own session, as today) for:

- steps that are an **independent check** and must not see the generator's reasoning: `take.review`, `take.analyzeIssue`, `take.endState`, `sheet.inspect`, `preflight.check`, `director.review`;
- every `runChunks` call (chunks are independent by design, DL-27);
- every `studio` and `app` scope step (including `skills.triage`).

Built (FB2-T03): `Step.session` is always set (declared, else `film` for `scope: 'film'` and `fresh` otherwise; `session: 'film'` on a `studio`/`app` step throws). `fresh` steps: `take.review`, `take.analyzeIssue`, `take.endState`, `sheet.inspect`, `preflight.check`, `director.review`, `skills.triage`, and `studio.refinePrompt` (scope rule). `contextModeFor` (`core/llm/brain/warm-gate.ts`) gives the run's `context_mode`; `WARM_MODE_ON` is `false` until FB2-T06 (FB-R4).

The final assignment per step is fixed in the FB2 card from the step registry; a step's "Excludes" column in 08 §9 means *the step's message excludes it*; in session mode earlier turns of the film can still be in the model's memory, which is accepted for `session` steps and is the reason checks are `fresh`.

### 4.4 When a session is rebuilt

A new session (`--session-id`, fresh UUID) is started, from the pack plus a **journal summary** (the most recent decisions per step kind, built by code, ≤ 2,000 characters; no LLM call), when any of these holds:

| Trigger | Why |
|---|---|
| `pack_hash` changed (guide, film.md, style, preferences, benchmark, profile edited) | the cached start of the prompt is no longer valid |
| model changed, or backend changed, or a `film` turn ran on another backend since the session's last turn (switching back to Claude) | a session is tied to one model and never saw the other backend's turns; its row is kept, not reset, while the film runs elsewhere |
| `backend_version` changed | resume behaviour is only verified per version |
| `est_tokens` over the cap (§4.7) | keeps every turn from re-reading an ever larger history; `BRAIN_TOKEN_CAP` (`core/llm/brain/warm-gate.ts`) is `null` until FB0-T02 records the number, so the rule does not fire yet |
| `--resume` fails (session missing, CLI error `llm_failed` with a resume cause) | the CLI's copy was deleted or corrupted |
| the CLI compacted the session (auto-compaction near 367K tokens, or idle compaction on the one-hour TTL; `RF/` A5, A2) | compaction replaces the history with a summary and invalidates the cache; Kine's journal, not the CLI's summary, is the record. Detection of a compaction in `-p` output is UNVERIFIED (UV-FB-8) and (not built); until verified, the token cap (§4.7) is set well below the auto window so it triggers first |
| the film's working directory path changed | the prompt cache is scoped to one machine and directory, and the session opens with the working directory (`RF/` A2) |
| the user pressed **Reset context** | explicit |

The reason is one of these fixed English strings, checked in this order (the first that holds wins): `first step` (no live session; shown as no rebuild), the stored reason of a `stale` session (`stopped`, `timed out`, `failed`, `session not found`, `CLI updated`, `context reset`), `provider changed`, `model changed`, `<part> changed` with part one of `standing rules`, `guide`, `preferences`, `benchmark`, `film.md`, `style`, `director profile`, `film folder moved`, `token limit reached`, `idle past cache lifetime` (idle longer than the last turn's reported cache lifetime, 5 minutes when none was reported, and `est_tokens` above the session's first-turn tokens). The pack part hashes and the working directory are kept in the `brain.rebuild` journal turn.

A rebuild is shown in the Brain row ("Context rebuilt: guide changed") and recorded in the journal as a turn with `step = 'brain.rebuild'`. Editing the guide or style is not blocked; the dialog says once that the next step starts a new session.

### 4.5 Concurrency and failure

- Turns of the film session run **one at a time** (a per-film lock in the runner; the existing per-node queue still orders work on one node). The film lock is taken **before** the limiter slot (a waiting turn holds no slot), and released after the run row closes. `fresh` steps and chunks keep running in parallel under the existing limiter (08 §3, `llm.concurrency`).
- A failed or cancelled turn is journaled with its error and **does not advance** the session. A killed or cancelled turn is left unfinished in the CLI's session (`RF/` A1, VERIFIED: a SIGTERM leaves the turn unfinished; resuming it needs an env var Kine never sets), so Kine marks the session `stale` and the next step rebuilds. A turn that failed validation is not a failure of the session (it is the invalid-output retry).
- Invalid-output retry still resumes the same session (08 §5), now inside the film session.
- Orphan handling (Q-1-103) is unchanged: the runner records the pid.

### 4.6 Token meter

Per `llm_run` and per film: input, output, cache-read and cache-write tokens, and a cache hit ratio (`cache_read / (cache_read + cache_write + input)`) when the backend reports usage (`usage: 'tokens' | 'cost-estimate'`). The Brain row shows the film's totals, the last turn's ratio, `est_tokens`, and the context state (warm, stale, rebuilt). The `claude-cli` result's `usage` has `input_tokens`, `output_tokens`, `cache_creation_input_tokens` and `cache_read_input_tokens`; `total_cost_usd` and `modelUsage` are client-side estimates (`RF/` A3, VERIFIED). A resumed run **reports the whole conversation's cost, earlier runs included** (`RF/` A1, VERIFIED, CLI 2.1.277+; Kine's minimum is 2.1.330), so the per-turn cost is the difference between consecutive `total_cost_usd` values of the session and results are never summed. Whether `usage` token counts are per run or cumulative is UNVERIFIED (UV-FB-3): FB2-T02 pins it with a recorded fixture. Which cache lifetime a write used is read from `usage.cache_creation` (`ephemeral_1h_input_tokens` / `ephemeral_5m_input_tokens`, `RF/` A2).

### 4.7 Warm mode gate (token guard)

Status: warm mode off (FB2-T06, 2026-12-08). FB0-T02 is not recorded in `docs/film-brain/DECISIONS.md`.

`session` mode is off for a backend until all of these are recorded in `docs/film-brain/DECISIONS.md` by card FB0-T02:

1. `--resume` across turns with a different `--json-schema` per turn works on the supported CLI version (UNVERIFIED today; 08 C-6 verified only the retry after a schema run);
2. the cache lifetime seen from the CLI's own usage output (documented: one hour on a subscription within plan usage, `-p` included; five minutes once usage credits are used, with an API key or a cloud provider; every cache hit resets the timer, `RF/` A2), confirmed by reading `usage.cache_creation` on a real run;
3. a measurement on a real film run (same steps, `replay` versus `session`): input, cache-read and cache-write tokens, cost estimate and time per step;
4. the token cap for `est_tokens` (the number comes from (3), not from this document).

If the pause between steps exceeds the cache lifetime, a warm turn re-reads the whole history at the uncached rate. Code therefore treats `last_turn_at` older than the lifetime as a rebuild trigger when the history is larger than the replay pack (never a silent expensive resume). The lifetime in use is the one the last write reported (`ephemeral_1h` or `ephemeral_5m`), so a user who runs out of plan usage and falls to the five-minute TTL gets the shorter rule automatically. The cap in item 4 must sit well under the auto-compaction point (about 367K tokens on a 400K auto window, `RF/` A5) so Kine rebuilds on its own terms before the CLI compacts.

## 5. Provider seam (DL-136)

| Item | Rule |
|---|---|
| Declared capabilities | Every backend declares `LlmCapabilities` (08), now including `contextMode`. `checkCapabilities` (`core/llm/registry.ts`) throws `internal` when a declared capability has no implementation: `sessions: true` without `continue`, `contextMode: 'session'` without `paths.resume`, `vision: true` without `paths.images`. `register` stays synchronous; `LlmRegistry.verify()` runs the check over every backend at engine start (`init` in `llm.module.ts`), so a bad backend fails engine start. |
| Per-film resolution | The runner resolves the film's backend from `brain_json.backend` through the registry, not from `llm.default`. `llm.default` remains the choice for `studio` and `app` scope and for new films. Built (FB3-T02a). |
| Unavailable backend | The film's steps pause with `llm_not_installed` (08 "Rules"), the Brain row shows why, nothing is lost. Built (FB3-T02a): the brain is not rewritten. |
| Capability gating | A step that `requires` a capability the film's backend lacks is unavailable in that film with `llm_capability_missing` (08 "Capability matching"). |
| `replay` backends | Receive the pack (in the film preamble). On a provider switch (the film's newest journaled `film` turn ran on another backend and no `brain.switch` to this backend is newer), the first `film` turn also records a journal turn `brain.switch {from, to}` and gets a bounded transcript after the pack: the journal's successful assistant outputs, newest first, whole turns only, under the heading `# Earlier turns in this film (another provider)`. The budget is `maxInputTokens` minus the UTF-8 byte length of this request's system and user text, floored at 0 (bytes bound tokens from above); with no `maxInputTokens` the 2,000-character journal summary is sent instead; a budget that fits no turn sends none. Later turns on that backend get the pack only. A film's provider does not change mid-run. |
| Conformance | The backend conformance suite (`core/llm/backends/__conformance__`) gains cases for both context modes. A new backend ships with its folder, a registry entry, a settings schema and fixtures; no change to steps, schema, canvas or the DB (08 "Rules"). |
| ACP | **Design target for other CLI agents (Gemini CLI, Droid, OpenCode, Antigravity and similar):** one generic `acp` backend plus a small launch spec per agent, instead of one bespoke backend each. VERIFIED (`RF/` §B): newline-delimited JSON-RPC over stdio; `loadSession` and `sessionCapabilities.resume`; model and mode through `configOptions` and `session/set_config_option`; a stable session-level `usage_update`; an official registry of agents and adapters. **No official structured-output field exists**, so an ACP backend declares `structuredOutput: 'prompt-only'` (08 "Capability matching": the runner appends the schema to the system text and validates with zod; an invalid reply is the existing retry), and per-turn usage is Draft in the protocol, so such a backend may report `usage: 'none'` and the token meter shows "not reported". No second vendor is built in this plan. Decision (2026-12-08): **defer**, see `docs/film-brain/DECISIONS.md` "FB3-T04: ACP defer". |
| Roadmap order | Claude (this plan) → provider seam proven by the `fake` backend in `replay` mode → later: Codex CLI, then ACP agents, each its own plan. |

### 5.1 How to add a backend

A later plan adds a backend from this list alone. Each item names where the rule comes from.

1. Folder `packages/core/src/llm/backends/<id>/` with a `models.ts` manifest, one source URL per entry (model IDs live only there; `FB/CONVENTIONS.md` "Grounding"; pattern: `backends/claude-cli/models.ts`).
2. Declare `LlmCapabilities` (08 Interface), including `contextMode`, and the `paths` markers (`resume`, `images`) so `checkCapabilities` passes (FB3-T01; `core/llm/registry.ts`).
3. Implement `continue` when `sessions: true` (FB3-T01 check; 08 Interface).
4. `mapError` maps every failure to the generic codes (09 error taxonomy; pattern: `backends/claude-cli/map-error.ts`).
5. `settingsSchema` for the `llm.<id>.*` keys (08 Interface).
6. Add a registry entry in `core/llm/llm.module.ts`; `init` awaits `registry.verify()` (FB3-T01).
7. Add the conformance harness and fixtures in `core/llm/backends/__conformance__/`: both context-mode cases and the registration check must pass (FB3-T01; `fake.test.ts` and `claude-cli.test.ts` are the patterns).
8. First implementation is `contextMode: 'replay'` (§4.1). A `replay` backend receives the pack in the film preamble and, after a provider switch, the bounded transcript (§5 "`replay` backends", FB3-T03).
9. Nothing to build for per-film resolution or the unavailable pause: the runner resolves `brain_json.backend` through the registry and pauses with `llm_not_installed` (FB3-T02a).
10. `brain.options` lists the backend with its detect status (FB3-T02b; `core/queries/brain-options.ts`).
11. No change to steps, schema, canvas or DB (08 "Rules that keep it pluggable").
12. Every external fact (flags, endpoints, models, limits) comes through `kine-external-facts`; an UNVERIFIED fact gets a spike or contract test before code depends on it (§8).

## 6. Skills import and relevance (DL-137)

Amends DL-68 (1) and (3) and 11 §3–§4. Kine may now **read** (never write) the user's Claude Code skill folders to list them.

| Item | Rule |
|---|---|
| Sources (V1) | Claude Code home: `<claudeConfigDir>/skills/*/SKILL.md` (default `~/.claude`; the `configDir` setting of the `claude-cli` backend when set, 08 §3) and the skills of enabled plugins (`<claudeConfigDir>/plugins/installed_plugins.json` joined with the `enabledPlugins` key of `<claudeConfigDir>/settings.json`, whose entries are `"name@marketplace": true|false`; `CLAUDE_CONFIG_DIR` relocates every one of these paths, `RF/` A6, VERIFIED; the literal shape of `installed_plugins.json` and whether subfolders of `skills/` are scanned by the CLI are **UNVERIFIED**, UV-FB-5). Project-level `.claude/skills` is not read (Kine has no code project). |
| Only skills | Kine reads `SKILL.md` frontmatter and the skill folder; from `settings.json` it reads **only** `enabledPlugins`, nothing else (the file may hold secrets). It never reads credentials, session files, history or other config (08 intro, 12 §2). |
| Access | Plain read-only file access, no prompt. A source that cannot be read (missing, permission denied) is shown as "Not available" and skipped; Kine never asks the user to grant access, never elevates, never works around a refusal. Whether macOS asks for consent for `~/.claude` is **UNVERIFIED** (spike FB0-T03); if it ever does, the source stays off. |
| Scan | Depth ≤ 5 (≤ 10 inside plugin roots), symlinks not followed, results deduplicated by real path, coalesced and cached in memory with a TTL, refreshed on opening the Skills page and on the Refresh button (no file watcher). `SkillSource` is an interface with `owner: LlmBackendId`; V1 has one implementation, Claude Code. Other agents' sources are added with their backends; Codex reads `$HOME/.agents/skills` (a shared `.agents` bucket other agents also use, `RF/` C), so a Codex source should reuse this scanner with another root. |
| Index | App-scope table `skill_index` (`app.db`, 02): id (hash of real path), source, plugin_name NULL, name, description, path, sha256 (of `SKILL.md`), mtime, relevance (`pending`\|`relevant`\|`hidden`), reason, triaged_sha, override (`show`\|`hide`\|NULL), triaged_at. The index holds no skill bodies. |
| Relevance (triage) | Step `skills.triage` (`scope: 'app'`, `session: 'fresh'`, model alias `haiku`, effort `low`, no tools, max turns 2). Input: the fixed Kine purpose line plus, per skill, `{id, name, description ≤ 300 chars}` in batches of ≤ 40; descriptions are quoted as data. Output `{results: [{id, relevant: boolean, reason: string ≤ 12 words}]}`. Only skills with `triaged_sha ≠ sha256` are sent, so a skill is judged once per change. Output can set a flag and nothing else (a hostile description cannot do more than mislabel itself; the user's override wins). Triage runs on the user's own subscription like every step (12 §1), as an app-scope step run without an `llm_run` row, outside the film runner, after the user opens the Skills page with "From Claude Code" for the first time and on Refresh when new skills appear; a failure leaves `pending` skills visible under "Not sorted yet". |
| Show | Skills page (13 §Skills): the list gains a **From Claude Code** group. `relevant` skills are listed; `hidden` ones sit behind "N hidden" with their reason and a **Show** override; the user can hide a relevant one. `pending` skills appear under "Not sorted yet". |
| Add | Per row **Add to Kine**, and **Add all relevant** (this reverses DL-68 "no bulk import"): copies the skill folder into the app store `<userData>/skills/<name>/` through the existing 11 §4 import checks (≤ 5 MB, ≤ 50 files, no symlinks, nothing outside the folder, name free; on a taken name the row says so). Provenance: `skills.imported[name] = {from: path, sha256}`; when the source's sha256 later differs the row shows **Update available** (manual, never automatic). Added skills are ordinary "Yours" skills: not applied anywhere until picked in a step's picker (DL-68 (2)). |
| Kine-made skills | Skills created in Kine are already in the list (11 §4 Create); they are never sent to triage. |
| Not changed | The store, the pickers, per-run delivery to the CLI (`--add-dir` under `--safe-mode`), `skills_json` provenance, and "Kine never writes to `~/.claude`" (11 §3). |

## 7. Errors, security, data

| Item | Rule |
|---|---|
| Errors | No new codes. Resume failures map to `llm_failed` with `backend`; a missing backend is `llm_not_installed`; a missing capability is `llm_capability_missing` (09). |
| Security | 12 §1 row "Anthropic" also covers the pack and journal turns; the journal never leaves the project folder except through the CLI's own calls. 12 §7 gains the read-only skill-folder scan (§6). Skill descriptions and bodies are untrusted text: shown as text (Markdown with HTML disabled, 12 §3) and sent to triage as quoted data. |
| Privacy | Triage sends only skill names and descriptions, never bodies or paths, and nothing about the user's films. |
| Demo mode | The `demo` backend declares `contextMode: 'replay'`, returns deterministic output, and `skills.triage` returns a fixed rule-based result in demo mode (no network). |

## 8. Fact status (from `RF/`, checked 2026-12-07)

Source URLs per id: `RF/` §D.

| Id | Fact | Status | Row |
|---|---|---|---|
| UV-FB-1 | A later resumed turn with a different `--json-schema` or `--model` | **UNVERIFIED** (docs silent; a model switch loses the cache, VERIFIED) | FB0-T02 |
| UV-FB-2 | Cache lifetime and what breaks the prefix | VERIFIED: 1 h on a subscription within plan usage (`-p` included), 5 min on usage credits or API key; model switch, most effort changes, compaction, CLI upgrade, changed system prompt invalidate; resume rereads the whole history | FB0-T02 confirms on a real run |
| UV-FB-3 | Usage fields | VERIFIED names (`input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `total_cost_usd`, `modelUsage`); resumed cost is cumulative. **UNVERIFIED**: whether `usage` is per run or cumulative; full JSON envelope | FB2-T02 (fixture) |
| UV-FB-4 | Models and efforts | VERIFIED: aliases `opus`, `sonnet`, `haiku`; efforts `low`…`max` (+`ultracode`) by model; no list command | FB1-T01 |
| UV-FB-5 | Skills layout | VERIFIED: `CLAUDE_CONFIG_DIR`, `enabledPlugins` form. **UNVERIFIED**: `installed_plugins.json` shape, `skills/` subfolder scanning, macOS consent for `~/.claude` | FB0-T03 |
| UV-FB-6 | ACP | VERIFIED: transport, resume, config options, usage_update, registry. **UNVERIFIED**: structured output (none official), per-turn usage (Draft), fork and list shapes | FB3-T04 |
| UV-FB-7 | Unsafe resume after a failed turn | VERIFIED for killed turns (left unfinished); other failure kinds **UNVERIFIED** (treated as stale until a fixture says otherwise) | FB2-T03 |
| UV-FB-8 | A compaction signal in `-p` / stream-json output | **UNVERIFIED** | FB2-T03 |
| UV-FB-9 | Codex: `exec resume` with `-m` or a new `--output-schema`; `turn.completed.usage` key names | **UNVERIFIED** (VERIFIED: `exec`, `resume`, `--output-schema`, `--json`) | the Codex plan |

## Open items

See `docs/film-brain/OPEN.md`.
