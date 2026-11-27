# Slice 8 — Idea node

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 8 (`PLAN.md:350-353`); schedule: `PLAN.md` § Group B combined waves (`PLAN.md:263-267`), which overrides the per-slice wave table.
Branch: `slice/08-idea` · Base: `main` after slice 3 PASS and B.00 merged (sha recorded at branch cut; this plan was written against `9093a53`) · Max parallel: Group B cap 4 (`PLAN.md` § Group B "Builders"; K-5 pending), slice 8 never has more than 2 tasks in one wave.
Task branches / worktrees: `task/08/<id>` at `.worktrees/08-<id>` (`scripts/guard.sh` G8 strips leading zeros, so `slice/08-idea` and `task/08/…` both resolve this file, `scripts/guard.sh:56-58`).

## Goal

PRD § Canvas flow / "1. Idea (optional)" and "2. Script" (`docs/PRD.md:124-133`), PLAN `8.01–8.04`: on the project root canvas the **Idea** node (premise, genre, tone, target length, audience) is expanded by the LLM backend into a logline, synopsis and acts (`idea.expand`); from there the backend writes the full script (`script.write`, command `script.generate`) as a new `script_version` (`v001`, then a new version per regenerate) that the user can edit inline and approve with slice 1's flow; **Skip** goes straight to the Script node in paste mode. End-to-end: Idea → synopsis → script with the fake `claude` (`docs/spec/14-testing.md:101`).

## Global constraints

Decision log (verbatim, `docs/spec/README.md`):
- DL-01: Kine runs the user's **existing, unmodified** `claude` CLI as installed and signed in on their machine. Kine has no login, no API key field for Anthropic, never injects auth env vars, never reads credentials. By default it strips inherited `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` and ignores the user's CLAUDE.md, skills, hooks and MCP servers (both opt-in). Invocation: stream-json in/out, Kine-generated session IDs, `--resume` only for the invalid-output retry ([08](08-llm-backends.md)).
- DL-11: **Not in V1.** Approved script stays locked; changing the story after approval is a future feature (see open items).
- DL-13: Node state machine and attempt (card) state machine are separate; badge is a projection. See [04](04-state-machines.md).
- DL-20: Skill picker arrives with slice 7; earlier slices have an editable prompt only.
- DL-21: LLM work runs through a **pluggable backend layer** ([08](08-llm-backends.md)). V1 builds one backend, `claude-cli` … Anthropic API key, Codex CLI, OpenAI-compatible APIs and local models are designed-for backends added later without changing steps, canvas, schema or engine.
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs.
- DL-23: Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS.

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- LLM work goes through the pluggable `LlmBackend` layer; vendor-specific code lives only in `packages/core/src/llm/backends/<id>/`. V1 backend: `claude-cli` (the user's own subscription via their CLI).
- Node-first rule: create and persist the node/card before starting its work.

Pluggability rules (`docs/spec/08-llm-backends.md:25,102-105`): step definitions own "input/output zod schemas, instructions, context builder (§9), requirements (`vision`, `files`), effort hint, post-validation" and never know "which backend runs it; contains CLI flags or vendor names". Steps, runner, schema, renderer contain no vendor flags or names (lint rule + `scripts/guard.sh` G3). UI copy names the backend only through its `displayName`.

Shared exact values (all from the spec; no other values may be introduced):

| Value | Exact | Source |
|---|---|---|
| Step `idea.expand` | trigger Idea node · tools none · max turns 3 · effort `medium` · output `{logline, synopsis, acts[{name, summary}]}` | `docs/spec/08-llm-backends.md:276` |
| Step `script.write` | trigger Idea → Script · tools none · max turns 3 · effort `high` · output `{title, markdown}` | `08-llm-backends.md:277` |
| Context | `idea.expand` gets "idea fields"; `script.write` gets "idea + synopsis + acts, skills" | `08-llm-backends.md:352-353` |
| Session | "Every step starts a **fresh session** (`--session-id`); only the invalid-output retry resumes." | `08-llm-backends.md:272` |
| Timeouts | "text steps 180 s; extract/split 300 s; image review 240 s (tunable after S2)" — **`script.write`: 900 s, single call** (DL-27, human 2026-11-28) | `08-llm-backends.md:264`, `README.md` DL-27 |
| LLM concurrency | "2 concurrent `claude` processes (setting 1–4); FIFO per project, script order" (runner-owned) | `08-llm-backends.md:263` |
| Effort level names | `low`\|`medium`\|`high`\|`xhigh`\|`max` (documented, https://code.claude.com/docs/en/cli-reference.md; `low`/`high` run live, `medium` not run live — runner/backend concern, slice 8 tests use fakes) | `08-llm-backends.md:214` |
| Commands | `idea`: `idea.update`, `idea.expand`, `idea.skip`; `script`: `script.paste`, `script.generate`, `script.edit`, `script.approve` | `docs/spec/03-api-contract.md:84-85` |
| Command schema file | "Each has a zod payload + zod result in `packages/schema/src/commands/<namespace>.ts`" | `03-api-contract.md:76` |
| Events used | `node.upserted`, `script.version.added` (id, version, approved_at), `llm.run.updated` (step, status, error), `llm.progress` (volatile, runId, phase) | `03-api-contract.md:53-54,64,71` |
| `idea` table | `id, node_id, premise, genre, tone, target_length_min, audience, logline, synopsis, acts_json, updated_at` (created by B.00) | `docs/spec/02-domain-model.md:51-53` |
| `script_version` | `id, version INTEGER UNIQUE (1,2,3 → script/v001.md), source pasted\|generated\|edited, rel_path, sha256, llm_run_id NULL, created_at, approved_at` | `02-domain-model.md:55-64` |
| `node` | type includes `idea`, `script`; `canvas` `root`; `idem_key` UNIQUE; state `preparing`\|`working`\|`ready`\|`failed`\|`interrupted`\|`paused`; approval `none`\|`approved`\|`locked`; `x, y` | `02-domain-model.md:139-151` |
| idem keys | `idea`, `script` (root nodes) | `docs/spec/04-state-machines.md:51` |
| Script lock | Before approval: "paste, generate, edit (each save = new `script_version`)"; after: "all `script.*` mutations rejected `locked`" | `04-state-machines.md:166-171` |
| Script file | `script/v{NNN}.md`; text written `tmp/<name>.<rand>` → `fsync` → `rename` → `fsync(dir)` | `docs/spec/10-storage-media.md:56,71` |
| Run log folder | `context/runs/<llmRunId>/` (runner-owned) | `10-storage-media.md:14`, `08-llm-backends.md:389` |
| Error codes | `llm_*` per 09; `locked` = "command rejected · Locked: <what>"; `invalid_request` for invalid payloads | `docs/spec/09-offline-errors.md:96-102`, `03-api-contract.md:28` |
| Idea node UI | `IdeaNode`: "premise, genre, tone, length, audience; logline/synopsis/acts" · actions "Expand, Skip" | `docs/spec/13-ui.md:77` |
| Script node UI | `ScriptNode`: "version picker (pre-approval), Markdown preview, editor (lazy)" · "Paste, Generate, Edit, Approve; read-only + lock icon after approval" | `13-ui.md:78` |
| Root canvas | "Fixed pipeline: Idea → Script → Scenes & sheets" | `13-ui.md:55` |
| Node components | `nodeTypes` module-level constant; node `data` = `{ id }` only; `React.memo`; fields read from the store with field selectors | `13-ui.md:73,140,150-151` |
| Heavy panels | "script editor … lazy-loaded (`React.lazy`)" | `13-ui.md:155` |
| No CLI | "without the CLI, LLM steps are off and the user pastes the script and writes prompts by hand" | `docs/PRD.md:87` |
| Unfinished UI flag | "Lands behind `settings.dev.flags.<flag>` until the slice's last task flips it on. Flags removed by the end of the slice." Flag name here: `settings.dev.flags.ideaNode` (Q-8-r1) | `docs/spec/PLAN.md:20` |
| e2e | Playwright Electron, fake `claude` (`tooling/fake-claude`, selected by `llm.setPath`), `KINE_USER_DATA` per test, no fixed ports | `docs/spec/14-testing.md:56,80-86` |

Spike facts this slice relies on (binding where VERIFIED, `docs/spikes/S2.md`):
- VERIFIED (S2.3, S2.4, 2.1.330): `--json-schema` with stream-json returns `structured_output`; `--tools ""` text steps finish with `num_turns` 2 (so max turns 3 suffices for a text step); nullable / `additionalProperties:false` schemas accepted; structured outputs up to ~126k output tokens (~200 KB JSON) with no truncation; throughput ~140–160 output tokens/s (`S2.md` § S2.4).
- UNVERIFIED, NOT RUN: `--resume` retry turn (S2.7). Slice 8 does not depend on it directly: the invalid-output retry is runner/backend behaviour (1.21/1.21b) with a spec'd fresh-run fallback (`08-llm-backends.md:244`), and slice 8 tests use `FakeBackend` / fake `claude`. No slice-8 gate. If the parent wants live evidence before 8.04, the exact command is `KINE_SPIKE_OUT=<abs path> node spikes/cli/stream.ts schema-stream && node spikes/cli/stream.ts resume-retry && node spikes/cli/stream.ts config-dir` then `node spikes/cli/check-fixtures.ts` (`S2.md:41`).
- NOT MEASURED: `script.write` latency/size (`08-llm-backends.md:272` "Other steps: not measured"). Settled by DL-27 (900 s, single call); see Q-8-1.

### Consumed contracts (from units not yet built; parent re-checks against real code at refresh)

| Contract | Spec name / location | Producer | Used by |
|---|---|---|---|
| `LlmBackend`, `LlmRequest`, `LlmResult`, `LlmCapabilities` | `08-llm-backends.md:31-64` | 1.11 (`core/llm/backend.ts`) | 8.01, 8.02 (types only, via runner) |
| Step runner: llm_run rows, node state changes, retry once, zod validation, timeouts, concurrency, error → pause/interrupt | `core/llm/runner.ts`, `08-llm-backends.md:26` | 1.21 | 8.01, 8.02 |
| Step definition shape + convention-discovered step registry (one file per step in `core/llm/steps/`) | `08-llm-backends.md:25`, DL-22 | 1.21 / 1.22 (`script-extract.ts` is the reference step) | 8.01, 8.02 |
| `FakeBackend` (in-memory) for step/runner unit tests | `core/llm/backends/fake/`, `14-testing.md:51` | 1.21 | 8.01, 8.02 tests |
| Step output schemas live in `schema/llm/<step>.ts`, converted with `z.toJSONSchema` | PLAN 1.22 (`schema/llm/script-extract.ts`), `08-llm-backends.md:244` | 1.22 | 8.01, 8.02 |
| `claude-cli` backend + fake `claude` (`tooling/fake-claude`, scenarios by env var) | `08-llm-backends.md` §4–§6, `14-testing.md:56-70` | 1.21b / 1.36 | 8.03 (Playwright), 8.04 |
| `llm.status` app event + CLI status in `app.snapshot` (LLM availability for disabling Expand / Write script) | `03-api-contract.md:68,106` | 1.12 | 8.01, 8.02 UI |
| Node domain + node-first creation helper with `idem_key` dedupe; root canvas reading nodes from the store; `nodeTypes` registry | `core/domain/node.ts`, `desk/renderer/canvas/*`, PLAN 1.19 | 1.19 | 8.01, 8.03 |
| Project lifecycle hooks by convention: one file per hook `packages/core/src/project/hooks/<name>.ts` exporting `hook = defineProjectHook({ id, onCreate?(tx, ctx), onOpen?(tx, ctx) })`, globbed by 1.17, run inside the create/open transaction in file-name order; 1.19 adds `hooks/script-node.ts` for the root `script` node; no list of root node types in code (R-P9/R-P14, `slice-1.md` Q-1-48) | PLAN 1.17/1.19 | slice 1 | 8.01 (`hooks/idea-node.ts`) |
| Script node + `script_version` persistence: atomic `script/v{NNN}.md` writer, next-version allocation, `script.version.added` event, `script.paste`, `script.approve`, approval lock check | `core/commands/script/*`, `desk/renderer/nodes/ScriptNode.tsx`, PLAN 1.20 | 1.20 | 8.02, 8.03 |
| `script.edit` command + inline editor (each save = new version, source `edited`) | `03-api-contract.md:85`, `04-state-machines.md:169` | 1.20 ships both (R-P8) | 8.02 acceptance "inline edit" |
| Event persistence (`event` table, seq, frames); event schemas **one file per namespace** under `schema/events/<namespace>.ts`, aggregated by an `export … from` barrel (R-P11) | PLAN 1.08 | 1.08 | 8.01 (`schema/events/idea.ts`) |
| `project.snapshot` composed from per-entity contributors: core `packages/core/src/queries/project-snapshot/<entity>.ts` (globbed; exports `contributor = { key, read(db) }`), section schema `packages/schema/src/snapshot/<entity>.ts` augmenting `interface ProjectSnapshotSections {}` + runtime section registry, barrel `snapshot/index.ts` (`slice-1.md` Q-1-50) | `03-api-contract.md:108`, PLAN 1.06/1.17 | 1.06/1.17 | 8.01 (`idea` contributor) |
| Renderer store entities by convention: one file per entity `apps/desktop/src/renderer/store/entities/<name>.ts` exporting `{ name, initial, handlers: { '<event.type>': (draft, event) => void } }`, discovered by `import.meta.glob(..., { eager: true })` in `store/index.ts`; `applyFrame` folds a frame into one `set()` (R-P13, `slice-1.md` Q-1-51) | PLAN 1.09 | 1.09 | 8.01 (`entities/ideas.ts`) |
| Event schemas register per file through `events/map.ts` (`interface EventMap {}` + runtime registry, `defineEventSchemas`) (`slice-1.md` Q-1-50, task 1.08a Interfaces) | PLAN 1.08 | 1.08a | 8.01 (`events/idea.ts`) |
| Command schemas one file per namespace, aggregated by `export … from` barrels (R-P11) | `03-api-contract.md:76` | slice 1 | 8.01 (`schema/commands/idea.ts`), 8.02 (`schema/commands/script.ts`) |
| `nodeTypes` built from a convention glob over `desk/renderer/nodes/*Node.tsx` (R-P7, DL-22) — adding `IdeaNode.tsx` needs no registry edit | `13-ui.md:73`, DL-22 | 1.19 | 8.01 |
| Fake `claude` picks its output per step: the runner sets each step's JSON Schema top-level `title` = step id; the fake reads it from `--json-schema` and serves `tooling/fake-claude/fixtures/<slice>/<stepId>/<scenario>.json` (or `.ndjson`), `<scenario>` from `KINE_FAKE_CLAUDE_SCENARIO` (default `ok`); later slices add fixture files only (R-P10, `slice-1.md` Q-1-49, Q-GB-24) | `14-testing.md:56` | slice 1 (1.21, 1.21b) | 8.03, 8.04 (fixtures only) |
| Script-node slots `apps/desktop/src/renderer/nodes/script/slots/*.tsx`, each exporting `{ order, Slot }` with `Slot({ nodeId })`, mounted once in `ScriptNode.tsx` (B.01b item 3, Q-GB-1, Q-GB-7) | — | B.01b (G0, on `main`) | 8.01, 8.02 (`slots/ScriptGenerateSlot.tsx`) |
| Error codes `llm_credit`, `llm_timeout`, `llm_incompatible` in `ErrorCodeSchema` (R-P12) | `08-llm-backends.md:86` | slice 1 | 8.01, 8.02 (via runner) |

**Layout note:** the paths above follow the parent's rulings to slice 1 (R-P7–R-P12). If slice 1 lands a different layout, the `kine-build-slice` refresh step maps slice 8's owned files onto the real layout before dispatch.
| Dev flags: AppSettings key `dev.flags` (open string-keyed boolean map after B.01a item 5, Q-GB-8); effective flags = stored ∪ `KINE_DEV_FLAGS` env (comma list), merged into `app.snapshot` (`slice-1.md` Q-1-27). e2e enables with `KINE_DEV_FLAGS=ideaNode` | `PLAN.md:20` | slice 1, B.01a | 8.01–8.04 |
| `idea` table (and any `idea`-related column) | `02-domain-model.md:51-53` | **B.00** (`docs/plans/slice-B.md`) | 8.01–8.03 |
| `command_log` idempotent replay by `commandId` | `03-api-contract.md:29` | slice 1 command bus | all commands |

## Waves

Group B combined waves (`PLAN.md:263-267`) are the schedule. Verified per `docs/process/parallel-work.md`: dependencies in earlier waves; Owns pairwise disjoint within slice 8 in every wave (G2: 8.02 and 8.03 share no file — 8.01 pre-creates the stubs and the only `ScriptNode.tsx` / `IdeaNode.tsx` edits so neither G2 task touches them); no DB-schema owner (B.00 did it); no hot file owned (no new dependencies).

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| G0 | — | B.00, B.01a, B.01b on `main` (Q-GB-1): B.00 must include the `idea` table (`02-domain-model.md:51-53`); B.01b adds script-node slots | Cut `slice/08-idea` from `main` after unit B |
| G1 | 8.01 | none (no new deps) | Only shared edit: `ScriptNode.tsx` (paste intent), plus union barrels. Group-wide integration order puts 8.01 after 6.01 (`group-B.md` G1 order) |
| G2 | 8.02, 8.03 | none | 8.02 owns `schema/commands/script.ts` edit; 8.03 owns `core/commands/idea/skip.ts`. Integrate 8.02 then 8.03 (last two of G2 group-wide) |
| G3 | 8.04 | none | Slice e2e (fixtures only, R-P10) + dev-flag removal; then `kine-verify-slice 8` |

### Files slice 8 owns per combined wave (input for `docs/plans/group-B.md`)

New files (slice 8 only, no clash possible):
- G1 (8.01): `packages/schema/src/commands/idea.ts` (+test), `packages/schema/src/llm/idea-expand.ts` (+test), `packages/core/src/llm/steps/idea-expand.ts` (+test), `packages/core/src/domain/idea.ts` (+test; also covers the hook), `packages/core/src/commands/idea/update.ts` (+test), `packages/core/src/commands/idea/expand.ts` (+test), `packages/schema/src/events/idea.ts` (+test), `packages/core/src/queries/project-snapshot/idea.ts` (+test), `packages/schema/src/snapshot/idea.ts`, `packages/core/src/project/hooks/idea-node.ts`, `apps/desktop/src/renderer/store/entities/ideas.ts`, `apps/desktop/src/renderer/nodes/IdeaNode.tsx`, `apps/desktop/src/renderer/nodes/idea/IdeaForm.tsx`, `apps/desktop/src/renderer/nodes/idea/WriteScriptButton.tsx` (stub), `apps/desktop/src/renderer/nodes/idea/SkipButton.tsx` (stub), `apps/desktop/src/renderer/nodes/idea/flag.ts`, `apps/desktop/src/renderer/nodes/script/slots/ScriptGenerateSlot.tsx` (stub; slot path per Q-GB-7), `apps/desktop/src/renderer/nodes/script/paste-intent.ts` (+test). Paths per `docs/plans/group-B.md` § Slice 8 matrix and § Plan deltas (Q-GB-5, Q-GB-7, Q-GB-24).
- G2 (8.02): `packages/schema/src/llm/script-write.ts`, `packages/schema/src/llm/script-write.test.ts`, `packages/core/src/llm/steps/script-write.ts`, `packages/core/src/llm/steps/script-write.test.ts`, `packages/core/src/commands/script/generate.ts`, `packages/core/src/commands/script/generate.test.ts`, `apps/desktop/src/renderer/nodes/idea/WriteScriptButton.tsx`, `apps/desktop/src/renderer/nodes/script/slots/ScriptGenerateSlot.tsx`.
- G2 (8.03): `packages/core/src/commands/idea/skip.ts`, `packages/core/src/commands/idea/skip.test.ts`, `apps/desktop/src/renderer/nodes/idea/SkipButton.tsx`, `apps/desktop/e2e/idea-skip.spec.ts`.
- G3 (8.04): `apps/desktop/e2e/idea.spec.ts`, fake-claude fixture data files `tooling/fake-claude/fixtures/slice-8/idea.expand/<scenario>.json` and `tooling/fake-claude/fixtures/slice-8/script.write/<scenario>.json` (Q-1-49, Q-GB-24); edits to slice-8 files `IdeaNode.tsx`, `slots/ScriptGenerateSlot.tsx`, `WriteScriptButton.tsx`, `SkipButton.tsx`, `apps/desktop/e2e/idea-skip.spec.ts` (drop flag setup); deletes `nodes/idea/flag.ts`.

**Shared files** (exist on `main` from slices 1–3; the matrix planner must check them against slices 4–7):

| Wave | Task | Shared file (expected path; exact path from slice-1 plan) | Edit |
|---|---|---|---|
| G1 | 8.01 | `apps/desktop/src/renderer/nodes/ScriptNode.tsx` (B.01b in G0, then only 8.01 in Group B, Q-GB-7) | open paste mode when `useScriptPasteIntent(nodeId)` fires (≈5 lines); the generate slot is a slot file, no mount edit |
| G1 | 8.01 | union barrels `packages/schema/src/commands/index.ts`, `events/index.ts`, `snapshot/index.ts` (`merge=union`) | one `export … from './idea'` line each |
| G2 | 8.02 | `packages/schema/src/commands/script.ts` (namespace file, R-P11) | add `script.generate` payload/result |

No longer shared (R-P7, R-P8, R-P10, R-P11, R-P13, R-P14; Q-GB-5, Q-GB-24): `schema/events.ts`, the `project.snapshot` handler, renderer store registration / `applyFrame`, project create/open handlers, the `nodeTypes` constant, `script/edit.ts` + editor, `tooling/fake-claude/*` code, the dev-flag definition (Q-GB-8).

Group B cross-check (resolved in `docs/plans/group-B.md`): 7.04b puts its picker in a new slot file `nodes/script/slots/ExtractSkillPicker.tsx` and never edits `ScriptNode.tsx`, so within Group B only 8.01 edits it (Q-GB-7). Store entities are one file each (`ideas.ts` here, `exportJobs.ts` in 4.06), so there is no G1 store clash (Q-GB-5). Slice 8 never edits the root-canvas top bar (4.06), the runner (7.04a only, Q-GB-27) or any flag definition (Q-GB-8).

## Answers & rulings

Binding for every task. Class A cite a source; class B are planner rulings with cost if wrong.

- Q-8-r1 [B] (all) Dev flag name and placement → `settings.dev.flags.ideaNode`, read only in `apps/desktop/src/renderer/nodes/idea/flag.ts` (`useIdeaNodeFlag()`), used by `IdeaNode.tsx`, `WriteScriptButton.tsx`, `SkipButton.tsx`, `slots/ScriptGenerateSlot.tsx` (each renders `null` when off). The flag name lives only in slice-8 components and e2e setup (`KINE_DEV_FLAGS=ideaNode`, `slice-1.md` Q-1-27); no flag definition file is edited (Q-GB-8). The engine seeds the idea node regardless (data, not UI). 8.04 deletes `flag.ts` and its call sites. Source: `PLAN.md:20`. Cost if wrong: rename in 5 slice-8 files.
- Q-8-r2 [B] (8.01, 8.02, 8.03) File layout → commands `core/commands/idea/{update,expand,skip}.ts`, `core/commands/script/generate.ts`; steps `core/llm/steps/{idea-expand,script-write}.ts`; output schemas `schema/llm/{idea-expand,script-write}.ts` (mirrors 1.22's `schema/llm/script-extract.ts`); command payloads `schema/commands/idea.ts` (all three idea commands defined by 8.01 so 8.03 never edits it). Source: DL-22, `03-api-contract.md:76`, PLAN 1.22. Cost if wrong: file moves.
- Q-8-r3 [B] (8.01) `idea.expand` output schema (JSON Schema via `z.toJSONSchema`, S2.4 pattern of all-required + `additionalProperties:false`, VERIFIED accepted): `{ logline: string (min 1), synopsis: string (min 1), acts: array (minItems 1) of { name: string (min 1), summary: string (min 1) } }`, all required, no extra keys, no max lengths (the spec gives none; do not invent). Stored: `idea.logline`, `idea.synopsis`, `idea.acts_json` (= the `acts` array). Source: `08-llm-backends.md:276`, `S2.md` § S2.4 Facts. Cost if wrong: schema tweak.
- Q-8-r4 [B] (8.01) `idea.expand` input and instructions → user message = the idea fields that are non-null (premise, genre, tone, target length in minutes, audience), labelled; premise required non-empty (command rejects `invalid_request` "Add a premise first" otherwise); instructions (system text) tell the model to expand into a logline, synopsis and acts that fit the target length, without vendor names. Re-expand overwrites logline/synopsis/acts (the `idea` table has no history, `02-domain-model.md:51-53`). Source: `08-llm-backends.md:352`, PRD `docs/PRD.md:126-127`. Cost if wrong: prompt text only.
- Q-8-r5 [B] (8.01) `idea.update` payload → `{ ideaId, patch }` where `patch` is a partial of `premise, genre, tone, targetLengthMin (positive integer), audience, logline, synopsis, acts` (nullable strings; `acts` array of `{name, summary}`); the user may hand-edit expand results (13 lists them as node contents). Emits `idea.upserted` with changed fields only (`03-api-contract.md:43`, patch rule). Not undoable in V1 (04 §9 undo list does not include idea fields). Cost if wrong: one schema field.
- Q-8-r6 [B] (8.01, 8.02, 8.03) After script approval (`project.script_locked_version_id` non-null) every `idea.*` mutation and `script.generate` is rejected `locked` ("Locked: script approved"); the Idea node renders read-only. Source: `04-state-machines.md:171` (script.*), DL-11 (story fixed after approval) extended to the idea. Cost if wrong: drop one guard.
- Q-8-r7 [A] (8.01, 8.02) Node states: Expand sets the **idea** node `working` → `ready` / `failed` / `paused` / `interrupted` via the runner; `script.generate` sets the **script** node `working` → `ready` etc. Node-first: the node exists before work (both nodes are seeded). Retry on a failed/interrupted node re-issues the same command (`idea.expand` / `script.generate`); LLM work is never auto-retried after interruption. Source: `04-state-machines.md:5-31`, `09-offline-errors.md:96-101`.
- Q-8-r8 [A] (8.01, 8.02, 8.03) No LLM backend usable (`llm.status` not `signed_in`/`not_required`, or onboarding skipped) → Expand and Write script disabled with the backend status message; Skip and Paste stay enabled. Source: `docs/PRD.md:87`, `08-llm-backends.md:106`.
- Q-8-r9 [B] (8.02) `script.write` output schema: `{ title: string (min 1), markdown: string (min 1) }`, all required, `additionalProperties:false`. The saved file `script/v{NNN}.md` is `markdown` verbatim (UTF-8); `title` is kept only in the run's `output.json` (runner) — no DB column exists for it (`02-domain-model.md:55-64`) and it is not shown. Cost if wrong: show it later from the run output.
- Q-8-r10 [B] (8.02) `script.generate` payload `{ scriptNodeId }` (idea read from the single `idea` row). Preconditions: idea has non-empty synopsis and ≥1 act (else `invalid_request` "Expand the idea first"); script not approved (else `locked`); no `script.write` run already in flight for this node (second press returns the in-flight `{ runId, existing: true }`, mirrors node-first double-press, `04-state-machines.md:37-47`). Result `{ runId }`; returns immediately (long work, `03-api-contract.md:144`). On success, in one transaction: allocate next version via slice 1's helper, write file atomically, insert `script_version(source='generated', llm_run_id=<runId>)`, emit `script.version.added`; script node → `ready`. Regenerate = the same command again → next version; earlier versions untouched. Source: `04-state-machines.md:169`, `03-api-contract.md:54`. Cost if wrong: guard tweak.
- Q-8-r11 [A] (8.02) `script.write` context = idea fields + synopsis + acts (+ skills: none appended in slice 8; Q-8-4). Fresh session, tools none, max turns 3, effort high. Source: `08-llm-backends.md:272,277,353`.
- Q-8-r12 [B] (8.03) `idea.skip` semantics → payload `{ ideaId }`; ensures the `script` root node exists (node-first via the idem helper, idem_key `script`; normally it already exists), persists nothing else, result `{ scriptNodeId, existing }`. The renderer then focuses the script node and raises the paste intent (`requestScriptPaste(scriptNodeId)`), which makes `ScriptNode` open its paste editor. The Idea node stays on the canvas, unchanged, and can still be used later. Skip is disabled once the script is approved (`locked`). If the script already has versions, Skip still opens paste mode (a paste adds a new version, `04-state-machines.md:169`). Source: PRD `docs/PRD.md:128` "A Skip button goes straight to the Script node in paste mode", `03-api-contract.md:84`. Cost if wrong: add a persisted "skipped" flag later (kv), UI tweak.
- Q-8-r13 [B] (8.01) Idea node position when seeded → left of the script node on the same row: `x = scriptNode.x − 480`, `y = scriptNode.y` (if slice 1's seeding convention defines pipeline positions, use that instead). Positions persist via `node.update` like every node. Cost if wrong: one constant.
- Q-8-r14 [B] (8.01) Cross-task contract stubs created by 8.01 so G2 tasks own disjoint files: `WriteScriptButton.tsx`, `SkipButton.tsx` each export a memoized component `({ nodeId }: { nodeId: string }) => null`; `slots/ScriptGenerateSlot.tsx` exports the B.01b slot shape `{ order, Slot }` with `Slot({ nodeId }) => null` (Q-GB-7); `paste-intent.ts` is complete in 8.01 (`requestScriptPaste(nodeId)`, `useScriptPasteIntent(nodeId, onOpen)`; a tiny module-level subscription, consumed once). Cost if wrong: none beyond the stubs.
- Q-8-r15 [B] (8.01–8.03) Renderer tests: pure helpers (paste intent) in vitest under `apps/desktop/src`; node UI is covered by Playwright (8.03, 8.04) — no new component-testing dependency. Cost if wrong: add tests later.
- Q-8-r16 [A] (all) Error codes: 08 lists `llm_timeout`, `llm_credit`, `llm_incompatible` (`08-llm-backends.md:86,253,256-257`) but `packages/schema/src/errors.ts:4-32` lacks them → parent ruling **R-P12**: slice 1 adds them. Slice 8 uses whatever the runner emits; a `script.write` timeout surfaces as `llm_timeout`.

Parent answers (2026-11-28):
- Q-8-2 [B] (asked by planner, Task 8.01) How does the renderer get idea data? → (a): add a persisted `idea.upserted` event (changed fields only) and an `idea` field in `project.snapshot`, following the 03 §2 pattern (`node.upserted`, `subject.upserted`, …). The parent writes this into `docs/spec/03-api-contract.md` in its docs(spec) commit. 8.01 implements it as new files `schema/events/idea.ts` + an idea snapshot contributor (R-P11). Source: parent ruling 2026-11-28. Applies to: 8.01, 8.04. Cost if wrong: low.
- Q-8-4 [B] (Task 8.02) Skills on `idea.expand` / `script.write`? → (a): slice 8 ships without skill pickers and appends no skills; default skills reach `script.write` through the runner once 7.04/7.06 are on `main`. The in-node picker for the Idea/Script nodes is a new small slice 9 task. Source: parent ruling 2026-11-28. Applies to: 8.02. Cost if wrong: low (later UI addition).
- X-1 → **R-P9**: slice 1 seeds the `script` root node and does not hard-code root types; slice 8 creates the idea node idempotently with `ensureIdeaNode` in its own `core/domain/idea.ts`, called from `packages/core/src/project/hooks/idea-node.ts` (`hook = defineProjectHook({ id: 'idea-node', onCreate, onOpen })`, `slice-1.md` Q-1-48, R-P14, Q-GB-24). File-name order runs it after `script-node.ts`, so the script node exists for positioning (Q-8-r13). No edit to 1.17/1.19 files. Applies to: 8.01.
- X-2 → **R-P7** [A, DL-22]: `nodeTypes` is built from a convention glob over `desk/renderer/nodes/*Node.tsx`; adding `IdeaNode.tsx` needs no registry edit. Applies to: 8.01.
- X-3 → **R-P8** [A]: `script.edit` + the inline editor ship in 1.20; 8.02 does not own them and only verifies a generated version can be edited into a new `edited` version. Applies to: 8.02.
- X-4 → **R-P10**: slice 1's fake `claude` selects its output per step from per-slice fixture data files; 8.04 adds fixture files only. Applies to: 8.03, 8.04.
- **Group B matrix** (`docs/plans/group-B.md`, rulings Q-GB-* accepted): 8.01 paths per Q-GB-5 (store entity `store/entities/ideas.ts`), Q-GB-24 (hook `project/hooks/idea-node.ts`; contributor `queries/project-snapshot/idea.ts` + `schema/snapshot/idea.ts`; fake-claude fixtures `fixtures/<slice>/<stepId>/<scenario>.json`), Q-GB-7 (generate slot in `nodes/script/slots/`; only 8.01 edits `ScriptNode.tsx` in Group B), Q-GB-8 (no flag definition edits), Q-GB-26 (shared slice 1–3 e2e helpers read-only; new helpers only in slice-8 files). Owns below match the matrix § Slice 8. Applies to: all.
- **R-P11**: event and command schemas are one file per namespace, aggregated by `export … from` barrels (`packages/schema/src/*/index.ts`, `merge=union` per `.gitattributes`); `project.snapshot` is composed from per-entity contributors by convention. 8.01 owns `schema/events/idea.ts` and an idea snapshot contributor instead of editing `events.ts` / the snapshot handler. If slice 1 lands a different layout, the refresh step re-maps. Applies to: 8.01, 8.02.

Human decisions (class D, 2026-11-28):
- Q-8-1 [D] (Task 8.02) `script.write` timeout? → **900 s, single call** (DL-27). Basis: S2.4 measured 126k output tokens in ≤ 805 s with valid output. The parent records DL-27 in `docs/spec/README.md` and 08 §6/§7. Applies to: 8.02, 8.04.
- Q-8-3 [D] (Task 8.02) Long generated scripts: cap the target length? → **no cap**; the `script.write` instructions ask for about one page per minute of target length (DL-27). Applies to: 8.01 (target length field unbounded beyond positive integer), 8.02.
- DL-28 (context): CLI login only, no `inheritAuthEnv`. No slice-8 change (slice 8 never touches backend env).

No open questions remain.

## Tasks

### Task 8.01 — Idea node + `idea.expand`

- **Implements:** `docs/spec/08-llm-backends.md:276` "`idea.expand` | Idea node | none | 3 | medium | `{logline, synopsis, acts[{name, summary}]}`"; `08:352` "idea.expand | idea fields"; `docs/spec/13-ui.md:77` "`idea` | `IdeaNode` | premise, genre, tone, length, audience; logline/synopsis/acts | Expand, Skip"; `docs/spec/03-api-contract.md:84` "`idea` | `idea.update`, `idea.expand`, `idea.skip`"; PRD `docs/PRD.md:124-127` "Input: a free-text premise plus genre, tone, target length and audience. The LLM expands it into a logline, synopsis and act structure."
- **Exact values:** step id `idea.expand`, tools none, max turns 3, effort `medium` (`08:276`); timeout = text-step 180 s (`08:264`); idea columns (`02:51-53`); node type `idea`, idem_key `idea`, canvas `root` (`02:143-146`, `04:51`); output schema per Q-8-r3; payloads per Q-8-r5 / Q-8-r12; flag `settings.dev.flags.ideaNode` (Q-8-r1); position Q-8-r13; error codes `invalid_request`, `locked`, `llm_*` (`09:96-102`).
- **Interfaces:** creates `IdeaExpandOutputSchema` (`schema/llm/idea-expand.ts`); `IdeaUpdatePayload`, `IdeaExpandPayload`, `IdeaSkipPayload` + results (`schema/commands/idea.ts`); step definition `ideaExpandStep` (`core/llm/steps/idea-expand.ts`); `ensureIdeaNode(tx, project)`, `getIdea(db)`, `patchIdea(tx, patch)` (`core/domain/idea.ts`); command handlers `idea.update`, `idea.expand`; event `idea.upserted` (`schema/events/idea.ts`, registered via `events/map.ts` augmentation) + `idea` snapshot contributor (`core/queries/project-snapshot/idea.ts` exporting `contributor = { key: 'idea', read(db) }`, section schema `schema/snapshot/idea.ts`) (Q-8-2, Q-1-50); store entity `store/entities/ideas.ts` (`{ name: 'ideas', initial, handlers: { 'idea.upserted': … } }`, Q-1-51); project hook `project/hooks/idea-node.ts` (Q-1-48); renderer `IdeaNode`, `IdeaForm`, `useIdeaNodeFlag`, `requestScriptPaste` / `useScriptPasteIntent`, stub components (Q-8-r14). Consumes: step runner + step registry (1.21), node-first helper (1.19), FakeBackend, `llm.status`.
- **Depends on:** slice 1–3 and unit B (B.00 `idea` table, B.01b script-node slots) on `main`. Answers used: Q-8-2, R-P7, R-P9, R-P11, Q-GB-5, Q-GB-7, Q-GB-24.
- **Owns:** exactly the G1 list under "Files slice 8 owns per combined wave" (matrix § Slice 8, G1 column); plus one `export … from './idea'` line in each union barrel `packages/schema/src/commands/index.ts`, `packages/schema/src/events/index.ts`, `packages/schema/src/snapshot/index.ts` (matrix: union rows); shared edit `apps/desktop/src/renderer/nodes/ScriptNode.tsx` (paste intent only, Q-GB-7). Nothing else: no edit to `events/map.ts`, the snapshot handler, `store/index.ts`, project create/open, `nodeTypes`, or any flag definition.
- **Needs deps:** none.
- **Files:** Owns + read: `docs/plans/slice-1.md` (runner/step conventions), `core/llm/steps/script-extract.ts` (reference step), `core/llm/runner.ts`, `core/domain/node.ts`, `core/commands/script/*`.
- **Steps:**
  1. TDD schema: `schema/llm/idea-expand.test.ts` — valid object parses; missing `acts`, empty `acts`, extra key rejected; `z.toJSONSchema` output has `required` for all keys and `additionalProperties:false`. Then `idea-expand.ts`. Same for `schema/commands/idea.test.ts` (update patch partial, `targetLengthMin` positive int, skip payload).
  2. TDD core: `domain/idea.test.ts` (temp project DB) — `ensureIdeaNode` is idempotent (second call returns existing, one row in `node` and one in `idea`); `patchIdea` writes only given fields and emits `idea.upserted` with that patch. `steps/idea-expand.test.ts` with `FakeBackend` — request has stepId `idea.expand`, effort `medium`, maxTurns 3, timeout 180 000 ms, no file requirements, user text contains the non-null idea fields; post-validation stores the output; no vendor strings in the step file.
  3. TDD commands: `commands/idea/update.test.ts`, `expand.test.ts` — expand with empty premise → `invalid_request`; after script approval → `locked`; happy path: idea node `working` then `ready`, `idea.logline/synopsis/acts_json` set, `idea.upserted` emitted; FakeBackend invalid-twice → node `failed` `llm_invalid_output` (runner behaviour, asserted end-to-end); `commandId` replay emits nothing.
  4. Add `schema/events/idea.ts` (+ test) and the snapshot section `schema/snapshot/idea.ts` + contributor `core/queries/project-snapshot/idea.ts` (+ test: snapshot of a new project contains `idea` with null fields); add store entity `store/entities/ideas.ts` (`idea.upserted` handler merges the patch); add hook `project/hooks/idea-node.ts` calling `ensureIdeaNode` in `onCreate` and `onOpen` (test in `domain/idea.test.ts`: create then open twice → one idea node and row).
  5. Renderer: `IdeaNode.tsx` (`React.memo`, data `{id}`, field selectors) with `IdeaForm` (premise textarea, genre, tone, target length minutes, audience; logline/synopsis/acts display + edit; debounced `idea.update`), Expand button (`idea.expand`; disabled per Q-8-r8; spinner/`llm.progress` phase while `working`; error + Retry on `failed`/`interrupted`; amber reason on `paused`); mounts `WriteScriptButton` and `SkipButton` stubs. Add the stubs (incl. `slots/ScriptGenerateSlot.tsx`, picked up by B.01b's slot glob), `paste-intent.ts` (+ vitest), `flag.ts`; edit `ScriptNode.tsx` only to honour the paste intent.
  6. `pnpm verify`.
- **Acceptance:** (a) a new project shows an Idea node left of the Script node on the root canvas when `settings.dev.flags.ideaNode` is on, and exactly one idea node/row after any number of creates/opens; (b) editing premise/genre/tone/length/audience persists and survives reload; (c) Expand with FakeBackend output fills logline, synopsis and acts (shown in the node) — PLAN "Logline, synopsis, acts"; (d) node goes `preparing/ready → working → ready`, and `failed` with Retry on invalid-twice; (e) Expand disabled when no backend is usable; (f) all `idea.*` rejected `locked` after script approval; (g) no vendor name/flag in `core/llm/steps/idea-expand.ts`, schema or renderer (guard G3 + lint); (h) `ScriptNode` unchanged visibly (slot renders null, paste intent unused yet).
- **Test:** `pnpm --filter @kine/schema test -- idea` · `pnpm --filter @kine/core test -- idea` · `pnpm --filter @kine/desktop test -- paste-intent` · `pnpm verify` (all green) · `bash scripts/guard.sh` → `guards: PASS`.
- **Review:** full (LLM step + protocol: new event and snapshot field).
- **Commit:** `feat: expand idea into synopsis`
- **Known questions:** Q-8-r1…r8, r13–r16; Q-8-2, R-P7, R-P9, R-P11 answered.

### Task 8.02 — `script.write`

- **Implements:** `08-llm-backends.md:277` "`script.write` | Idea → Script | none | 3 | high | `{title, markdown}`"; `08:353` "script.write | idea + synopsis + acts, skills"; `03-api-contract.md:85` `script.generate`; `04-state-machines.md:169` "Before approval | paste, generate, edit (each save = new `script_version`)"; PRD `docs/PRD.md:132` "Coming from Idea: Claude writes the full script; the user can edit it inline or regenerate it."; PLAN `PLAN.md:351` "Full script v001 from idea; inline edit; regenerate (new version)".
- **Exact values:** step id `script.write`, tools none, max turns 3, effort `high` (`08:277`); timeout **900 s**, single call, no target-length cap (DL-27; held in one constant in `script-write.ts`); instructions ask for about one page per minute of target length (DL-27); `script_version.source = 'generated'`, `llm_run_id` set (`02:55-64`); file `script/v{NNN}.md`, atomic write (`10:56,71`); event `script.version.added` (`03:54`); schema per Q-8-r9; command per Q-8-r10.
- **Interfaces:** creates `ScriptWriteOutputSchema` (`schema/llm/script-write.ts`), `ScriptGeneratePayload`/result (added to `schema/commands/script.ts`), step `scriptWriteStep`, handler `script.generate`, renderer `WriteScriptButton` (replaces stub; on Idea node: "Write script", enabled when synopsis + ≥1 act and backend usable; after the first version it reads "Rewrite script"), `slots/ScriptGenerateSlot.tsx` (replaces stub, keeps the `{ order, Slot }` shape; on Script node: Regenerate (pre-approval, when a generated version exists), progress while `working`, error + Retry when the last `script.write` run failed). Consumes: runner, slice-1 script version writer + next-version allocation + `script.version.added`, approval check, `script.edit` + inline editor (1.20, R-P8), `getIdea` (8.01).
- **Depends on:** 8.01.
- **Owns:** `packages/schema/src/llm/script-write.ts`, `packages/schema/src/llm/script-write.test.ts`, `packages/schema/src/commands/script.ts` (edit; shared, slice 1), `packages/core/src/llm/steps/script-write.ts`, `packages/core/src/llm/steps/script-write.test.ts`, `packages/core/src/commands/script/generate.ts`, `packages/core/src/commands/script/generate.test.ts`, `apps/desktop/src/renderer/nodes/idea/WriteScriptButton.tsx`, `apps/desktop/src/renderer/nodes/script/slots/ScriptGenerateSlot.tsx`. Not owned: `script/edit.ts` and the inline editor (1.20, R-P8).
- **Needs deps:** none.
- **Files:** Owns + read: `core/commands/script/*` (paste/approve, version writer), `core/domain/idea.ts`, `core/llm/runner.ts`, `ScriptNode.tsx`.
- **Steps:**
  1. TDD schema `script-write.test.ts` (valid; empty markdown rejected; extra key rejected; JSON Schema all-required, no extra props).
  2. TDD step with FakeBackend: request stepId `script.write`, effort `high`, maxTurns 3, timeout 900 000 ms (DL-27), instructions mention ~1 page per minute of target length, user text contains idea fields + synopsis + every act name/summary, no skills appended; no vendor strings.
  3. TDD command `generate.test.ts` (temp project dir): first success → `script/v001.md` equals `markdown`, sha256 matches, row `source='generated'` with `llm_run_id`, `script.version.added` emitted, script node `ready`; second run → `v002.md`, v001 untouched; idea not expanded → `invalid_request`; approved → `locked`; double press while running → same `runId`, `existing:true`, one llm_run; FakeBackend failure → no version row, no file, node `failed` with Retry; after a pasted v001, generate makes v002.
  4. Renderer: `WriteScriptButton`, `slots/ScriptGenerateSlot.tsx` (flag-gated per Q-8-r1). Clicking Write script sends `script.generate` and focuses the Script node.
  5. Inline edit: unit test through slice 1's `script.edit` that editing a generated version saves a new version `source='edited'` (R-P8).
  6. `pnpm verify`.
- **Acceptance:** (a) from an expanded idea, Write script produces `script/v001.md` + `script_version` v1 `generated` and the Script node shows it; (b) Regenerate produces v2, version picker lists both; (c) inline edit of a generated version saves a new `edited` version; (d) failures leave no partial file/row and show Retry; (e) all rejected `locked` after approval; (f) no vendor names in step/schema/renderer.
- **Test:** `pnpm --filter @kine/schema test -- script-write` · `pnpm --filter @kine/core test -- script-write generate` · `pnpm verify` green · `bash scripts/guard.sh` → `guards: PASS`.
- **Review:** full (LLM step, file writes, protocol command).
- **Commit:** `feat: write script from idea`
- **Known questions:** Q-8-r6–r11, Q-8-4, R-P8 answered; Q-8-1, Q-8-3 answered (DL-27).

### Task 8.03 — Skip to paste

- **Implements:** PRD `docs/PRD.md:128` "A Skip button goes straight to the Script node in paste mode."; `13-ui.md:77` action "Skip"; `03-api-contract.md:84` `idea.skip`; PRD `docs/PRD.md:133` "Idea skipped: a text area where the user pastes the script as plain text or Markdown."
- **Exact values:** idem_key `script` (`04:51`); semantics Q-8-r12; `locked` after approval (Q-8-r6).
- **Interfaces:** handler `idea.skip` (payload from 8.01's `schema/commands/idea.ts`); renderer `SkipButton` (replaces stub) → `idea.skip` → focus script node (canvas `fitView`/`setCenter` helper from 1.19) → `requestScriptPaste(scriptNodeId)` (8.01).
- **Depends on:** 8.01.
- **Owns:** `packages/core/src/commands/idea/skip.ts`, `packages/core/src/commands/idea/skip.test.ts`, `apps/desktop/src/renderer/nodes/idea/SkipButton.tsx`, `apps/desktop/e2e/idea-skip.spec.ts`.
- **Needs deps:** none.
- **Files:** Owns + read: `nodes/script/paste-intent.ts`, `ScriptNode.tsx`, canvas focus helper, slice-1 e2e helpers, read-only (Q-GB-26): fake claude, `KINE_DEV_FLAGS`, `KINE_USER_DATA`.
- **Steps:**
  1. TDD `skip.test.ts`: existing script node → `{scriptNodeId, existing:true}`, no new rows; missing script node → created via node-first helper with idem_key `script`, `existing:false`, `node.upserted` emitted; approved → `locked`; replay by `commandId` emits nothing.
  2. `SkipButton` (flag-gated; enabled even with no LLM backend, Q-8-r8).
  3. Playwright `idea-skip.spec.ts`: launch with `KINE_USER_DATA=<worktree>/.kine-test-data` and `KINE_DEV_FLAGS=ideaNode`, create project, press Skip on the Idea node → Script node focused and its paste editor visible; paste text → v001 `pasted` appears.
  4. `pnpm verify`; `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop e2e -- idea-skip.spec.ts`.
- **Acceptance:** PLAN "Skip opens Script in paste mode": after Skip the Script node is in view with the paste editor open; works with the CLI missing; no duplicate script node; rejected after approval.
- **Test:** `pnpm --filter @kine/core test -- skip` · `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop e2e -- idea-skip.spec.ts` (1 passed) · `pnpm verify` · `bash scripts/guard.sh`.
- **Review:** light.
- **Commit:** `feat: skip idea to paste script`
- **Known questions:** Q-8-r1, r6, r8, r12, r15; R-P10.

### Task 8.04 — Slice e2e

- **Implements:** `docs/spec/14-testing.md:101` "Idea → synopsis → script | 8"; `PLAN.md:20` flags removed by the end of the slice; `PLAN.md:353`.
- **Exact values:** fake `claude` selected by `llm.setPath`, stream-json, honours `--session-id`/`--resume` (`14:56`); outputs for `idea.expand` and `script.write` must validate against `IdeaExpandOutputSchema` / `ScriptWriteOutputSchema`; isolation via `KINE_USER_DATA` (`14:85`).
- **Interfaces:** consumes everything above; fake `claude` per-step fixture files (R-P10).
- **Depends on:** 8.02, 8.03.
- **Owns:** `apps/desktop/e2e/idea.spec.ts`; `tooling/fake-claude/fixtures/slice-8/idea.expand/<scenario>.json` and `tooling/fake-claude/fixtures/slice-8/script.write/<scenario>.json` (scenarios `ok`, and `invalid-then-ok` if 1.21b's fixture format supports multi-output; Q-1-49, Q-GB-24); `apps/desktop/src/renderer/nodes/IdeaNode.tsx`, `apps/desktop/src/renderer/nodes/idea/WriteScriptButton.tsx`, `apps/desktop/src/renderer/nodes/idea/SkipButton.tsx`, `apps/desktop/src/renderer/nodes/script/slots/ScriptGenerateSlot.tsx` (flag removal), `apps/desktop/src/renderer/nodes/idea/flag.ts` (deleted), `apps/desktop/e2e/idea-skip.spec.ts` (drop flag setup); No `tooling/fake-claude` code (R-P10).
- **Needs deps:** none.
- **Steps:**
  1. Add the fixture files above in slice 1's fixture format (Q-1-49; `.json`, or `.ndjson` events in the S2.3 `fixtures/stream/schema-stream.ndjson` shape). The fake selects them by the schema `title` = step id set by the runner, so no fake code changes. Each `structured_output` must parse with `IdeaExpandOutputSchema` / `ScriptWriteOutputSchema`, checked inside `idea.spec.ts` setup (no new test file outside Owns).
  2. `idea.spec.ts`: fresh profile, fake claude signed in, create project → fill premise/genre/tone/length/audience → Expand → logline/synopsis/acts visible → Write script → Script node shows v001 Markdown → Regenerate → v002 → inline edit → v003 `edited` → Approve (slice 1) → Idea node read-only.
  3. Also: invalid-then-valid fixture for `script.write` produces exactly one version (runner retry), if slice 1's fixture format supports multi-output scenarios; otherwise covered by 8.02's unit test.
  4. Remove the `ideaNode` dev flag (Q-8-r1) and re-run both specs.
  5. `pnpm verify`; e2e on macOS and Windows CI (`PLAN.md:19`).
- **Acceptance:** both specs green on macOS + Windows CI; no `settings.dev.flags.ideaNode` reference left (`grep -rn "ideaNode" apps packages` empty); thin-path e2e (`thin-path.spec.ts`) still green with the Idea node present.
- **Test:** `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop e2e -- idea.spec.ts idea-skip.spec.ts thin-path.spec.ts` (all passed) · `pnpm verify` · `bash scripts/guard.sh`.
- **Review:** light.
- **Commit:** `test(e2e): cover idea to script`
- **Known questions:** R-P10; Q-8-r1.
