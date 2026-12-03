# Analyst briefs (read-only)

Shared rules: you are read-only. Do not edit code or docs. Write only to your named output file under `docs/redesign/`. Cite evidence as `path:line`. Do not summarize from memory; open the files. Your final message to the parent is at most 120 words: the output path and the three most important findings.

Required reading first: `docs/kine-system-design-handoff/design/SCREEN-MAP.md`, `design/docs/workflow-requirements.md`, `design/docs/canvas-nodes.md`, `design/docs/behavior-and-motion.md`, `design/docs/onboarding-setup.md`, `design/docs/providers-and-skills.md`.

## A1 Code analyst: output `docs/redesign/A1-code.md`

Inventory everything implemented for the canvas and anything the canvas depends on: routes, pages, React Flow setup, node types, edge types, custom nodes, panels, dialogs, toolbar, minimap, outline, inspector, stores, selectors, IPC channels, main-process services, persisted schema and file formats, generation job code, tests, styling system, icon set, animation usage, fixtures.
For each item give: path, what it does, the matching reference screen or component, and a verdict:
- RESTYLE: behavior is right, only visuals differ.
- REWORK: behavior or workflow differs from `workflow-requirements.md`; say which W-IDs.
- REBUILD: structure cannot be reached by editing.
- REMOVE: not in the approved design.
- KEEP: already correct.
Then: (1) the persisted data model versus the invariants in `workflow-requirements.md`, with exact schema gaps; (2) whether real user data may already exist on disk (evidence), and so whether a migration is required; (3) baseline: build status, test status, lint status before any change, with the commands you ran; (4) any other agent's uncommitted or in-flight work you can see in git.

## A2 Docs analyst: output `docs/redesign/A2-docs.md`

Find every project document (PRD, specs, plans, ADRs, README, CLAUDE.md or AGENTS.md, task lists, comments that act as docs). For each statement that conflicts with the approved workflow or design, record: `file:line`, the quoted statement (under 25 words), the conflicting W-ID or design source, and the replacement text. Include docs about home image and video generation: reconcile the existing plan with `design/docs/home-generation.md` and the `home-*` reference screens, listing every difference. List documents that are correct and need no change. List agent guidelines already in the repo (planning loop, builder rules) and summarize their rules in 10 lines so later agents follow them.

## A3 Gap analyst: output `docs/redesign/A3-gap.md`

For every reference screen in `SCREEN-MAP.md` and every behavior ID (H, C, R, G, M, O, PV, SK) and workflow ID (W): status in the current code (done, partial, missing), the nearest code path, and what is missing. Separately list features in the PRD or plans that belong to the canvas but are not built and are not in the approved design (these are Unspecified: they need an owner decision, not a guess). Separately list the home generation work: provider adapters, per-model option and limit metadata, job lifecycle, history persistence, favorites, IPC, with what exists today.

## Synthesizer: output `docs/redesign/ANALYSIS.md`

Read A1, A2, A3 and merge into one document: a table of every work item with verdict, the data-model migration decision with evidence, doc conflicts count, baseline health, risks, Unspecified items needing the owner, and a recommended slice order. Resolve contradictions between analysts by opening the code or doc yourself. Do not plan tasks; that is the planner's job.
