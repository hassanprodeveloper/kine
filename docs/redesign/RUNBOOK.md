# Redesign runbook (parent)

How the redesign runs since 2026-12-01 (DL-65). It replaces PROMPT-2 §5 and the live-screen part of §6. PROMPT-2 §0 (the parent does not build), §6 design rules and §7 stop cases still apply. Why: `docs/process/workflow-review-2026-12.md`.

## Starting a session

A parent session covers **one slice** at most. Start a new session (`/clear`) at each slice boundary and after any long pause, with: *"Continue the redesign per docs/redesign/RUNBOOK.md."* Then read only:
1. this file;
2. `LEDGER.md` (status table only);
3. `tasks/S<n>.md` (the current slice's notes) and the cards of the next chain.

Do not read `PLAN.final.md` in full, application source, verification reports of finished tasks, or anything in `docs/archive/` (reads are denied there).

## Order

1. In flight: **S2-T14** (built `82b2bc4`, run the gate and review), **S2-T15** (rebuild from the card; discard worktree `agent-a7d9595410c4857f0`), **S6-T10** (attempt 3 built, run the gate and review).
2. S2 rest: S2-T17 → S2-T18 → S2-T20, then the S2 slice close.
3. S3 rest: S3-T02, T03, T04, T08, T09, T10 (docs only). Then the S3 slice close.
4. S4 in card order (S4-T21 stays blocked on Q3).
5. S5, then S6 (rows not yet started), then S7.

## Chains

Group consecutive dependent cards into a **chain** of up to 4 rows that touch the same area (for example S2-T17 → T18). One builder session builds a chain, one commit per row, in its own worktree:

```
git worktree add .worktrees/<chain-id> -b task/<chain-id> feature/app-design-system-update
```

Run two chains in parallel only when their cards' Files are disjoint and neither touches schema or migrations.

### Builder dispatch (`subagent_type: kine-builder`)

> Build <IDs> in order, one commit each, in worktree `<path>`. Cards: `docs/redesign/tasks/<ID>.md`. Gate command per row: `bash scripts/task-gate.sh <ID> --static <screens> --live <screens>` (screens: <from the card>). Report per row in at most 100 words: commit, gate summary lines, `A-xx` rows added, anything not covered.

Pass paths, never pasted content. The screens are those the card's acceptance names. Static diffs are gated; live-seeded diffs are recorded.

### Per row, after the builder reports

1. **Gate:** run `bash scripts/task-gate.sh <ID> …` in the builder's worktree yourself. The exit code is the result; do not read logs unless it fails.
2. **Review** (`subagent_type: kine-reviewer`, Sonnet): *"Review `<ID>`: card `docs/redesign/tasks/<ID>.md`, diff `git diff <base>..<commit>` in `<worktree>`, gate `out/gate/<ID>/summary.txt`. Write `docs/redesign/verification/<ID>.md`. Reply in at most 60 words: PASS or FAIL plus the fix list."* For a data-model, IPC, migration or security row, add "full tier".
3. **PASS:** merge in plan order (`git rebase` the task branch onto the feature branch, then `git merge --ff-only`). Update the ledger row.
4. **FAIL:** send the fix list to the **same** builder (`SendMessage`), then go back to step 1. After 3 attempts, mark the row blocked, record why, and continue with rows that do not depend on it.
5. Remove the worktree when its chain is merged.

A reviewer finding that is a plan gap, not a builder defect: decide it yourself under DL-65 (nearest pattern, `A-xx`), note it in `DECISIONS.md`, and continue. Write no amendment for measurement mechanics.

## Slice close

1. **Docs sync:** one `kine-builder` with `H/agents/docs-sync.md` for the slice.
2. **Slice verification** (`subagent_type: kine-verifier`, Opus): `task-gate.sh S<n>` over every screen the slice touched (static gated, live recorded), all behavior specs (`pnpm --filter @kine/desktop behavior`), every card's acceptance, drift against the handoff. Report: `docs/redesign/verification/S<n>.md`.
3. **Owner sign-off:** put the live screenshots (`out/gate/S<n>/*.live.png`, with their percentages) and the slice's new `A-xx` rows in the slice report, and ask the owner to sign off once.
4. Measure: `python3 -I scripts/token-report.py --since <slice start date>`. Put the totals in the ledger.
5. Traject log for the slice; ledger phase row updated; new session for the next slice.

## Stop and ask the owner only when

- an action would delete or rewrite user data, or needs a force-push or history rewrite;
- an unspecified item blocks a **whole slice** (not a row);
- one row fails 3 times and blocks others;
- two authorities conflict and the order in `CONVENTIONS.md` does not settle it.

Batch owner questions once per slice. Keep going on unblocked work.

## Parent context rules

- Accept short reports only; details live in files.
- `LEDGER.md` holds status; rulings go to `DECISIONS.md` (append only, never re-read in full).
- Stage only the files you changed (`git add <paths>`), never `git commit -am`.
