# How agents build Kine

Human-facing overview. The rules agents follow live in [`AGENTS.md`](../../AGENTS.md) and the `kine-*` skills in `.claude/skills/`; this page explains how the pieces fit.

## Roles

| Role | Model | Defined in | Does | Never |
|---|---|---|---|---|
| **Parent** (orchestrator) | Opus 5.5 (main session, `.claude/settings.json` `model: opus`) | `AGENTS.md`, `kine-slice-plan`, `kine-build-slice`, `kine-verify-slice` | Expands a slice into a grounded plan, answers builder questions from the sources, asks the human only what the sources cannot answer, relays answers, dispatches builders/reviewers/verifier, merges verified slices | Write feature code itself |
| **Builder** | Sonnet 5.5 | `.claude/agents/kine-builder.md` + `kine-task` skill | One task: pre-flight questions → TDD → gates → one commit → report | Guess a fact, browse the web, spawn agents, edit the spec |
| **Reviewer** | Sonnet 5.5 | `.claude/agents/kine-reviewer.md` | Per-task check: spec compliance + quality on the task diff | Edit code |
| **Verifier** | Opus 5.5 | `.claude/agents/kine-verifier.md` + `kine-verify-slice` | Slice gate: runs everything, checks every acceptance criterion and drift, writes the report | Edit code |
| **Researcher** | Sonnet 5.5 | `.claude/agents/kine-researcher.md` + `kine-external-facts` | Fetches official docs for a missing external fact, returns it with URLs | Decide anything |

## Flow per slice

```mermaid
flowchart TD
  H([Human: "build slice N"]) --> P1[Parent: kine-slice-plan<br/>PLAN.md rows + spec → docs/plans/slice-N.md<br/>exact values, spec refs, global constraints]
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

1. Say which slice to build.
2. Answer the batched questions the parent could not answer from the sources (usually once per slice, at planning time).
3. Read the slice report: verification result + "Rulings I made". Push/release when you choose.

## Files

| Path | Purpose |
|---|---|
| `docs/process/parallel-work.md` | Waves, ownership, worktrees, integration |
| `docs/process/question-protocol.md` | How questions are classified, answered, escalated and relayed |
| `docs/process/slice-plan-template.md` | Shape of `docs/plans/slice-<N>.md` |
| `docs/plans/` | One executable plan per slice (committed) |
| `docs/verification/` | One verification report per slice (committed) |
| `docs/process/review-checklists.md` | Full-tier review checklists |
| `scripts/guard.sh` | Architecture, grounding and config-protection guards |
| `.githooks/commit-msg` | Commit message rules |
