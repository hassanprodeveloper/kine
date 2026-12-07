---
name: kine-task
description: Builder procedure for one Kine plan task — pre-flight questions, TDD, gates, one commit, report. Use at the start of every kine-builder dispatch.
---

# Kine task (builder)

You own one task (redesign: one card per session, DL-66). Done = its acceptance met, gate green, one commit, report written.

## Plan cards (DL-65) — when the parent gives you `<plan>/tasks/<ID>.md`

`<plan>` is the plan directory named in the prompt (`docs/film-workflow`, `docs/redesign`, ...); the active one is in `docs/process/active-plan`.

These rules replace §1–§3 below for redesign work; §4 and §5 still apply.
- **Read only:** the card, `<plan>/CONVENTIONS.md`, the slice notes `tasks/S<n>.md` the first time, and the files and reference HTML the card cites. Grep the plan's open-items file (`UNSPECIFIED.md` or `OPEN.md`) for the U/Q/A IDs the card names; do not read it whole. Do not read `PLAN.final.md`, verification reports or `docs/archive/`.
- **No pre-flight stop** for something the design does not show: build the nearest reference pattern and add an `A-<TaskID>-<n>` row (CONVENTIONS; new DL rows are `DL-<TaskID>`). Return `NEEDS_CONTEXT` only for a missing external fact, a data or IPC change beyond the card, or a card that contradicts itself.
- **Gate:** `bash scripts/task-gate.sh <ID> [--static …] [--live …]` replaces the separate gate commands. Paste its summary lines into the report. On a failure, read only the failing part of the log it names.
- **Context budget (DL-66).** Every turn re-sends everything you have read, so each file you print is paid for again on every later turn. Work like a surgeon:
  - Find before you read: `grep -n` for the symbol, then read only that range (`Read` with `offset`/`limit`, or `sed -n a,bp`), about 80 lines at a time. Print a whole file only when it is under 150 lines.
  - Read each range once. Keep the line numbers you need in your notes instead of re-reading.
  - Never `pkill`/`killall`/`kill` by name or pattern (e.g. `pkill -f task-gate`): another lane's gate runs on this machine. Kill only a PID you started. Logs go inside your worktree, never `/tmp/g.log`.
  - Stay inside your worktree. Never read another session's scratchpad or `out/` files except your own gate logs.
  - Pipe long command output to a file and `tail`/`grep` it. The gate already prints a short summary.
  - Batch independent reads and searches into one turn.
  - Aim for under 40 turns per task. If you pass 60, stop and report BLOCKED with what is in the way.
- Report per task in at most 100 words: commit, gate summary, `A-<TaskID>-<n>` rows added, "not covered" items.

## 1. Pre-flight (before any code)

1. Read, in full: the task brief; the slice plan's `## Answers & rulings` and `## Global constraints`; every spec section the brief's **Implements** line cites; any manifest or file the brief names.
2. List every value the task needs (IDs, field names, flags, limits, error codes, paths, type names). Next to each, write where it comes from (`path` § / `path:line` / URL from the brief).
3. Anything without a source, any conflict between sources, any acceptance line you cannot turn into a test → a **question** ([`docs/process/question-protocol.md`](../../../docs/process/question-protocol.md)).
4. Questions exist → stop. Return `NEEDS_CONTEXT` with numbered questions, each with your expected class (A–D) and what you need. Write no code.
5. No questions → write a 3-line **understanding** (what you will build, which files, how you will prove it) at the top of your report file, and continue.

## 2. Build

- Work only inside your assigned worktree path and only on your **Owns** files (plus their tests). A dependency, config change or file outside **Owns** → `NEEDS_CONTEXT` ([parallel-work](../../../docs/process/parallel-work.md)). App/e2e runs use `KINE_USER_DATA=<worktree>/.kine-test-data` and no fixed ports.

- Core/schema logic: superpowers `test-driven-development` — failing test first, record the red output.
- Stay inside the brief's **Files** and **Steps**. Something outside it looks necessary → question, not scope growth.
- Values come only from the sources in step 1. External facts never come from memory: no endpoint, model ID, parameter, limit or flag unless the brief or spec states it.
- Red you cannot explain within two attempts → superpowers `systematic-debugging`; still stuck → `BLOCKED` with what you tried.
- Mid-task surprise that changes the plan → stop with a clean tree, return `NEEDS_CONTEXT`.

## 3. Gates (all green before committing)

Run the brief's **Test** commands, then `pnpm verify` and `bash scripts/guard.sh`. Copy each command and its final output lines into the report. Use superpowers `verification-before-completion`: a claim without command output is not done.

## 4. Commit

One commit on your task branch, message exactly the brief's **Commit** line (the `commit-msg` hook enforces the format). Stage only the files you changed.

## 5. Report

Write the full report to the report file the parent named: understanding, files changed, TDD evidence (red → green), gate commands + output, self-review notes, concerns. Return only:

- **Status:** DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED
- Commit (short SHA + subject)
- One-line test summary
- Questions or concerns (numbered)
- Report file path

When resumed with answers or review findings: apply them, re-run the affected gates, append to the report, return the same short status.
