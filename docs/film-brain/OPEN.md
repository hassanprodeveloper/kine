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

## 3. New-UI assumptions (`A-<TaskID>-<n>`)

None yet.
