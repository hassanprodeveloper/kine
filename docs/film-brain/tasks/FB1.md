### FB1 Film brain (rows)

DL-134. A user picks provider, model and effort for a film and every `film`-scope step runs with them. Vertical: schema and data → core → UI. Warm sessions are not part of this slice.

Owner decisions: one film is one canvas; default Claude / Opus / medium; provider is a field even though only one backend exists; model list manifest-first; effort is the step's hint when it has one, else the film's.

| ID | Goal | Files (indicative) | Depends | Acceptance headline |
|---|---|---|---|---|
| FB1-T01 | **Brain data and command**: `S/` `BrainSettings` zod + effort pattern; migration adds `project.brain_json`; `C/llm/backends/claude-cli/models.ts` manifest (ids and aliases, each with source from `RF/`) feeding `LlmCapabilities.models` and `effortLevels`; `film.setBrain` command and `brain.state` query (brain part only); default resolved in code for `'{}'`; refused while a film step runs; `settings.updated`-style event `brain.updated` | `S/brain.ts`, `C/db/migrations/project/`, `C/llm/backends/claude-cli/models.ts`, `C/commands/film/set-brain.ts`, queries | FB0-T01 | unit tests: default, validation, refusal while working, migration on an old file; the model list has no ID without a source |
| FB1-T02 | **Runner uses the film's brain**: resolve backend, model and effort for a `film` step (effort order per spec 18 §2); `studio`/`app` scope unchanged; `llm_run.model` and effort recorded; `llm_capability_missing` when the film's backend lacks a required capability | `C/llm/runner.ts`, `C/llm/registry.ts`, `C/llm/backends/claude-cli/args.ts` | FB1-T01 | runner test with the fake backend: film brain model and effort reach `LlmRequest`; a step with its own hint keeps it; studio step ignores the film brain |
| FB1-T03 | **Brain UI**: **Brain** row on the Film settings node and the create-film form; Brain dialog with three kit Select fields (Provider, Model, Effort), note "Steps with their own effort keep it", disabled while a film step runs; summary "Opus · medium"; copy in spec 13 | `R/nodes/FilmSettingsNode*.tsx`, `R/nodes/BrainDialog.tsx`, create-film form, `13-ui.md` | FB1-T01, FB1-T02 | behavior spec by role and name: change model, reopen, value kept; the new film defaults to Opus medium; dark and light shots |

Rows are cut into cards with `bash scripts/plan-run.sh --cut FB1`.
