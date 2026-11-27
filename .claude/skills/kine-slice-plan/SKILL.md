---
name: kine-slice-plan
description: Parent step 1 for a Kine slice, spike group or concurrent slice group (Group B) — expand PLAN.md rows into a grounded, executable docs/plans/slice-<N>.md and settle every question before code. Use when asked to plan, start or build a slice.
---

# Kine slice plan (parent)

Output: `docs/plans/slice-<N>.md` (spikes: `docs/plans/slice-S.md` on branch `slice/S-spikes`) in the shape of [`docs/process/slice-plan-template.md`](../../../docs/process/slice-plan-template.md), committed, with zero open questions. Done = every task in the PLAN.md slice has a section whose **Exact values** all carry a source, every wave's **Owns** sets are disjoint, and no question is open.

## Steps

1. **Position.** Confirm the previous slice has a PASS report in `docs/verification/` (or this is the first). Create branch `slice/<NN>-<kebab-name>` from `main`; record base SHA.
2. **Read the sources.** `docs/spec/README.md` decision log; the slice's rows in `docs/spec/PLAN.md`; every spec file those rows and their dependency table cite; existing code the slice touches.
3. **Global constraints.** Copy verbatim the DL entries, AGENTS.md architecture rules and shared exact values this slice depends on.
4. **One section per PLAN row**, in PLAN order, heading `### Task <id> — <goal>`:
   - **Implements**: quote the defining spec lines.
   - **Exact values**: every external or cross-module value with its source path/URL copied from the spec. A value the spec lacks or marks UNVERIFIED that the task depends on → class C question (run `kine-external-facts`), or the task must be the spike/contract test that proves it.
   - **Interfaces**: names from the spec (commands, events, tables, types). Note what earlier tasks provide.
   - Files, Steps (TDD for core/schema), checkable Acceptance, exact Test commands, Review tier (`full` for tracker, security, migrations, provider adapters, LLM backends, protocol, keys; else `light`), Commit line from PLAN.
   - PLAN row too big for one commit → split into `Task <id>a/b` and note it in Answers & rulings (class B).
5. **Waves** ([`docs/process/parallel-work.md`](../../../docs/process/parallel-work.md)). Start from the slice's wave table in PLAN.md, then per task fill **Depends on**, **Owns** (every file it creates or edits) and **Needs deps**. Check each wave: dependencies merged in earlier waves, Owns pairwise disjoint, at most one DB-schema owner, no hot file owned by a task. Fix a clash by moving a task to a later wave, splitting it, or pulling a shared contract into an earlier task or the wave-prep list. Write the `## Waves` table.
6. **Pre-answer questions.** For each task, list what a builder with only this section would have to ask. Answer each per [`docs/process/question-protocol.md`](../../../docs/process/question-protocol.md) and record it in `## Answers & rulings`. Class D → ask the human in one batch now.
7. **Commit** the plan (and any spec changes from step 6): `docs(plan): plan slice <N> <name>`.
8. Hand over to `kine-build-slice`.

## Group B (slices 4, 5, 6, 7, 8 together, DL-23)

Plan B.00 first (steps 2–7 for that one task: plan `docs/plans/slice-B.md`, branch `slice/B-schema`, merged to `main` by the normal build/verify flow). Then cut the five slice branches from `main` and run steps 2–6 per slice. Then write `docs/plans/group-B.md`: the combined waves from PLAN.md § Group B (authoritative over per-slice wave tables) and an **ownership matrix** (rows = files, columns = combined waves, cells = owning task). Done additionally requires every matrix cell to hold at most one task. Commit each slice plan on its own branch and `group-B.md` on `main` (`docs(plan): plan group b`).
