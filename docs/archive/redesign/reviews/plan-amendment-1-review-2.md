# Review 2 of Build amendment 1 (S2-T04c, S2-T04d, S2-T04e)

Scope: the uncommitted diff to `docs/redesign/PLAN.final.md` (`diff docs/redesign/PLAN.md docs/redesign/PLAN.final.md` prints nothing), revised against `docs/redesign/reviews/plan-amendment-1-review.md`. Code claims checked at `f125eca` (`worktree-agent-aec4b389d2688903c`). Prefixes as in the plan (`R/`, `C/`, `S/`).

## Prior findings

- **MAJOR 1 (`S/entities.test.ts`)**: resolved. S2-T04d Files lists it with `:151` (section list) and `:158` (snapshot object), and the acceptance requires it to pass. Checked at `f125eca`: `:151` is the `toEqual([... "takes"])` list, `:158` is the `ok` object without `shots`. The other two construction sites (`R/store/project-stream.test.ts:17` `snap()`, `R/fixtures/live/seed.ts:115`) stay listed.
- **MINOR 1 (soft-delete filter)**: resolved. Filters are stated per section (cards `c.deleted_at IS NULL`; takes and attempts `t.deleted_at IS NULL` only), which matches `C/queries/scene-snapshot.ts:30, :34, :39` at `f125eca`. The acceptance says the soft-deleted card is absent from `cards` and its takes and attempts are present. Plan and test now say the same thing.
- **MINOR 2 (`13-ui.md` citation, dead `loaded.scenes`)**: resolved. The doc line names the §7 `loaded` row by content (it sits at `docs/spec/13-ui.md:131` at `f125eca`), says the slice is unused, and cites `R/store/types.ts:19`, `R/store/index.ts:14`, `R/store/apply-frame.ts:70`. The field stays and the spec says so, so the drift test passes.
- **MINOR 3 (registry, grep scope)**: resolved. `C/queries/registry.ts` is listed as "none (glob)". The S2-T04e grep is limited to `apps/desktop/src`, `apps/desktop/e2e`, `packages/core/src`, `packages/schema/src`.

## New findings

### MINOR 1: S2-T04d's grep does not catch the `SceneSnapshotResult` import, so a leftover would first fail in S2-T04e, in a file S2-T04e does not list

Section: S2-T04d Acceptance (`grep -rn "scene.snapshot" apps/desktop/src`) and S2-T04e Files.

What is wrong: at `f125eca`, `R/nodes/ShotsNode.tsx:10` has `import type { SceneSnapshotResult } from '@kine/schema'`, used only by `seedScene` (`:135`). S2-T04d removes `seedScene`, but its grep matches only `scene.snapshot`, which is case-sensitive and does not match `SceneSnapshotResult`. No tsconfig or eslint config in the repo at `f125eca` turns on `noUnusedLocals` or an unused-import rule (searched every `tsconfig*.json` and eslint config), so a leftover type import passes S2-T04d's gates. S2-T04e's grep would then fail on `R/nodes/ShotsNode.tsx`, which S2-T04e does not list. A careful builder removes the import anyway, so this is unlikely to bite.

Fix: in S2-T04d, widen the grep to `grep -rn "scene.snapshot\|SceneSnapshot" apps/desktop/src`, or say in Files that the `SceneSnapshotResult` import at `:10` and the header comment at `:5` go too.

## Knock-on checks (no finding)

- **Every reference is owned by a task.** `git grep "scene.snapshot\|SceneSnapshot\|scene-snapshot" f125eca -- apps packages` hits only these files: `R/nodes/ShotsNode.tsx` (`:5, :10, :134, :135, :181`) and `ShotsNode.test.tsx` (`:7, :50-51`) belong to d. `S/snapshot/{cards,takes,attempts}.ts:7` belong to d. `C/commands/shot/shot-commands.test.ts` (`:1, :216-236`), `C/queries/project-snapshot/{attempts,nodes}.ts` comments, `C/queries/scene-snapshot.ts` and `S/queries/scene.ts` (`:8, :10, :66-81`) belong to e. Nothing in `apps/desktop/e2e` refers to these names. `S/queries/scene.ts:8` is a comment outside e's cited range, but the file is listed and e's grep enforces it.
- **Shots order.** The new `shots` section orders by `scene_id, order_key, id`. That matches `scene.snapshot`'s `ORDER BY order_key, id` within each scene (`C/queries/scene-snapshot.ts:25`). `shotsCards` still sets the strip order.
- **Dependencies.** The chain is linear: S2-T04b → c → d → e → S2-T05a. S2-T05a now depends on S2-T04e, with the reason given. No task depends on a later one. Each step is green on its own: c leaves `scene.snapshot` serving cards through `shot_id`; d is additive and removes the last reader; e removes an unread query.
- **Files.** d's list covers the three strict-snapshot construction sites, both new section files, the barrel, and the renderer and its tests. e's list matches what the grep will hit.
- **Parallel marks.** c, d and e are all `Parallel: none`, which is correct: d owns the schema snapshot sections.
- **Coverage.** §9 W22 lists S2-T04a to S2-T04e and S2-T05. No ID lost a task.
- **Rollback.** §7 reverts e, d, c, b, a in order, before S2-T05 only. Each revert leaves a working state.
- **S2-T13.** The reason given for the relaunch database read changed; the check and its file set did not.
- **§10 record.** Both amendment rows are present. The cycle 1 and cycle 3 rows are untouched.
- **Scope.** No UI, copy, motion or generation behavior added. Nothing toward the Video editor.

VERDICT: APPROVED
