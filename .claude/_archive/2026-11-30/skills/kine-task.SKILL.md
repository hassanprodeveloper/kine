---
name: kine-task
description: Builder procedure for one Kine plan task — pre-flight questions, TDD, gates, one commit, report. Use at the start of every kine-builder dispatch.
---

# Kine task (builder)

You own one task. Done = its acceptance met, gates green, one commit, report written.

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

Run the brief's **Test** commands, then `pnpm verify` (until it exists: the lint/typecheck/test/build commands the brief lists) and `bash scripts/guard.sh`. Copy each command and its final output lines into the report. Use superpowers `verification-before-completion`: a claim without command output is not done.

## 4. Commit

One commit on your task branch, message exactly the brief's **Commit** line (Conventional Commits; no AI attribution, the `commit-msg` hook rejects it). Stage only the files you changed.

## 5. Report

Write the full report to the report file the parent named: understanding, files changed, TDD evidence (red → green), gate commands + output, self-review notes, concerns. Return only:

- **Status:** DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED
- Commit (short SHA + subject)
- One-line test summary
- Questions or concerns (numbered)
- Report file path

When resumed with answers or review findings: apply them, re-run the affected gates, append to the report, return the same short status.
