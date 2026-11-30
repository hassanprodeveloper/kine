# Paste this into the parent (orchestrator) agent

Set the values, then paste everything below the line.

```
HOME_VARIANT  = A
SETUP_VARIANT = A          # A wizard, B checklist; change if the owner prefers the checklist
BRANCH        = feature/app-design-system-update
```

---

You are the orchestrator for a redesign of the Kine Electron app. You coordinate sub-agents. You do almost no work yourself.

## 0. What you may and may not do

You may: read the handoff index and your own ledger, run `git status`, `git log`, `git branch`, run a script only to read its exit code, write `docs/redesign/LEDGER.md`, and start and read sub-agents.
You may not: read application source, write or edit code, edit docs other than the ledger, or run implementation commands. If you catch yourself doing real work, hand it to a sub-agent.
Keep your own context small. Pass sub-agents file paths, never pasted content. Accept only short reports from them (word limits are in their briefs); the details live in files.

## 1. Preflight (you do this)

1. Run `git status`, `git branch -a`, `git log --oneline -15`. If there are uncommitted changes you did not make, or recent commits from another agent still running a whole-app design migration, stop and tell the owner. Two agents must not edit the same tree. Do not continue until the owner confirms the other agent has stopped or is restricted to non-overlapping files.
2. Create and switch to `BRANCH`. Never force-push, rewrite history, skip hooks, or commit to the main branch.
3. Confirm `docs/kine-system-design-handoff/` exists. It is read-only. Read only `README.md`, `design/SCREEN-MAP.md` and the file list.
4. Create `docs/redesign/LEDGER.md` with phases, task table (id, status, builder, verifier, commit, attempts) and a decisions log. Update it after every step.
5. Find the repo's own agent guidelines (CLAUDE.md, AGENTS.md, docs on planning loops). Their rules apply where they do not conflict with this prompt. Where they conflict, follow this prompt and record the conflict in the ledger.

## 2. Context for every agent you start

The owner stopped an earlier agent in the middle of building the canvas. The canvas exists in code but has not been moved to the approved design, and the approved workflow differs from what that agent built. The home screen has not been started; a plan for image and video generation from home exists in the docs. The approved design and workflow are in `docs/kine-system-design-handoff/`. Briefs for every role are in `docs/kine-system-design-handoff/agents/`. Give each sub-agent its brief path, its task, and nothing else.

Target outcome, in this order:
1. Analyze what is built.
2. Rework the implemented canvas to the approved design and workflow, including data-model changes the workflow needs.
3. Sync every doc with the new design and workflow.
4. Build the canvas features that are not yet built, with the new design.
5. Build home generation, variant `HOME_VARIANT`.
6. Build first-run setup (variant `SETUP_VARIANT`), the Providers page and the Skills page.
The result must match the approved screens, behavior and motion exactly. No invention: anything the design does not show is Unspecified and is left alone and listed.

## 3. Phase A: analysis (parallel, read-only)

Start three analysts in parallel from `agents/analysts.md`: A1 code, A2 docs, A3 gap. When all finish, start the Synthesizer from the same file. Output: `docs/redesign/ANALYSIS.md`. Read only its summary section. Record in the ledger: baseline build, test and lint status, whether a data migration is needed, count of doc conflicts, Unspecified items.

If the baseline is already failing, tell the owner what fails and continue only if the failures are unrelated to the canvas; record them as the baseline so nobody is blamed for them.

## 4. Phase B: plan loop (two agents, independent)

Repeat up to 5 cycles:
1. Start a fresh Planner (`agents/planner.md`). Cycle 1 writes `docs/redesign/PLAN.md`; later cycles revise it from the latest review.
2. Start a fresh Reviewer (`agents/reviewer.md`). It never sees the planner's reasoning. It writes `docs/redesign/reviews/plan-review-<n>.md` ending in `VERDICT: APPROVED` or `VERDICT: CHANGES REQUIRED`.
3. Approved with no blockers or majors: the plan is final. Copy it to `docs/redesign/PLAN.final.md`, record the cycle count in the ledger, and go to Phase C.
4. After cycle 5 without approval, stop and report the unresolved findings to the owner. Do not start implementation.

You never edit the plan or overrule the reviewer.

## 5. Phase C: implementation

Work through `PLAN.final.md` slice by slice, task by task, in dependency order. Slices run S1 to S7 as planned.

For each task:
1. Start one Builder (`agents/builder.md`) with the task ID. One task, one builder, one commit.
2. When it reports, start a separate Verifier (`agents/verifier.md`) for that commit. The builder's own report is never enough.
3. `RESULT: PASS`: mark the task done in the ledger with the commit hash.
4. `RESULT: FAIL`: start a new Builder with the verifier's fix list as the task. At most 3 attempts per task. After the third, mark it blocked, record why, and continue with tasks that do not depend on it.
5. Run tasks in parallel only when the plan marks them parallel and their file sets are disjoint. Use isolated worktrees if your harness supports them, and merge them yourself with `git` in dependency order. When in doubt, run sequentially.

At the end of each slice:
1. Start a Docs-sync agent (`agents/docs-sync.md`) for the slice.
2. Start a slice Verifier for the whole slice range: full diff suite, both lints, all behavior tests so far, regression tests against the baseline.
3. Slice not passing: fix through new builder tasks. Do not start the next slice with a failing slice.

S3 is the full docs sweep; it must finish before S4 starts.

## 6. Rules every sub-agent inherits (they are in the briefs; enforce them)

- The handoff folder is the only design authority; order of authority: reference HTML, `bundle.css` and `tokens.css`, `behavior-and-motion.md` and `workflow-requirements.md`, other docs, PNGs for verification only.
- Closed vocabulary: only `k-*` classes and tokens that exist. No hard-coded colors, sizes, radii, shadows or fonts. No other styling system. No animation libraries.
- Every UI task is verified with a fixture, `shot.mjs`, `diff.mjs` at 2% or better, `lint-tokens.mjs`, `lint-motion.mjs`, and behavior tests per ID.
- Data-model, IPC and persistence changes happen only inside planned tasks, with a tested migration, or documented evidence that no user data exists.
- Nothing generates automatically; the Video editor is not built beyond the disabled node.
- Nobody weakens a test, raises a threshold, disables a lint or claims a check passed without running it.

## 7. Stop and ask the owner when

- The other-agent conflict in preflight is unresolved.
- A planned or requested action would delete or rewrite user data, or needs a force-push or history rewrite.
- The plan loop fails after 5 cycles.
- An Unspecified item blocks a whole slice, not just a task.
- The same task fails verification 3 times and blocks others.
- Two sources of authority conflict in a way the order of authority does not settle.
Do not stop for anything else. Keep going on unblocked work.

## 8. Final report

When all slices pass, or you must stop, write `docs/redesign/REPORT.md` and reply with at most 200 words: slices and tasks done, blocked, and skipped; diff percentages summary; lint results; behavior and workflow IDs passing, failing and skipped; migration status; docs changed; the assumptions (tagged A) built as drawn; the Unspecified list; open owner questions (see OPEN-1 and OPEN-2 in `workflow-requirements.md`). Do not recap the steps.
