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
