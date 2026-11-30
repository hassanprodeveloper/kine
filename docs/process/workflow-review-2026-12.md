# Workflow review: token cost, output quality, drift (2026-12-01)

Status: **accepted** by the owner on 2026-12-01 (all five decisions in §5), recorded as DL-65 in `docs/spec/README.md`.

## 1. What we measured

Source: the local Claude Code transcripts of this project (7 sessions, 51 subagents), aggregated per API call from the `usage` fields with `scripts/token-report.py`.

| Item | Value |
|---|---|
| Input tokens, all transcripts | **347 M** (mostly cache reads), 1.8 M output |
| Parent (orchestrator) sessions | 47 M; **average context 205 k tokens per call** |
| Subagents | 51 agents, 300 M; average context 136 k per call |
| Builders (13 runs) | 109 M, **8.4 M per task**, 58 calls each |
| Verifiers (21 runs for ~13 tasks) | 91 M, 4.3 M per run, **1.6 runs per task** |
| Plan amendments 5 and 6 (planner + 2–3 reviews each) | **70 M** for two amendments |
| Researchers | 1.5 M for 5 runs (the cheap, well-scoped role) |
| Redesign progress | 40 of ~102 plan rows done; 10 of 61 verification reports FAIL; 6 build amendments, 19 plan/amendment reviews |

Rough cost of one task today: about 8 M (build) + 7 M (verify × 1.6) + planning churn ≈ **15–20 M input tokens**. Sixty rows remain, so finishing on the current process costs in the order of **1 billion more input tokens**. That is an extrapolation, not a measurement.

## 2. Where the tokens go, and why the output is weak

### 2.1 The pixel gate is eating the project (the main cause of drift)
Most FAILs and amendments are about **measuring** the UI, not **building** it:
- S2-T10, S2-T19, S2-T16: FAIL whose fix list says "no code change required"; the fixes are masks, crops, zoom levels and ledger rulings (`verification/S2-T10.md`, `S2-T19.md`).
- Amendments 2, 3, 4 and much of 5 define tab-strip masks, live-node crop rules, zoom-1 framing, partly clipped nodes, region scripts and image-complete checks (`LEDGER.md:122–166`).
- S2-T11a: the builder's code was reasonable, but 7 live regions sat at 2.5–19.5 % because the seed data, headless `app-media://` thumbnails and unspecified copy differ from the reference artboard.

A ≤ 2 % pixel diff of a **live, seeded app screen** against a **static HTML artboard** does not converge: the screens differ in data, not in design. Every gap becomes a planner run, a reviewer run, a fix builder and a re-verify. This is the "distracted from the path" feeling: the team is building a measurement system.

### 2.2 Context is huge because the documents are huge
- `docs/redesign/PLAN.final.md` is **409 KB (~100 k tokens)**, and `PLAN.md` is a byte-identical copy. One task row is ~3 KB; §3 "shared conventions" alone is 36 KB. It was the most-read file in the transcripts (15 reads).
- `docs/` holds ~2.7 MB of Markdown: old slice plans (1.2 MB, finished), analysis files A1–A3, 19 plan reviews, 61 verification reports. Every `grep` over `docs/` drags that in.
- 99 tool results were larger than 20 KB (raw test, lint and diff output pasted into context).

### 2.3 Two process systems at once
The redesign runs on `PROMPT-2` + `docs/kine-system-design-handoff/agents/*.md`, with **general-purpose** subagents. The repo also has `AGENTS.md` + `docs/process/` + seven `kine-*` skills + `kine-*` agent types, which were not used for any redesign builder. Each agent loads `AGENTS.md`, the global `CLAUDE.md`, the full skill list and all tools, then reads both rule sets. General-purpose agents also get every tool and the MCP tool listing.

### 2.4 Fixed overhead per handoff, multiplied by tiny tasks
Every fresh agent pays 1–2 M tokens to orient (rules, plan, handoff docs, code). Rows were split repeatedly (S2-T04a–e, S2-T10a–f, S2-T11a/b), and every FAIL starts a **new** builder that re-orients from zero (PROMPT-2 §5.4). The Opus verifier then re-runs every build, test and lint the builder already ran.

### 2.5 The parent never resets
The orchestrator runs at a 205 k-token average context. Everything it relays, every ruling and every report stays in its window. `LEDGER.md` mixes the status table with a 100-line decisions log, and the parent re-reads it after every step.

## 3. What the sources say

- Context engineering means finding "the smallest set of high-signal tokens" for the outcome; use progressive disclosure (agents fetch what they need), compaction and structured notes outside the window. ([Anthropic, Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents))
- Agents use ~4× and multi-agent systems ~15× the tokens of chat. Token use explains ~80 % of the performance variance, and multi-agent only pays when the task value covers it. Multi-agent suits breadth-first, parallel work, not tightly coupled sequential work. ([Anthropic, How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system))
- Keep `CLAUDE.md` under ~200 lines and move reference material into skills or path-scoped rules that load only for matching files. Scope subagent tools to the minimum and ask for short summaries. Put hard rules in hooks and scripts, not prose. Subagents are for parallel work, noisy output and independent review, and each costs extra tokens. ([Claude Code best practices](https://code.claude.com/docs/en/best-practices), [Subagents](https://code.claude.com/docs/en/sub-agents))

## 4. Proposed workflow

Principle: **scripts check, models judge, one rule set, small cards, resets at slice boundaries.**

### 4.1 Re-anchor the goal (fixes drift)
1. **Freeze scope** for the redesign at the current plan. No new slices mid-run; the owner's later handoff updates go into a queued next phase.
2. **Path first:** reorder the remaining rows so the core path works end to end in the real app (script → scenes → shots → takes → export) before setup, Providers, Skills and polish.
3. **One owner session per slice** to answer the open questions (Q1–Q31, OPEN-1/2) in a batch. Default rule for anything still unspecified: *follow the nearest reference pattern, tag it `A-xx`, list it in the slice report.* That replaces "stop → planner amendment → reviews".

### 4.2 Right-size the visual gate (biggest single saving)
| Check | Today | Proposed |
|---|---|---|
| Static fixture screen (fixture data = reference data) | ≤ 2 % | **Keep ≤ 2 %** (this is where pixels are meaningful) |
| Component or region rendered from a fixture | ≤ 2 % | Keep ≤ 2 % |
| Live-seeded app screen | ≤ 2 % with masks, crops, framing rules | **Report-only**: the diff % is recorded, not gated. Screenshots go into the slice report and the **owner signs off** visually once per slice |
| Tokens / motion lints, behavior test per ID | gate | gate (cheap, deterministic) |

No more amendments for mask, crop or zoom mechanics. Amendment-driven work drops sharply.

### 4.3 Context engineering
1. **Split the plan into cards:** a script writes `docs/redesign/tasks/<ID>.md` (one row each, ~3 KB) and `docs/redesign/CONVENTIONS.md` (§3 trimmed to the rules a builder needs, target < 8 KB). Delete the duplicate `PLAN.md`. `PLAN.final.md` remains the index only. **A builder reads its card + CONVENTIONS + the files the card cites, nothing else.**
2. **Archive finished material** to `docs/archive/` (old `docs/plans/`, A1–A3, reviews, verification reports for passed slices) and deny `Read`/`Grep` on it in `.claude/settings.json`, so searches stay clean.
3. **Quiet gates:** one `scripts/task-gate.sh <ID>` runs verify, guard, shot+diff, both lints and the card's behavior tests, writes the full log to `out/gate/<ID>.log` and prints at most ~20 lines (pass/fail per check, failing items only).
4. **One rule set:** for the redesign, `kine-builder` / `kine-reviewer` agent types (restricted tools, set models) load the handoff role brief. `AGENTS.md` shrinks to < 80 lines of rules plus pointers; the long how-to moves into the skills, which load only when used.
5. **Ledger split:** `LEDGER.md` = status table only; decisions go to `DECISIONS.md`, appended and never re-read in full by the parent.

### 4.4 Leaner build and verify loop
| Step | Today | Proposed |
|---|---|---|
| Unit of work | micro-rows, one fresh agent each | **Chain**: one Sonnet builder session takes a run of serial rows (e.g. S2-T12→T15), one commit per row, fresh session per chain |
| Gates | builder runs, then Opus verifier re-runs everything | builder runs `task-gate.sh`; **parent re-runs the same script** (deterministic, ~0 model tokens) |
| Review | Opus verifier per task (~4.3 M) | **Sonnet reviewer, diff + card only**, no rebuilds, ≤ 1 M target; `full` reviews only for data-model, IPC and security rows |
| On FAIL | new builder from scratch | **resume the same builder** (`SendMessage`) with the fix list; context and cache stay warm |
| Slice end | slice verifier | **keep the Opus slice verifier**, plus the owner's visual sign-off |
| Parent | one long session | **new session per slice**, started from `LEDGER.md` + slice cards; target context < 60 k |
| Parallel | when file-disjoint | only for genuinely independent chains (e.g. S6 vs S4); serial chains run as one session |

Quality is kept where it counts: deterministic gates on every commit, an independent reviewer on every diff, an Opus verifier and the owner at every slice boundary.

### 4.5 Expected effect (targets to measure, not promises)
- Per task: from ~15–20 M toward **~5 M** input tokens (no re-orientation per micro-row, no LLM re-running gates, resumed fixes).
- Amendments: the visual-mechanics amendments (most of 2–5) would not have existed.
- Measure after the first slice on the new flow, with the same transcript script, and compare against §1.

## 5. Decisions needed from the owner

1. **Visual gate:** live-seeded screens become report-only plus owner sign-off per slice (static fixtures stay ≤ 2 %)? This changes PROMPT-2 §6 and needs a DL entry via `kine-spec-change`.
2. **Verification:** replace the per-task Opus verifier with a script re-run + Sonnet diff review, keeping the Opus slice verifier?
3. **Scope:** freeze at the current plan and reorder to the core path first (setup, Providers, Skills, polish after)?
4. **Unspecified default:** "nearest reference pattern, tagged A-xx, listed" instead of stopping for an amendment?
5. **Process system:** keep the `kine-*` agents and skills as the single rule set (adapted for the redesign) and retire the parallel general-purpose flow?

## 6. Rollout, once decided (one slice of process work)

1. Card splitter script + `CONVENTIONS.md` + delete `PLAN.md` duplicate.
2. `scripts/task-gate.sh` with quiet output.
3. Archive move + read-deny rules.
4. `AGENTS.md` trim; update `kine-build-slice`, `kine-task`, `kine-reviewer` and the PROMPT-2 overrides (via `kine-spec-change` / DL).
5. Ledger split.
6. Pilot on the next S2 chain; measure; adjust.
