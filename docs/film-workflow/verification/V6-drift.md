# V6 drift sweep
Checked spec 02, 03, 04, 08 and PLAN against the V6 code. Changes:
- 03 `scene.reopenPlan`: moves `confirmed → awaiting_confirmation` (not `draft`); refused `not_confirmed:` otherwise; returns `{sceneId, invalidatedCount}` (`reopenPlan` command).
- 04 writers list: same reopenPlan target fix. Plan gate quoting of the `blockedBy` reason now matches `projectNext.ts`.
- 03 `director.coverage`: code path is `director-coverage.ts` (`query`) and `coverageLint`; `few_moves` needs at least one coverage item.
- 03 `project.next`: citation uses symbol name.
- 02 `ScenePlan.moveVariety`: string up to 200, may be empty.
Not built: nothing found; no PLAN.md change. guard.sh: PASS.
