# Film brain open questions

## 1. Questions (defaults apply until the owner rules)

| ID | Question | Default |
|---|---|---|
| Q-FB-1 | Which `film` steps are `fresh` (spec 18 §4.3)? | Independent checks (`take.review`, `take.analyzeIssue`, `take.endState`, `sheet.inspect`, `preflight.check`, `director.review`), every `runChunks`, all `studio`/`app` steps. FB2-T03 fixes the final list from the step registry. |
| Q-FB-2 | Token cap (`est_tokens`) that forces a rebuild. | No number until FB0-T02 measures it, and always well below the CLI's auto-compaction point (about 367K tokens); warm mode stays off until then. The idle rule uses the cache lifetime the last write reported (1 h or 5 min). |
| Q-FB-3 | Model list source. | Manifest-first (`models.ts` with sources). Live discovery from the CLI is a later addition (PLAN Open item). |
| Q-FB-4 | Adopt ACP as the generic adapter for other CLI agents? | Decided by FB3-T04 from `RF/`; no ACP code in this plan. |
| Q-FB-5 | Should the app-wide `llm.claude-cli.model` / `effort` settings stay? | Yes, for `studio` and `app` scope; films use their brain. |
| Q-FB-6 | Should a changed guide rebuild the session immediately or on the next step? | On the next step, with a one-time note in the dialog (spec 18 §4.4). |
| Q-FB-7 | Triage purpose line wording. | "Kine: an AI film studio. Script to shots to video and image generation to editing." FB4-T03 may refine it; the text is data in code, not a model-chosen string. |

## 2. Assumptions (builders may rely on them; each names its row)

| ID | Assumption | Row |
|---|---|---|
| A-FB-1 | A resumed turn accepts a different `--json-schema` (and `--model` if used). UNVERIFIED (UV-FB-1): if it fails, the Claude backend keeps `replay` and FB2 closes without the flip. | FB0-T02 |
| A-FB-2 | The per-node queue in `runner.ts` on `feature/ui-redesign-using-react-aria` is merged into this branch before FB2-T04. | FB2-T04 |
| A-FB-3 | `~/.claude` skills are readable without a macOS consent prompt. UNVERIFIED (UV-FB-5). If wrong, the source stays off and FB4 closes with the note. | FB0-T03 |
| A-FB-4 | The Film settings node (DL-132) is on this branch and gets a Brain row without new node types. | FB1-T03 |
| A-FB0-T01-1 | The facts check needs no web fetch: `RF/` was fetched on 2026-12-07, the date the slice was cut, so no page can have changed since; builders have no web access (only `kine-researcher` does). If FB0-T01 runs after 2026-12-07, the parent sends `kine-researcher` to re-read the CLI, HL, MC, PC, ACP and Codex pages first and the card applies its diff. | FB0-T01 |
| A-FB0-T02-1 | The owner-run results are not a build acceptance: FB0-T02 and FB0-T03 close on script, `--dry-run`/stub test and spike doc. At slice close the parent pastes the owner's results into `FB/DECISIONS.md`, or appends "FB0-T02: owner has not run it: warm mode stays off" (and for T03 "FB0-T03: owner has not run it: Claude Code skills source stays off until recorded"). | FB0-T02, FB0-T03 |
| A-FB0-T02-2 | The warm spike sends prompts straight to `claude -p` with five standalone turn files modeled on five `film` steps (treatment write, scene plan, scene bible, shot prompts, sound plan) instead of running Kine's step runner, so it needs no app build and no project. Model `opus`, effort `medium` (DL-134 default); 15 live calls. | FB0-T02 |
| A-FB0-T03-1 | `installed_plugins.json` literal shape is UNVERIFIED (`RF/` A6). The fixture uses a defensive guess: `{"plugins": {"<name>@<marketplace>": [{"scope", "installPath", "version"}]}}` (the three fields `RF/` A6 names), and the script reads any shape (object map or array, record or list). FB4 replaces the fixture shape with the owner's recorded shape. | FB0-T03 |
| A-FB0-T03-2 | Whether the CLI itself loads nested `skills/<cat>/<name>/SKILL.md` stays UNVERIFIED: the spike is file-only and does not run `claude` (a run without `--safe-mode` would load the user's hooks, `docs/spikes/S6-skills.md`). Kine lists nested skills to depth 5 per spec 18 §6 regardless. | FB0-T03 |
| A-FB1-1 | Slice row FB1-T01 is too big for one commit; it is cut into FB1-T01a (schema, migration, manifest, `readBrain`) and FB1-T01b (command, queries, event, `project.create {brain?}`). Row IDs FB1-T02 (runner) and FB1-T03 (UI) keep their slice-note meaning, so FB3-T02's dependency on FB1-T03 still holds. | FB1-T01a, FB1-T01b |
| A-FB1-T01a-1 | Model display names (summary "Opus · medium") come from the backend manifest through a new optional `LlmCapabilities.modelLabels` (id → label); 08 Interface is updated in the card. Default if the owner objects: show the model id. | FB1-T01a |
| A-FB1-T01a-2 | The Claude manifest lists only the aliases `opus`, `sonnet`, `haiku`, `fable` and the current full IDs `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-2`, all with effort `low`…`max` (`RF/` A4). Older IDs in `RF/` A4 have other effort lists and are left out until per-model effort lists exist. | FB1-T01a |
| A-FB1-T01b-1 | `film.setBrain` and `brain.state` take the film from the project stream (as `film.updateGuide`, `film.guide`), not a `projectId` payload field as 03 lines 122/157 write it; the card updates 03 to the built form. | FB1-T01b |
| A-FB1-T01b-2 | "Refused while a film step is running" (18 §2) = a `llm_run` row with `status = 'running'` whose step has `scope: 'film'`; error `invalid_request` prefix `film_busy:`. No existing command had this rule to copy. | FB1-T01b |
| A-FB1-T01b-3 | Before FB2, `brain.state` returns `session.state = 'none'`, zero `estTokens`/`turns`/totals and `lastHitRatio: null`, and `brain.updated` always carries `state: 'none'`; nothing in FB1 shows token numbers. | FB1-T01b |
| A-FB1-T01b-4 | The spec names no source for the dialog's Provider/Model/Effort options, and the New film dialog has no film yet, so a new app-stream query `brain.options {}` → `{providers: {id, displayName, models: {id,label}[] \| 'free-text', effortLevels}[], default}` is added (03 updated in the card). | FB1-T01b |
| A-FB1-T02-1 | `buildArgs` lets the app-wide `llm.claude-cli` model/effort override the request (08 §4). Film steps must not be overridden, so `LlmRequest` gains optional `fromFilm: boolean`; when true the backend uses the request's model and effort. 08 updated in the card. | FB1-T02 |
| A-FB1-T02-2 | Until FB3-T02, the runner's backend is still `llm.default`; the film's model and effort apply only when `brain.backend` equals that backend's id (always true in V1, where `claude-cli` is the only backend). | FB1-T02 |
| A-FB1-T02-3 | 02 adds no `llm_run.effort` column, so effort is not stored per run in FB1 (the request carries it; `llm_run.model` falls back to the request's model). Owner may add the column through `kine-spec-change`. | FB1-T02 |
| A-FB1-T02-4 | Every step declares an effort hint today (`effort: string` is required in `C/llm/steps/define.ts`), so under 18 §2 "the step's hint when it has one" the film's effort applies only when the backend does not list the step's hint. FB1 does not change step hints; the dialog note "Steps with their own effort keep it" says so. If the owner wants the film's effort to apply widely, a later card makes hints optional and drops them from chosen steps. | FB1-T02 |
| A-FB1-T03-1 | The Brain dialog is disabled while any `llmRuns` entity of the film is `running` (the renderer does not know step scopes); core's `film_busy:` refusal is the exact rule. | FB1-T03 |

## 3. New-UI assumptions (`A-<TaskID>-<n>`)

None yet.
