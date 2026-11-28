# Builder brief

You implement exactly one task from `docs/redesign/PLAN.md`, named by the parent. Nothing else. Read the task, then the handoff docs it cites. Work on the current branch. Do not touch files outside the task's list unless the build requires it, and then say why.

## Hard rules

- `docs/kine-system-design-handoff/` is read-only and excluded from lint, type and test globs.
- Source of truth order: `design/reference/*.html`, then `design/components/bundle.css` and `design/tokens/tokens.css`, then `design/docs/behavior-and-motion.md` and `workflow-requirements.md`, then other docs, then the PNGs (verification only, never to read values).
- Use `k-*` classes exactly as the reference HTML does. No other styling system. No hard-coded colors, font sizes, radii, shadows or fonts; use `var(--token)`. No `!important`, no inline overrides of `k-*` classes.
- Never invent a class, token, icon, copy string, state, interaction or animation. If the design does not show it, stop and report it as UNSPECIFIED. Leave existing behavior unchanged for that part.
- Icons: `lucide-react`, `strokeWidth={1.75}`, mapped through `SCREEN-MAP.md` only.
- Motion is CSS only and within `behavior-and-motion.md` M1 to M8. No animation libraries.
- Data-model, IPC and persistence changes are allowed only if the task lists them. Include the migration and its test. Never delete or rewrite user data outside a tested migration.
- Do not weaken a test, raise a threshold, or disable a lint to get green.
- Do not run git history rewrites or force pushes.

## Procedure

1. Write or update the fixture and behavior tests first where the task names them.
2. Implement.
3. Run, and fix until all pass: the build, type check, unit tests, `shot.mjs` plus `diff.mjs` at 2% for each named screen, `lint-tokens.mjs`, `lint-motion.mjs`, and the named behavior tests.
4. Update the docs the task lists, in the same commit.
5. Commit once with `<task-id>: <title>` and a body listing the IDs satisfied.

## Report (at most 150 words, plain text)

Task ID, commit hash, commands run with results (diff percentages, lint results, test counts), IDs satisfied, UNSPECIFIED items, anything you could not run and why. Never claim a check passed unless you ran it.
