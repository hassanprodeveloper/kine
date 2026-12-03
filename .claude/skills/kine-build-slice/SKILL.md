---
name: kine-build-slice
description: Parent step 2 for a Kine slice — execute docs/plans/slice-<N>.md task by task with Sonnet kine-builder subagents via superpowers subagent-driven-development, answering and relaying their questions. Use for each unit after kine-plan-all committed its plan, or to resume a unit in progress.
---

# Kine build slice (parent)

Run superpowers `subagent-driven-development` on the slice plan with the Kine overrides below, **wave by wave** with builders in parallel ([`docs/process/parallel-work.md`](../../../docs/process/parallel-work.md)). Where they differ, these win. Done = every task in the plan has a ledger completion line, every task branch is integrated, and the slice is handed to `kine-verify-slice`.

## Overrides

| Superpowers default | Kine |
|---|---|
| Implementer = general-purpose + chosen model | `subagent_type: kine-builder` (Sonnet). Escalate a stuck task (BLOCKED twice, fix-loop rounds 4–5) to `model: opus`. |
| Task reviewer | `subagent_type: kine-reviewer` (Sonnet). Plan says `Review: light` → spec compliance + guard result only; `full` → spec + quality template + `docs/process/review-checklists.md`. |
| Final whole-branch review | Replaced by `kine-verify-slice` (Opus `kine-verifier`). |
| "Rulings, not stalls" | Classes A–C: answer and continue. Class D (product, UX, scope, architecture, decision log, source conflict): ask the human, batched — [`docs/process/question-protocol.md`](../../../docs/process/question-protocol.md). |
| Worktree required | Branch `slice/<NN>-…` created by `kine-slice-plan` is the isolated workspace; worktree optional. |
| finishing-a-development-branch | Runs only after `kine-verify-slice` PASS. |
| "Never dispatch multiple implementation subagents in parallel" | Parallel **within a wave**: each builder in its own worktree with disjoint owned files; integration stays one merge at a time. Cap = plan header `Max parallel` (default 3). |

## Start: branch + refresh

1. Confirm every unit before this one in the Phase 2 order has a PASS report in `docs/verification/` (Phase 0 units: none needed). Cut the unit branch from `main`: `slice/<NN>-<kebab-name>` (`F`, `S`, `B` for Foundation, spikes, B.00). Group B: all five branches from the same `main`.
2. **Refresh** the plan (written before earlier units were built): every "Consumed contract" and every **Owns**/**Files** path checked against the code now on `main` (`grep`/`ls`). Name or path drift with one obvious fix → update the plan as a class B ruling. Anything bigger → resume or re-dispatch a `kine-planner` for this unit. Commit `docs(plan): refresh slice <N>` on the unit branch.

## Per wave

1. **Prep:** wave-prep commit for declared deps/shared contract stubs (`chore(deps): …`); `pnpm install`.
2. **Temporary worktrees + briefs:** per task, just before its dispatch, `git worktree add .worktrees/<NN>-<id> -b task/<NN>/<id> <slice-branch>`, `pnpm install --frozen-lockfile --prefer-offline` there; brief via superpowers `scripts/task-brief <plan> <id>`; record BASE = slice-branch HEAD.
3. **Dispatch** every wave task at once (up to `Max parallel`; the rest queue as slots free), `run_in_background`. Each `kine-builder` gets: one line on where the task fits; the brief path ("your requirements, values verbatim"); its **worktree path** and **Owns** list; the plan path + "`## Answers & rulings` and `## Global constraints` are binding"; interfaces from merged tasks; the report-file path.
4. **Questions:** gather `NEEDS_CONTEXT` across the wave and answer together per the protocol: record each in `## Answers & rulings` on the slice branch (commit `docs(plan): answer Q-<slice>-<n>`, plus any spec change), then `SendMessage` each builder its answers with Q-ids. Class D: one batched ask to the human; builders without D questions keep working.
5. **Review** each `DONE` task as it lands: review package (`scripts/review-package <plan> BASE <task-branch>`) → `kine-reviewer` (parallel, read-only). Before any fix, confirm each finding against the diff yourself; drop findings the code does not support. Confirmed findings → fix loop on the same builder.
6. **Integrate** reviewed tasks one at a time **in plan order**: rebase task branch onto the slice branch → `git merge --ff-only` → `pnpm verify`. Conflict or red → resume that task's builder in its worktree (rules in parallel-work.md); nothing else merges until green.
7. **Delete the worktree immediately** once that task's merge is green: `git worktree remove .worktrees/<NN>-<id>` and `git branch -d task/<NN>/<id>` (safe delete: refuses an unmerged branch). Then the ledger completion line. Next wave when every task of this wave is merged and its worktree gone.

After compaction or a restart: compare `git worktree list` and `git branch --list 'task/*'` with the ledger; resume live tasks, remove worktrees of merged ones, `git worktree prune`.

An answer that matters to later tasks lives in `## Answers & rulings`; every later dispatch points there, so builders, reviewers and the verifier all receive it.

## Group B

Run `docs/plans/group-B.md`'s combined waves instead of one slice's waves: each step above applies across all Group B slices at once (one dispatch round, one questions round, `Max parallel` group-wide). Each task's worktree is cut from, and integrates into, its own slice branch. A slice whose last task integrates goes to `kine-verify-slice` immediately while the others continue.

## End

All tasks complete → `kine-verify-slice`.
