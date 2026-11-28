# Review of Build amendment 1 (S2-T04c split into S2-T04c, S2-T04d, S2-T04e)

Scope: the uncommitted diff to `docs/redesign/PLAN.final.md` and the new §10 "Build amendment 1" row. `docs/redesign/PLAN.md` carries the same changed lines (the +/- lines of both diffs compared equal). Code claims were checked against `f125eca` (S2-T04b as built, branch `worktree-agent-aec4b389d2688903c`; not yet an ancestor of `feature/app-design-system-update` HEAD). Paths use the plan's prefixes (`R/`, `C/`, `S/`).

## Premise and spot-checks (all hold at `f125eca`)

- `R/nodes/ShotsNode.tsx:181` calls `scene.snapshot`. The effect is at `:177-186`, `seedScene` at `:135` and the `projectRow` reload at `:164`.
- `C/queries/project-snapshot/cards.ts:4, :11` returns sheet cards only. `takes.ts:11` and `attempts.ts:12` use the same sheet-only filter. Without a replacement read, the old S2-T04c would have left the strip with no shot, take or attempt rows after a relaunch. The split is needed.
- `C/queries/scene-snapshot.ts` matches the plan's citations: shots `:25-28`, cards through `card.shot_id` `:30`, takes `:34`, attempts `:39`, nodes by `canvas = 'scene:'||id` `:20`. S2-T04c's claim holds: once `shot.create` writes no node, the query still returns the new card, and `nodes` comes back empty.
- `R/store/project-stream.ts:22-32` seeds an array section only into an existing slice (`key in entities`). A `shots` slice exists (`R/store/entities/shots.ts:4`), so the new section needs no store change.
- Contributors are found by glob (`C/queries/project-snapshot.ts:29-30`), and so are queries (`C/queries/registry.ts`, `import.meta.glob(['./*.ts', …])`).
- `S/queries/scene.ts:10, :66-81` are the payload, result and registration. The row schemas S2-T04e keeps sit at `:12-64`, and `S/snapshot/cards.ts:2` imports from there.
- `R/nodes/ShotsNode.test.tsx:50` is the `seedScene` case. `R/fixtures/live/seed.ts:115` builds the full snapshot. `docs/spec/03-api-contract.md:120` is the `scene.snapshot` row.
- `scene` and `shot` have no `deleted_at` (`C/project/schema.ts`; only card, take and subject carry one), so the per-row filters cover soft deletion.

## Findings

### MAJOR 1: S2-T04d's file set misses `packages/schema/src/entities.test.ts`, so its standard gates go red

Section: S2-T04d Files and Acceptance.

What is wrong: at `f125eca`, `S/entities.test.ts:151` asserts the exact sorted list of registered snapshot sections, and that list has no `shots`. `:158-162` builds a complete snapshot without `shots` and expects `projectSnapshotSchema()` and `querySchemas["project.snapshot"]` to accept it. The composed schema is strict (`S/snapshot/map.ts:40-41`), so once S2-T04d registers `shots`, both assertions fail. The amendment applies this same reasoning to `R/fixtures/live/seed.ts:115` ("required by the strict snapshot schema") and lists `R/store/project-stream.test.ts`, whose `snap()` at `:17` has the same gap. It misses this third site. A builder held to the listed files hits a red gate.

Fix: add `S/entities.test.ts` to S2-T04d Files: `shots` goes into the key list at `:151`, and `shots: []` into the object at `:158`.

### MINOR 1: The takes and attempts filter for soft-deleted shot cards is ambiguous

Section: S2-T04d Files ("with the filters of `C/queries/scene-snapshot.ts:30-39`: card and take `deleted_at IS NULL`") and Acceptance ("one card soft-deleted … exactly the rows `scene.snapshot` returns").

What is wrong: `scene.snapshot` filters `c.deleted_at` only on cards (`:30`). Its takes (`:34`) and attempts (`:39`) filter only `t.deleted_at`, so it does return the takes and attempts of a soft-deleted card. The sheet contributors drop them (`takes.ts:11`). "Card and take `deleted_at IS NULL`" can be read either way, and the acceptance pins the `scene.snapshot` behavior on exactly the soft-deleted card the test seeds.

Fix: state the filter per section. Either cards use `c.deleted_at IS NULL` and takes and attempts use `t.deleted_at IS NULL` only (parity with `scene.snapshot`, as the acceptance implies), or the deleted card's takes and attempts are also dropped and the acceptance says "minus the soft-deleted card's takes and attempts".

### MINOR 2: The 13-ui doc citation and the `loaded` slice

Section: S2-T04d Docs (`docs/spec/13-ui.md:136`).

What is wrong: the row is at `:136` on the feature-branch HEAD but at `:131` at `f125eca`, the base S2-T04d builds on. The row also describes a `loaded.scenes` LRU (max 5) that evicts closed scenes' rows. The store still resets that slice (`R/store/apply-frame.ts:70`), but after S2-T04d nothing fills it and every scene's rows are always loaded. Changing only "no lazy `scene.snapshot`" leaves the spec describing eviction that does not exist. That fails the drift test.

Fix: cite the row by content ("13-ui §state `loaded` row"). Then either remove the row and the unused `loaded` field in S2-T04d, or have the row say that all shot rows come with the project snapshot and nothing is evicted.

### MINOR 3: S2-T04e lists a file that needs no edit

Section: S2-T04e Files.

What is wrong: `C/queries/registry.ts` discovers queries by glob, so deleting `scene-snapshot.ts` unregisters the query with no edit there. The grep `scene.snapshot` (an unescaped `.`) also matches prose such as "scene snapshot". Every such hit at `f125eca` is in a file a task already edits, so the grep works as intended.

Fix (optional): mark `C/queries/registry.ts` as "(no edit; glob)".

## Knock-on checks (no finding)

- **Order.** The chain is linear: S2-T04b → c → d → e. S2-T05a now depends on S2-T04e. S2-T05 (`:261`) still names S2-T04c, and its reason ("no code creates `style` or `shot` nodes") is true from c on; it also follows e through S2-T05a. No task depends on a later one.
- **Green after each commit.** c: the strip still loads rows through `scene.snapshot`, which finds the card by `shot_id`. d: additive section and rows; the last reader is removed. e: removes a query nothing reads. Live `card.upserted` with `node_id` set to the Shots node reaches the strip through `liveCardsByScene` (`ShotsNode.tsx:42-61`), which keys on `shot_id`, not `node_id`.
- **Stream reset.** `applyReset` clears the entities. The re-snapshot now brings the shot rows back, so removing the `projectRow` reload is sound, and the acceptance tests it.
- **Parallel and file sets.** c, d and e are each `Parallel: none`, and no task in the plan is marked parallel with them. The later `R/nodes/ShotsNode.tsx` edit (`PLAN.final.md:400`) comes after the chain.
- **Coverage.** §9 W22 adds d and e. No ID loses a task.
- **Rollback.** The §7 revert order e, d, c, b, a leaves a working state at each step. "Before S2-T05 only" still holds.
- **Data model.** No database change. The new rows use the existing `ShotSnapshotSchema`, `CardSnapshotSchema`, `TakeSnapshotSchema` and `AttemptSnapshotSchema`, so seeded rows and live patches agree. `shotsCards` still supplies the order.
- **Scope.** No new UI, copy, interaction or generation trigger, and nothing toward the Video editor.

VERDICT: CHANGES REQUIRED
