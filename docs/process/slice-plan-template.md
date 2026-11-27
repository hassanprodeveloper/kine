# Slice <N> — <name>

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice <N>.
Branch: `slice/<NN>-<kebab-name>` · Base: `<sha>` · Max parallel: 3

## Goal

<One paragraph: the end-to-end behaviour that works when this slice is done, copied from PLAN.md.>

## Global constraints

<Binding rules every task obeys, copied verbatim (no paraphrase) with their source:>
- DL-xx: <text> (README.md)
- Architecture rules from AGENTS.md "Fixed architecture"
- <exact values shared by several tasks, with spec path + URL>

## Waves

<From PLAN.md's wave table, verified per docs/process/parallel-work.md.>

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| 1 | <ids> | <deps to add, contract stubs> | <DB-schema owner, if any> |

## Answers & rulings

<Appended per docs/process/question-protocol.md. Binding for every task.>

## Tasks

### Task <id> — <goal from PLAN row>

- **Implements:** `docs/spec/<file>.md` § <section> (quote the 1–5 lines that define the behaviour)
- **Exact values:** <every ID, field name, flag, limit, error code, path the task needs, each with its source path/URL; "none" if none>
- **Interfaces:** <types/functions/commands this task creates or consumes, with names from the spec>
- **Depends on:** <task ids that must be merged first, or "none">
- **Owns:** <every file this task creates or edits, incl. tests; disjoint from wave-mates>
- **Needs deps:** <packages the parent adds in wave prep, or "none">
- **Files:** <from PLAN row, refined to real paths (same as Owns plus files only read)>
- **Steps:** <2–6 bullets; TDD for core/schema logic: failing test first>
- **Acceptance:** <from PLAN row, made checkable>
- **Test:** <exact command(s) and what passing looks like>
- **Review:** light | full <full for tracker, security, migrations, provider adapters, LLM backends, protocol, anything touching keys>
- **Commit:** `<conventional commit message from PLAN row>`
- **Known questions:** <answered Q-ids, or "none">
