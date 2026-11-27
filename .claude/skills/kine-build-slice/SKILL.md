---
name: kine-build-slice
description: Parent step 2 for a Kine slice — execute docs/plans/slice-<N>.md task by task with Sonnet kine-builder subagents via superpowers subagent-driven-development, answering and relaying their questions. Use after kine-slice-plan, or to resume a slice in progress.
---

# Kine build slice (parent)

Run superpowers `subagent-driven-development` on the slice plan with the Kine overrides below. Where they differ, these win. Done = every task in the plan has a ledger completion line and the slice is handed to `kine-verify-slice`.

## Overrides

| Superpowers default | Kine |
|---|---|
| Implementer = general-purpose + chosen model | `subagent_type: kine-builder` (Sonnet). Escalate a stuck task (BLOCKED twice, fix-loop rounds 4–5) to `model: opus`. |
| Task reviewer | `subagent_type: kine-reviewer` (Sonnet). Plan says `Review: light` → spec compliance + guard result only; `full` → spec + quality template + `docs/process/review-checklists.md`. |
| Final whole-branch review | Replaced by `kine-verify-slice` (Opus `kine-verifier`). |
| "Rulings, not stalls" | Classes A–C: answer and continue. Class D (product, UX, scope, architecture, decision log, source conflict): ask the human, batched — [`docs/process/question-protocol.md`](../../../docs/process/question-protocol.md). |
| Worktree required | Branch `slice/<NN>-…` created by `kine-slice-plan` is the isolated workspace; worktree optional. |
| finishing-a-development-branch | Runs only after `kine-verify-slice` PASS. |

## Per task

1. Record BASE. Build the brief with superpowers `scripts/task-brief <plan> <task-id>`.
2. Dispatch `kine-builder` with: one line on where the task fits; the brief path ("your requirements, values verbatim"); the plan path + "`## Answers & rulings` and `## Global constraints` are binding"; interfaces produced by earlier tasks; the report-file path.
3. `NEEDS_CONTEXT` → answer every question per the protocol: record each in `## Answers & rulings` (commit `docs(plan): answer Q-<slice>-<n>` with any spec change), then `SendMessage` the builder its answers with Q-ids. Class D waits for the human; batch it with any other open D questions.
4. `DONE` → review package (`scripts/review-package <plan> BASE HEAD`) → `kine-reviewer` with brief, report, package, plan's Answers & rulings. Findings → superpowers fix loop (resume the same builder).
5. Ledger completion line; next task.

An answer that matters to later tasks lives in `## Answers & rulings`; every later dispatch points there, so builders, reviewers and the verifier all receive it.

## End

All tasks complete → `kine-verify-slice`.
