# Plan review, cycle 1

Reviewer, 2026-11-28. Reviewed `docs/redesign/PLAN.md` (cycle 1) against `docs/redesign/ANALYSIS.md`, `A2-docs.md`, `LEDGER.md`, `H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `SCREEN-MAP.md`, `MIGRATION.md`, `components/Toast.md`, the reference HTML, and the code. Paths use the plan's abbreviations (`R/`, `C/`, `S/`, `H/`, `REF/`).

## What I checked

- Coverage: I compared every W, H, C, R, G and M ID in `workflow-requirements.md` and `behavior-and-motion.md` with the plan's §9 table by grep. All 87 IDs are present, and every reference screen is mapped. Variant B is excluded with a reason.
- Copy: 21 copy strings that the plan quotes, such as "Splitting scene", "Sending to provider", "Upload sheet from this computer", "Order: scene, then shot", "Planned · v1.1" and "After SH03 is approved". Each one is in the reference HTML the task names.
- Spot checks of the plan's claims against the code. These were correct:
  - `R/App.tsx:11-21`: fixture route, test/dev gated.
  - `S/commands/subject.ts:79`: `look.lock` is declared, and no handler exists.
  - `C/project/schema.ts:76`: the `node_type_check`.
  - `C/project/schema.ts:98`: `script_version_one_approved_uq`.
  - `project.script_locked_version_id` exists.
  - `scene.shots_node_id`, `shot.chain_prev` and `card.selected_take_id` exist.
  - `C/providers/byteplus/models/seedance-2-5.ts:48-50`: native 480p draft.
  - `C/providers/byteplus/errors.ts:45-53`: `content_rejected` is not retryable.
  - `S/host-rpc.ts:52`: `dialog.openFile`.
  - `docs/spec/08-llm-backends.md:285`: `scene.splitShots`.
  - Every `package.json` script the gates name: `fixtures`, `behavior`, `e2e`, `design:lint`, `db:generate:project`, `verify`.
- Spot checks that failed are listed as findings below (B1, M1, M2, M5, m1–m3).

## Findings

### BLOCKER

**B1. §6 Migration, S2-T05, S5-T02: the planned table rebuilds can fail, or silently delete user data.**
- Why it happens:
  - `C/db/sqlite.ts:11` turns on `foreign_keys = ON`.
  - drizzle's better-sqlite3 migrator runs every pending migration inside one `BEGIN … COMMIT` (`drizzle-orm/sqlite-core/dialect.js:657-675`). Inside a transaction, the `PRAGMA foreign_keys=OFF` that drizzle-kit writes into rebuild migrations does nothing.
  - SQLite's `DROP TABLE` runs an implicit `DELETE FROM` first, and foreign-key actions fire on it.
- What that does to each rebuild:
  - **`node` rebuild (0002).** `card.node_id REFERENCES node ON DELETE no action` (`migrations/project/0000_wide_violations.sql:62`). Dropping the old `node` table fails as soon as any card exists. The plan's own seeded test (cards on `shot` nodes) would hit this.
  - **`scene` rebuild (0002, done only to make `script_version_id` NOT NULL).**
    - `scene_subject` and `dialogue_line` reference `scene` with `ON DELETE cascade` (`0001_certain_lila_cheney.sql:9,52`). Dropping the old table silently deletes every scene–subject link and every dialogue line.
    - `shot.scene_id` is `no action` (`0000:230`), so with shots present the migration fails instead.
    - The acceptance test seeds neither `scene_subject` nor `dialogue_line`, so it cannot catch the silent loss.
  - **`card` rebuild (0003, S5-T02).** `take.card_id REFERENCES card` (`0000:255`) has the same failure. It applies to every project, not only the studio library.
- No migration in the repo has done a table rebuild before; grep finds no `__new_`, `PRAGMA` or `DROP TABLE` in `migrations/`. So there is no tested precedent.
- Fix:
  - (a) Do not rebuild `scene`. Add `scene.script_version_id` as a nullable FK column and enforce "set on every scene" in `scene.create` and the extraction code, with a unit test. If NOT NULL is required, state the safe rebuild mechanism.
  - (b) For `node` and `card`, state the mechanism in the task. One option: `runMigrations` turns foreign keys off before `migrate()` and on afterwards, then runs `PRAGMA foreign_key_check`. That is a change to `C/db/migrate.ts`, which must then be in the task's Files line and tested. The alternative is a hand-written rebuild that is proven not to cascade.
  - (c) The migration tests must seed at least one row in every table that references a rebuilt table (`card`, `take`, `attempt`, `shot`, `shot_look`, `scene_subject`, `dialogue_line`). They must assert row counts and ids for each, and that `PRAGMA foreign_key_check` returns nothing. This applies to both 0002 and 0003.

### MAJOR

**M1. S2-T05 data step drops the existing approval and lock state and can violate an invariant.**
- Today a scene is locked once it has a Shots node (`C/commands/scene/update.ts:18-22`; ANALYSIS §1.5 #50), and the list approval lives on the Scenes node (`node.approval = 'approved'`, `C/commands/scene/scenes-approve.ts:22`).
- The data step does not backfill `scene.approved_at`. After 0002:
  - a scene that already has a Shots node is "Not approved". That breaks the invariant "A Shots node exists only after its Scene is approved".
  - a previously locked scene becomes editable again.
  - Generate videos shows as locked on a scene that already has shots.
- The `script_version_id` backfill has no fallback for a scene row when `script_locked_version_id` is null. A NOT NULL insert would abort the migration, and the project could no longer be opened.
- Fix:
  - Backfill `approved_at` for scenes with `shots_node_id IS NOT NULL`.
  - Rule on, or list for the owner, what happens to list-approved scenes that have no Shots node.
  - Give the `script_version_id` backfill a fallback (the latest approved version) or a defined failure.
  - Test all three cases.

**M2. S2-T12, and S2-T11 / S2-T14: the build and e2e are broken between tasks.**
- S2-T12 renames `scene.createVideos` to `scene.generateVideos` in `S/commands`. The renderer still calls `command('scene.createVideos', …)` at `R/nodes/ScenesNode.tsx:446`. That file is not in S2-T12's Files line, so typecheck fails until S2-T14.
- The approval gate added in S2-T12 also breaks `e2e/thin-path.spec.ts:228-240`, `shots.spec.ts` and `shot-card.spec.ts`. They press "Create videos" after a list approval, and no task between S2-T11 and S2-T14 updates them. S2-T11 updates only `scenes.spec.ts`.
- Fix: S2-T12 updates the renderer caller (or keeps a typed alias until S2-T14) and the three e2e flows to approve per scene, with the replaced assertions listed.

**M3. S4-T08 vs S4-T10 (scope, W21/C13): approving a shot triggers a provider submission.**
- S4-T08: Generate on a chained card "creates the attempt in `blocked_chain` … it submits once the previous shot is approved". S4-T09 acceptance repeats "a waiting chained card unblocks".
- S4-T10's W21 spec says "opening, selecting or approving never submits". C13 and W21 say a video generates only when the user presses Generate.
- As written, approving SH03 submits SH04, so one behavior spec must fail.
- Fix: one of these:
  - Generate stays unavailable on a waiting chained card, so nothing is queued, and it becomes pressable after approval.
  - List the deferred submit as an owner question, with that as the safe default.

**M4. S4 and S2: the dependency and parallel markings contradict each other, and the file sets are not disjoint.**
- S4-T14, S4-T15 and S4-T16 each depend on S4-T13, and S4-T13 depends on S4-T12. Yet all three are marked parallel with S4-T12. S4-T12 likewise lists T14–T16 as parallel. They cannot run beside a task that comes before their own dependency.
- The inspector (T12), outline (T15) and minimap (T16) all have to mount in `R/canvas/ProjectScreen.tsx`. Only T12 lists that file.
- S2-T18 adds per-row Scenes ports. That needs the Scenes node row markup (`R/nodes/ScenesNode.tsx` / `ScenesNodeView.tsx`) and `R/canvas/nodeTypes.ts`, because `withPorts` attaches one handle pair per node type (`nodeTypes.ts:30-32`). Neither file is in its Files line. It also derives edges consumed by `R/canvas/RootCanvas.tsx:10,111`, which S2-T19 owns while marked parallel.
- Fix:
  - Make the dependencies real: T14–T16 need only S4-T12's right-slot host, or S2-T10.
  - List every mount file.
  - Drop the parallel marks wherever the sets overlap.

**M5. S1-T04: region boxes would be measured on unstyled pages, and every region gate depends on them.**
- The reference HTML links `ds/kine/tokens.css` and `ds/kine/components/bundle.css`. The files sit at `REF/ds/tokens.css` and `REF/ds/components/bundle.css`.
- So the reference pages do not render standalone (`MIGRATION.md`: "Region rectangles were measured with the styles routed in"). `measure-regions.mjs`, as specified, would record the boxes of an unstyled page without any error.
- The claim that static regions "already match per MIGRATION §8" is unverified for the canvas node regions. §8 gives full-screen numbers for the canvas screens, not node regions.
- S2-T03 also reads node heights "via S1-T04 regions".
- Fix:
  - The measure script routes `ds/kine/*` to `ds/*`.
  - Acceptance checks one known box against the static fixture.
  - State what happens if a static region is above 2 % (record it in the baseline, don't block).

**M6. §8 "Glyphs with no SCREEN-MAP key" is incomplete, and the tasks that hit the gap carry no ruling.**
- `SCREEN-MAP.md` says "If a key is not listed, stop and ask". `MIGRATION.md` lists glyphs with no key that sit inside planned regions:
  - mouse-pointer, hand, square-plus, corners, minus: toolbar, S2-T19
  - map-pin, package, shield-check: sheet nodes, S2-T17
  - paperclip, scissors: Film/Editor node and outline, S4-T13, S4-T15
  - arrow-down, pencil, lock-open
- The plan lists only `Network`, `ArrowLeft`, `Clapperboard` and `Palette`. The LEDGER says builders get only their task, so each of these builders will stop.
- Whether the ≤ 2 % region targets can be met without the glyphs is not established.
- Fix:
  - Add the full list as one owner question.
  - In each affected task, state the safe default (no icon rendered, as today) and how the region gate treats it.

**M7. Task size: three tasks cannot be done and verified in one sitting.**
- **S2-T04** has five parts in one commit:
  - a core command change
  - removing a query from schema and core
  - deleting and rewriting six or more renderer files
  - a store change
  - rewriting four e2e specs
- **S2-T11** has these parts:
  - the live Scenes node
  - the live scene panel
  - dialog wiring
  - removing a command
  - six behavior specs moved to the live app
  - an e2e rewrite
  - four diff targets
- **S5-T11** mounts all of Home A:
  - sidebar, composer, model menu, options, references with picker and drag-drop, Refine, send, history grid
  - seven behavior specs
  - two diff targets
- Fix:
  - S2-T04: split into (a) core `shot.create` plus snapshot grouping, and (b) the renderer sub-canvas removal plus e2e.
  - S2-T11: split into (a) Scenes node rows plus panel open (R1), and (b) the approve dialog plus the `scenes.approve` removal (R3, R4, R6).
  - S5-T11: split into (a) sidebar plus history grid, (b) composer, model menu and options, and (c) the references strip.

### MINOR

**m1. S2-T03 points at the wrong files for sheet placement.**
- Sheet node placement is in `C/domain/subjects.ts:121-126`, not in `C/commands/subject/create.ts`.
- Core layout constants cannot "read node heights from S1-T04 regions", which are test files in `apps/desktop`. State the constants and where they come from.

**m2. Wrong or missing paths.**
- `C/app/projects.ts` (S5-T04) does not exist. The project list is `C/queries/projects-list.ts`.
- `C/queries/scene-snapshot/*` (S2-T04) is a single file, `scene-snapshot.ts`.
- `C/tracker/scheduler.ts` (S4-T10) and `R/cards/badge.ts` (S2-T15) do not exist. Mark them as new, or name the existing file.

**m3. §7 and S5-T02: wrong backup name and starting version.**
- app.db already has migration 0000 applied. The backup is therefore `app.db.bak-v1` (`C/db/migrate.ts:45`, `from` = applied count), not `bak-v0`.
- The test should start "from v1".

**m4. S4-T08 lock glyph: W23/C11 conflict with the reference.**
- The Waiting card in the references draws a clock badge and no lock (`REF/canvas-node-spec.html` Waiting card, SH02). W23 and C11 say a lock.
- The plan's own DL-49 order puts the reference HTML above `workflow-requirements.md`, yet S4-T08 adds a lock without placing it.
- Fix: record an A-tagged ruling that names exactly where the lock goes (for example, it replaces the clock glyph in the badge), or raise an owner question.

**m5. S1-T02 Toast.**
- It says the 6 s duration is "tagged A in §8.2", but §8.2 has no such row; it is Q13 in §8.1. Fix the reference.
- `Toast.md`'s "also fires as an OS notification when the window is in the background" is neither built nor listed as excluded.

**m6. "Docs: none" on tasks that change behavior.**
- S2-T18, S4-T14, S4-T15, S4-T16, S4-T19 and S5-T12 to S5-T15 all say "Docs: none" but change behavior.
- For each, name the doc section (`13-ui.md`, `16-studio.md`) or state that the S3 text already covers it.

**m7. S3 omissions.**
- S3-T10 reports A2 §2, but not the read-only rows in A2 §1.12 (`AGENT-GUIDE.md:41`, `PROMPT.md:37,90`).
- For the `S/entities.ts:102` comment, A2 §1.10 says "remove with the column". The plan keeps the column, so S3-T08 needs its own replacement text, such as "unused (W21)".

**m8. S2-T05 / A-4: `studio` node type vs W1.**
- Adding `studio` to `NODE_TYPES` goes against W1's "No other node types".
- The assumption should state the conflict and why it is acceptable (the node exists only on canvas `studio` in the library).

**m9. S2-T01 vs S2-T02 merge order.**
- S2-T01 is marked parallel with S2-T02, while §2 says the DL task lands before any code depends on it.
- State the merge order: T01 first.

**m10. S2-T13 model source for the duration limit.**
- "Duration ≤ the selected video model's manifest max" has no source: no model is selected at split time.
- Name where the model comes from (a project default, or the first configured video model), or rule on it.

## Summary

- 1 BLOCKER: the migration rebuild mechanism and its data-loss risk (B1).
- 7 MAJOR:
  - M1: data-step approval mapping.
  - M2: build break between S2-T12 and S2-T14.
  - M3: W21 contradiction.
  - M4: S4/S2 dependency and parallel contradictions.
  - M5: region measurement on unstyled references.
  - M6: missing glyph rulings.
  - M7: three oversized tasks.
- 10 MINOR.
- Coverage, copy fidelity, the owner gates, the backups, the Video-editor scope and the exclusion of Home B are sound.

VERDICT: CHANGES REQUIRED
