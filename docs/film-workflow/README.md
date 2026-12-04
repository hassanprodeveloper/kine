# Film workflow v2 plan (Layer 1)

Planner, 2026-12-03. Branch `feature/film-workflow-v2`, cut from `feature/app-design-system-update` at `c83e79b` (`main` is a stub without the code or the redesign docs; owner chose the feature branch, `DECISIONS.md`). Shape and process mirror `docs/redesign/` (DL-65, DL-66): index, shared conventions, runbook, ledger, one card per task under [`tasks/`](tasks/).

Inputs: the Toonflow-app teardown (`Toonflow-app/packages/skills`, read-only reference, ideas only, not copied), the director's method in `lemomo-ai/lemo-opuscar` (`DIRECTOR.md`, `TECHNIQUE.md`, `AGENTS.md`; ideas only, its docs are CC BY-NC 4.0 so no text is copied), Kine's specs `docs/spec/02–16` and the redesign code at `c83e79b`. Abbreviations: `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`, `R/` = `apps/desktop/src/renderer/`, `H/` = `docs/kine-system-design-handoff/`, `FW/` = `docs/film-workflow/`.

## 1. Goal and scope

**Goal.** Rework Kine's script-to-film workflow so that (a) the consistency and prompt-quality practices of the reference app are built into the canvas and its commands, (b) every stage and operation is structured, quoted, checkable and resumable, so a later agent layer (Layer 2) can drive the same commands a human uses, and (c) the whole workflow can be run and tested **without API credits** through a demo mode backed by a fake engine.

In scope (Layer 1):
1. **Fake engine and demo mode** (V1). First, so every later slice is testable without credits.
2. Spec and decision-log changes for everything below (V0).
3. Operations contract, stage ledger, invalidation and "reopen" (V2).
4. Project preferences, **video type with director profile** and style lock (V3), asset design cards, variants, edit-by-prompt and a "Draft first" switch (V4).
5. Story structure with a sequence level, idea → treatment → script (V5).
6. Scene bible and director plan (V6).
7. Segment spec: a generation holds several cuts; prompt formatter with ownership sentences, constants, camera lock and a free prompt lint (V7).
8. Packing and clip-to-clip continuity state (V8).
9. Review rubric, deterministic media checks, contact sheets, retry ladder and lessons (V9).
10. Sound, rhythm and director review: sound design plan, one timeline, pacing and coverage checks, rights and credits ledger (V12).
11. Evaluation harness for the adopted rules (V10) and close-out (V11).

Also in scope, **carried forward** from earlier plans after an audit of the PRD, PLAN and redesign docs (V13 to V16, `DECISIONS.md`): every planned-but-unbuilt feature, including export, voices, keyframes, import, spend log and release items.

Out of scope: **Layer 2 (the director agent)**, which gets its own plan once V2 has landed; the built-in video editor (PLAN slice 10); the mobile remote; Home variant B; ElevenLabs redub.

**Product principle (owner, 2026-12-03).** The canvas is a **raw, expert video-making tool**: every option a filmmaker working by hand needs is exposed and editable, and every automated step has a manual equivalent. With it a user can make any kind of video, short or long form (short video, short story, drama, long film, ...). Built-in skills per video type and the Layer 2 agent come later and are out of scope, but every stage and operation is built so that skills or an agent can drive the same commands a human uses (V2 operation metadata, `project.next`, quotes, blocked reasons). The director only reads the chosen video type and its inputs; it never forces a style.

## 2. Decisions this plan rests on (owner, 2026-12-03)

| ID | Decision |
|---|---|
| Q1 | Keep both: the style text goes into asset-image prompts **and** video prompts. A per-project switch decides, default both on; the evaluation (V10) tests the alternatives. |
| Q2 | Follow the reference approach: the **generation unit is a segment holding several cuts** (hard cuts at absolute seconds); the viewing unit is the cut. Kine keeps the entity name `shot` for the generation unit and adds `shot_cut` for the viewing unit (naming is A-1 in `OPEN.md`). |
| Q5 | Add a **sequence level** between the script and scenes (acts and sequences). |
| Q6 | Scene approval becomes **reopenable with invalidation**: reopening keeps every result, marks dependent work "needs review", and never redoes anything silently. |
| Fake engine | Build an in-process fake engine (fake provider adapters, a demo LLM backend, a media synthesizer) selectable as **demo mode**, so the workflow can be tested end to end with zero credits. |
| Video type | The director is not one fixed style. The user picks a video type at project creation; the type selects a director profile (data), and the director follows it. `custom` applies universal checks only (DECISIONS 2026-12-03). |
| Autonomy | Human in the loop. Layer 1 only exposes the metadata an agent needs (risk class, approval flag, quote, blocked reason). Layer 2 and any DL-50 carve-out are a separate plan. |

Answers still missing (Q3, Q4, Q7, Q8, Q9) run on stated defaults, listed in [`OPEN.md`](OPEN.md). Silence is not approval; each default is marked and is reported to the owner at the slice it first affects.

## 3. Authority and conflicts

Order for this plan: `docs/spec/README.md` decision log (including the DL rows V0 adds) → `docs/spec/*.md` → this plan's cards → the handoff `H/` for **existing** surfaces (read-only; unchanged). New surfaces follow DL-65: nearest reference pattern, logged as an `A-xx` row in `OPEN.md`.

| Conflict | Handling |
|---|---|
| `H/design/docs/workflow-requirements.md` W19 and `canvas-nodes.md` say scene approval is irreversible and the canvas holds the listed nodes only. Q6 and Q5 contradict this. | V0-T08 writes `FW/handoff-requests.md` listing every handoff line the plan changes. Until the owner applies them or rules otherwise (OPEN Q-O1), the V0 decision-log rows win for the surfaces they name, as DL-65 did for the redesign. |
| DL-50 (no autopilot) | Unchanged in Layer 1. Nothing here generates automatically. The carve-out belongs to the Layer 2 plan. |
| DL-65 scope freeze of the redesign | This is a separate phase on its own branch. Redesign rows still open (`docs/redesign/LEDGER.md`) are not touched. |
| Runner hard-coded `docs/redesign` | Done: `scripts/plan-run.sh` reads `docs/process/active-plan` (V0-T09). |

## 4. Slices

```mermaid
flowchart LR
  V0[V0 Spec and decisions] --> V1[V1 Fake engine and demo mode]
  V1 --> V2[V2 Operations contract, stage ledger, reopen]
  V2 --> V3[V3 Preferences and style lock]
  V3 --> V7[V7 Segment spec and formatter]
  V2 --> V6[V6 Scene bible and director plan]
  V6 --> V7
  V3 --> V4[V4 Asset cards, edit by prompt, draft first]
  V7 --> V8[V8 Packing and continuity]
  V7 --> V9[V9 Review, QC, retry, lessons]
  V2 --> V5[V5 Story structure]
  V9 --> V10[V10 Evaluation harness]
  V5 --> V11[V11 Close-out]
  V8 --> V11
  V10 --> V11
  V4 --> V11
```

**Parallel lanes.** Two runner processes, each in its own terminal, merge onto the branch under a lock (`scripts/plan-run.sh`). Lane A owns every schema, migration and spec-decision row; lane B takes only rows with no migration and files disjoint from lane A's current slice. A row starts only when its Depends are merged.
- Lane A (core): V0 → V2 → V3 → V6 → V7 → V4 → V9 → V12 → V8 → V5 → V10.
- Lane B (carry-forward): V13 rows without schema (T11, T12, T03, T05, T06, T10 first) → the rest of V13 after V3 → V14 → V16 → V15.
- V11 closes after both lanes.
- V17 (final audit, after V11): lane A T01 → T09 → T05 → T06 → T08 → T04 → T07 → T02 → T11 → T10; lane B T03 → T12 → T21, T19 → T13 → T14 → T15 → T16 → T17 → T18 → T20 (dependencies in [`tasks/V17.md`](tasks/V17.md)).
- V18 (provider adapters, owner request 2026-12-04): lane A T01 → T02 → T04 → T05 → T07; lane B T03 → T06 after T01 (dependencies in [`tasks/V18.md`](tasks/V18.md)).

Single-lane run order: V0 → V2 → V3 → V13 → V6 → V7 → V4 → V9 → V12 → V14 → V8 → V5 → V10 → V16 → V15 → V11 → V17. **V1 (fake engine) is paused by the owner (2026-12-03)** and rejoins right after V0 if resumed; V2 no longer depends on it. Each slice closes (`--close V<n>`) before the next starts. Reasons: V1 first because every later task's gate and demo walkthrough depend on it; V7 is the largest quality gain and is deterministic, so it is early; V5 and V8 change the largest structures and wait for data from earlier slices.

| Slice | Title | Tasks | Cards |
|---|---|---|---|
| [V0](tasks/V0.md) | Spec, decisions, tooling | 9 | written |
| [V1](tasks/V1.md) | Fake engine and demo mode (**paused**) | 10 | written, not scheduled |
| [V2](tasks/V2.md) | Operations contract, stage ledger, reopen | 11 | written |
| [V3](tasks/V3.md) | Preferences, video type and style lock | 9 | cut |
| [V4](tasks/V4.md) | Asset design cards, variants, prompt edits, draft-first | 8 | cut |
| [V5](tasks/V5.md) | Story structure (sequences, idea → script) | 8 | built (DL-121); docs synced |
| [V6](tasks/V6.md) | Scene bible and director plan | 8 | cut |
| [V7](tasks/V7.md) | Segment spec, formatter, prompt lint | 10 | cut |
| [V8](tasks/V8.md) | Packing and continuity state | 7 | cut |
| [V9](tasks/V9.md) | Review rubric, media QC, contact sheets, retry ladder, lessons | 9 | cut |
| [V10](tasks/V10.md) | Evaluation harness | 4 | cut |
| [V11](tasks/V11.md) | Close-out | 5 | cut |
| [V12](tasks/V12.md) | Sound, rhythm and director review | 7 | cut |
| [V13](tasks/V13.md) | Carried-forward foundations and owner bugs (refs sent, shot prompts, lessons, ffmpeg, white flash, click-outside) | 12 | cut |
| [V14](tasks/V14.md) | Carried-forward production features (keyframes, voices, Idea node, import, spend log, ...) | 13 | cut |
| [V15](tasks/V15.md) | Release hardening | 6 | cut |
| [V16](tasks/V16.md) | Export and import (PLAN 4.x, S22) | 6 | cut |
| [V17](tasks/V17.md) | Final audit fixes (HANDOFF §6 audit: catalogue gaps, Shots/Studio/Home wiring, film context, reopened status) | 21 | rows; cut at slice start |

**Why V0–V2 have cards and V3–V11 have rows.** The redesign's later cards were revised after earlier slices taught something (it needed amendments 1–6). The rows below carry goal, files, dependencies and acceptance headline; a `kine-planner` run cuts each slice's rows into cards at the start of that slice (RUNBOOK §"Start a slice"), using what the previous slice's verification report found.

## 5. Test strategy

- **Demo mode is paused.** Until V1 resumes, gates use unit tests, the existing HTTP fakes (`tooling/fake-provider`, `tooling/fake-claude`) and recorded fixtures; no gate calls a real provider. The points below describe the plan once V1 is back.
- **Demo-first (when V1 runs).** From V1 on, no gate, behavior spec or walkthrough uses real credentials. Real-provider checks are recorded contract fixtures (spec 14 §4) and the V10 evaluation, which the owner runs by hand with a capped budget.
- **The fake engine tests workflow, not image quality.** It verifies state, ordering, invalidation, quotes, failure handling and UI. It cannot tell whether a face stays consistent. Quality claims come only from V10.
- **Every new LLM step ships a demo output** (`C/llm/steps/<name>.demo.ts`, convention in CONVENTIONS), and every new provider-touching operation works through the fake adapters.
- **Walkthrough.** V11 adds one scripted run of the whole pipeline in demo mode (script → sequences → scenes → bible → segments → drafts → review → finals), headless, with a network guard that fails on any outbound provider request. While V1 is paused it runs without V1: `packages/core/src/walkthrough/walkthrough.test.ts` drives the engine commands with the in-process fake LLM backend and imports the fixture clip instead of generating (Q-V11-1); the demo-engine run replaces the imports when V1 resumes.
- Unit and migration tests follow CONVENTIONS (TDD for core and schema, forward-only migrations with FK checks).

## 6. Risks

| Risk | Mitigation |
|---|---|
| Handoff contradiction (W19, node list) blocks UI cards | V0-T08 request list; `A-xx` defaults; owner ruling Q-O1 before V2-T09 |
| Segment-with-cuts migration touches `shot`, `card`, prompts and takes | V7-T01 keeps one-cut shots identical to today's shots; migration tested on the v2/v3 project fixtures |
| Demo mode could leak into a real project or use real keys | V1-T06 separate demo workspace, vault never read in demo, network guard, mode cannot change while work runs |
| Toonflow rules are hypotheses about model behaviour | Enter as defaults behind switches; V10 measures them; unverified model facts stay UNVERIFIED (`kine-external-facts`) |
| Token budget | Cards small, one row per run, script-driven (RUNBOOK), per-scene LLM contexts |
| Toonflow licence | `package.json` says MIT; `LICENSE` not read. Built-in skills are written fresh (V3, V7 rows), no text copied |

## 7. Index of files

[`HANDOFF.md`](HANDOFF.md) (start here when resuming) · [`CONVENTIONS.md`](CONVENTIONS.md) · [`RUNBOOK.md`](RUNBOOK.md) · [`LEDGER.md`](LEDGER.md) · [`DECISIONS.md`](DECISIONS.md) · [`OPEN.md`](OPEN.md) · [`tasks/`](tasks/) (slice notes `V<n>.md`, cards `V<n>-T<nn>.md`) · `verification/` (created by the run) · reference analysis: the Toonflow teardown and the Layer 1 plan artifact produced in the planning session.
