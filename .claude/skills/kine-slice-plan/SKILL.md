---
name: kine-slice-plan
description: Planner procedure for one Kine plan unit (Foundation, spikes, a slice, task B.00, or the Group B matrix) — expand PLAN.md rows into a grounded, executable docs/plans/slice-<N>.md. Use at the start of every kine-planner dispatch.
---

# Kine slice plan (planner)

You write one plan file and return its open questions. The parent dispatches you (usually in parallel with other planners), answers your questions, and commits your file.

Output: `docs/plans/slice-<N>.md` (`N` = `F`, `S`, `1`…`9`, `B`) in the shape of [`docs/process/slice-plan-template.md`](../../../docs/process/slice-plan-template.md). Done = every PLAN.md row of your unit has a task section whose **Exact values** all carry a source, **Owns** is disjoint within every wave, and every question you could not answer from the sources is returned to the parent.

## Steps

1. **Read the sources.** `docs/spec/README.md` decision log; your unit's rows and wave table in `docs/spec/PLAN.md` (Group B units: § Group B is authoritative); every spec file those rows cite; `docs/spikes/*.md` findings; code already on `main` that your tasks touch.
2. **Global constraints.** Copy verbatim the DL entries, AGENTS.md architecture rules and shared exact values your unit depends on.
3. **Consumed contracts.** For each thing you use from a unit not built yet (table, command, event, type, file path), cite the spec line that defines it and list it under `## Global constraints` → "Consumed contracts", using exactly the spec's names. The parent re-checks them against real code before the build (refresh step in `kine-build-slice`).
4. **One section per PLAN row**, in PLAN order, heading `### Task <id> — <goal>`:
   - **Implements**: quote the defining spec lines.
   - **Exact values**: every external or cross-module value with its source path/URL copied from the spec. A value the spec lacks or marks UNVERIFIED that the task depends on → a class C question for the parent, or the task must be the spike/contract test that proves it.
   - **Interfaces**, **Depends on**, **Owns** (every file the task creates or edits, incl. tests), **Needs deps**, Files, Steps (TDD for core/schema), checkable Acceptance, exact Test commands, Review tier (`full` for tracker, security, migrations, provider adapters, LLM backends, protocol, keys; else `light`), Commit line from PLAN.
   - PLAN row too big for one commit → split into `Task <id>a/b` and record it in `## Answers & rulings` (class B, with cost if wrong).
5. **Waves** ([`docs/process/parallel-work.md`](../../../docs/process/parallel-work.md)). Check each wave: dependencies in earlier waves, Owns pairwise disjoint, at most one DB-schema owner, no hot file owned by a task. Fix a clash by moving, splitting, or pulling a shared contract into an earlier task or the wave-prep list. Write the `## Waves` table.
6. **Questions.** For each task, list what a builder holding only that section would have to ask. Answer class A (cite the source) and class B (ruling + cost if wrong) yourself in `## Answers & rulings`. Classes C and D go to the parent ([`docs/process/question-protocol.md`](../../../docs/process/question-protocol.md)); leave them in the plan as `- Q-<N>-<n> [C|D] OPEN …`.
7. **Return** to the parent: plan path, task count, waves summary, and the numbered OPEN questions (each self-contained, with options and your recommendation). Do not commit. When resumed with answers, write them into `## Answers & rulings`, update the affected tasks, and return the same summary.

## Group B matrix unit (file `docs/plans/group-B.md`)

Dispatched after the five Group B slice plans exist. Read them and write the combined waves (PLAN.md § Group B) plus an **ownership matrix**: rows = files, columns = combined waves, cells = owning task. Done = every cell holds at most one task; every clash is returned as a question with a proposed move.
