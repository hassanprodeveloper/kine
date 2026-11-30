# Redesign ledger

Orchestrator: canvas rework, docs sync, remaining canvas features, home generation (`docs/kine-system-design-handoff/PROMPT-2-canvas-and-home.md`).
HOME_VARIANT = A · BRANCH = `feature/app-design-system-update`

## Phases

| Phase | Status | Output |
|---|---|---|
| Preflight | done | handoff drop committed `9cee78e` |
| A Analysis | done | `docs/redesign/ANALYSIS.md` |
| B Plan loop | done (approved in cycle 5) | `docs/redesign/PLAN.final.md` |
| C Implementation S1–S7 | S1 PASS; running S2 | |
| Report | pending | `docs/redesign/REPORT.md` |

## Baseline

| Check | Result |
|---|---|
| Build | PASS (turbo build) |
| Tests | PASS: schema 187, desktop 336, core 1320 (+13 skipped); behavior 54/54 (M1 chip `test.fail`); Electron e2e not run by A1 (52 pass / 8 env-skips at `67cbd09` in the previous run) |
| Lints | PASS: 1 existing warning (`apps/desktop/src/main/media-protocol.ts:78`); token and motion lints clean; guards PASS |
| Data migration needed | YES: project `0002` (rebuild `node`, scene/card links), app.db for Home in S5. One real project on disk (schema v2, locked script, no scenes) |
| Doc conflicts | 158 (121 project docs, 6 inside the read-only handoff, 31 home plan) |
| Unspecified items | 27 canvas features (U1–U27), 9 owner questions (Q1–Q9, includes OPEN-1/OPEN-2) |

## Tasks

| ID | Status | Builder | Verifier | Commit | Attempts |
|---|---|---|---|---|---|
| S1-T01 | done | B1 | V2 PASS | 8f8a8ac | 1 |
| S2-T01 | done | B1 | V1 PASS | 13c143c | 1 |
| S2-T02 | done | B1 | V1 PASS | 3c0c9b9 | 1 |
| S2-T03 | done | B1 | V1 PASS | 49144ba | 1 |
| S2-T03 fix | done | B2 | V2 PASS | 7c47381 | 2 |
| S2-T04a | done | B1 | V1 PASS | e1e5d20 | 1 |
| S2-T04b | done | B1 | V1 PASS | c80234e | 1 |
| S2-T04c | done | B2 | V2 PASS | 0271f3d | 2 |
| S2-T04d | done | B1 | V1 PASS | ad590e8 | 1 |
| S2-T04e | done | B2 | V3 PASS | bf82999 | 2 |
| S2-T05a | done | B1 | V1 PASS | 2c50fc0 | 1 |
| S2-T05 | done | B2 | V2 PASS | 3ac5d26 ba81cf5 | 2 |
| S2-T10e | done | B1 | V1 PASS | 27a5d80 | 1 |
| S2-T06 | done | B3 | V3 PASS | 98f0091, 0f859a2, a8a8137 | 3 |
| S2-T07 | done | B2 | V2 PASS | 33d598e, 7a229b8 | 2 |
| S2-T08 | done | B1 | V1 PASS | 2ff2f35 | 1 |
| S2-T09 | done | B2 | V2 PASS | ac34305, f4fecfe | 2 |
| S2-T10f | done | B1 | V1 PASS | 4d58a9b | 1 |
| S6-T01 | done | B3 | V3 PASS | 5d8ce4e 518c895 0691b3d | 3 |
| S6-T02 | done | B3 | V3 PASS | 97c8924 2059f02 358f19d  | 3 |
| S6-T03 | done | B1 | V1 PASS | 67844d9 | 1 |
| S6-T04 | done | B3 | V3 PASS | c1d402d e86bf7e 4888a61 | 3 |
| S6-T10 | attempts 1–2 FAIL (test gaps); attempt-3 commits b36655e, e15f224, df4180e (wt agent-a465bb8517da07a3d) built, verification paused (restart attempt-3 verifier) | B3 | V2 FAIL | b36655e, e15f224, df4180e | 2 |
| S6-T08 | done | B1 | V1 PASS | f9f5176 | 1 |
| S2-T11a | done | B5 | V2 PASS | 3c55df4 92bbc38 bcfbd27 b369b7f 1760c3a | 2 |
| S2-T11b | done | B1 | V1 PASS | 912e7f2 | 1 |
| S2-T12 | done | B1 | V1 PASS | f5d5ed3 | 1 |
| S2-T13 | done | B1 | V1 PASS | 16fa099 | 1 |
| S2-T14 | built `82b2bc4` (wt agent-a6d5585cb7d5ae3dc), verification paused (restart verifier) | B1 | | 82b2bc4 | 1 |
| S2-T15 | builder stopped by pause (restart fresh; discard its worktree agent-a7d9595410c4857f0) | | | | 0 |
| S2-T10c | done | B1 | V1 PASS | 1b0cbd7 | 1 |
| S2-T10d | done | B1 | V1 PASS | 8a11994 | 1 |
| S2-T10 | done | B1 | V2 PASS | 6133dd6 | 1 |
| S2-T10b | done | B1 | V1 PASS | 20fbf27 | 1 |
| S2-T16 | done (attempt 3; live node region pending S2-T10c) | B3 | V4 PASS | 7d802ae, ec26435, e9f926b | 3 |
| S2-T19 | done | B4 | V4 PASS | 5a5bcaf, 8092b9c, d229da9 | 3 judged |
| S3-T01 | done | B1 | V1 PASS | 60d302e | 1 |
| S3-T05 | done | B1 | V1 PASS | 7850948 | 1 |
| S3-T06 | done | B1 | V1 PASS | 76f44c7 | 1 |
| S3-T07 | done | B1 | V1 PASS | 6fd8c7b | 1 |
| S1-T03 | done | B1 | V1 PASS | 47d8f74 | 1 |
| S1-T04 | done | B1 | V1 PASS | 533ec39 | 1 |
| S1-T02 | done | B2 | V1 PASS | 3881161 | 2 |

## Decisions log

- 2026-11-28 Preflight. The uncommitted handoff files (`agents/`, `workflow-requirements.md`, `PROMPT-2`, README) are the owner's new drop. They were committed as `9cee78e`. The stray untracked `docs/behavior-and-motion.md` predates this run and was left untouched.
- 2026-11-28 Preflight. The earlier whole-app migration agent (same session, ended at `67cbd09`) has stopped. All its worktrees under `/Users/hassan/Projects/kine-desktop/.claude/worktrees/` are clean and idle, so no tree is shared.
- 2026-11-28 Preflight. Already on `BRANCH` (it exists); no new branch created.
- 2026-11-28 Guideline conflict. `AGENTS.md` routes work through `kine-plan-all` / `kine-build-slice` / `kine-verify-slice`, `docs/plans/slice-<N>.md` and the `kine-*` agents. This prompt uses its own briefs in `docs/kine-system-design-handoff/agents/` and outputs in `docs/redesign/`. This prompt wins. AGENTS.md rules that don't conflict still apply: spec and decision-log priority, grounding, one Conventional Commit per task, `scripts/guard.sh`, no AI attribution, the `kine-spec-change` path for spec changes.
- 2026-11-28 Guideline conflict. The global CLAUDE.md asks for a Traject log per finished slice; this prompt limits what the orchestrator does itself. Each slice's log is delegated to a sub-agent after the slice verifier passes.
- 2026-11-28 Guideline conflict. `AGENTS.md` says builders never spawn agents and the parent answers questions. This prompt's builders get only their brief and task, so questions come back in the builder's report and the orchestrator re-dispatches.
- 2026-11-28 Authority conflict (A2). `AGENTS.md` ranks the decision log, including DL-48 "presentation-only" and the DL-10/15/19/42–46 workflow, above the handoff. This prompt makes the handoff the only design authority and allows data-model changes inside planned, migration-tested tasks. This prompt wins. The plan must open with a docs/DL task that supersedes the conflicting DL rows (through `kine-spec-change` mechanics, owner instruction = this prompt) before code depends on it.
- 2026-11-28 Phase A. The harness refused the synthesizer's own write of `ANALYSIS.md` ("subagents should return findings as text"). The orchestrator saved its output verbatim (clerical; no analysis by the orchestrator).
- 2026-11-28 Phase A. Owner questions Q1–Q9 block individual tasks, not whole slices, so there is no stop (§7). The planner treats them as Unspecified or A-tagged; they are reported at the end.
- 2026-11-28 Plan cycle 1 written (77 tasks, S1–S7). The planner flags S2-T05 (project migration `0002`) and S5-T02 (`0003` plus app `0001`) as rewriting the owner's real project files when the app next opens. Per §7 the orchestrator asks the owner before either task runs. New owner questions Q10–Q13 are in PLAN.md.
- 2026-11-28 Plan review 1: CHANGES REQUIRED (1 blocker: migration table rebuilds inside drizzle's transaction break foreign keys and cascade-delete child rows; 7 majors; 10 minors). Cycle 2 started.
- 2026-11-28 Plan review 2: CHANGES REQUIRED (0 blockers, 2 majors: the post-commit FK check needs an automatic backup restore; the split step breaks the e2e flows without a fake-claude fixture; 6 minors). Cycle 3 started.
- 2026-11-28 Plan review 3: CHANGES REQUIRED (0 blockers, 2 majors in S2-T15: Unknown-state Retry has no safe status-check path (H14, DL-29); `shot-card.spec.ts` not listed; 4 minors). Cycle 4 started.
- 2026-11-28 Plan review 4: CHANGES REQUIRED (0 blockers, 1 major: the reference does draw a Retry glyph on the Unknown card, so S2-T15 needs a ruling on it; 1 minor). Cycle 5 (final) started.
- 2026-11-28 Plan review 5: APPROVED (0 blockers, 0 majors, 1 minor: S2-T15 must say which `GenerationCard.module.css` classes (`.actions`, `.warn`, `.error`) stay or what replaces them). The plan is final after 5 cycles; `PLAN.final.md` copied. The minor is passed to the S2-T15 builder as part of its task.
- 2026-11-28 **Paused by the owner.** The S1-T02 builder and the S1-T01 verifier were stopped. Nothing from Phase C is merged into `feature/app-design-system-update` (tip `e081b97` plus ledger edits). To resume: re-run the S1-T01 verifier on `5c60fa8`, and restart S1-T02 with a fresh builder. The stopped builder's worktree (`agent-a63a0079ac5827d0d`) holds partial, uncommitted work; discard it.
- 2026-11-28 **Resumed by the owner.** S1-T01 verifier re-run; S1-T02 restarted with a fresh builder. The pause-stopped attempt counts as attempt 1 (no verdict).
- 2026-11-28 Owner asked to speed up: S1-T03 started in parallel with S1-T02 (plan marks them parallel). From now on every plan-marked parallel task is dispatched at once, and each verifier starts as soon as its builder reports.
- 2026-11-28 Owner asked for 5 parallel agents with no conflicts. S2-T01 (docs only) and S2-T02 (Style node removal) were started early. Both have no unmet dependency and their file sets are disjoint from S1-T01/T02/T03. They merge only after S1's slice verifier passes, S2-T01 first, so the slice gate still holds for what lands on `BRANCH`. Fixture ports: one per agent; no agent may pkill another's server.
- 2026-11-28 Parallel cap. Every other open task depends on an unfinished task (S1-T04 on T03; S2-T03 on S1-T04; S2-T05+ on the S2-T04 chain; S3–S5 on earlier slices), so free slots go to verifiers. No more builders can start without breaking a dependency.
- 2026-11-28 S2-T01 verifier note (non-blocking): the README "PRD issues" table still cites the old rows. Handed to S3 docs sync.
- 2026-11-28 S1-T02: `C3-selection-edge` is flaky (30/30 on repeat), not caused by S1-T02. The extra `ToastHost.module.css` (placement only, tokens only) is accepted. Recorded for the S1 slice verifier.
- 2026-11-28 S1-T03 verifier notes (non-blocking): the live seed shows no Sheet nodes (characters flag off) and `scene-review` live shows the canvas, not the open panel. Expected before S2 (S2-T17 removes the flag; S2-T10/T11 mount the panel).
- 2026-11-28 S1 docs sync committed `0293238` (record in `docs/redesign/DOC-SYNC.md`). S1 slice verifier started. Owner questions raised by S1: Q13 (6 s toast), Q17 (no OS notification).
- 2026-11-28 Ruling (S2-T02 verifier): `StyleUpdateResultSchema` is now `{}` (no Style node id to return). The new shared `R/nodes/style-fields.tsx` and the snapshot hiding legacy `style` rows are accepted.
- 2026-11-28 **S1 slice PASS** (`docs/redesign/verification/S1.md`): behavior 56/56, e2e 52+8 skipped, all diffs equal to the baseline. S2-T01 then S2-T02 merged.
- 2026-11-28 **Owner consent:** "Yes run migration, we only have test data and it is useless." Applies to S2-T05 (project `0002`) and S5-T02 (project `0003`, app `0001`). The owner gate in the plan is satisfied for both.
- 2026-11-28 S1 Traject log: entry `8ef0cf94-debe-4665-ac34-9a19bad76596` (not a duplicate).
- 2026-11-28 S2-T03 verifier note: ruling Q-2-44 is not superseded (carried to S3 docs sync).
- 2026-11-28 Regression found by the S2-T04a builder: `e2e/sheet-node.spec.ts` passed at the S1 gate and after S2-T02, but fails from S2-T03 (`49144ba`) on. The S2-T03 verifier ran `pnpm verify` but not e2e. S2-T03 is reopened as attempt 2 with a fix builder. From now on, every verifier brief for a task that touches node placement or the canvas also runs the full e2e suite.
- 2026-11-29 S2-T03 fix PASS. `e2e/sheet-node.spec.ts` was edited outside S2-T03's Files list (accepted: all assertions kept, one title click plus two new assertions). **S2-T17 brief addition:** assert sheet nodes do not overlap, and drop the select-first step in `sheet-node.spec.ts`.
- 2026-11-29 Owner asked to speed up again. Only S2-T04b is unblocked in S2. S3-T01, T05, T06 and T07 started early: their files (`docs/PRD.md`, `docs/spec/16-studio.md` + `docs/spec/README.md` cross-links, `docs/spec/PLAN.md`, `docs/plans/*`) are never touched by any remaining S2 task (checked by grep of the S2 section). The S3 table marks them parallel with each other. S3-T02, T03, T04, T08 and T09 wait, because S2 tasks edit `02`, `04`, `08` and `13` and code comments. S3 still finishes before S4 (§5). Fan-out after S2-T04b: S2-T04c ∥ S2-T10; after S2-T10: S2-T16 ∥ S2-T19; after S2-T05: S2-T06 ∥ S2-T07.
- 2026-11-29 S3-T01 note: `PRD.md:471` and `:604` are still stale but outside A2 §1.2. Handed to S3-T10 (DOC-SYNC record) for the grep sweep.
- 2026-11-29 S3-T05 notes: the old "enhance" wording in spec 02/03/08 is handed to S3-T02/T03. The builder flagged A2 §3 row 5 (history display order versus engine order) for the owner; it goes in the final report.
- 2026-11-29 Speed: S2-T04c and S2-T10 started on the unmerged S2-T04b commit `f125eca` while it is verified. If S2-T04b fails, both are rebased onto its fix before their own verification. Plan gap from the S2-T04b builder: the project snapshot carries no shot cards, takes, attempts or shot rows. The S2-T04c builder is told to add them before dropping `scene.snapshot`, or to stop if that is out of scope.
- 2026-11-29 Plan gap (S2-T04c builder stopped before code): `ShotsNode.tsx:181` still reads `scene.snapshot`, and the project snapshot has no shot data. A targeted plan amendment (Planner, then an independent Reviewer) is splitting S2-T04c. The orchestrator does not edit the plan.
- 2026-11-29 Session restart: the S2-T04b verifier, the S2-T10 builder and the amendment-1 reviewer died with the previous process. All three were restarted; S2-T10's partial uncommitted worktree was discarded (fresh builder). Amendment-1 plan edits stay uncommitted until the reviewer approves.
- 2026-11-29 Speed: the narrowed S2-T04c (`shot.create` only, core files) started while amendment 1 is reviewed. Its files are disjoint from S2-T10. If the review changes S2-T04c, it is rebuilt.
- 2026-11-29 Amendment 1 review: CHANGES REQUIRED (1 major: `entities.test.ts` missing from S2-T04d Files; 3 minors). A planner revision is running. The findings were relayed to the already-running S2-T04d builder.
- 2026-11-29 Amendment 1 review: CHANGES REQUIRED (major: S2-T04d omits `packages/schema/src/entities.test.ts`, which pins the snapshot sections; 3 minors). Planner revising; the reviewer then re-checks.
- 2026-11-29 **Build amendment 1 APPROVED** (re-review 2: 0 blockers, 0 majors; 1 new minor: S2-T04d must also remove the `SceneSnapshotResult` type import at `R/nodes/ShotsNode.tsx:10` and the header comment at `:5`, and widen its grep to `SceneSnapshot`). The minor was relayed to the S2-T04d builder as part of its task. PLAN.final.md and PLAN.md are updated (S2-T04c split into c/d/e; S2-T05a now depends on S2-T04e).
- 2026-11-29 **Owner rule: builders always use Sonnet 5.5** (`model: sonnet` on every builder dispatch from now on; matches `AGENTS.md` kine-builder). Verifiers, planners, reviewers and docs-sync keep the default model. The running builders S2-T04e, S2-T16 and S2-T19 were started before the rule and are left to finish.
- 2026-11-29 **Owner blocked:** parallel Electron e2e/behavior runs kept opening and focusing the app window. All 5 agents were stopped (S2-T04c, S2-T10, S2-T04e and S2-T16 verifiers; S2-T19 builder). No test processes left. A hotfix builder (Sonnet) is making test-build windows hidden, unfocused and Dock-less (`__KINE_TEST_MODE__` only; `KINE_SHOW_WINDOW=1` opts back in). Electron specs pause until it lands.
- 2026-11-29 S2-T10 verifier FAIL: the live title bar is 2.58% because the reference draws a second project tab and the app opens one project at a time (G6, Q-1-89). Masking 410,0,340,44 gives 0.61%. This is a plan gap: masks need a planner/reviewer ruling, not the orchestrator.
- 2026-11-29 Hotfix built (`fc86dbf`, Sonnet): test-build windows hidden, unfocused and Dock-less. e2e 52+8, behavior 56, all windows `isVisible()=false`. Verifier running. **Rule from now on:** every agent that launches Electron cherry-picks the hotfix (or works on a tip that contains it) before any e2e or behavior run. Builds without it must never launch the app again.
- 2026-11-29 **Build amendment 2 APPROVED** (re-review 2). Live-only tab-strip mask, measured per screen by new task S2-T10b; S2-T11a depends on S2-T10b; owner question Q19 (several open projects). S2-T10 needs no rebuild: S2-T10b re-runs its title-bar diff with the mask. **S2-T10b brief additions** (re-review minors): on Home the check is "Home is active and is the only tab"; the old fixed-box row in §10 is superseded by the review row.
- 2026-11-29 Owner asked to speed up. The stopped verifications (S2-T04c, S2-T04e, S2-T16) and builders (S2-T19, new S2-T10b, both on Sonnet) restarted without waiting for the hotfix verifier. Every agent cherry-picks `fc86dbf` before launching Electron and runs Electron one run at a time.
- 2026-11-29 **Hotfix PASS and merged as `0a580ec`** (test-build windows hidden, unfocused, Dock-less; release bundle hard-codes the hide path off). Every branch tip from now on contains it.
- 2026-11-29 S2-T04c verifier nit: `13-ui.md:83` is stale; handed to S2 docs sync. `onboarding-cli.spec:115` failed once under load and passed alone (flake list).
- 2026-11-29 S2-T16 FAIL. Fix builder (Sonnet): Open becomes inert (no invented toggle), and today's full pre-approval preview is restored. Build amendment 3 (planner) covers how live-seeded node regions are cropped, Open as a §8 Unspecified row, the preview ruling, and `13-ui.md:80`.
- 2026-11-29 S2-T10 and S2-T10b PASS. Cherry-picking S2-T10 conflicts in `docs/spec/13-ui.md` with S2-T04c/d. A Sonnet integration builder applies both onto the tip, keeps both sides and re-runs the gates; the orchestrator does not resolve conflicts itself. `shot-card.spec.ts:174` failed once under load and passed 3/3 alone (flake list).
- 2026-11-29 **Owner rule (app still flashed with the hotfix):** "if it's possible to test the app in headless mode then keep on testing else skip e2e and keeps on building." From now on: NO agent launches Electron. Electron e2e (`apps/desktop/e2e`) and live-app behavior specs (those that launch `out/main/index.js`) are skipped and reported "not run (owner rule)". Fixture behavior specs (headless Chromium) and all non-Electron gates still run. One Sonnet agent tries a background-only Electron for tests (`LSUIElement`); it is allowed one short probe. If proven, e2e is re-enabled with it. All 4 app-launching agents were stopped (S2-T19 verifier, S2-T10/T10b integration builder, S2-T16 and S2-T04e fix builders) and are restarted under the rule.
- 2026-11-29 Amendment 3 review: CHANGES REQUIRED (3 majors: the count check breaks the first run; no rule for a live box off screen; PLAN.md not mirrored; 4 minors). Planner revision started.
- 2026-11-29 **Owner rule: "skip e2e and build the product faster (code review and verification will be kept)".** Electron e2e and live-app behavior specs are skipped entirely for the rest of the run (no deferred batch). The background-only Electron agent was stopped. Builders and verifiers still run `pnpm verify` (lint, typecheck, unit, build, guards), both design lints, fixture behavior specs (headless Chromium) and the visual diffs (headless Chromium). Per-task verification and slice verification stay. Builders skip the test-mode Electron build unless a fixture needs it.
- 2026-11-29 **Speed rules (owner asked why it is slow):** (1) small same-slice tasks with disjoint files (e.g. the S3 docs waves) go to one builder and one verifier per batch, still one commit per task; (2) a plan-amendment review with only minors counts as approved once the planner applies them, so re-review only for blockers or majors; (3) verifiers run `pnpm verify` with the turbo cache (packages the commit touched still rebuild and retest) instead of `TURBO_FORCE`; (4) at most ~4 agents run heavy test suites at once, to stop load-induced flakes and reruns. Review and verification per task and per slice stay.
- 2026-11-29 S2-T10 and S2-T10b integrated (conflict in `13-ui.md` §7: kept the tip's `loaded` row and the incoming `ui` row) and merged as `6133dd6` and `20fbf27`. **Breach:** the integration builder ran the full behavior suite, which launched Electron twice. **Mandatory command from now on** (excludes the 8 spec files that launch the app: C1, C3, C4, M8, G6, C7-live, G8, H10): `cd apps/desktop && pnpm behavior $(grep -LE "live-app|launchApp|_electron|electron\.launch|out/main" tests/behavior/*.spec.ts)`. Never run `pnpm e2e` or a bare `pnpm behavior`.
- 2026-11-29 The S2-T04e verifier launched Electron once before the rule message arrived (not counted). Every new brief carries the safe behavior command.
- 2026-11-29 S2-T19 verifier: `canvas.css` is legitimate (no bundle rule copied, no k-* property changed; it is the A-12 marquee rule). The unspecified items are inert. FAIL only because the live fixture opens at 38% zoom. Fix: open live fixtures at zoom 1 (amendment 3 requirement) and measure `k-zoom` with the region script.
- 2026-11-29 The S2-T16 fix builder launched Electron twice before the rule message arrived (not counted). Live-seeded fixture diffs are headless Chromium and are allowed.
- 2026-11-29 **Process slip:** the orchestrator's `git commit -am` ledger commits (`aff1117`, `41ae47e`, `1051085`) swept in-progress amendment 3 plan edits onto the branch before approval. From now on ledger commits stage only `docs/redesign/LEDGER.md` and `docs/redesign/verification/`. Amendment 3 is under its third review; the approved state will be committed explicitly.
- 2026-11-29 Grounding for S2-T05a: better-sqlite3 docs (https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md, Properties): ".open -> boolean - Whether the database connection is currently open." (checked 2026-11-29, master branch). That it applies to v13.1.1 is UNVERIFIED (not checked against the v13 tag); the S2-T05a unit tests exercise the property directly against the installed v13.1.1.
- 2026-11-29 S2-T05a verifier note: deleting `-wal`/`-shm` and the callers' `sqlite.open` guard are not test-pinned (mutations survive). Non-blocking; recorded for the S2 slice verifier.
- 2026-11-29 **Amendment 3 APPROVED** (review 3: 0 blockers, 0 majors, 5 minors). Under the speed rule the planner applies the minors with no re-review. S2-T10c started.
- 2026-11-29 Amendment 3 final: the planner applied the 5 minors (no re-review, speed rule). The plan and reviews are committed. S2-T10d (split app-launching specs and gate them behind `KINE_LIVE_APP=1`) started.
- 2026-11-29 **Owner rule: "also skip the playwright tests in verifications".** No Playwright test specs run at all (no `pnpm behavior`, no `pnpm e2e`, no fixture specs) in verifiers or builders. Verification = code review + `pnpm verify` (lint, typecheck, vitest, build, guards) + design lints + visual diffs (`shot.mjs`/`diff.mjs`/`regions.sh`, kept because they are the only design-match check; drop them if the owner says so). Builders may still write or update specs so they typecheck.
- 2026-11-29 **Owner rule: "also skip build in verification step".** Verifiers run `pnpm turbo run lint typecheck test && bash scripts/guard.sh` (lint includes the design lints) plus visual diffs and code review. No `pnpm verify` and no build in verification. Builders still run `pnpm verify`.
- 2026-11-29 **Scope (owner):** "all these are only for this session only". The speed rules (no e2e, no Playwright specs, no build in verification, cached verify, batching, no re-review for minors) apply to this orchestration session only. They are not project policy; any later session starts from the plan's own gates.
- 2026-11-29 S2-T19 attempt count: the first builder was stopped during the owner's window incident and never reached a verdict, so it does not count toward the 3-attempt limit (consistent with S1-T02 after the pause). The fix running now is the final judged attempt. If it fails, S2-T19 is blocked and S2-T18/S2-T20 wait.
- 2026-11-29 S2-T05 verifier: the owner's `my-first-film/project.db` path no longer exists. A temp copy of `kine-db/test/project.db` migrated cleanly (empty `foreign_key_check`); originals unchanged.
- 2026-11-29 S2-T10c PASS. **Plan gap (amendment 4):** on `canvas-app-view` and `scene-review` the live zoom-1 viewport puts Scenes and Shots outside the pane, and the reference clips those node boxes at the screen edge. No rule covers a per-screen live pan or partly shown nodes. This blocks the live node gates in S2-T13, S2-T14 and S2-T18 on those screens; a planner is ruling.
- 2026-11-29 **New copy for the owner (S2-T06, not in the design; A-tagged in the final report):** "The look is used by N shots and M approved scenes. Approved scenes keep their look, so add a new variant to change the sheet." / "The look is locked and used by N shots and M approved scenes. Add a new variant to change the sheet." When shots and scenes both block, only the new-variant step is given (switching shots would still leave unlock refused).
- 2026-11-29 **Build amendment 4 APPROVED** (re-review 2: 0 blockers, 0 majors, 1 minor). Under the speed rule the minor goes into the S2-T10e builder brief instead of another planner round: on a framed screen a `hidden` line also fails `framing mismatch` when its clipped w or h differs from the reference by more than 1 px. The plan and reviews are committed. S2-T10e started.
- 2026-11-29 S2-T06 attempt 3 PASS and merged. New copy for the A-tagged list: shots-only unlock refusal "The look is used by N shots. Switch the shots to another look first." Follow-ups noted by the verifier: `look-update.ts` locked message has no next step (belongs to S2-T17/U11); `docs/plans/slice-2.md:194` quotes the old hint without the final period (for S2 docs-sync).
- 2026-11-29 Owner paused the work. S2-T08 builder and S2-T10e verifier stopped; neither counts as an attempt.
- 2026-11-29 Owner resumed. S2-T10e verifier and S2-T08 builder restarted.
- 2026-11-29 S2-T08 PASS and merged. A-tagged: scene number falls back to 1-based position; subject order from `scene_subject`; "work started" = a take exists. Unspecified U29: scene name. The table has no name column, while the reference panel heads the scene with a title ("S05 · Night crossing") separate from the slugline. The builder used the slugline. Parked for the owner and the S2 docs-sync; S2-T09 must reuse `scene-detail/status.ts`. Docs-sync: the `03-api-contract.md` row needs the number fallback and the `overridden` flag; the Q-2-2 citation should point to `05-provider-layer.md:297`.
- 2026-11-29 S2-T10e PASS and merged. Follow-up (non-blocking): one surviving mutant. A node in the pane that overlaps an over-pane box (minimap, toolbar, zoom pill or dialog) should be `partial`, but no test checks this. Add a `classifyFramed` assertion in S2-T11a or the S2 docs-sync. Live node sizes (Scenes 498 vs 446, Shots 114 vs 320) are for S2-T11a/b.
- 2026-11-29 S2-T09 attempt 1 FAIL: the replaced test left the duration and delete guards untested for an unapproved scene with a shots node (mutants survived). Accepted calls: `already_approved` as a result field, the backfill test approach, and the `look_id IS NULL` freeze. Unspecified U30 for the owner: should `subject.delete`, `subject.update` and `scene.styleOverride` be refused for subjects or scenes in an approved scene? Nothing says so, and they are not guarded.
- 2026-11-29 Owner paused again. The S2-T09 attempt 2 verifier and the S2-T11a builder were stopped. Neither counts as an attempt.
- 2026-11-29 Owner said continue. S2-T09 attempt 2 verifier and S2-T11a builder restarted.
- 2026-11-29 S2-T09 attempt 2 PASS and merged (ac34305, f4fecfe). Still open for the owner: U30 (guarding subject and style commands on approved scenes); the `scene_subject.look_id` freeze emits no event (noted for the S2 slice verifier).
- 2026-11-29 Owner paused a third time. The S2-T11a verifier was stopped before its live region runs; this does not count as an attempt.
- 2026-11-29 Owner handed development over to an Antigravity agent. Handover prompt: `docs/redesign/HANDOVER.md`. This orchestrator stops here.
- 2026-11-30 New orchestrator resumed on `/Users/hassanprodeveloper/Projects/kine` (tip `51c36b4`, which contains `5f459ed` plus 9 agent-setup docs commits). The S2-T11a commit `cff620b` and its worktree exist only on the previous machine (not in this repo, not on origin). Ruling: rebuild S2-T11a from its row with a fresh builder; attempt 1 had no verdict, so this is still attempt 1. The previous builder's findings (HANDOVER §2) are passed to the new builder as context.
- 2026-11-30 Speed: 5 kine-researchers gathered S5-T16..T20 provider facts into scratchpad fact files (BytePlus, Kling, OpenAI, Gemini, MiniMax). Flags for S5: Kling limits differ from spec 05 (image size, prompt length, `element_description`, model ID naming); MiniMax `prompt_expansion_mode` default `balanced` vs spec `disabled`; Gemini image guide documents only `/v1beta/interactions` while spec uses `generateContent` (ruling needed at S5-T19); OpenAI guide vs API reference disagree on 2.6 quality levels.
- 2026-11-30 S2-T11a attempt 1 (`c8fb34c`) FAIL: builder defects (no `k-srow--selected`, row-press test missing (2 surviving mutants), plain instead of bold sluglines/cues) and plan gaps (Scenes long-list height, Shots cards unseeded, Edit-with-Claude has no box, U29 not in §8.1, `app-media://` thumbnails in fixtures, k-tree/k-minimap baseline > 2 %). Fix builder and a Build amendment 5 planner run in parallel; the out-of-list files were judged justified.
- 2026-11-30 Owner dropped the 2026-11-30 handoff update (CHANGELOG.md, VERSION): first-run setup (SETUP_VARIANT = A), Providers page, Skills page as new slice S6; polish becomes S7; reference styles moved to `reference/ds/kine/`. Committed as `fd0c6d4` (owner content, clerical). Hotfix HF-ds-path (visual tooling routes `ds/kine/` to the new folder) and Build amendment 6 planner (S6 rows, S6→S7 renumber) dispatched. Amendment 6 is built on amendment 5 (`b7bf763`, under review).
- 2026-11-30 Build amendment 5 review: CHANGES REQUIRED (0 blockers, 5 majors: scene full-screen gate lost while U29 open; poster hook on the wrong URL builder; static scene parts unmeetable; S4-T06 confirm gate and stub-client; S4-T09 seed owner and clock; 10 minors). The planner revises it; re-review follows (majors).
- 2026-11-30 HF-ds-path PASS and merged as `e222dc8` (visual tooling routes `ds/kine/`). Stale prose (`PLAN.final.md:140,1391`, `DOC-SYNC.md:19`) queued for amendment 6 and S2 docs-sync.
- 2026-11-30 Build amendment 5 re-review APPROVED (`reviews/plan-amendment-5-review-2.md`); minors N1/N2 applied. Merged as `76e86be`, `201aefa`, `7be3753`. New task S2-T10f (part regions, live masks `count`/`u29`/`u31`, img-complete check) merges before S2-T11a's re-verify. U29, U30, U31 are now in §8.1.
- 2026-11-30 Build amendment 6 (`ae2055c`) review: CHANGES REQUIRED (8 majors: handoff-Unspecified skill items decided; S5-T09b gate unpassable; status-bar left items unbuilt; non-BytePlus providers never listed; undrawn setup states; Skip on A2–A5; early rows not file-disjoint; permission_denied conflict; 14 minors). Planner revises; re-review follows.
- 2026-11-30 Build amendment 6 APPROVED after 3 reviews (`reviews/plan-amendment-6-review*.md`) and merged as `8e6719e`, `0be311e`, `cbf1a8e`: new slice S6 (setup A, Providers, Skills; S6-T01..T20), polish renumbered S7, new S5-T09b (status bar items, `statusbar-text.mjs`). Owner questions open: Q20, Q21, Q23, Q24, Q28, Q29, Q30, Q31, C-7. Early S6 rows started: S6-T01, T02, T04, T08 (file-disjoint from open S2–S5 rows per the re-grep).
- 2026-11-30 S2-T10f PASS and merged as `4d58a9b`. Plan-text notes: canvas-app-view has no Scenes-footer count, u31, scenes-head/row.0 lines (outside the artboard; row text 'all five screens' cannot hold there); rule 8's size subtraction does not suit the fixed-height `k-detail.0` (prints size mismatch; recorded only in S2-T11a) — both for S2 docs-sync / slice verifier.
- 2026-11-30 S6-T08 PASS and merged as `f9f5176`. Core suite timeouts under heavy parallel load (load avg ~16) seen by several agents; each failing file passes alone (flake rule).
- 2026-11-30 S6-T02 PASS on attempt 3 and merged (97c8924 2059f02 358f19d ). For S6-T20: line-level C-3 greps and the 13-ui.md:27,:31 mermaid lines.
- 2026-11-30 S2-T11a PASS on attempt 2 and merged (3c55df4 92bbc38 bcfbd27 b369b7f 1760c3a ), with S2-T10f follow-up `d987fee` (framing offset subtracts the measured heights of not-rendered parts above a part; a reading of rule 8, which names only size checks; a 20 px shift is still caught). Queued for S2 docs-sync: A-18 extended to the scene panel (§8.2); rule 8 wording for the framing offset. Recorded: scene-review full screen 2.09 % masked (Shots/tree/minimap, later tasks), static k-zoom.0 7.85 % with no baseline row.
- 2026-11-30 S6-T01 PASS on attempt 3 and merged (5d8ce4e 518c895 0691b3d ). Notes handed to S6-T12/T13/T15/T18 in verification/S6-T01.md.
- 2026-11-30 S6-T04 PASS on attempt 3 and merged (c1d402d e86bf7e 4888a61 ). For S6-T20: provider.list / provider.testAndSave contract rows (03) and key-test discovery with optional afterSave (05).
- 2026-11-30 S2-T11b PASS and merged as `912e7f2`. New Unspecified U48 (proposed; for §8.1 at S2 docs-sync): a refused `scene.approve` closes the confirmation with no error shown (no source draws one; the row clears `approveSceneId` after scene.approve). **S2-T14 brief:** on scene-approved the reference conflicts with itself — S04 row meta '2 characters · Ferry deck · 0:44' vs panel '1:05 / 3 characters / Open water' (one scene.detail); the seed follows the panel; S2-T14 gates scenes-row.3 there and must rule on it (likely a measured live mask or owner question, not invention). **S2-T14 or a later UI row:** add a ScenePanelBody render test for the Approve→dialog wiring (mutation survives unit tests).
- 2026-11-30 S6-T03 PASS and merged as `67844d9`. **Ruling (plan gap, PLAN.final:1221):** each S6 row that adds a static view (S6-T10, T11, T12, T13, T15, T18) records that screen's static region and part percents in `docs/redesign/baseline.md` (S6 section) as part of its own acceptance; `skills-list-editor` is recorded when S6-T15 is unblocked (Q20/Q21); S6-T19 checks the S6 section is complete. Builders get this in their brief; the plan text is corrected at the S6 docs-sync.
- 2026-11-30 S2-T12 PASS and merged as `f5d5ed3`. Refusal of an unapproved scene is `preflight_failed` with message `not_approved: …` (no taxonomy change; S2-T09 precedent). Cosmetic for S2 docs-sync: `shot-commands.test.ts:113` title still says 'answers existing'.
- 2026-11-30 S2-T13 PASS and merged as `16fa099`. For the S2 slice verifier: `starter.prepare` after commit can leave a node preparing if catalog/settings are unreadable (robustness note); 08 §7 context table lists more split inputs than built (docs-sync).
- 2026-11-30 **Paused by the owner.** Stopped with no verdict (not counted as attempts): S2-T14 verifier (commit `82b2bc4`), S6-T10 attempt-3 verifier (commits `b36655e`, `e15f224`, `df4180e`), S2-T15 builder (partial worktree, restart fresh). To resume: (1) re-run the S2-T14 verifier on `82b2bc4` (key question: is the 'Shots S03 (preparing)' gate deferred to S2-T15 by the plan?); (2) re-run the S6-T10 attempt-3 verifier; (3) restart the S2-T15 builder fresh on the tip (S2-T14 verify-pending; files disjoint). Owner questions still open: Q20, Q21, Q23, Q24, Q28–Q31, C-7, U48, test rules. S5 fact files are in the session scratchpad `research/S5-T16..T20-*.md` (move into the repo when S5 starts).
