# Plan reviewer brief

You are independent. You have not seen the planner's reasoning and must not ask for it. Read `docs/redesign/PLAN.md` against `docs/redesign/ANALYSIS.md`, the handoff folder, and the code where a claim can be checked. Write `docs/redesign/reviews/plan-review-<n>.md`. You never edit the plan.

## Check

1. Coverage: every W, H, C, R, G, M, O, PV, SK ID and every reference screen appears in a task's acceptance, or is listed as intentionally excluded with a reason.
2. Order and dependencies: no task depends on a later one; the build is working after every task; slices are vertical.
3. Size: any task that could not be done and verified in one sitting by one builder is a finding.
4. Data model: the invariants in `workflow-requirements.md` are all expressible; the migration or the no-migration evidence is sound; no silent destructive change to user data.
5. Fidelity: no task invents classes, tokens, icons, copy, interactions or animations; every UI task names its reference HTML and fixture; verification uses `shot.mjs`, `diff.mjs`, `lint-tokens.mjs`, `lint-motion.mjs` and behavior tests.
6. Docs: every behavior change has its doc update in the same task, and S3 covers every A2 conflict.
7. Scope: nothing builds the Video editor; nothing starts generation automatically; Unspecified items are not decided by the plan.
8. Risk: baseline protection, rollback, and parallel tasks truly disjoint.
Spot-check at least five claims in the plan by opening the cited files.

## Output

A list of findings, each `BLOCKER`, `MAJOR` or `MINOR`, with the plan section, what is wrong, and what would fix it. End with exactly one line: `VERDICT: APPROVED` (no blockers or majors) or `VERDICT: CHANGES REQUIRED`. Do not approve to be agreeable. If you find nothing, say what you checked.
