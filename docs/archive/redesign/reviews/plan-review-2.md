# Plan review, cycle 2

Reviewer, 2026-11-28. I reviewed `docs/redesign/PLAN.md` (cycle 2) against `docs/redesign/reviews/plan-review-1.md`, `LEDGER.md`, `H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `SCREEN-MAP.md`, `H/MIGRATION.md` and the code. Paths use the plan's abbreviations (`R/`, `C/`, `S/`, `H/`, `REF/`).

## What I checked

- **Cycle 1 findings.** All 18 are answered in §10, and I re-checked each one in the task text:
  - B1: S2-T05a was added. `scene` is no longer rebuilt, and `grep -c "DROP TABLE"` pins which tables are rebuilt. Every child table is seeded.
  - M1: the `approved_at` and `script_version_id` backfills were added, and Q14 covers the open case.
  - M2: S2-T12 now updates `ScenesNode.tsx:446` and the three e2e flows.
  - M3: S4-T08 refuses with `chain_waiting` and does not use `blocked_chain`.
  - M4: the meaning of "parallel" is defined, and the mount files are listed.
  - M5: S1-T04 routes the reference styles, fails on an unstyled page, and checks one known box.
  - M6: Q16 lists every glyph, and the mask rule is in §3.
  - M7: S2-T04, S2-T11 and S5-T11 are split.
  - m1–m10: all applied.
- **Coverage.** I took every W/H/C/R/G/M ID in `workflow-requirements.md` and `behavior-and-motion.md` (82 unique IDs) and grepped for it in the §9 table. None is missing. Every reference screen is mapped. Home B is excluded with a reason.
- **Data model.** I compared the invariants in `workflow-requirements.md:52-62` with S2-T05, S2-T06, S2-T09, S2-T12 and S4-T08 to S4-T09. Each one can be expressed. One gap is m2 below.
- **Spot checks that held:**
  - `C/db/migrate.ts:68-84` (`runMigrations`; the backup at `:79-81` runs only when `from > 0` and `backup` is passed) and `:44-45` (`bak-v<version>`).
  - `C/db/sqlite.ts:11` turns `foreign_keys = ON`. drizzle's `dialect.js:657-675` runs `BEGIN … COMMIT` inside `migrate()`.
  - FK map. Only `card.node_id` references `node` (`0000:62`). `take.card_id` references `card` (`0000:255`). `scene_subject` and `dialogue_line` cascade from `scene` (`0001:9,52`). `shot.scene_id` is `no action` (`0000:230`). The five `card` indexes are at `0000:65-69`.
  - `C/commands/scene/create-videos.ts` has no approval check. So removing `scenes.approve` in S2-T11b does not break the thin-path, shots or shot-card flows before S2-T12.
  - `C/commands/shot/create.ts:78` (refuses a scene without a Shots node) and `:95-100` (`ensureNode` of a `shot` node).
  - `C/domain/subjects.ts:121-126`.
  - `S/entities.ts:76` (`defaultVideoModel`) and `S/settings.ts:19` (`videoModel`).
  - `S/host-rpc.ts:52` (`dialog.openFile`).
  - `C/tracker/submitter.ts` and `limiter.ts` exist.
  - `R/nodes/ScenesNode.tsx:444-451`. `R/canvas/nodeTypes.ts:30-32`. `R/canvas/RootCanvas.tsx:5,10,111`. `R/canvas/ProjectScreen.tsx:65`.
  - `e2e/shot-card.spec.ts:97-110` (used at `:139, :239, :284, :322`), `e2e/scenes.spec.ts:100-151`, `e2e/shots.spec.ts:84-118` and `e2e/thin-path.spec.ts:239-240`.
  - `H/MIGRATION.md:48, 131, 165, 175-176, 199, 221`.
- **Scope.** No task builds the Video editor beyond the disabled node. No task submits without a press: S4-T08 to S4-T10 are now consistent with W21. Unspecified items are left at today's behavior or listed with a safe default.

## Findings

### MAJOR

**M1. S2-T05a, §6, §7: the `foreign_key_check` runs after drizzle has already committed, so a failed check does not protect the next open.**
- `migrate()` runs its own `BEGIN … COMMIT` (`drizzle-orm/sqlite-core/dialect.js:657-671`). By the time step 3 runs `PRAGMA foreign_key_check`, the migration is committed.
- The thrown error stops this one open, but the file is now at the new version with violations in it. On the next launch, `runMigrations` finds no pending migration (`migrate.ts:73-79`). It skips the pragma dance and the check, and opens the damaged database as normal.
- "The backup is the restore point" relies on the user restoring the file by hand. No UI exists for that, and §7 says the same for rollback.
- Fix:
  - On a violation, `runMigrations` restores automatically. It closes the handle, copies `<file>.bak-v<from>` back over `<file>`, and removes `-wal` and `-shm`. Then it throws the named error. The caller already closes and rethrows (`C/project/db.ts:36-40`, `C/app/db.ts:30-37`).
  - Alternatively, it leaves a marker that makes every later open fail the same way.
  - Add a test: after the orphan-row failure, reopening the file shows the old migration count and the original rows.
  - State what happens when `from = 0`, where no backup exists.

**M2. S2-T12 and S2-T13: the e2e flows break once the split runs, and S2-T13 does not list them.**
- After S2-T13, pressing the button starts the split through fake-claude.
- The e2e flows run with `KINE_FAKE_CLAUDE_SCENARIO: 'extract-5'` (`e2e/thin-path.spec.ts:174`). Fixtures exist only under `tooling/fake-claude/fixtures/slice-1/`, and S2-T13 adds `split-shots/{ok,invalid}.json`. So fake-claude prints `no fixture "split-shots/extract-5"` (`claude.mjs:60`) and the Shots node fails.
- Even with a matching fixture, the split writes its own cards. Then the manually created shot (S2-T04b) is no longer SH01, and single-card locators such as `page.getByTestId('shot-card')` and `generation-card` (`thin-path.spec.ts:246-248`) match several elements.
- `pnpm verify` does not run e2e (`package.json:6`). S2-T13's acceptance names no e2e, so the break is only found in S2-T14 or by the slice verifier.
- S2-T12 also leaves one state undefined: the node is created in `preparing` with a "registration only" `C/node-work/shots.ts` (a new file, not marked new) and no step until S2-T13. The plan does not say what that node does between the two commits.
- Fix:
  - S2-T13 adds the e2e scenario mapping. fake-claude supports `<name>/aliases.json` (`claude.mjs:5`), for example mapping `extract-5` to the `split-shots` ok file.
  - S2-T13 updates `thin-path.spec.ts`, `shots.spec.ts` and `shot-card.spec.ts` to use the split's cards instead of `shot.create`, or to address the card by label. It lists them in Files and runs them in its acceptance.
  - S2-T12 states the node's state and starter behavior until S2-T13, for example `preparing` with a no-op starter, and how the three e2e flows treat it.

### MINOR

**m1. §3 "(new)" marking is still inconsistent.**
- These files do not exist and are not marked new:
  - `C/node-work/shots.ts` (S2-T12)
  - `C/commands/scene/approve.ts` (S2-T09)
  - `C/queries/scene-detail/*` (S2-T08)
  - `C/domain/lock.ts` (S2-T06; it comes from `task/02/2.08`)
  - `R/styles/canvas.css` (S2-T19)
  - `R/overlay/TakeStrip.tsx` (S4-T20)
  - `S/commands/take.ts` (S4-T09, S4-T11)
  - `S/commands/shots.ts` (S4-T10)
  - `C/catalog/option-specs.ts` (S5-T01)
  - `C/connectivity/*` (S5-T09)
- New `S/commands/<ns>.ts` files must also be exported from `S/commands/index.ts`, which no task lists.
- Fix: mark them new and add the barrel to the Files line of each task that adds a namespace.

**m2. S2-T05: scenes backfilled as approved get no frozen `scene_subject.look_id`.**
- S2-T09 freezes the look used at approval (A-6). The backfill sets only `approved_at`.
- For those scenes the look stays derived and can change. That breaks "approved Scene content (… looks …) is immutable" (`workflow-requirements.md:57`). S2-T06's `lookUsage`, which counts `scene_subject.look_id` of approved scenes, also misses them.
- Fix: the data step freezes `look_id` by the A-6 rule for backfilled scenes, with a test. Or state the gap (the real project has no scenes).

**m3. S2-T05 says the backfill "keeps such scenes locked, as they are today (`C/commands/scene/update.ts:18-22`)". That is not quite what the code does.**
- Today, a scene with a Shots node refuses only `estDurationSec`. Slugline and summary stay editable.
- After S2-T09 those scenes are fully locked. That fits W19, but it is a behavior change.
- Fix: say so.

**m4. S2-T05 acceptance: two of its asserts cannot come from `runMigrations` alone.**
- `schema_version = 3` is written by `openProjectDb` (`C/project/db.ts:37-40`).
- `project.db.bak-v2` is written only when `backup` options are passed (`migrate.ts:79`).
- Fix: the test goes through `openProjectDb`, or passes `backup`, and asserts the migration count.

**m5. S4-T03 ∥ S4-T05 and S4-T02 ∥ S4-T05 share schema barrels.**
- Core steps and commands are found by glob (`C/llm/steps/registry.ts`, `C/commands/registry.ts:20`), so the core side is fine.
- But each task adds `S/llm/*` contracts exported through the `./llm` barrel (`S/index.ts:9`). Their file sets are therefore not strictly disjoint under §3's own rule.
- Fix: list the barrel, and state the merge order or treat the barrel edit as an orchestrator merge step.

**m6. S4-T13: Film and Video editor nodes are created only "with the first Shots node" in `generate-videos.ts`.**
- Some projects already have Shots nodes from before S4-T13: migrated or backfilled scenes, and the state the S2 e2e flows leave. Those projects never get Film or Video editor nodes.
- Fix: ensure both nodes idempotently on every `scene.generateVideos` call, or when a project with a Shots node is opened, and test it.

## Summary

- 0 BLOCKER.
- 2 MAJOR:
  - M1: the post-commit foreign-key check does not stop the next open.
  - M2: the split breaks the e2e flows between S2-T12, S2-T13 and S2-T14.
- 6 MINOR.
- Cycle 1's blocker and majors are fixed. Coverage, scope, the owner gates and the dependency and parallel marks (apart from m5) are sound.

VERDICT: CHANGES REQUIRED
