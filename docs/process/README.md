# How agents build Kine

Human-facing overview. The rules agents follow live in [`AGENTS.md`](../../AGENTS.md) and the `kine-*` skills in `.claude/skills/`; this page explains how the pieces fit.

> **Default workflow (since 2026-12-01, DL-65/DL-66; generalized 2026-12-03):** every plan runs through `scripts/plan-run.sh` from its plan directory (active plan: [`active-plan`](active-plan), now [`docs/film-workflow/`](../film-workflow/README.md); runbook [`docs/film-workflow/RUNBOOK.md`](../film-workflow/RUNBOOK.md)). The redesign ran the same way from [`docs/redesign/RUNBOOK.md`](../redesign/RUNBOOK.md) with the same `kine-*` agents: builders take a chain of task cards, the parent re-runs `scripts/task-gate.sh`, a Sonnet `kine-reviewer` reviews each diff, the Opus `kine-verifier` runs once per slice, and live-seeded screens are recorded, not gated. Why: [`workflow-review-2026-12.md`](workflow-review-2026-12.md). The phases below describe the original Kine slices and are history; new work uses the plan runner.

## Roles

| Role | Model | Defined in | Does | Never |
|---|---|---|---|---|
| **Parent** (orchestrator) | Opus (main session, `.claude/settings.json` `model: opus`) | `AGENTS.md`, `kine-plan-all`, `kine-build-slice`, `kine-verify-slice` | Runs the phases, dispatches planners, answers builder questions from the sources, asks the human only what the sources cannot answer, relays answers, dispatches builders/reviewers/verifier, merges verified slices | Write feature code itself |
| **Planner** | Opus | `.claude/agents/kine-planner.md` + `kine-slice-plan` | Writes one unit's grounded plan, in parallel with other planners; returns open questions | Guess, commit, edit other files |
| **Builder** | Sonnet | `.claude/agents/kine-builder.md` + `kine-task` skill | One task: pre-flight questions → TDD → gates → one commit → report | Guess a fact, browse the web, spawn agents, edit the spec |
| **Reviewer** | Sonnet | `.claude/agents/kine-reviewer.md` | Per-task check: spec compliance + quality on the task diff | Edit code |
| **Verifier** | Opus | `.claude/agents/kine-verifier.md` + `kine-verify-slice` | Slice gate: runs everything, checks every acceptance criterion and drift, writes the report | Edit code |
| **Researcher** | Sonnet | `.claude/agents/kine-researcher.md` + `kine-external-facts` | Fetches official docs for a missing external fact, returns it with URLs | Decide anything |

## Phases

```mermaid
flowchart LR
  P0["Phase 0<br/>Foundation (1.01–1.05) ∥ Spikes S1–S3"] --> P1["Phase 1<br/>kine-planner per unit, in parallel<br/>one batched round of human questions"]
  P1 --> P2["Phase 2<br/>1 → 2 → 3 → B.00 → Group B (4∥5∥6∥7∥8) → 9"]
  P2 --> P3["Phase 3<br/>Studio (unit H): Home prompt box + history<br/>(now planned in docs/redesign/PLAN.final.md)"]
```

Builders always work in a **temporary worktree**: created just before dispatch, deleted the moment its commit is merged into the unit branch.

## Flow per slice

```mermaid
flowchart TD
  H([Phase 2: build unit N]) --> P1[Plan from Phase 1 (kine-planner)<br/>parent refreshes it against main<br/>on a new unit branch]
  P1 --> Q0{Open class-D questions?}
  Q0 -->|yes| ASK0[Ask human once, batched] --> P1
  Q0 -->|no| B[Parent: kine-build-slice<br/>superpowers subagent-driven-development, wave by wave]
  B --> T[Dispatch kine-builders for the wave<br/>in parallel, one worktree each]
  T --> PF{Builder pre-flight:<br/>questions?}
  PF -->|NEEDS_CONTEXT| ANS[Parent answers per question protocol<br/>A sources · B ruling · C researcher · D human]
  ANS --> LOG[Record in plan 'Answers & rulings'<br/>spec change if needed] --> RES[Resume builder with answer] --> PF
  PF -->|none| IMPL[TDD → pnpm verify → 1 commit → report]
  IMPL --> R[kine-reviewer: spec + quality]
  R -->|findings| FIX[Fix loop: resume builder] --> R
  R -->|clean| INT[Parent integrates in plan order<br/>rebase → ff → pnpm verify] --> MORE{More waves?}
  MORE -->|yes| T
  MORE -->|no| V[kine-verify-slice: kine-verifier (Opus)<br/>gates, e2e, acceptance, drift, grounding]
  V -->|FAIL| FW[One fix wave → re-verify] --> V
  V -->|PASS| DONE[Merge slice branch · PLAN.md ✓ · Traject entry · report rulings to human]
```

## Why it stays on track

| Risk | Control |
|---|---|
| Hallucinated APIs, IDs, limits | Builders have no web tools; every external value is in the plan with its source URL or comes back from the researcher and is written into the spec first (`kine-external-facts`). `scripts/guard.sh` fails on model IDs outside manifests. |
| Drift from the spec | Plan tasks quote the spec section they implement; reviewer checks spec compliance per task; verifier runs the drift test per slice; spec changes go through `kine-spec-change` + decision log. |
| Silent decisions | Every answer and ruling is recorded in the slice plan (`Answers & rulings`) and listed to the human at slice end. |
| Architecture erosion | `scripts/guard.sh` (core has no electron/react, renderer never imports core, vendor LLM code only in `llm/backends/`, no `file://` in renderer, no secrets, no `console.log` in shipped code, no AI attribution) runs in `pnpm verify` and CI. |
| Weakening the checks to go green | `scripts/guard.sh` G8: lint/format configs, `scripts/guard.sh` and `.githooks/` may change only when the slice plan lists them in a task's Files. |
| Shallow reviews on risky code | Full-tier tasks are reviewed against `docs/process/review-checklists.md` (TypeScript, React, Security; adapted from ECC, MIT). |
| Bad commits | `.githooks/commit-msg` enforces Conventional Commits and blocks AI attribution. |
| Merge conflicts between parallel builders | Plan assigns disjoint **Owns** per wave; contracts and DB schema land in earlier waves; deps/configs added by the parent in wave-prep commits; one-file-per-command layout (DL-22); union-merged barrels (`.gitattributes`) |
| Lost progress after compaction | Superpowers ledger (`.superpowers/sdd/…/progress.md`) + one commit per task. |

## Human touchpoints (kept minimal)

1. Say "set up the project" (Phase 0) and "plan everything" (Phase 1), then which units to build.
2. Answer the batched questions the parent could not answer from the sources (mostly one round in Phase 1).
3. Read the slice report: verification result + "Rulings I made". Push/release when you choose.

## Files

| Path | Purpose |
|---|---|
| `docs/process/parallel-work.md` | Waves, ownership, worktrees, integration |
| `.claude/skills/kine-plan-all` | Phases and parallel planning (parent) |
| `docs/process/question-protocol.md` | How questions are classified, answered, escalated and relayed |
| `docs/process/slice-plan-template.md` | Shape of `docs/plans/slice-<N>.md` |
| `docs/plans/` | One executable plan per slice (committed) |
| `docs/verification/` | One verification report per slice (committed) |
| `docs/process/review-checklists.md` | Full-tier review checklists |
| `scripts/guard.sh` | Architecture, grounding and config-protection guards |
| `.githooks/commit-msg` | Commit message rules |
