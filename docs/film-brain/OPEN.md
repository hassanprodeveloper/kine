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

## 3. New-UI assumptions (`A-<TaskID>-<n>`)

None yet.
