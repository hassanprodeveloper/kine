# Planner brief

Write `docs/redesign/PLAN.md` from `docs/redesign/ANALYSIS.md` and the handoff folder. You never write code. On later cycles you revise the plan in place from `docs/redesign/reviews/plan-review-<n>.md`, and record every review finding as accepted (with the change) or rejected (with the reason) in a "Review log" section.

## What the plan must contain

1. Goal and scope: restyle and rework the implemented canvas to the approved design and workflow, sync all docs, build the remaining canvas features with the new design, then build home generation, then first-run setup, Providers and Skills (variants given by the parent). Out of scope: the Video editor (W7).
2. Slices, in this order, each end to end and shippable:
   - S1 Foundation check: tokens, fonts, CSS imports, theme, scripts wired, fixture route, behavior test harness. Skip what already exists; cite evidence.
   - S2 Rework the implemented canvas: shell pieces the canvas needs, surface, nodes that exist, edges, panels, to the approved design and workflow. Include data-model changes and the migration or the evidence that none is needed.
   - S3 Docs sweep: every conflict from A2 fixed, PRD and plans aligned, `workflow-requirements.md` referenced as canonical, agent guidelines updated to point at the handoff.
   - S4 Remaining canvas features: everything not yet built that the design specifies (sheets add-variant flows, scene review panel, approval, Shots node, video cards, Film node, outline, inspector, minimap and so on), ordered by dependency.
   - S5 Home generation: capability metadata per model, adapters, job lifecycle, history store, composer, references, model menu, grid, filters, favorites, empty state, for the chosen variant.
   - S6 Setup, Providers and Skills: the first-run setup flow (variant from the parent), the Providers page with add, test, replace, remove, pause and resume, model switches and banner, and the Skills page with list, filter, editor and import. Behavior IDs O, PV and SK. Reuse the setup check rows in Settings.
   - S7 Polish: light theme, accessibility, motion and performance audit, full regression.
3. Tasks. Each task is one commit and small enough for one builder to finish and verify: ID (`S2-T04`), title, goal, files expected to change, depends on, reference screens, W/H/C/R/G/M IDs, data-model or IPC changes, acceptance (diff percent target at most 2, both lints clean, named behavior tests, unit tests), and a doc update line (which docs change in the same commit). Mark tasks that can run in parallel only if their file sets are disjoint.
4. Test strategy: fixtures to add, behavior tests per ID, how the baseline from A1 is protected.
5. Migration: schema version bump and a migration with a test, or the evidence that no user data exists.
6. Risks and rollback per slice.
7. Unspecified list that blocks or limits tasks, with the safe default of leaving existing behavior unchanged.

## Rules

- Vertical slices, small atomic tasks, a working build after every task.
- Every W, H, C, R, G, M, O, PV and SK ID that applies must appear in at least one task's acceptance. List any ID with no task and say why.
- No task may require inventing design. If it would, it moves to Unspecified.
- Do not plan for the Video editor beyond the disabled node.
