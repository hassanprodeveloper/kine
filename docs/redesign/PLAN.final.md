# Redesign plan

Planner, cycle 5, 2026-11-28 (revised from `docs/redesign/reviews/plan-review-1.md`, `plan-review-2.md`, `plan-review-3.md` and `plan-review-4.md`; every finding is answered in §10). Branch `feature/app-design-system-update` at `9cee78e`. HOME_VARIANT = A.
Inputs: `docs/redesign/ANALYSIS.md` (with `A1-code.md`, `A2-docs.md`, `A3-gap.md`), `docs/redesign/LEDGER.md` (Decisions log), `docs/redesign/reviews/plan-review-1.md`, `docs/redesign/reviews/plan-review-2.md`, `docs/redesign/reviews/plan-review-3.md`, `docs/redesign/reviews/plan-review-4.md`, `docs/kine-system-design-handoff/` (read-only). Paths: `R/` = `apps/desktop/src/renderer/`, `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`, `H/` = `docs/kine-system-design-handoff/`, `REF/` = `H/design/reference/`.

> **Index since 2026-12-01 (DL-65).** Each task row now lives in its own card under [`tasks/`](tasks/) and the card is the source of truth; slice notes are `tasks/S<n>.md`. Shared rules: [`CONVENTIONS.md`](CONVENTIONS.md). §8: [`UNSPECIFIED.md`](UNSPECIFIED.md). How the run works: [`RUNBOOK.md`](RUNBOOK.md). The full pre-split plan and its review log are in `docs/archive/redesign/` (history only; do not read for a task).

## 1. Goal and scope

Goal, in order:
1. Rework the implemented canvas to the approved design and workflow (`H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `canvas-nodes.md`, `REF/canvas-*.html`, `REF/scene-*.html`), including the data-model changes the workflow needs, with one tested forward migration.
2. Sync every project doc with the design and the shipped code.
3. Build the canvas features the design specifies that are not built yet, with the new design.
4. Build Home generation, variant A only (`REF/home-a-*.html`, `REF/home-spec.html`, `H/design/docs/home-generation.md`).
5. Build first-run setup, variant A (the wizard, `REF/setup-a*.html`, `REF/setup-spec.html`), the Providers page and the Skills page (`REF/providers-*.html`, `REF/skills-list-editor.html`, `H/design/docs/onboarding-setup.md`, `providers-and-skills.md`), slice S6 (Build amendment 6; PROMPT-2 goal 6, SETUP_VARIANT = A).
6. Polish: light theme, accessibility, motion and performance audit, full regression (slice S7; it was S6 before Build amendment 6).

Out of scope:
- The Video editor (W7) beyond the static, disabled node.
- Home variant B (`home-b-*.html`): not built, no task.
- Setup variant B (`setup-b-checklist.html`, `setup-b-complete.html`): not built, no task (SETUP_VARIANT = A).
- Everything in §8 Unspecified: left as it behaves today, listed for the owner.
- Autopilot of any kind (W21, C13).

## 2. Constraints carried from the LEDGER decisions log

- PROMPT-2 and the handoff briefs override `AGENTS.md` where they conflict (LEDGER 2026-11-28, guideline conflicts). `AGENTS.md` rules that do not conflict still apply: grounding, one Conventional Commit per task, `bash scripts/guard.sh`, no AI attribution, the `kine-spec-change` mechanics for spec changes.
- The handoff is the only design authority. The plan therefore **opens with a docs/DL task (S2-T01)** that supersedes the conflicting decision-log rows and the `AGENTS.md` source order before any code depends on them (LEDGER, "Authority conflict (A2)").
- Builders get only their brief and task; questions come back in the builder's report and the orchestrator re-dispatches (LEDGER). Tasks below therefore state every ruling a builder needs.
- Traject logging per slice is the orchestrator's delegated step after the slice verifier passes; no task here does it.
- Owner questions Q1–Q9 block individual tasks only (LEDGER, Phase A). They appear in §8 with a safe default; the one task that cannot proceed without an answer is marked **BLOCKED**.

### Rulings on process conflicts

| Conflict | Ruling |
|---|---|
| Builder brief: commit subject `<task-id>: <title>`. `.githooks/commit-msg` rejects any subject that is not a Conventional Commit. | Subject is `<type>(<scope>): <task-id> <title>`, for example `feat(core): S2-T09 approve one scene`. Body lists the IDs satisfied. Both rules hold. |
| `H/MIGRATION.md` sits inside the read-only handoff folder, but it is the earlier migration agent's status file (edited by commit `67cbd09`), not design authority. A2 §1.10 lists its rows as fixes. | S3-T08 adds a superseded banner and corrects the rows A2 lists. No other handoff file is edited. The owner may veto (listed in §8.3). |
| PROMPT-2 puts the scene review panel, approval and the Shots node in "remaining features" (S4), but the live app already has list approval, Create videos and a shots sub-canvas. Replacing them in S4 would leave S2 and S3 with a half-old workflow. | S2 replaces the implemented flows end to end (per-scene approval in the live panel, Generate videos with the Claude split, the Shots strip on the root canvas). S4 holds only what has no implementation at all (Edit with Claude, chaining, Generate drafts, Finalize, take approval, Film, Editor, Idea, outline, minimap, inspector, keys, sheet side panels). |

## 3. Shared conventions for every task

See [`CONVENTIONS.md`](CONVENTIONS.md).

## 4. Slices and tasks

- **S1 Foundation check** — [notes](tasks/S1.md): [S1-T01](tasks/S1-T01.md), [S1-T02](tasks/S1-T02.md), [S1-T03](tasks/S1-T03.md), [S1-T04](tasks/S1-T04.md)
- **S2 Rework the implemented canvas** — [notes](tasks/S2.md): [S2-T01](tasks/S2-T01.md), [S2-T02](tasks/S2-T02.md), [S2-T03](tasks/S2-T03.md), [S2-T04a](tasks/S2-T04a.md), [S2-T04b](tasks/S2-T04b.md), [S2-T04c](tasks/S2-T04c.md), [S2-T04d](tasks/S2-T04d.md), [S2-T04e](tasks/S2-T04e.md), [S2-T05a](tasks/S2-T05a.md), [S2-T05](tasks/S2-T05.md), [S2-T06](tasks/S2-T06.md), [S2-T07](tasks/S2-T07.md), [S2-T08](tasks/S2-T08.md), [S2-T09](tasks/S2-T09.md), [S2-T10](tasks/S2-T10.md), [S2-T10b](tasks/S2-T10b.md), [S2-T10c](tasks/S2-T10c.md), [S2-T10d](tasks/S2-T10d.md), [S2-T10e](tasks/S2-T10e.md), [S2-T10f](tasks/S2-T10f.md), [S2-T11a](tasks/S2-T11a.md), [S2-T11b](tasks/S2-T11b.md), [S2-T12](tasks/S2-T12.md), [S2-T13](tasks/S2-T13.md), [S2-T14](tasks/S2-T14.md), [S2-T15](tasks/S2-T15.md), [S2-T16](tasks/S2-T16.md), [S2-T17](tasks/S2-T17.md), [S2-T18](tasks/S2-T18.md), [S2-T19](tasks/S2-T19.md), [S2-T20](tasks/S2-T20.md)
- **S3 Docs sweep** — [notes](tasks/S3.md): [S3-T01](tasks/S3-T01.md), [S3-T02](tasks/S3-T02.md), [S3-T03](tasks/S3-T03.md), [S3-T04](tasks/S3-T04.md), [S3-T05](tasks/S3-T05.md), [S3-T06](tasks/S3-T06.md), [S3-T07](tasks/S3-T07.md), [S3-T08](tasks/S3-T08.md), [S3-T09](tasks/S3-T09.md), [S3-T10](tasks/S3-T10.md)
- **S4 Remaining canvas features** — [notes](tasks/S4.md): [S4-T01](tasks/S4-T01.md), [S4-T02](tasks/S4-T02.md), [S4-T03](tasks/S4-T03.md), [S4-T04](tasks/S4-T04.md), [S4-T05](tasks/S4-T05.md), [S4-T06](tasks/S4-T06.md), [S4-T07](tasks/S4-T07.md), [S4-T08](tasks/S4-T08.md), [S4-T09](tasks/S4-T09.md), [S4-T10](tasks/S4-T10.md), [S4-T11](tasks/S4-T11.md), [S4-T12](tasks/S4-T12.md), [S4-T13](tasks/S4-T13.md), [S4-T14](tasks/S4-T14.md), [S4-T15](tasks/S4-T15.md), [S4-T16](tasks/S4-T16.md), [S4-T17](tasks/S4-T17.md), [S4-T18](tasks/S4-T18.md), [S4-T19](tasks/S4-T19.md), [S4-T20](tasks/S4-T20.md), [S4-T21](tasks/S4-T21.md), [S4-T22](tasks/S4-T22.md)
- **S5 Home generation (variant A)** — [notes](tasks/S5.md): [S5-T01](tasks/S5-T01.md), [S5-T02](tasks/S5-T02.md), [S5-T03](tasks/S5-T03.md), [S5-T04](tasks/S5-T04.md), [S5-T05](tasks/S5-T05.md), [S5-T06](tasks/S5-T06.md), [S5-T07](tasks/S5-T07.md), [S5-T08](tasks/S5-T08.md), [S5-T09](tasks/S5-T09.md), [S5-T10](tasks/S5-T10.md), [S5-T09b](tasks/S5-T09b.md), [S5-T11a](tasks/S5-T11a.md), [S5-T11b](tasks/S5-T11b.md), [S5-T11c](tasks/S5-T11c.md), [S5-T12](tasks/S5-T12.md), [S5-T13](tasks/S5-T13.md), [S5-T14](tasks/S5-T14.md), [S5-T15](tasks/S5-T15.md), [S5-T16](tasks/S5-T16.md), [S5-T17](tasks/S5-T17.md), [S5-T18](tasks/S5-T18.md), [S5-T19](tasks/S5-T19.md), [S5-T20](tasks/S5-T20.md), [S5-T21](tasks/S5-T21.md)
- **S6 Setup, Providers and Skills (Build amendment 6, SETUP_VARIANT = A; revised per its review)** — [notes](tasks/S6.md): [S6-T01](tasks/S6-T01.md), [S6-T02](tasks/S6-T02.md), [S6-T03](tasks/S6-T03.md), [S6-T04](tasks/S6-T04.md), [S6-T05](tasks/S6-T05.md), [S6-T06](tasks/S6-T06.md), [S6-T07](tasks/S6-T07.md), [S6-T08](tasks/S6-T08.md), [S6-T09](tasks/S6-T09.md), [S6-T10](tasks/S6-T10.md), [S6-T11](tasks/S6-T11.md), [S6-T12](tasks/S6-T12.md), [S6-T13](tasks/S6-T13.md), [S6-T14](tasks/S6-T14.md), [S6-T15](tasks/S6-T15.md), [S6-T16](tasks/S6-T16.md), [S6-T17](tasks/S6-T17.md), [S6-T18](tasks/S6-T18.md), [S6-T19](tasks/S6-T19.md), [S6-T20](tasks/S6-T20.md)
- **S7 Polish** — [notes](tasks/S7.md): [S7-T01](tasks/S7-T01.md), [S7-T02](tasks/S7-T02.md), [S7-T03](tasks/S7-T03.md), [S7-T04](tasks/S7-T04.md), [S7-T05](tasks/S7-T05.md)

## 5. Test strategy

- **Fixtures.** Static fixtures (`R/fixtures/*`) stay the visual target. S1-T03 adds the live-seeded mode so the same reference PNGs check the live components. New fixture entries: `ui-toast` (S1-T02); new live seeds (review 2 of Build amendment 3, MAJOR 2): the `scene-review` seed opens the panel through the existing `LiveSeed.selection` (S2-T11a, review 3 MINOR 1), `scene-approve-confirm` and `scene-approved` (S2-T11b), `canvas-node-spec` with the six sheet-section nodes (S2-T17); seeds gain an idea node (S4-T14), Film/Editor (S4-T13), studio history (S5-T11a), empty studio (S5-T15). Region boxes are measured from the reference HTML (S1-T04), and live node boxes from the live DOM (S2-T10c), never typed. Each canvas screen's live opening view and its reference pane and over-pane boxes come from `regions/<screen>.view.txt`, measured from the reference DOM (S2-T10e, §3 rule 7). Part regions and the live-only `count` and `u29` masks are measured from the reference DOM too (`regions/<screen>.txt`, `regions/<screen>.livemasks.txt`, S2-T10f, §3 rule 8). On live runs the reference's placeholder thumbnails and posters are served as the seeded media (`LiveSeed.media`, S2-T11a, S2-T15; Build amendment 5).
- **Behavior tests per ID.** One spec file per ID (existing 54 kept), plus `<ID>-<slug>.fixture.spec.ts` live-seeded ports where the ID's file launches Electron or runs on a static fixture (§3 e2e-skip rule 1): C7 live, G6 live and M8 live (S2-T10d, which also splits the mixed G6 and M8 files), C3 selection edge (S2-T18), C1 and C4 (S2-T19), and the R1/M8/R3/R4/R6/G1 live checks below. The default run leaves the eight app-launching files out (S2-T10d). New specs, by task: G3 (S1-T02); G6 active tab (S2-T10b); R1, M8 live (S2-T11a); R3/R4/R6/G1 live (S2-T11b); R5, C5, W20 (S2-T14); W24, C13 (S2-T15; H14 on canvas is a unit test plus `shot-card.spec.ts`, because `H14-unknown-card.spec.ts` is Home's file, moved to live in S5-T12); W13, G2 menu (S2-T17); C1/C4 live (S2-T19); R7 (S4-T02, S4-T04); R2 live (S4-T06); C11 waits (S4-T08); W24 approved (S4-T09); W21 (S4-T10); W7, W27 (S4-T13); W5 (S4-T14); C8 live (S4-T15); C9 live (S4-T16); C2, G10 (S4-T17); C10 (S4-T18); C6 (S4-T19); C12, G1 overlay (S4-T20); W6 (S4-T21, blocked); H12 live (S5-T11a); H1/H3 live, H7 (S5-T11b); H5/H6 live, H4 (S5-T11c); H8, H11/H13/H14/H15 live (S5-T12); H10 Home (S5-T13); H2 (S5-T14); H16 live (S5-T15); H9 (S5-T10); G4 live (S5-T09); G9, G10, G5 live (S7-T02); M3, M5 (S7-T03).
- **Unit tests.** Core logic test-first (TDD rule for `packages/core` and `packages/schema`): every new command, query, LLM step (with `tooling/fake-claude` scenarios `ok`, `invalid`, plus `crash`/`hang` where the runner is involved), the migration runner change (S2-T05a) and each migration (S2-T05, S5-T02), whose tests seed every child table of a rebuilt table and end with `PRAGMA foreign_key_check`.
- **e2e.** Reworked in the task that changes the flow: `style-node` → `style-data` (S2-T02); `shots`, `shot-card`, `thin-path` (S2-T04b, approval step in S2-T12, the split's card and fake-claude `scene.splitShots` `.ndjson` fixtures in S2-T13, button name in S2-T14, card restyle with test ids kept in S2-T15); `sheet-node` also in S2-T15 (run unchanged) and S2-T17 (new node). `pnpm verify` does not run e2e (`package.json:6`). Under the owner rule (§3 e2e-skip) none of these reworks is done: no e2e spec is run, written or extended for the rest of the run, a spec is edited only where typecheck or a task's grep needs it, its assertions are carried by the headless checks the task names, and what no check can carry is in §9 "Not covered". The planned reworks were: `scenes` (S2-T11a, S2-T11b); `thin-path` extended (S4-T10); `sheet-node` (S2-T06, S4-T01); `studio` new (S5-T21).
- **Baseline protection.** S1-T01 records e2e and every static diff; each task's verifier re-runs the standard gates and its named diffs; slice verifiers run all diffs, every fixture behavior spec and the named headless replacements (e2e and app-launching specs not run, §3 e2e-skip rule); from S4-T22 on, `pnpm visual` runs in every UI task's verification. The baseline lint warning is the only allowed warning. Unit counts may only grow, except where a task replaces a removed feature's tests in the same commit and lists them.
- **S6 (Build amendment 6).** S6 fixtures live in their own modules (`R/fixtures/s6/*`, S6 rule 5): static views of the eleven variant-A screens, one seed file validated by its own test, and a stub that answers the S6 queries and commands. Regions and parts of the new screens are measured from the reference DOM (S6-T03), with tab-strip masks on the four screens that draw project tabs. New behavior specs, one per ID, as fixture specs on `&source=live`: O1, O3, O7, O8 (S6-T10); O2, O4 (S6-T11); O5 (S6-T12); PV1 (S6-T13); PV2, PV3, PV4, PV5, PV6, O6, and the O3 banner (S6-T14); SK2, SK3 (S6-T15); SK4 (S6-T16); SK5 (S6-T17); PV7 (S6-T18). SK1 is a core test with fake claude (S6-T09). Status-bar items are checked as DOM text on the live screens (S5-T09b, review M2). Under the session's owner rules each spec is written so it typechecks and is reported as its rule says; every assertion also has the unit test named in its row. Core tests (TDD): key test registry and Test and save (no key in any output), per-provider pause and Resume with a fake provider and clock, model switches, skill store and import on temp dirs, the writable-folder probe.

## 6. Migration

- **Required** (ANALYSIS §2): real data exists (one project, schema v2, a locked script, no scenes, shots or cards; app.db with one project row).
- **Rebuild mechanism (S2-T05a, before any rebuild).** `openSqlite` sets `foreign_keys = ON` (`C/db/sqlite.ts:11`) and drizzle runs all pending migrations in one transaction (`dialect.js:657`), where `PRAGMA foreign_keys` is a no-op. A rebuild's `DROP TABLE` would then fail on `no action` children or silently cascade-delete `cascade` children. `runMigrations` therefore turns foreign keys off outside the transaction, runs `migrate()`, runs `PRAGMA foreign_key_check` and restores the pragma. Because drizzle has already committed when the check runs, any violation makes the runner restore the file itself before throwing: it closes the handle, copies `<file>.bak-v<from>` back and removes `-wal`/`-shm` (`from > 0`), or removes the new empty file (`from = 0`, no user data). So a damaged file is never left at the new version for the next open to accept (review 2 M1). Only two tables are ever rebuilt: `node` (0002) and `card` (0003); `scene` is never rebuilt.
- **`0002` (S2-T05)**, project.db v2 → v3: rebuild `node` (new type CHECK including `studio`), re-point cards, drop sub-canvas and Style node rows, move default positions to W8; `ADD COLUMN` for `scene.script_version_id` (nullable FK, set by code on every new scene, backfilled from the locked or approved version, else `NULL`), `scene.text`, `scene_subject.look_id`; backfill `scene.approved_at` for scenes that have a Shots node and freeze their `scene_subject.look_id` by rule A-6 (list-approved scenes without one stay not approved, Q14); those scenes become fully locked once S2-T09's guards land. `autopilot_json` and node `paused` kept.
- **`0003` (S5-T02)**, project.db v3 → v4: `studio_submission`, `take.favorite` (`ADD COLUMN`), `card.kind` adds `studio` (`card` rebuild, every project). **app `0001`** (app.db v1 → v2; `0000` is already applied): `projects.kind` (`ADD COLUMN`), backup `app.db.bak-v1`.
- **`0004` (S4-T21, only if Q3 = new script version)**: current-version rule replacing the one-approved index.
- Each migration: generated with the repo's drizzle-kit script, data steps added by hand, a test from the previous version through the production open path (`openProjectDb` / `openAppDb`, which pass `backup` to the real `runMigrations` and write `schema_version`) with one seeded row in every table that references a rebuilt or altered table (row counts and ids preserved, `PRAGMA foreign_key_check` empty), a test on a temp copy of the owner's real database when it exists (never committed), and the migrator's automatic `project.db.bak-v<N>` backup (`C/db/migrate.ts`).
- **Owner gates**: the orchestrator asks the owner before S2-T05 and S5-T02 land, because opening the app afterwards rewrites the real files (with backups). Builders and verifiers only ever use throwaway `KINE_USER_DATA` directories and temp copies.
- **S6 (Build amendment 6): no migration.** New state is app `settings` rows (`models.disabled`, `skills.disabled`; key-value with zod defaults, `C/app/settings.ts:21-35`, each with a test that an absent row parses to its default), skill files under `<userData>/skills/`, and attempts paused with `pause_reason='provider_paused'`, which the `attempt` CHECK already allows (`migrations/project/0000_wide_violations.sql:46`). The `skill_version` table (spec 11 §3) is not created (Q20 default).

## 7. Risks and rollback

| Slice | Risks | Mitigation | Rollback |
|---|---|---|---|
| S1 | Live-seeded mode drifts from the real store shape | Seeds validated by the snapshot zod schema (S1-T03 test) | `git revert` the task commit; nothing else depends on S1 except diffs |
| S2 | Migration corrupts the one real project (ANALYSIS R1), or a table rebuild cascades or fails on foreign keys (review 1 B1), or a failed check leaves a damaged file that the next open accepts (review 2 M1) | S2-T05a runner (foreign keys off around `migrate()`, `foreign_key_check` after, automatic restore from `bak-v<from>` on any violation); only `node` rebuilt; every child table seeded in the test; tested on seeded v2 db and a temp copy; owner gate | A failed check restores the file automatically (no user step). For a migration that passed but is later found wrong: revert the code commit and restore `project.db.bak-v2` by hand (no UI exists for it; the orchestrator does it for the owner); a database already at v3 opens read-only in an older build, so restore before running a reverted build |
| S2 | `look.lock` from parked 2.08 built for the old workflow (R2) | Cherry-pick lock files only; usage rule covers scene looks | Revert S2-T06; UI goes back to today's failing call (known baseline) |
| S2 | Removing the sub-canvas breaks e2e and unit tests at once (R5) | Split in S2-T04a/b/c/d/e so each commit is green; tests replaced in the same commit with the replaced assertions listed | Revert S2-T04e, S2-T04d, S2-T04c, S2-T04b, S2-T04a in that order (before S2-T05 only; after `0002` the sub-canvas rows no longer exist, so revert S2-T05 first and restore the backup) |
| S2 | Users lose controls that had no design: scene inline edit/delete/reorder, Style editor, shot editor, sheet fields form (U24, U25) | Listed in §8 for the owner; engine commands kept so restoring a UI later needs no data change | Revert the UI task only |
| S2 | New Claude steps (split) have no prior schema (R8); the split changes what the e2e flows see (review 2 M2) | Closed schemas, fake-claude fixtures (`scene.splitShots/ok` with one shot, `aliases.json` for `extract-5`), failure → node failed + Retry; S2-T13 updates and runs the three e2e specs | Revert S2-T13: `scene.generateVideos` goes back to creating the node `ready` with no work (S2-T12). A Shots node left in `preparing` does not stay Preparing: on the next open the `interrupt-stale-nodes` hook turns it `interrupted` (`C/project/hooks/interrupt-stale-nodes.ts:9-16`), and `node.retry` then refuses it, because the reverted build has no `shots` starter ("a shots node has no work to retry", `C/commands/node/retry.ts:28-29`). Cards the split already wrote are kept. It matters only for test projects: the owner's one real project has no scenes (LEDGER baseline), so no real Shots node exists. For any such node the orchestrator resets it by hand (`UPDATE node SET state = 'ready', state_reason_json = NULL WHERE type = 'shots' AND state = 'interrupted'` on that project's `project.db`, app closed), which matches what S2-T12 creates |
| S3 | Docs drift from code shipped in S2 | Docs tasks quote the merged code; S3-T10 grep table | Revert per doc commit |
| S4 | Root canvas performance with every strip (R10) | LOD, `onlyRenderVisibleElements`, perf spec in S7-T04 (moved earlier if S4 verifier measures a regression) | Revert the offending UI task |
| S4 | Chaining/approval semantics are assumptions (A-7, A-8, A-16) | Tagged A, listed for the owner; isolated commands; a waiting card cannot be queued, so no approval ever submits (W21) | Revert S4-T08/S4-T11 |
| S5 | External provider facts (R9) | Research-gated tasks, UNVERIFIED + contract tests, BytePlus first | Each adapter is its own commit; revert it |
| S5 | app.db and studio library migrations touch real files; `card` rebuild runs on every project | Same as S2 migration (S2-T05a runner, child tables seeded); owner gate | Restore `app.db.bak-v1` / `project.db.bak-v3` / library backups |
| S7 | Light theme has no reference PNG | Contrast script plus reviewed screenshots; no invented values | Revert fixes |
| All | Owner rule (LEDGER 2026-11-29, "skip e2e and build the product faster"): e2e and app-launching behavior specs are not run, written or extended for the rest of the run, with no deferred batch. A regression only a running app shows can land unseen, and the e2e suite drifts from the new UI (for example the "Create videos" button name) | Headless replacements per assertion (§3 e2e-skip rule): renderer and main-process unit tests, core tests through the engine (restart as reopen), fixture specs on `&source=live`; code review and per-task and slice verification kept; §9 "Not covered" lists the rest for the final report | Revert the task whose change a later finding traces to; the unrun specs stay in the repo for the owner to re-enable |
| S6 | A provider key leaks through a result, event or log; a provider fact is invented for a provider without research; skills built on a format the owner later changes | Rule 2 tests with a sentinel key on every key path; providers listed only with a registered, sourced key test (rule 1); skills rows blocked until Q20, Q21, Q23, Q28 and Q29 are answered (S6 rule 8) | Each row is its own commit; revert it. Settings rows left by a reverted row are ignored by the older schema's defaults; skill files stay on disk |
| All | Parallel tasks colliding (R11) | Parallel only where marked and file sets are disjoint; schema tasks always alone | Orchestrator merges in dependency order; revert the later merge |

## 8. Unspecified and assumptions

See [`UNSPECIFIED.md`](UNSPECIFIED.md).

## 9. Coverage

Every ID and screen appears in at least one task's acceptance.

| ID | Tasks |
|---|---|
| W1 | S2-T02, S2-T05, S4-T13, S4-T14 |
| W2 | S2-T18, S4-T01, S4-T07 |
| W3 | S2-T12, S2-T13, S2-T14, S4-T01 |
| W4 | S2-T16, S2-T17, S4-T19 |
| W5 | S4-T14 |
| W6 | S2-T16 (read-only; Open inert, U28), S4-T21 (blocked on Q3) |
| W7 | S4-T13 |
| W8 | S2-T03, S2-T05, S2-T18, S4-T01, S4-T13 |
| W9 | S2-T15, S2-T16, S2-T17, S7-T04 |
| W10 | S2-T17, S4-T01 |
| W11 | S4-T03 |
| W12 | S4-T02, S4-T03, S4-T04 |
| W13 | S2-T17 |
| W14 | S2-T06, S2-T17, S4-T02 |
| W15 | S2-T17 |
| W16 | S2-T09, S2-T11a |
| W17 | S2-T07, S2-T08, S2-T11a |
| W18 | S4-T05, S4-T06 |
| W19 | S2-T05 (backfill), S2-T09, S2-T11b |
| W20 | S2-T12, S2-T13, S2-T14 |
| W21 | S2-T13, S4-T08, S4-T09, S4-T10 |
| W22 | S2-T04a, S2-T04b, S2-T04c, S2-T04d, S2-T04e, S2-T05, S4-T08, S4-T09, S4-T10 |
| W23 | S4-T08, S4-T09 (lock glyph per reference, Q15) |
| W24 | S2-T15, S4-T07, S4-T09, S4-T11, S4-T12 |
| W25 | S4-T10, S4-T11, S4-T12 |
| W26 | S4-T13 |
| W27 | S4-T09, S4-T12, S4-T13 |
| H1 | S5-T01, S5-T11b, S5-T16–20 |
| H2 | S5-T01, S5-T14 |
| H3 | S5-T01, S5-T11b, S5-T16–20 |
| H4 | S5-T06, S5-T11c |
| H5 | S5-T06, S5-T11c |
| H6 | S5-T11c |
| H7 | S5-T07, S5-T11b, S5-T21 |
| H8 | S5-T05, S5-T07, S5-T12, S5-T21 |
| H9 | S5-T03, S5-T10, S5-T21, S7-T04 |
| H10 | S2-T15 (canvas), S5-T13 |
| H11 | S5-T02, S5-T08, S5-T12 |
| H12 | S5-T03, S5-T08, S5-T11a, S5-T21 |
| H13 | S5-T07, S5-T12 |
| H14 | S2-T15 (canvas: no blind resubmit; the check-first part is Q18), S5-T07, S5-T12 |
| H15 | S5-T09, S5-T12, S5-T21 |
| H16 | S5-T15 |
| H17 | S5-T02, S5-T04, S5-T08, S5-T21 |
| C1 | S2-T19, S7-T04 |
| C2 | S4-T17 |
| C3 | S2-T18, S4-T12 |
| C4 | S2-T19 |
| C5 | S2-T12, S2-T14 |
| C6 | S4-T19 |
| C7 | S2-T15, S2-T16, S2-T17, S4-T13, S7-T04 (shadow part limited by Q10) |
| C8 | S4-T15 |
| C9 | S4-T16 |
| C10 | S4-T18 (Delete not bound, §8) |
| C11 | S4-T08 (lock glyph per reference, Q15) |
| C12 | S4-T20 (layout Unspecified) |
| C13 | S2-T09, S2-T12, S2-T13, S2-T14, S2-T15, S4-T08, S4-T09, S4-T10, S4-T11, S5-T07 |
| R1 | S2-T11a |
| R2 | S4-T05, S4-T06 |
| R3 | S2-T11b |
| R4 | S2-T11b, S4-T06 |
| R5 | S2-T13, S2-T14 |
| R6 | S2-T11b, S2-T12 |
| R7 | S4-T02, S4-T03, S4-T04 |
| G1 | S2-T11b, S4-T02, S4-T04, S4-T20, S7-T02 |
| G2 | S2-T17, S5-T11b |
| G3 | S1-T02, S5-T14 |
| G4 | S5-T09 |
| G5 | S4-T18, S7-T02 |
| G6 | S2-T10, S2-T10b, S5-T11a, S7-T05 (one project at a time, Q19) |
| G7 | S7-T01 |
| G8 | S7-T05 |
| G9 | S2-T06, S2-T13, S2-T15, S4-T02, S4-T19, S5-T12, S7-T02 |
| G10 | S4-T17, S7-T02 |
| M1 | S7-T03 (chip case limited by Q10) |
| M2 | S7-T03 |
| M3 | S7-T03 |
| M4 | S2-T04b, S2-T19, S7-T03, S7-T04 |
| M5 | S7-T03 |
| M6 | S7-T03 |
| M7 | S7-T03 |
| M8 | S2-T10, S2-T11a, S4-T04, S7-T03 |
| O1 | S6-T10 (Settings entry not built, Q25) |
| O2 | S6-T08, S6-T11, S6-T12 (undrawn states Q31, U43, U44; the unwritable-folder reason is pending) |
| O3 | S6-T10 (Skip on Welcome only, U46), S6-T14 (banner) |
| O4 | S6-T08, S6-T11, S6-T12 |
| O5 | S6-T04, S6-T12 |
| O6 | S6-T05, S6-T14 |
| O7 | S6-T10, S7-T03 |
| O8 | S6-T10 |
| PV1 | S6-T04, S6-T13 |
| PV2 | S6-T06, S6-T14 |
| PV3 | S6-T04, S6-T14, S6-T18 |
| PV4 | S6-T05, S6-T14 |
| PV5 | S6-T04, S6-T14 (no adapter reports spend, U39) |
| PV6 | S6-T05, S6-T14 |
| PV7 | S6-T04, S6-T18 |
| SK1 | S6-T09 (blocked on Q20, Q21, Q28, Q29) |
| SK2 | S6-T07, S6-T15, S6-T16 (blocked on Q20, Q21) |
| SK3 | S6-T07, S6-T09, S6-T15 (blocked on Q20, Q21) |
| SK4 | S6-T07, S6-T16 (blocked on Q20, Q21) |
| SK5 | S6-T17 (blocked on Q23 and through S6-T16) |

| Screen | Tasks |
|---|---|
| canvas-app-view | S2-T10, S2-T19, S4-T12, S4-T15, S4-T16, S4-T22 |
| canvas-full-pipeline | S2-T03 (layout constants), S2-T04b, S2-T11a, S2-T14, S2-T16, S2-T17, S2-T18, S4-T08, S4-T13, S4-T14, S4-T22 |
| canvas-node-spec | S1-T04 (known-box check), S2-T15, S2-T17, S4-T02, S4-T04, S4-T07, S4-T08, S4-T09, S4-T19 |
| scene-review | S2-T11a (without Edit section), S4-T06 |
| scene-approve-confirm | S2-T11b |
| scene-approved | S2-T11b, S2-T14 |
| home-a-history | S5-T11a, S5-T11b, S5-T11c |
| home-a-empty | S5-T15 |
| home-spec | S5-T11b, S5-T11c, S5-T12 |
| home-b-history, home-b-empty | Excluded: HOME_VARIANT = A |
| setup-a1-welcome | S6-T03, S6-T10 |
| setup-a2-claude-code | S6-T03, S6-T11 |
| setup-a3-providers, setup-a4-storage, setup-a5-ready | S6-T03, S6-T12 |
| setup-spec | S6-T10 (stepper), S6-T11 (row states), S6-T12 (key-field states) |
| providers-list | S6-T13 (list), S6-T14 (detail, banner, full screen) |
| providers-empty | S6-T13 |
| providers-add-dialog | S6-T18 |
| skills-list-editor | S6-T15, S6-T16 (blocked on Q20, Q21) |
| providers-skills-spec | S6-T13 (provider rows), S6-T14 (remove-key dialog), S6-T15 (skill rows) |
| setup-b-checklist, setup-b-complete | Excluded: SETUP_VARIANT = A |

IDs with no full task: none. Partly limited IDs: W6 (Q3; Script Open inert, U28), W23/C11 lock glyph (Q15), C10 Delete, C12 layout, M1 chip and C7 shadow (Q10), every region that contains a Q16 glyph (masked), and G6 multi-project tabs (Q19; the tab-strip box is masked on live-seeded runs). W16 and W17 are limited by the scene name (U29: the slugline stands in; the selected row title is masked, and the panel heading and dialog title are recorded on live runs) and by the long Scenes list (U31: no "N more" row) (Build amendment 5); see §8. Under the e2e-skip owner rule, G8's real-window part and the other items in "Not covered (owner rule: e2e skipped)" below have no headless check.

Build amendment 6: every O, PV and SK ID has a row. Limited: O1's Settings entry (Q25), O2's undrawn states (Q31, U43–U45), O3's Skip on Welcome only (U46), PV5's spend (U39), every SK ID while Q20, Q21, Q23, Q28 or Q29 is open (rows blocked), and the running-generations definition (U40; the drawn values are seeded and checked as text, S5-T09b).

### Not covered (owner rule: e2e skipped)

Under the owner rule (LEDGER 2026-11-29, "skip e2e and build the product faster"; §3 e2e-skip rule 3) no e2e or app-launching spec runs for the rest of the run, and nothing is deferred. These assertions have no headless check. Each task's verification file repeats the ones it touches; S7-T05 copies this list into the final report for the owner.

1. **The real Electron window (G8).** The 1100 × 700 minimum enforced by `BrowserWindow` (`src/main/index.ts:113`), and size and position restored on a real relaunch (`G8-window-min-and-bounds.spec.ts`). `src/main/window-state.test.ts` covers only the stored-bounds logic and `MIN_WINDOW_SIZE` (`window-state.ts:5`).
2. **Main ↔ engine wiring.** Commands, queries and events crossing preload, main and the engine utilityProcess, and the real `claude-cli` spawn from the app. Every e2e flow covered this (`apps/desktop/e2e/*.spec.ts`, for example `engine`, `scenes`, `thin-path`, `shots`, `shot-card`, `sheet-node`, `script`, `overlay`, `media`, `vault`, `recovery`, `onboarding-cli`; the planned `studio` spec is not written, S5-T21). Core tests run the engine in-process, and fixture specs use the stub port (`R/fixtures/live/stub-client.ts`).
3. **Media in the running app.** `app-media://` posters and proxies loaded by real `<img>` and `<video>` elements, including H10 playback (S2-T15 tests the four-player cap, not playback; `src/main/media-protocol.test.ts` tests the handler).
4. **Canvas frame-time budgets.** The 13 §10 budgets on the seeded 64-scene project (`e2e/perf/canvas.perf.spec.ts`, S7-T04). The studio history budget is covered by a core query benchmark (S5-T21); its render time in the app is not.
5. **Packaged build.** `e2e/packaged.spec.ts` (the release bundle launches; fuses). `bash scripts/guard.sh` still checks that the release build holds no fixture chunk.
6. **e2e suite drift.** The e2e and app-launching specs stay in the repo unrun and are edited only for typecheck or a task's grep (§3 rule 2). They are not updated to the new UI and flows (for example the S2-T11a scene edit flows, the S2-T12/S2-T13 approval and split steps, the S2-T14 "Generate videos" button, the S2-T15 unknown-card confirm, the S2-T17 sheet node). Re-enabling e2e later needs those rewrites first. The rows keep the planned rewrites as the record.

## 10. Review log

Archived: `docs/archive/redesign/PLAN-review-log.md`.
