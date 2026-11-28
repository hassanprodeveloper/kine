# Slice 7 — Skills

> **Superseded (redesign, DL-49).** This plan predates the approved design. The canonical workflow is `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`; the work is planned in `docs/redesign/PLAN.final.md`. Do not execute tasks from this file as written. Skill pickers mounted on `canvas/SceneCanvas.tsx` are superseded (W22); re-target them to the new Shots node / sheet panel when re-planned (skill pickers: Unspecified (owner): U16).

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task, mainly `docs/spec/11-skills.md`. PLAN rows: `docs/spec/PLAN.md` § Slice 7 (7.01–7.08); schedule: `docs/spec/PLAN.md` § Group B combined waves (authoritative, DL-23) and `docs/plans/group-B.md` (ownership matrix).
Branch: `slice/07-skills` · Base: `main` after slice 3 and B.00 are merged (sha recorded at branch cut, PLAN.md § Group B "Start") · Max parallel: 4 across Group B (PLAN.md § Group B "Builders"; pending K-5)
Task branches / worktrees: `task/07/<id>` at `.worktrees/07-<id>` (`scripts/guard.sh` G8 derives the plan path `docs/plans/slice-7.md` from `slice/07-…` / `task/07/…`, `scripts/guard.sh:59`).

## Goal

Skills (PLAN.md Slice 7 rows; PRD § Skills): a skill is a folder with a `SKILL.md` in Agent Skills format, stored at app scope (`<userData>/skills/`) or project scope (`<project>/skills/`, overrides app). Kine validates it, gives every save a version (`.history/` files plus a DB index), and records which skill versions shaped each take and each `llm_run` (`skill_use`). Settings → Skills is the skill manager: list, search and filter; a CodeMirror editor with live preview and a frontmatter form; history with diff and restore; folder and zip import with zip-slip protection and caps; export; defaults per step, per model and per project. LLM steps get a skill picker, and the selected bodies are appended to the step's system prompt. Image and video generation forms get a skill selector with two modes. **Rewrite with Claude** previews the rewritten prompt within `promptMaxChars` and the user can edit it. **Append raw** is offered only when the result fits; without the CLI only Append raw is available. Five starter skills are copied to app scope on first run. The slice ends with an e2e (`apps/desktop/e2e/skills.spec.ts`) covering "Skills: rewrite vs append raw; versions recorded on take" (`docs/spec/14-testing.md:100`).

## Global constraints

Decision log (verbatim, `docs/spec/README.md`):
- DL-01: Kine runs the user's **existing, unmodified** `claude` CLI as installed and signed in on their machine. Kine has no login, no API key field for Anthropic, never injects auth env vars, never reads credentials. By default it strips inherited `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` and ignores the user's CLAUDE.md, skills, hooks and MCP servers (both opt-in). Invocation: stream-json in/out, Kine-generated session IDs, `--resume` only for the invalid-output retry ([08](08-llm-backends.md)).
- DL-07: Every option, limit and rule is per model in its manifest. The form shows only that model's fields; no shared "generic" option is shown for a model that lacks it.
- DL-14: Deterministic adapter formatter is the default; Claude rewrite only when a skill is set to "Rewrite with Claude".
- DL-20: Skill picker arrives with slice 7; earlier slices have an editable prompt only.
- DL-21: LLM work runs through a **pluggable backend layer** ([08](08-llm-backends.md)). V1 builds one backend, `claude-cli` … Anthropic API key, Codex CLI, OpenAI-compatible APIs and local models are designed-for backends added later without changing steps, canvas, schema or engine.
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs. Process: `docs/process/parallel-work.md`.
- DL-23: Slices 4, 5, 6, 7, 8 run concurrently as **Group B** after slice 3 is verified: one branch, plan, verification and Traject entry per slice; tasks scheduled on combined waves with ownership disjoint across slices; group schema changes land first as task B.00; slices merge to `main` in order of PASS.

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- LLM work goes through the pluggable `LlmBackend` layer; vendor-specific code lives only in `packages/core/src/llm/backends/<id>/`. V1 backend: `claude-cli` (the user's own subscription via their CLI).
- Node-first rule: create and persist the node/card before starting its work.

Package boundaries (`docs/spec/01-architecture.md` §2): core never imports `electron`/`react`; renderer imports only `@kine/schema` (never `@kine/core`, never `node:*`), enforced by `.dependency-cruiser.cjs` and `scripts/guard.sh` G1/G2. So: YAML parsing, zip I/O and file-system work live in `packages/core`. Renderer validation is limited to the pure zod field checks in `@kine/schema`.

Shared exact values (every task):
- Skill format and field rules: `docs/spec/11-skills.md:29-39`. Sources: https://agentskills.io/specification and https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview (spec-cited, checked 2026-11-27 per README "Verification legend").
- Scopes: app `<userData>/skills/<name>/SKILL.md`, project `<project>/skills/<name>/SKILL.md`; project overrides app with the same name (`11-skills.md:43-46`; `10-storage-media.md:16`).
- Versions: "every save (content or frontmatter change) = new version `n+1`; previous content copied to `.history/v{nnnn}-{sha8}.md`" (`11-skills.md:54`). Index tables `app.db.skill_version` and `project.db.project_skill_version` (name, version, sha256, rel_path, created_at). Provenance table `skill_use` (id, owner_type `take`|`llm_run`, owner_id, skill_name, scope, version, sha256, mode `rewrite`|`append`|`system`) (`02-domain-model.md:242-243,257`).
- Validation codes and messages: `11-skills.md:74-84`, copied verbatim into `@kine/schema` (Task 7.01).
- Applies-to tags: `script`, `scenes`, `shots`, `image`, `video` (`11-skills.md:38`).
- Resolution order: `11-skills.md:90-95`. LLM append heading `## Skill: <name> (v<n>)`, mode `system` (`11-skills.md:99`).
- Form modes: `11-skills.md:103-108`. Step `prompt.rewriteWithSkills`: tools none, max turns 3, effort medium, output `{prompt, negativePrompt?, charCount}` (`08-llm-backends.md:281`). Context: formatted prompt, ShotSpec, skills (ordered), capability card (`08-llm-backends.md:357`).
- Text writes are atomic: "write `tmp/<name>.<rand>` → `fsync` → `rename` over target → `fsync(dir)`" (`10-storage-media.md:71`).
- Skill Markdown is rendered "with HTML disabled, no `dangerouslySetInnerHTML`" (`12-security.md:12`). CSP `style-src 'self' 'unsafe-inline'`, `script-src 'self'` (`12-security.md:55`).
- Heavy panels are lazy-loaded, including the "skill editor" (`13-ui.md:155`).
- Unfinished UI sits behind `settings.dev.flags.skills` (PLAN.md Rules "Unfinished UI"; the flag name is ruling Q-7-12). Task 7.08 flips it on and removes it.
- Every task ends with `pnpm verify` green and `bash scripts/guard.sh` passing, one Conventional Commit, no AI attribution (AGENTS.md).

### Consumed contracts (from units not yet built; the parent re-checks each against real code at refresh, `kine-build-slice`)

| # | Contract | Producer | Spec source (exact name) |
|---|---|---|---|
| CC-1 | Tables `skill_version` (app.db), `project_skill_version`, `skill_use` (project.db), plus the columns from Q-7-2 | B.00 (G0) | `02-domain-model.md:242-243,257`; PLAN.md B.00 row |
| CC-2 | `llm_run.skills_json` column | 1.17 | `02-domain-model.md:239` |
| CC-3 | Step runner `core/llm/runner.ts`: builds `LlmRequest.system` ("step instructions + skills"), writes `llm_run` rows, zod validation, retry once | 1.21 | `08-llm-backends.md:26,58`; `01-architecture.md:76-77` |
| CC-4 | Step definitions in `core/llm/steps/*` (one file per step), with step IDs `script.write`, `script.extract`, `scene.splitShots`, `shot.writePrompts`, `prompt.rewriteWithSkills` | 1.21, 1.22, 3.02, 3.03, 8.02 | `08-llm-backends.md:273-286` |
| CC-5 | Capability card builder (from the manifest) and per-call context assembly `core/llm/context.ts` | 3.03 | `08-llm-backends.md:350-363`; PLAN 3.03 Files |
| CC-6 | Formatter `formatPrompt(spec, {manifest, …}) → {prompt, negative?, refsOrdered, truncatedFields, chars}`, plus the step-6 override validation (length and token presence) | 3.01 | `05-provider-layer.md:271-289` |
| CC-7 | Manifest `prompt.maxChars` (`promptMaxChars`) | 1.16 | `05-provider-layer.md:286`; `08-llm-backends.md:363` |
| CC-8 | `card.generate` handler `core/commands/card/generate.ts`, and the `GenerationRequest` snapshot in `take.request_json` with `promptBeforeRewrite`, `prompt` and `skills` (name@version+sha) | 1.25, 3.07 | `02-domain-model.md:176`; `05-provider-layer.md:289`; `03-api-contract.md:76,91` |
| CC-9 | Generation form `apps/desktop/src/renderer/form/*`: the root `form/FormPanel.tsx` (Q-GB-12) that mounts sections, and the formatted-prompt preview with char count | 3.04 | `13-ui.md:101-114`; PLAN 3.04 Files |
| CC-10 | Settings screen with sections (Skills is one of them) | slice 1/3 settings UI (1.15, 3.09) | `13-ui.md:26-34,57` |
| CC-11 | Dev flag mechanism `settings.dev.flags.<flag>` | slice 1 | PLAN.md Rules "Unfinished UI" |
| CC-12 | Host trash (`shell.trashItem` via host), the same one `project.trash` uses | 1.10, 1.18 | `11-skills.md:58`; `03-api-contract.md:88` |
| CC-13 | Open and save file dialogs: how a renderer action ends up as an absolute path in a command payload (the pattern used by the onboarding projects-folder picker and by media import) | 1.15, 4.01 | `13-ui.md:44` |
| CC-14 | Atomic text-write helper (`storage/…`), the one `script/v001.md` uses | 1.20 | `10-storage-media.md:71` |
| CC-15 | Engine knows `userData` (honours `KINE_USER_DATA`) and the packaged resources dir. Electron-builder `extraResources` maps `apps/desktop/resources/skills/` → `skills/starter/` | 1.05, 1.06, 1.35 | `15-build-release.md:12`; `11-skills.md:112`; `01-architecture.md:92`; PLAN PL-9 |
| CC-16 | App settings store `core/app/settings.ts` (key → `value_json` in `app.db.settings`) and project `kv` table access | 1.07, 1.15, 1.17 | `02-domain-model.md:247,255` |
| CC-17 | CLI status in the renderer store (`app` slice, from the `llm.status` event: `auth` = `signed_in`\|…) | 1.09, 1.12 | `03-api-contract.md:64`; `13-ui.md:135` |
| CC-18 | Command and query registries by convention: `core/commands/<namespace>/<verb>.ts`, one query file in `core/queries/`, zod payload and result in `packages/schema/src/commands/<namespace>.ts` | 1.06, 1.08 | `03-api-contract.md:76`; `01-architecture.md:68-69`; DL-22 |
| CC-19 | `llm.run {id}` query and the `llm.run.updated` event | 1.21, 1.22 | `03-api-contract.md:64,115` |
| CC-20 | UI triggers for steps: `ScriptNode.tsx` (approve → `script.extract`, 1.20), `canvas/SceneCanvas.tsx` (split / write prompts, 1.24 + 3.x), not the slice-8 `ScriptGenerateSlot.tsx` (another branch; slice-9 task per Q-7-3) | 1.20, 1.24, 3.16, 8.02 | PLAN 1.20, 1.24, 8.02 Files |
| CC-21 | Fake claude for tests and e2e: canned per-step outputs, including `prompt.rewriteWithSkills`. Also the fake provider used by the e2e | 1.21 (`backends/fake/`), 1.36 | PLAN 1.21, 1.36; `14-testing.md` §7 |
| CC-22 | How vendor copy reaches the renderer ("Rewrite with Claude", "Set up Claude Code") without breaking 08's restricted-strings rule | 1.13, 1.21 | `08-llm-backends.md:103`; `11-skills.md:105,108` |

## Waves

Verified per `docs/process/parallel-work.md`. Dependencies are merged in earlier waves. Owns are pairwise disjoint inside each wave. There is no DB-schema owner (B.00 did it). Hot files (package.json and lockfile) are handled in wave-prep only. Three PLAN rows are split (Q-7-8): 7.02 → 7.02a/7.02b, 7.04 → 7.04a/7.04b, 7.05 → 7.05a/7.05b. 7.02b and 7.04b move to G3. This needs `group-B.md` to accept it.

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| G1 | 7.01 | `chore(deps)`: `@kine/core` + `yaml@2.9.1` (Q-7-5) | Contract wave: every `skill.*` command and query schema, the core skill service, and the `defaults.ts` stub land here. 7.01 is slice 7's only G1 task |
| G2 | 7.02a, 7.03, 7.04a, 7.06, 7.07 | `chore(deps)`: `@kine/core` + `yauzl@3.4.0`, `yazl@3.3.1`, dev `@types/yauzl@3.4.0`, `@types/yazl@3.3.1`; `@kine/desktop` + `@codemirror/view@6.43.15`, `@codemirror/state@6.7.6`, `@codemirror/lang-markdown@6.5.2`, `react-markdown@10.1.0`, `diff@9.0.0` (Q-7-5). Contract stub `apps/desktop/src/renderer/settings/skills/DefaultsPanel.tsx` (`export function DefaultsPanel(): null { return null }`) so 7.02a can mount it while 7.06 fills it | 5 slice-7 tasks. The group cap of 4 applies (parent schedules) |
| G3 | 7.02b, 7.04b, 7.05a, 7.05b | none | 7.04b adds a script-node slot file only (Q-GB-7); 7.05a fills the B.01a `apply.ts` stub (Q-GB-2). 7.05a/7.05b are disjoint (core vs renderer) and both code against the `skill.rewritePrompt` schema from 7.01 |
| G4 | 7.08 | none | Slice e2e + flag removal → `kine-verify-slice` |

Shared or cross-slice files slice 7 edits, per combined wave. These match `docs/plans/group-B.md` § Slice 7 matrix; every other file is new and inside slice-7-only folders. Seams that `main` provides before the branch cut (unit B, G0): B.01a item 9 `core/skills/apply.ts` stub wired into `card/generate.ts` (Q-GB-2), B.01a item 10 `GenerationRequest`/`card.generate` skill fields (Q-GB-25), B.01a item 4 AppSettings `skills.*` keys if AppSettings is closed (Q-GB-19), B.01a item 5 open flag map (Q-GB-8), B.01b item 2 settings sections by convention (Q-GB-17), B.01b item 3 script-node slots (Q-GB-7), B.01b item 4 host dialogs (Q-GB-18), and the `extraResources` mapping in G0 parent prep (Q-GB-14).

| Wave | Shared file | Task | Group B status |
|---|---|---|---|
| G1 | `packages/schema/src/index.ts`, `packages/schema/src/commands/index.ts`, `packages/schema/src/queries/index.ts`, `packages/core/src/index.ts` (union barrels, append only) | 7.01 | union merge (with 4.01, 4.03, 4.07, 8.01) |
| G1–G2 | `packages/core/package.json`, `apps/desktop/package.json`, `pnpm-lock.yaml` | parent prep, slice 7 branch | only slice 7 changes deps (Q-GB-22) |
| G2 | `packages/core/src/llm/runner.ts` | 7.04a | sole Group B editor (group-B.md cross-check) |
| G2 | `apps/desktop/src/renderer/canvas/SceneCanvas.tsx` | 7.04a | sole Group B editor |
| G3 | `packages/core/src/skills/apply.ts` (B.01a stub) | 7.05a | sole filler; `card/generate.ts` is not edited (Q-GB-2) |
| G3 | `apps/desktop/src/renderer/form/FormPanel.tsx` | 7.05b | other form edits use separate files (Q-GB-12) |

## Answers & rulings

Binding for every task. No question is open.

### Parent answers (2026-11-28)

- Q-7-1 [B] (asked by Tasks 7.01, 7.04a, 7.05a/b) API gaps in `03-api-contract.md` §3/§4: no command stores an LLM-step picker selection, none starts the rewrite preview, and there is no read path for history, defaults or starter data.
  → (a): add `skill.select {projectId, nodeId, stepId, skills: string[] | null}` (explicit selection stored in project `kv`, `null` = back to defaults) and `skill.rewritePrompt {projectId, cardId, modelId, skills: string[]}` → `{runId}` (result via `llm.run {id}` + `llm.run.updated`) to the 03 §3 `skills` namespace. History, defaults and starter data come from the extended `skill.get {…, version?}` (`versions[]`, version content, `starterContent`) and `skills.list` (`defaults`, `selections`). No new queries. The parent edits 03. Source: parent 2026-11-28. Applies to: 7.01, 7.04a, 7.05a, 7.05b. Cost if wrong: low.
- Q-7-2 [B] (asked by Task 7.01) `renamed_from` has no column in 02.
  → (a), same as parent ruling R-P4: `renamed_from TEXT NULL` on `skill_version` and `project_skill_version`; `PRIMARY KEY(name, version)` on both; index `skill_use(owner_type, owner_id)`. B.00 has them. A rename updates `name` on all rows of the old name and inserts version n+1 with `renamed_from = <old>`. Old `skill_use(name@version)` rows resolve through that chain. Source: parent 2026-11-28 (R-P4). Applies to: 7.01. Cost if wrong: low.
- Q-7-3 [B] (asked by Tasks 7.04a, 7.04b, 7.05b, 7.06) Picker steps, tags and form mode.
  → Pickers go on the LLM steps 08 §9 lists as taking skills. Tags: `script.write` → `script`, `script.extract` → `scenes`, `scene.splitShots` → `shots`, `shot.writePrompts` → `shots`. No picker or defaults on any other step.
  → Image forms filter by `image` and video forms by `video`. Untagged skills are always listed, and there is a "Show all" toggle.
  → One mode for the whole ordered selection (11 has no per-skill mode).
  → Pickers are added only to steps that exist on `slice/07-skills`, meaning slices 1 and 3. Idea/Script-node pickers for slice-8 steps (`script.write`, from `ScriptGenerateSlot`) are a **slice-9 task**, because the slice-8 files live on another branch. `STEP_SKILL_TAGS` still maps `script.write` → `script`, so `script.write` runs pick up their defaults once slice 8 is merged.
  → Source: parent 2026-11-28. Applies to: 7.04a, 7.04b, 7.05b, 7.06. Cost if wrong: low (UI filter).
- Q-7-4 [B] (asked by Task 7.07) Starter skill text.
  → The 7.07 builder drafts the five skills from the PRD intents (PRD:352) and the ShotSpec vocabulary (05 §5): description ≤ 1024 chars, body under ~150 lines. The human reviews the text at slice-7 verification; the verifier lists it under "what a human should look at". Source: parent 2026-11-28. Applies to: 7.07, 7.08 verification. Cost if wrong: low (text).
- Q-7-5 [C] (asked by Tasks 7.01, 7.02a, 7.02b, 7.03; for the G1/G2 wave-prep) Dependencies and versions.
  → **Core (`@kine/core`):**
    - `yaml@2.9.1` (ISC). G1 wave-prep, for 7.01.
    - `yauzl@3.4.0` + `yazl@3.3.1` (MIT), with devDeps `@types/yauzl@3.4.0` and `@types/yazl@3.3.1`. G2 wave-prep, for 7.03.
  → **Renderer (`@kine/desktop`)**, G2 wave-prep (7.02b in G3 already finds them installed):
    - `@codemirror/view@6.43.15`, `@codemirror/state@6.7.6`, `@codemirror/lang-markdown@6.5.2`.
    - `react-markdown@10.1.0`, with **no `rehype-raw`** and a custom `urlTransform` that allows only the `app-media:` and `https:` schemes.
    - `diff@9.0.0` (`diffLines`).
  → **Symlink zip entries:** reject when `(versionMadeBy >> 8) === 3` and `((externalFileAttributes >>> 16) & 0o170000) === 0o120000`. Source: extract-zip 2.0.1 `index.js` (third-party); PKWARE says the encoding is host-dependent.
  → **yauzl does not cap inflation** ("outside the scope of this library"), so Kine enforces the byte and count caps itself while streaming entries.
  → **UNVERIFIED, each proven by a contract test in the owning task:**
    - `yaml` round-trip keeps unknown keys and key order: 7.01 test.
    - CodeMirror runs under the real app CSP (no `eval`): 7.02a e2e smoke under the app CSP.
    - `react-markdown` works under React 19: 7.02a component test.
  → **Parent ruling [B]:** the parent records the core deps in `01-architecture.md` §2 when committing.
  → Source: `docs/research/2026-11-28/Q-7-5.md`; parent 2026-11-28. Applies to: 7.01, 7.02a, 7.02b, 7.03.
- Q-7-6 [B] (asked by Task 7.01) External-edit watcher.
  → No watcher in V1. External edits are versioned on the next read: every read path (`skills.list`, `skill.get`, resolution for a run or a form) compares the on-disk sha256 with the latest version row and auto-creates a version on mismatch (11:59 "on next read"). The watcher is parked (parent adds it to PLAN.md Open items). Source: parent 2026-11-28. Applies to: 7.01. Cost if wrong: low (one additive module).

### Parent checks at refresh (consumed contracts, not questions)

The B.01a/B.01b seams (Q-7-24) are present on `main`: `apply.ts` hooks, `GenerationRequest` skill fields, open flag map, settings-section convention, script-node slots, host dialogs. Also check CC-9 (`form/FormPanel.tsx`), CC-15 (resources path; the `extraResources` mapping `resources/skills` → `skills/starter` from G0 prep), CC-21 (fake claude canned outputs per step) and CC-22 (vendor copy). If one differs, update the affected task's Owns/Steps before dispatch. A mismatch that changes behaviour is a new question.

### Rulings and sourced answers

- Q-7-7 [A] (all) Validation codes, messages and field rules → copy 11:29-39 and 11:74-84 verbatim. `body_long` triggers when body chars/4 > 5000 (SK-2, 11:127) **or** body lines > 500 (11:39). It is a warning and never blocks. Source: cited lines.
- Q-7-8 [B] (planner) PLAN rows too big for one commit are split: **7.02a** (list/search/filter, editor + preview, frontmatter form, create/edit/duplicate/rename/delete) G2; **7.02b** (history: versions, diff, restore; import/export buttons; starter "Update available") G3. **7.04a** (runner integration, `SkillPicker`, `skill.select`, scene-canvas pickers) G2; **7.04b** (picker on `ScriptNode` for `script.extract`) G3; the slice-8 `script.write` picker is a slice-9 task (Q-7-3). **7.05a** (core: rewrite step, `skill.rewritePrompt`, append composer, `card.generate` skill application and `skill_use` rows) G3 ∥ **7.05b** (form selector UI) G3. Cost if wrong: two moves in the `group-B.md` matrix; no code rework.
- Q-7-9 [B] (7.01) Validation failures are not `KineError`s: the taxonomy (09 § Error taxonomy, `packages/schema/src/errors.ts:4-32`) has no skill codes. `skill.create`, `skill.update`, `skill.rename`, `skill.duplicate` and `skill.import` return `{saved: true, skill} | {saved: false, issues: SkillIssue[]}` with `SkillIssue = {code, message, field?, severity: 'error'|'warning'}`. Malformed payloads still get `invalid_request` (03:28). `@kine/schema/skills.ts` exports the pure field validators (name format, reserved, xml tags, description length, applies-to) so the frontmatter form validates inline. `name_dir_mismatch`, `name_taken` and `frontmatter_yaml` are core-only. Cost if wrong: one result-schema edit.
- Q-7-10 [B] (7.01; accepted by the parent 2026-11-28) Rules the spec leaves open:
  - Lengths count Unicode code points.
  - `xml_tags` = regex `/<\/?[A-Za-z!?][^>]*>/` on name and description.
  - `name_reserved` = lowercase substring `anthropic` or `claude`.
  - `metadata` values must be strings. A non-string value and `compatibility` outside 1–500 are reported as `frontmatter_yaml` with a specific `message`, since 11 has no codes for them.
  - Missing `metadata.applies-to` = no filter (the skill shows in every picker).
  - `applies-to` is split on `,` with whitespace trimmed; empty items are invalid.
  - `allowed-tools` is parsed and ignored (11:36).
  - Unknown frontmatter keys are preserved on save.
  - On create Kine writes `metadata.kine-format: "1"`; it does not force it on edit.

  Cost if wrong: validator edits only.
- Q-7-11 [B] (7.01) Versioning mechanics:
  - sha256 is computed over the raw `SKILL.md` bytes. `sha8` = its first 8 hex chars; `nnnn` = zero-padded 4-digit version.
  - On save of v(n+1): write `.history/v{nnnn(n)}-{sha8(n)}.md` with the previous content, update row n's `rel_path` to that file, insert row n+1 with `rel_path` = `skills/<name>/SKILL.md`, then atomically write `SKILL.md` (CC-14). DB row changes go in one transaction (02 §1).
  - `rel_path` is relative to the scope's base: the project root, or `userData` for app scope.
  - Create = version 1 (no history file).
  - Saving with content identical to the latest sha is a no-op (no new version).
  - Restore of version k = save that content as a new version (11:67).
  - Duplicate = a new skill at version 1 with fresh history, optionally into the other scope (`targetScope`; app → project is how a user overrides).
  - Delete = host trash of the folder (CC-12); rows are kept (11:58).
  - Rename follows Q-7-2.

  Cost if wrong: history layout; versions written before a fix stay readable.
- Q-7-12 [B] (all UI tasks) The dev flag is `settings.dev.flags.skills`. It gates the Settings → Skills section, the step pickers and the form selector. 7.08 turns it on, then removes the flag and its checks (PLAN Rules). Cost if wrong: rename.
- Q-7-13 [B] (7.01, 7.06) Storage that needs no schema change:
  - App defaults: `app.db.settings` key `skills.defaults` = `{steps: {[stepId]: string[]}, models: {[modelId]: {skills: string[], mode: 'rewrite'|'append'}}}`.
  - Project defaults: project `kv` key `skills.defaults`, same shape.
  - Picker selections (if Q-7-1a): project `kv` key `skills.selection` = `{[nodeId]: {[stepId]: string[]}}`.
  - Starter marker: `app.db.settings` key `skills.starter` = `{[name]: {sha256, copiedAt}}`.
  - Skills are referenced by **name** and resolved at use time: project scope wins over app (11:46).

  Cost if wrong: one key-shape migration in code.
- Q-7-14 [B] (7.01) No events: the 03 event catalogue has no skill event. The renderer re-queries `skills.list`/`skill.get` after each command result and on manager focus. Cost if wrong: add a `skill.updated` event later (spec change).
- Q-7-15 [B] (7.01, 7.04a, 7.05a) `skill_use` rows: one per applied skill. `scope` is `app`|`project`, as resolved at use time. Mode: `system` for LLM steps (11:99); `rewrite`/`append` for takes (11:103-106). The `prompt.rewriteWithSkills` run's own `llm_run` records mode `rewrite`. `llm_run.skills_json` = the same list `[{name, scope, version, sha256}]`. Every take of a variant batch (DL-16) gets its own rows. Writer: `core/skills/provenance.ts` (`recordSkillUse`, from 7.01).
- Q-7-16 [B] (7.04a) Runner integration: the runner calls `resolveSkillsForCall` (7.01 stub, full order in 7.06) with the explicit selection for `(nodeId, stepId)` from `core/skills/selection.ts`. It reads the skill bodies via the skill service and appends to `LlmRequest.system`, after the step instructions, a block per skill in order: `## Skill: <name> (v<n>)\n\n<body>`. Only the SKILL.md body is appended (SK-1, 11:126). Steps outside the Q-7-3 map get nothing. A caller may pass an explicit resolved list and a `skillMode` (default `system`). The rewrite step uses both (Q-7-15). The runner contains no vendor names (08:103). Cost if wrong: runner-local.
- Q-7-17 [B] (7.05a) Append raw: `prompt = [formatted, ...bodies].join('\n\n')` ("separated by a blank line", 11:106). Fits iff `chars ≤ manifest promptMaxChars` (CC-7). No `## Skill:` headings. `card.generate` recomputes and rejects with `preflight_failed` if it does not fit (05:286). Rewrite: the step's output schema sets `prompt.maxLength` = the model's `promptMaxChars` per call, in the same way `scene.splitShots` replaces `maximum` per call (08:325). The result then passes the formatter's step-6 override validation (CC-6; 05:289). `request_json.promptBeforeRewrite` = formatted, `.prompt` = the final (edited) text. The rewrite preview is invalidated when the formatted prompt or the selection changes. Retry-as-is attempts reuse the take's request and never re-rewrite. Cost if wrong: composer-local.
- Q-7-18 [B] (7.05b) The Rewrite mode is enabled iff the default backend's `llm.status.auth` is `signed_in` (CC-17; 11:105 "CLI `signed_in`"). Otherwise it is disabled with "Set up Claude Code" (11:108), using the vendor-copy mechanism of CC-22, and the selection falls back to Append raw. When Append raw does not fit, it is disabled with the char count shown (11:106).
- Q-7-19 [B] (7.03) Import and export details:
  - Import goes into a chosen scope. It is staged in a temp dir and validated, then moved.
  - Caps (11:68): total uncompressed ≤ 5 MB (5 × 1024 × 1024 bytes), ≤ 50 files, no symlinks (zip: unix mode; folder: `lstat`), and no entry resolving outside the target (`path.resolve` + `path.relative` not starting with `..`, absolute paths rejected; 12:103).
  - "Text files only in `SKILL.md`/`references/`" = those files must be valid UTF-8 without NUL bytes. `assets/` may hold binaries.
  - The zip must hold exactly one skill folder (a top-level `SKILL.md`, or one top-level dir with `SKILL.md`). The folder is renamed to the frontmatter `name` only if it already matches. A mismatch reports `name_dir_mismatch`.
  - An existing name in the target scope reports `name_taken`.
  - An imported skill starts at version 1.
  - Export of one skill or of all produces a zip with `<name>/…` per skill and **excludes `.history/`** (not part of the standard, 11:16).

  Cost if wrong: io-local.
- Q-7-20 [B] (7.07) Starters are installed lazily on the skill service's first initialisation (first skills list/get/resolve after engine start), not from engine boot. This avoids editing a slice-1 boot file during Group B. Nothing reads app skills earlier, so the result is the same as "on first run" (11:112). A name is copied only if it is absent from the `skills.starter` marker **and** its folder is absent ("Never overwritten"). A starter the user deleted is not re-copied. "Update available" = shipped sha ≠ marker sha. Apply = save the shipped content as a new version, then update the marker. The starter source dir is `<resources>/skills/starter/` when packaged and `apps/desktop/resources/skills/` in dev (CC-15). Cost if wrong: one call moved to engine boot.
- Q-7-21 [B] (7.02a) The manager always shows the App scope. It also shows the Project scope when Settings is opened from inside a project (13:26-27 "Root --> Settings"). Project rows that override an app skill show an "overrides app" badge. Search and filter (name, scope, applies-to) run client-side over `skills.list`. The editor is `React.lazy` (13:155).
- Q-7-22 [B] (7.06, 7.08) `DefaultsPanel` (7.06, G2) cannot import `SkillPicker` (7.04a, same wave). It ships a minimal ordered list, and 7.08 swaps in `SkillPicker` during the flag-removal pass. Cost if wrong: a small UI refactor in 7.08.
- Q-7-23 [A] (7.05a, 7.05b, 7.07) Two parent updates (2026-11-28), recorded only; no task changes:
  - **DL-28 (CLI login only):** "Rewrite with Claude" runs only through the `claude-cli` backend. This matches Q-7-18, which enables Rewrite only when the default backend's `llm.status.auth` is `signed_in`.
  - **DL-30 (no Developer ID):** starter skills ship unsigned in `resources/skills`, with no entitlement impact. 7.07 and CC-15 never assumed signed resources; they depend only on the `extraResources` path mapping.
  - Source: parent 2026-11-28 (DL-28, DL-30).
- Q-7-24 [B] (all) The Group B matrix rulings are accepted (`docs/plans/group-B.md`, Q-GB-*, parent 2026-11-28). Owns in this plan match the slice-7 matrix exactly:
  - 7.04b: slot file `nodes/script/slots/ExtractSkillPicker.tsx` (Q-GB-7).
  - 7.05a: fills the B.01a `core/skills/apply.ts` stub instead of editing `card/generate.ts`; uses the B.01a `GenerationRequest` fields; has a cond. fake-claude fixture path (Q-GB-2, Q-GB-24, Q-GB-25).
  - 7.01: does not create `apply.ts`.
  - 7.02a: section module `settings/skills/index.tsx`, no nav edit (Q-GB-17).
  - 7.03: dialogs through the B.01b host RPC (Q-GB-18).
  - 7.07: `extraResources` is G0 parent prep (Q-GB-14).
  - 7.08: no flag-definition or fake-provider edits (Q-GB-8, Q-GB-21).
  - Unit B (B.00, B.01a, B.01b) is merged to `main` before `slice/07-skills` is cut.

## Tasks

### Task 7.01 — Skill store + validation + versions

- **Implements:** `11-skills.md` §1–§3 and the validation table §4. "every save (content or frontmatter change) = new version `n+1`; previous content copied to `.history/v{nnnn}-{sha8}.md`" (11:54); "Project … **overrides app skill with the same name**" (11:46); "External edits | … content sha differs from latest version → auto-create a version on next read" (11:59). Command catalogue `skills` (03:97) and queries `skills.list` / `skill.get` (03:114).
- **Exact values:** field rules 11:29-39; codes and messages 11:74-84 (Q-7-7, Q-7-10); scopes 11:43-46; version tables and columns 02:243,257 (+ Q-7-2); `.history/v{nnnn}-{sha8}.md` 11:54 (Q-7-11); delete via host trash 11:58 (CC-12); atomic writes 10:71 (CC-14); storage keys Q-7-13; result shape Q-7-9.
- **Interfaces (creates):**
  - `@kine/schema`: `packages/schema/src/skills.ts`. Exports `SkillScope`, `SkillTag` (`script|scenes|shots|image|video`), `SkillFrontmatterSchema`, `SKILL_ISSUE_CODES`, `SkillIssue`, `SkillSummary` (name, scope, description, appliesTo, version, sha256, overridesApp, bodyChars, warnings, starterUpdate?), `SkillDetail` (+ content, frontmatter, body, versions[], files[], starterContent?), `SkillSaveResult`, `SkillDefaults`, and the pure field validators.
  - `packages/schema/src/commands/skills.ts`: payload and result schemas for `skill.create`, `skill.update`, `skill.rename`, `skill.duplicate`, `skill.delete`, `skill.import`, `skill.export`, `skill.setDefault`, plus `skill.select` and `skill.rewritePrompt` if Q-7-1a.
  - Query schemas for `skills.list` (→ `{skills, defaults, selections?}`) and `skill.get` (`{scope, projectId?, name, version?}`), at the CC-18 location.
  - Core: `core/skills/paths.ts` (scope roots, name-safe joins), `parse.ts` (split frontmatter/body, YAML round-trip), `validate.ts`, `versions.ts` (history files + rows), `store.ts` (list/get/create/update/rename/duplicate/delete, sha check on read), `service.ts` (`getSkillService(ctx)`, lazy init, hook point for 7.07), `provenance.ts` (`recordSkillUse(db, owner, skills, mode)`), `resolve.ts` (`readForUse(names, {projectRoot?}) → ResolvedSkill[]` = `{name, scope, version, sha256, body}`), `defaults.ts` **stub** (`resolveSkillsForCall(input, deps) → string[]`, returns the explicit selection, else `[]`; 7.06 replaces the body). No watcher (Q-7-6).
  - Handlers `core/commands/skills/{create,update,rename,duplicate,delete}.ts`; queries `skills.list`, `skill.get` (file names per CC-18).
- **Depends on:** B.00 (CC-1), slices 1–3 merged (CC-12, CC-14, CC-16, CC-18).
- **Owns:** `packages/schema/src/skills.ts`, `packages/schema/src/skills.test.ts`, `packages/schema/src/commands/skills.ts`, `packages/schema/src/commands/skills.test.ts`, `packages/schema/src/queries/skills.ts` (CC-18), `packages/schema/src/index.ts`, `packages/schema/src/commands/index.ts`, `packages/schema/src/queries/index.ts` and `packages/core/src/index.ts` (union barrels, append only), `packages/core/src/skills/{paths,parse,validate,versions,store,service,provenance,resolve,defaults}.ts` + a `.test.ts` beside each, `packages/core/src/commands/skills/{create,update,rename,duplicate,delete}.ts` + tests, `packages/core/src/queries/skills-list.ts`, `packages/core/src/queries/skill-get.ts` (or the CC-18 names) + tests, `packages/core/test/fixtures/skills/**` except `import/` (7.03's). 7.01 must **not** create `packages/core/src/skills/apply.ts`, which B.01a puts on `main` (Q-GB-2).
- **Needs deps:** `yaml@2.9.1` in `@kine/core` (Q-7-5), in G1 wave-prep. Contract test: parse → serialize keeps unknown keys and key order.
- **Files:** Owns + read: `docs/spec/11-skills.md`, `02-domain-model.md`, `03-api-contract.md`, B.00 schema files, `core/app/settings.ts`, storage atomic helper.
- **Steps (TDD):**
  1. Failing schema tests: each validation code from 11:74-84 with a valid and an invalid case, and the field validators.
  2. Parse and validate with fixtures: valid skill, bad YAML, name/folder mismatch, reserved name, XML tags, bad applies-to, long body (warning only).
  3. Versions: create → v1; update → v2 + `.history/v0001-<sha8>.md` + rows; identical save is a no-op; external edit is auto-versioned on read; restore = new version; rename per Q-7-2; delete calls the host trash fake; rows kept. Use temp dirs for both scopes; app.db and project.db per B.00.
  4. Scope merge: a project skill overrides the app skill with the same name; `overridesApp` set.
  5. Handlers and queries over the service; `recordSkillUse` and `readForUse` unit-tested.
- **Acceptance:**
  - All 8 error codes and the `body_long` warning are produced with the spec messages.
  - Every save writes exactly one new version row and one history file with the correct name.
  - A project skill overrides an app skill in `skills.list`.
  - An external edit is versioned on the next read.
  - Rename keeps history and records `renamed_from`; delete trashes and keeps rows.
  - `skills.list` and `skill.get` return the 7.01 schemas.
  - Core has no `electron` import (guard G1).
- **Test:** `pnpm --filter @kine/schema exec vitest run src/skills src/commands/skills` and `pnpm --filter @kine/core exec vitest run src/skills src/commands/skills src/queries` → all pass; `pnpm verify` → green.
- **Review:** full (file-system writes from user-controlled names, path handling, provenance contract).
- **Commit:** `feat(core): store and version skills`
- **Known questions:** Q-7-1 (`skill.select` and `skill.rewritePrompt` schemas are in scope), Q-7-2, Q-7-5, Q-7-6, Q-7-7, Q-7-9, Q-7-10, Q-7-11, Q-7-13, Q-7-14.

### Task 7.02a — Skill manager UI (list, editor, frontmatter form)

- **Implements:** `11-skills.md` §4 rows "List / search / filter — by `applies-to`, scope, name" and "Create / edit / duplicate / rename / delete — Markdown editor (CodeMirror) + live preview; frontmatter as form" (11:65-66); "Validation errors (shown inline, block save)" (11:72); Settings → Skills (13:33,57).
- **Exact values:** messages 11:74-84 (from `@kine/schema`); Markdown rendered with HTML disabled (12:12); editor lazy-loaded (13:155); flag Q-7-12; scope display Q-7-21.
- **Interfaces:** consumes `skills.list`, `skill.get`, `skill.create`, `skill.update`, `skill.rename`, `skill.duplicate`, `skill.delete` (7.01 schemas) via `KineClient`; mounts `DefaultsPanel` (wave-prep stub, filled by 7.06).
- **Depends on:** 7.01.
- **Owns:** `apps/desktop/src/renderer/settings/skills/{SkillsPage.tsx, SkillList.tsx, SkillEditor.tsx, FrontmatterForm.tsx, MarkdownPreview.tsx, useSkills.ts}` + `*.test.tsx`, `apps/desktop/src/renderer/settings/skills/index.tsx` (section module exporting `{ id, order, title, Page }`, discovered by convention, B.01b item 2), `apps/desktop/e2e/skills-manager.spec.ts`. No settings nav edit (Q-GB-17).
- **Needs deps:** `@codemirror/view@6.43.15`, `@codemirror/state@6.7.6`, `@codemirror/lang-markdown@6.5.2`, `react-markdown@10.1.0` (no `rehype-raw`; `urlTransform` allows only `app-media:` and `https:`) (Q-7-5), in G2 wave-prep. Contract tests: the e2e smoke shows the editor working under the real app CSP; a component test renders `react-markdown` under React 19.
- **Files:** Owns + read: `packages/schema/src/skills.ts`, `commands/skills.ts`, `13-ui.md`.
- **Steps:**
  1. vitest component tests (mocked client): list renders, search and filters narrow the list, inline issues block Save, warnings do not block.
  2. Build the page, list, lazy editor with preview, and frontmatter form; duplicate, rename and delete actions with confirms.
  3. Playwright: with the flag on, create a skill → edit → see the version bump → rename → delete.
- **Acceptance:**
  - Settings → Skills lists app (and, in a project, project) skills; search and filter by name, scope and applies-to work.
  - A save with any error code is blocked and shows the spec message inline.
  - The preview renders Markdown without raw HTML (a `<script>` in a body appears as text).
  - The editor chunk is lazy-loaded.
  - The editor loads and accepts input in the packaged-CSP e2e smoke with no CSP violation in the console (Q-7-5).
  - Preview links render only for `app-media:` and `https:` URLs.
  - Everything is hidden when the flag is off.
- **Test:** `pnpm --filter @kine/desktop exec vitest run src/renderer/settings/skills` → pass; `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop exec playwright test e2e/skills-manager.spec.ts` → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `feat(desktop): add skill manager`
- **Known questions:** Q-7-5, Q-7-9, Q-7-12, Q-7-14, Q-7-21.

### Task 7.02b — Skill manager: history, import/export, starter updates

- **Implements:** "History | version list, diff, restore (restore = new version)" (11:67); "Import | folder or `.zip`" and "Export | one skill (zip) or all (zip)" (11:68-69) UI; starter "Skill manager shows 'Update available' with a diff and an Apply button (creates a new version)" (11:112).
- **Exact values:** restore = `skill.update` with the old content (Q-7-11); starter data `SkillSummary.starterUpdate`, `SkillDetail.starterContent` (7.01); dialog pattern CC-13; issue display for import results (Q-7-9).
- **Interfaces:** consumes `skill.get {version}`, `skill.update`, `skill.import`, `skill.export` (handlers from 7.03, merged in G2).
- **Depends on:** 7.02a, 7.03, 7.07.
- **Owns:** `apps/desktop/src/renderer/settings/skills/{HistoryPanel.tsx, DiffView.tsx, ImportExport.tsx, StarterUpdate.tsx}` + tests; edits `SkillsPage.tsx` and `e2e/skills-manager.spec.ts` (both from 7.02a, no other owner in G3).
- **Needs deps:** `diff@9.0.0` (`diffLines`) (Q-7-5), added in G2 wave-prep.
- **Files:** Owns + read 7.01 schemas.
- **Steps:**
  1. Component tests: version list, diff between two versions, restore sends `skill.update` with the old content, import shows issues, Update available → diff → Apply.
  2. Implement the panels.
  3. Extend Playwright: edit twice → restore v1 → v4 equals v1 content; import a fixture zip; export all.
- **Acceptance:**
  - The history list shows every version.
  - Diff shows the line changes.
  - Restore creates a new version.
  - Import of a valid folder or zip adds the skill; an invalid one shows the issues and copies nothing.
  - Export writes a zip.
  - A starter with a newer shipped sha shows Update available, and Apply creates a new version.
- **Test:** `pnpm --filter @kine/desktop exec vitest run src/renderer/settings/skills` and the Playwright command of 7.02a → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `feat(desktop): add skill history import and export`
- **Known questions:** Q-7-8, Q-7-11, Q-7-19, Q-7-20.

### Task 7.03 — Import/export

- **Implements:** "Import | folder or `.zip`: zip-slip check (reject entries resolving outside target), ≤ 5 MB uncompressed, ≤ 50 files, no symlinks, text files only in `SKILL.md`/`references/`; validate before copy" and "Export | one skill (zip) or all (zip)" (11:68-69); 12:104 "Skill zip import | zip-slip, size and file-count caps".
- **Exact values:** open/save dialogs through the B.01b host RPC `dialog.*` (method names per slice-1 code; Q-GB-18, CC-13); caps 11:68 → `MAX_UNCOMPRESSED_BYTES = 5 * 1024 * 1024`, `MAX_FILES = 50` (Q-7-19); path containment as in 12:103; symlink = `(versionMadeBy >> 8) === 3 && ((externalFileAttributes >>> 16) & 0o170000) === 0o120000` (Q-7-5). The byte and count caps are counted while streaming, and inflation is aborted at the cap (yauzl does not cap, Q-7-5).
- **Interfaces:** `core/skills/io.ts`: `importSkill({source: {kind: 'folder'|'zip', path}, scope, projectRoot?}) → SkillSaveResult`, `exportSkills({scope, names?, destPath}) → {path, count}`. Handlers `core/commands/skills/import.ts`, `export.ts` against the 7.01 schemas. Uses 7.01 `validate` and `store.create` (version 1).
- **Depends on:** 7.01.
- **Owns:** `packages/core/src/skills/io.ts`, `packages/core/src/skills/io.test.ts`, `packages/core/src/commands/skills/import.ts`, `packages/core/src/commands/skills/export.ts` + tests, `packages/core/test/fixtures/skills/import/**` (malicious zips are generated in the test, not committed binaries, where the library allows).
- **Needs deps:** `yauzl@3.4.0` + `yazl@3.3.1`, dev `@types/yauzl@3.4.0`, `@types/yazl@3.3.1` (Q-7-5), in G2 wave-prep. Symlink rule and the self-enforced inflation caps per Q-7-5 (yauzl does not cap).
- **Files:** Owns + read `core/skills/*` (7.01).
- **Steps (TDD):** failing tests first for: `../evil` entry, absolute entry, symlink entry, 51 files, 5 MB + 1 byte uncompressed (zip bomb: inflation stops at the cap), a binary in `references/`, invalid frontmatter, `name_taken`, multiple top-level skills; and valid folder/zip imports and export round-trip (`.history` excluded). Then implement io.ts with staging in a temp dir and a move only after validation.
- **Acceptance:**
  - Every malicious case is rejected with nothing written to the target scope.
  - A valid import creates version 1.
  - Export → import round-trips the content byte for byte (minus `.history/`).
- **Test:** `pnpm --filter @kine/core exec vitest run src/skills/io src/commands/skills` → pass; `pnpm verify` → green.
- **Review:** full (security: zip-slip, caps, path traversal; `docs/process/review-checklists.md` "Zip/folder import").
- **Commit:** `feat: import and export skills`
- **Known questions:** Q-7-5, Q-7-19.

### Task 7.04a — Pickers on LLM steps (runner + scene-canvas steps)

- **Implements:** "Selected skills (bodies, in order, each headed `## Skill: <name> (v<n>)`) are appended to the step's system prompt file. Mode recorded as `system`." (11:99); "`--append-system-prompt-file` | Step instructions + selected skills appended to the default system prompt" (08:212); `LlmRequest.system: string /* step instructions + skills */` (08:58); `llm_run.skills_json` (08:388); PRD:356.
- **Exact values:** heading format 11:99; step → tag map Q-7-3; storage key `skills.selection` Q-7-13; provenance Q-7-15; runner rules Q-7-16. Append mechanism: `--append-system-prompt-file` accepted by CLI 2.1.330 with the §4 flag set (VERIFIED 2026-11-27, `docs/spikes/S2.md:147`). This task does not touch the backend: it changes only the `system` string the runner hands to any backend.
- **Interfaces:**
  - `core/skills/step-tags.ts`: `STEP_SKILL_TAGS: Record<StepId, SkillTag>` (Q-7-3).
  - `core/skills/system-append.ts`: `formatSkillsForSystem(skills: ResolvedSkill[]) → string`.
  - `core/skills/selection.ts`: get/set the `(nodeId, stepId)` selection in project kv.
  - Handler `core/commands/skills/select.ts` (`skill.select`, Q-7-1a).
  - Runner hook: resolve → append → `skills_json` + `recordSkillUse(..., 'system')`.
  - Renderer `apps/desktop/src/renderer/skills/SkillPicker.tsx` (ordered multi-select with reorder, tag filter + "Show all"), `StepSkillPicker.tsx` (reads `skills.list` selections, sends `skill.select`), mounted in `SceneCanvas.tsx` next to the split / write-prompts actions.
- **Depends on:** 7.01; CC-3, CC-20.
- **Owns:** `packages/core/src/llm/runner.ts` (edit), `packages/core/src/llm/runner.skills.test.ts`, `packages/core/src/skills/{step-tags,system-append,selection}.ts` + tests, `packages/core/src/commands/skills/select.ts` + test, `apps/desktop/src/renderer/skills/{SkillPicker.tsx, StepSkillPicker.tsx}` + tests, `apps/desktop/src/renderer/canvas/SceneCanvas.tsx` (edit: mount only).
- **Needs deps:** none.
- **Files:** Owns + read `core/llm/steps/*`, `core/skills/defaults.ts` (stub), 08 §7/§9.
- **Steps (TDD):**
  1. FakeBackend runner test: a `shot.writePrompts` run with 2 selected skills → `LlmRequest.system` ends with the two headed blocks in order, `llm_run.skills_json` holds both, and 2 `skill_use` rows have mode `system`.
  2. No selection and no defaults → `system` unchanged.
  3. A step outside the map → no skills.
  4. Implement.
  5. Picker component tests: reorder, filter, "Show all".
  6. Mount on SceneCanvas behind the flag.
- **Acceptance:**
  - Selected skills appear in the system text in list order with the exact heading.
  - `skill_use` and `skills_json` are written for every run that used skills.
  - Autopilot runs use the stored selection or the defaults.
  - No vendor names in the runner (08:103, guard G3 green).
  - Pickers are visible on the scene canvas with the flag on.
- **Test:** `pnpm --filter @kine/core exec vitest run src/llm/runner.skills src/skills src/commands/skills/select` and `pnpm --filter @kine/desktop exec vitest run src/renderer/skills` → pass; `pnpm verify` → green.
- **Review:** full (shared LLM runner).
- **Commit:** `feat: apply skills to claude steps`
- **Known questions:** Q-7-1, Q-7-3, Q-7-15, Q-7-16.

### Task 7.04b — Pickers on script steps

- **Implements:** the same as 7.04a for `script.extract` (Script node approve, slice 1.20), per PRD:356 and Q-7-3. The `script.write` picker (slice-8 `ScriptGenerateSlot`) is **out of scope**: it is a slice-9 task (Q-7-3).
- **Exact values:** Q-7-3 tag `scenes` for `script.extract`; the Script node's node ID and step ID `script.extract` passed to `StepSkillPicker`.
- **Interfaces:** a script-node slot module (B.01b item 3: `nodes/script/slots/*.tsx`, each exporting `{ order, Slot }` with `Slot({ nodeId })`, mounted once in `ScriptNode.tsx`) that renders `StepSkillPicker` (7.04a) for step `script.extract`. The selection is stored through `skill.select` (Q-7-1), so the slot needs only `nodeId` (Q-GB-7).
- **Depends on:** 7.04a; B.01b (script-node slots); CC-20.
- **Owns:** `apps/desktop/src/renderer/nodes/script/slots/ExtractSkillPicker.tsx` (+test). It does **not** edit `ScriptNode.tsx` (Q-GB-7).
- **Needs deps:** none.
- **Files:** Owns + read `apps/desktop/src/renderer/skills/*`.
- **Steps:**
  1. Component test: the picker renders with step `script.extract` and tag `scenes`; a selection sends `skill.select`.
  2. Implement the slot behind the flag.
- **Acceptance:** Approve on the Script node runs `script.extract` with the selected skills appended, proven by `skill_use` rows (mode `system`) on the resulting `llm_run` with the fake backend.
- **Test:** `pnpm --filter @kine/desktop exec vitest run src/renderer/nodes` → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `feat(desktop): add skill picker to script extraction`
- **Known questions:** Q-7-3, Q-7-8.

### Task 7.05a — Form skills, core: rewrite step and append raw

- **Implements:** 11:103-108 (both modes); 05:289 "Claude rewrite runs only when a skill applies in mode `rewrite` … The rewritten prompt goes through steps 5–6. The take stores both prompts in `take.request_json.promptBeforeRewrite` and `.prompt`"; 08:281 and 08:357 (`prompt.rewriteWithSkills`: tools none, max turns 3, effort medium, output `{prompt, negativePrompt?, charCount}`, context = formatted prompt, ShotSpec, skills in order, capability card); 10 sidecar `skills[]` (10:193).
- **Exact values:** step row 08:281; context 08:357; `promptMaxChars` from the manifest (CC-7); join `'\n\n'` and the fit rule (Q-7-17); `preflight_failed` (09:103); modes `rewrite`/`append` (02:242).
- **Interfaces:**
  - `core/llm/steps/rewrite.ts` (step `prompt.rewriteWithSkills`; instructions name no vendor).
  - `packages/schema/src/llm/rewrite.ts` (output zod; `prompt.maxLength` set per call).
  - `core/skills/apply.ts` (B.01a item 9 stub, already wired into `card/generate.ts` on `main`): fill `prepareFormSkills(ctx, input)` (called before the request snapshot is built) and `recordFormSkillUses(tx, takeIds, pending)` (called inside the take/attempt transaction). Add the pure helper `appendRawSkills(formatted, skills, maxChars) → {prompt, chars, fits}`.
  - Handler `core/commands/skills/rewritePrompt.ts` (`skill.rewritePrompt` → `{runId}`, node-first: the `llm_run` row is created before the run).
  - Through those two hooks, with **no edit to `card/generate.ts`** (Q-GB-2): read the form's skill fields (`card.generate` payload and `GenerationRequest` `skills` / `promptBeforeRewrite`, added by B.01a item 10 on `main`; Q-GB-25); re-read and pin skill versions; apply append or validate the rewritten prompt; set `request_json.skills` and `promptBeforeRewrite`; write `skill_use` rows per take via `recordSkillUse`.
- **Depends on:** 7.01, 7.04a, 7.06; B.01a items 9–10; CC-5, CC-6, CC-8.
- **Owns:** `packages/core/src/llm/steps/rewrite.ts` + test, `packages/schema/src/llm/rewrite.ts` + test, `packages/core/src/skills/apply.ts` + test, `packages/core/src/commands/skills/rewritePrompt.ts` + test, `packages/core/src/commands/card/generate.skills.test.ts` (a new test file; `generate.ts` itself is not edited), and *cond.* `tooling/fake-claude/fixtures/slice-7/prompt.rewriteWithSkills/*.json`, only if 1.21 does not ship those outputs (Q-GB-24). No schema file other than `schema/llm/rewrite.ts` (Q-GB-25).
- **Needs deps:** none.
- **Files:** Owns + read `core/providers/format/*`, `core/llm/context.ts`, manifests.
- **Steps (TDD):**
  1. `appendRawSkills`: fits exactly at max; one char over → `fits: false`.
  2. Rewrite step with FakeBackend: output over max → invalid → retry once (runner); valid output passes the token check.
  3. `card.generate` with append: the prompt equals the composition; `request_json.skills` pins name@version+sha; 2 variants → 2×N `skill_use` rows with mode `append`; over max → `preflight_failed`.
  4. `card.generate` with rewrite: `promptBeforeRewrite` = formatted, `prompt` = the submitted edited text, rows have mode `rewrite`.
  5. Implement.
- **Acceptance:**
  - Rewrite returns a prompt ≤ `promptMaxChars`.
  - Append is applied only when it fits, otherwise blocked.
  - Both prompts and the skill versions are stored on the take and in the sidecar.
  - `skill_use` rows exist for every take.
- **Test:** `pnpm --filter @kine/core exec vitest run src/llm/steps/rewrite src/skills/apply src/commands/skills/rewritePrompt src/commands/card` and `pnpm --filter @kine/schema exec vitest run src/llm/rewrite` → pass; `pnpm verify` → green.
- **Review:** full (generation command path, LLM step, protocol addition).
- **Commit:** `feat: rewrite or append skills on generation`
- **Known questions:** Q-7-1, Q-7-15, Q-7-17.

### Task 7.05b — Form skills, UI

- **Implements:** "Skills | Selector with order + mode (Rewrite with Claude / Append raw) — slice 7 (DL-20)" (13:110); "user sees and can edit the result before submit" (11:105); "else option disabled with the char count shown" (11:106); "Without the CLI, only Append raw is available; Rewrite is disabled with 'Set up Claude Code'" (11:108).
- **Exact values:** copy from 11:105-108 via CC-22; char count vs `promptMaxChars` (13:111); mode enablement Q-7-18; filter tags `image`/`video` (Q-7-3); defaults pre-selected from `skills.list.defaults` for the model (11:90-93, 7.06).
- **Interfaces:** `apps/desktop/src/renderer/form/skills/{SkillsSection.tsx, RewritePreview.tsx, useFormSkills.ts}`. Uses `SkillPicker` (7.04a), `skill.rewritePrompt` + `llm.run`/`llm.run.updated` (CC-19), and the form's submit payload (CC-9/CC-8).
- **Depends on:** 7.01, 7.04a, 7.06; CC-9, CC-17.
- **Owns:** `apps/desktop/src/renderer/form/skills/**` (+tests), `apps/desktop/src/renderer/form/FormPanel.tsx` (the form root, 3.04a/3.04b; edit: mount the section and pass the skill fields into submit; Q-GB-12).
- **Needs deps:** none.
- **Files:** Owns + read 7.01 schemas, `SkillPicker.tsx`.
- **Steps:**
  1. Component tests (mocked client and store):
     - signed out → Rewrite disabled with "Set up Claude Code";
     - append over max → disabled with the count;
     - Rewrite → preview shows the result, the user can edit it, and submit carries the edited prompt + `promptBeforeRewrite` + skills + mode;
     - changing the selection invalidates the preview.
  2. Implement behind the flag.
- **Acceptance:** every rule in 11:103-108 is visible in the form; Submit sends the fields 7.05a expects.
- **Test:** `pnpm --filter @kine/desktop exec vitest run src/renderer/form/skills` → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `feat: apply skills in generation forms`
- **Known questions:** Q-7-3, Q-7-17, Q-7-18.

### Task 7.06 — Defaults per step/model/project

- **Implements:** "Defaults | set default skills per step / per model / per project" (11:70); resolution order 11:90-95: "explicit picker selection if the user changed it, else union in this order (deduped by name, first wins): 1. project default for this step/model 2. app default for this model (image/video forms) 3. app default for this step (LLM steps)".
- **Exact values:** order 11:91-93; storage keys Q-7-13; step IDs per Q-7-3; model IDs only from manifests (`catalog.models`, never literals, guard G4).
- **Interfaces:** `core/skills/defaults.ts`: full `resolveSkillsForCall({call: {kind: 'step', stepId} | {kind: 'model', modelId}, explicit?: string[] | null}, deps) → string[]` (same signature as the 7.01 stub) + `getDefaults`/`setDefault`. Handler `core/commands/skills/setDefault.ts`. Renderer `DefaultsPanel.tsx` (fills the wave-prep stub): per-step rows (Q-7-3 steps) and per-model rows (from `catalog.models`), app vs project scope, each with a minimal ordered list (`SkillPicker` from 7.04a is a same-wave file; 7.08 swaps it in, Q-7-22).
- **Depends on:** 7.01.
- **Owns:** `packages/core/src/skills/defaults.ts` + `defaults.test.ts`, `packages/core/src/commands/skills/setDefault.ts` + test, `apps/desktop/src/renderer/settings/skills/DefaultsPanel.tsx` + test.
- **Needs deps:** none.
- **Steps (TDD):** table tests for the order:
  - explicit wins (even `[]` when the user cleared it);
  - project-step + app-step union, deduped, first wins;
  - form: project-model then app-model;
  - the LLM path never uses model defaults and the form path never uses step defaults (11:92-93);
  - order preserved.

  Then the setDefault round-trip, then the panel.
- **Acceptance:**
  - The resolution table tests pass for every row of 11:90-95.
  - Defaults set in the panel persist and come back in `skills.list.defaults`.
- **Test:** `pnpm --filter @kine/core exec vitest run src/skills/defaults src/commands/skills/setDefault` and `pnpm --filter @kine/desktop exec vitest run src/renderer/settings/skills/DefaultsPanel` → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `feat: set default skills`
- **Known questions:** Q-7-3, Q-7-13, Q-7-22.

### Task 7.07 — Starter skills

- **Implements:** "Shipped in `resources/skills/`, copied to app scope on first run as version 1. Never overwritten; when an app update ships a newer starter, Skill manager shows 'Update available' with a diff and an Apply button (creates a new version)." (11:112); the names and applies-to of 11:114-120; PRD:352.
- **Exact values:** names `screenwriter` (script), `storyboard-artist` (scenes,shots), `cinematographer` (shots,image,video), `ad-copywriter` (script), `character-sheet-rules` (image) (11:116-120). Every file passes 7.01 validation (no `claude`/`anthropic` in names, description 1–1024). Paths per CC-15; marker and install rules per Q-7-20.
- **Interfaces:** `core/skills/starter.ts`: `installStarters({starterDir, appScope, settings}) → {copied: string[]}` and `starterUpdates(...) → Record<name, {sha256}>`, called from `service.ts` init. The `SkillSummary.starterUpdate` population lives in `service.ts`.
- **Depends on:** 7.01. The `extraResources` mapping `apps/desktop/resources/skills/` → `skills/starter/` in `apps/desktop/electron-builder.yml` is a G0 parent prep edit on `main`; 7.07 does not touch the file (Q-GB-14).
- **Owns:** `apps/desktop/resources/skills/{screenwriter,storyboard-artist,cinematographer,ad-copywriter,character-sheet-rules}/SKILL.md`, `packages/core/src/skills/starter.ts` + `starter.test.ts`, `packages/core/src/skills/service.ts` (edit: init hook + starterUpdate; not owned by any other G2 task), a core test that validates the five shipped files through `validate.ts`.
- **Needs deps:** none.
- **Steps (TDD):**
  1. Failing tests:
     - first init copies 5 as v1 + marker;
     - a second init copies nothing;
     - a user-edited starter is never overwritten;
     - a deleted starter is not re-copied;
     - a changed shipped file → `starterUpdate` set;
     - all 5 shipped files validate.
  2. Write the five SKILL.md files (Q-7-4).
  3. Implement.
- **Acceptance:**
  - A fresh `KINE_USER_DATA` gets exactly the 5 skills at version 1.
  - Later inits never overwrite them.
  - Update available is detected.
  - The starter dir is found in dev and packaged layouts (packaged path per CC-15, checked by the parent at refresh).
- **Test:** `pnpm --filter @kine/core exec vitest run src/skills/starter` → pass; `pnpm verify` → green.
- **Review:** light (the human reviews the copy per Q-7-4).
- **Commit:** `feat: ship starter skills`
- **Known questions:** Q-7-4, Q-7-20.

### Task 7.08 — Slice e2e

- **Implements:** "Skills: rewrite vs append raw; versions recorded on take" (14:100); PLAN Rules "Flags removed by the end of the slice".
- **Exact values:** e2e isolation `KINE_USER_DATA` per test (14 §7); fake claude + fake provider (CC-21); flag Q-7-12.
- **Interfaces:** none new.
- **Depends on:** all slice-7 tasks.
- **Owns:** `apps/desktop/e2e/skills.spec.ts`. Flag-read removal only in these slice-7 files:
  - `apps/desktop/src/renderer/settings/skills/{SkillsPage,SkillList,SkillEditor,FrontmatterForm,MarkdownPreview}.tsx`, `useSkills.ts`;
  - `apps/desktop/src/renderer/settings/skills/{HistoryPanel,DiffView,ImportExport,StarterUpdate}.tsx`;
  - `apps/desktop/src/renderer/settings/skills/DefaultsPanel.tsx` (plus the `SkillPicker` swap, Q-7-22);
  - `apps/desktop/src/renderer/skills/{SkillPicker,StepSkillPicker}.tsx`, `apps/desktop/src/renderer/nodes/script/slots/ExtractSkillPicker.tsx`, `apps/desktop/src/renderer/form/skills/**`;
  - *cond.* `apps/desktop/src/renderer/form/FormPanel.tsx`, only if it holds a flag read.

  No flag-definition file (B.01a item 5 makes flags an open map; Q-GB-8). No fake-provider edits (Q-GB-21).
- **Needs deps:** none.
- **Steps:**
  1. Write the spec:
     - fresh profile → the 5 starters are present;
     - create a skill → edit → v2 in history;
     - pick it on a shot form in Append raw → submit → overlay/`take.detail` shows name@v2 with mode append;
     - switch to Rewrite (fake claude signed in) → preview → edit → submit → the take has both prompts and mode rewrite;
     - sign the fake CLI out → Rewrite disabled;
     - an LLM step with a picker selection → `llm.run` shows the skill.
  2. Remove the flag.
  3. Run on macOS; Windows via CI (14 §9).
- **Acceptance:**
  - The e2e passes on macOS and in CI on Windows ("NOT RUN" is reported if CI is unavailable, per K-4).
  - No `settings.dev.flags.skills` reference remains (`grep -rn "flags.skills" apps packages` → empty).
- **Test:** `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop exec playwright test e2e/skills.spec.ts` → pass; `pnpm verify` → green.
- **Review:** light.
- **Commit:** `test(e2e): cover skills`
- **Known questions:** Q-7-12, Q-7-22.
