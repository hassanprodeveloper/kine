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
| A-FB1-T03-2 | The renderer store folds no `brain.updated` event, so the node refetches `brain.state` on mount and after Save only. `HomeScreen.tsx` (not on the card) passes `brain` through `createPayload`; the Brain row lives in a memo component `BrainRow` so the hook-less NewFilmDialog unit test still runs. | FB1-T03 |
| A-FB4-T01-1 | "Unreadable folder yields `not_available`" (FB4 slice note) applies to the source root: an unreadable or missing `<configDir>/skills` makes the whole source `not_available`; an unreadable folder *inside* it is skipped (`denied`) and the other skills are listed. | FB4-T01 |
| A-FB4-T01-2 | The config dir itself is resolved once with `realpath` (a user may keep `~/.claude` as a link to a dotfiles folder); "no symlinks" applies to every entry below it. | FB4-T01 |
| A-FB4-T01-3 | Hashing `SKILL.md` (02 `sha256`) reads the whole file; "frontmatter-only" means only `name` and `description` are kept and no body leaves the scanner. A `SKILL.md` over 1 MB is skipped (`too_large`). Skills with invalid frontmatter (11 §1) are skipped, not indexed. | FB4-T01 |
| A-FB4-T01-4 | Only install records with `scope` absent or `user` are read (project and local plugin installs are project-level, which DL-137 (1) excludes). Plugins with a root `SKILL.md` and no `skills/` folder are not listed in V1. `CLAUDE_CODE_PLUGIN_CACHE_DIR` is not read: `installPath` from the record locates the plugin. | FB4-T01 |
| A-FB4-T01-5 | The triage model alias (`haiku`, spec 18 §6) is a vendor value, so it lives on the Claude `SkillSource` (`triageModel`, imported from `claude-cli/models.ts`, added in FB4-T03 so FB4-T01 does not wait for FB1-T01a), not in the vendor-neutral step file. | FB4-T01, FB4-T03 |
| A-FB4-T02-1 | Spec 18 §6 names a scan TTL but no number: `SKILL_SCAN_TTL_MS = 60_000`. | FB4-T02 |
| A-FB4-T02-2 | `skill.scan` returns `{counts, sources}`; `skill.index.updated` carries `{scanning, counts}` (03 line 77 lists both without types); `skill.sources` returns `sources: []` before the first scan of the session (the query never scans). | FB4-T02 |
| A-FB4-T02-3 | An index row whose skill is no longer found by an `ok` scan is deleted (with its override); a `not_available` scan deletes nothing. The index is a cache of the user's folders, not Kine data. | FB4-T02 |
| A-FB4-T02-4 | `skill.sources` returns the effective `relevance` (override applied) next to the raw `override`; `counts` use effective values. | FB4-T02 |
| A-FB4-T03-1 | No app-scope step exists and the runner needs a project (`llm_run` lives in `project.db`), so app-scope steps run through a new `C/llm/app-step.ts` (`runAppStep`), not `runner.ts` (also keeps lane B off lane A's runner file). | FB4-T03 |
| A-FB4-T03-2 | An invalid triage output gets one more fresh call with `retryMessage(issues)` appended (no `--resume`, the step is `fresh`); a second invalid output fails the batch and its skills stay `pending`. | FB4-T03 |
| A-FB4-T03-3 | App-scope runs write no `llm_run` row (02 has no app-scope run table); the outcome lives in `skill_index.triaged_at`. Owner may add an app run log through `kine-spec-change`. | FB4-T03 |
| A-FB4-T03-4 | If FB2-T03 (step `session` field) has not landed when FB4-T03 runs, `skills.triage` declares no `session`; FB2-T03's registry-wide pass sets it to `fresh` (spec 18 §6). | FB4-T03 |
| A-FB4-T03-5 | The demo triage is a fixed keyword match (film, video, image, shot, scene, script, story, storyboard, camera, sound, music, edit, color, prompt); it is wired to a `demo` backend only when that backend exists (08 §Demo backend, not built). | FB4-T03 |
| A-FB4-T05-1 | `skill.addFromClaude` result is `{added: {id, name}[], refused: {id, name, code}[]}`; one refusal does not stop the other ids. | FB4-T05 |
| A-FB4-T05-2 | `skill.delete` drops the skill's `skills.imported` entry (the row then shows Add to Kine again); a rename moves the entry. | FB4-T05 |
| A-FB4-T05-3 | "Update available" is a badge with a tooltip only; updating = delete the Kine copy and add again. No overwrite command (spec 18 §6: manual, never automatic). | FB4-T05 |

## 3. New-UI assumptions (`A-<TaskID>-<n>`)

| ID | Assumption | Row |
|---|---|---|
| A-FB4-T04-1 | The handoff has no "From Claude Code" design; the group reuses the Skills page's `k-setup` rows and `k-badge`s with kit `GridList`, `Disclosure` and `Button`; owner signs off the shots. | FB4-T04 |
| A-FB4-T04-2 | The group shows under the **All** filter only, below the Kine list; Built-in and Yours filters hide it. | FB4-T04 |
| A-FB4-T04-3 | A skill hidden by the user's own override shows "Hidden by you" in the hidden list and its Show clears the override (`null`); a model-hidden one shows its reason and Show sets `show`. | FB4-T04 |
