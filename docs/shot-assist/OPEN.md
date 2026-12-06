# Shot assist open questions

## 1. Questions (defaults apply until the owner rules)

| ID | Question | Default |
|---|---|---|
| Q-SA-1 | Fix applies at once, or shows a diff to accept first? | Applies at once with an Undo toast (DL-131 (3)). A diff preview is a later card if the owner wants it. |
| Q-SA-2 | A shot with a custom prompt (`prompt_override`) has a lint issue. | Claude proposes a replacement; the user confirms in an AlertDialog (DL-131 (4)). |
| Q-SA-3 | Fix on an approved shot? | Same refusals as `shot.update` today (locked); the Fix button is disabled with the reason. |

## 2. Assumptions

| ID | Assumption |
|---|---|
| A-SA-1 | `lintPrompt` runs on the formatted prompt (`C/lint/prompt.ts`), whose text comes from the spec, so a spec rewrite clears most lint issues. Issues the spec cannot clear come back as `unresolved`. |
| A-SA2-T01-1 | `shot.fixIssues` undo and redo write the stored `spec_json` and cut rows back directly, through an in-memory `apply` on the history step (`history/stack.ts`), so a multi-cut shot is undoable too and cut 1 is restored byte for byte. No spec line changes: the stacks are never persisted (04 §9). |
| A-SA2-T01-2 | The fields an issue names (`fixableFields`) are its `field`, or a ShotSpec field name written as a whole word in its message; an issue naming none lets the step change nothing and report it `unresolved`. Recorded step fixtures are not added: the tests script the fake backend inline, as `write-prompts.test.ts` does. |
| A-SA2-T02-1 | The renderer has no existing "Claude unavailable" note. Fix and Fix all are disabled with the caption "Claude unavailable" when `app.llm` is set and `installed` is false; an unknown status counts as available. A lint issue is a pre-flight issue whose `ruleId` starts `lint.`; provider block rules get no Fix. |
| A-SA2-T03-1 | The kit has no `AlertDialog` export; the confirm is the kit `Modal` + `Dialog role="alertdialog"` (the reopen-scene pattern), 460 wide. Fix of an override returns the proposal with no other change; Replace is `shot.update {shotId, prompt}`; focus is returned to the opener by hand because the Fix button is disabled while Claude runs. Fixtures `shot-fix-override` and `-refused` added. |
