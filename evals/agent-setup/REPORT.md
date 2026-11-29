# Agent setup audit report

Branch `chore/agent-setup-audit`, 2026-11-30. The findings below were first reported as proposals. On the owner's instruction (2026-11-30) the safe ones were then applied, **without the eval re-runs the directive requires** (the baseline was never run, see `baseline.md`). The two changes that lower independent checking or change the whole planning flow (A1, A4) were not applied. See "Applied" at the end.

## 1. Summary

| | Before | After |
|---|---|---|
| Custom agents | 5 | 5 (unchanged) |
| Project skills | 7 (252 lines) | 7 (unchanged) |
| `AGENTS.md` | 74 lines, 7495 bytes | unchanged |
| Baseline context % | not recorded (`/context` is interactive) | n/a |
| Eval pass rate | not run | not run |

Done criteria not met: eval baseline and per-change re-runs were not executed. Every A1–G1 check has an entry below.

## 2. Findings

Action values: *none* = reported only; *needs approval* = proposed, not applied.

| ID | file:line | Issue | Evidence | Action |
|---|---|---|---|---|
| A1 | `.claude/skills/kine-build-slice/SKILL.md:31-35`, `kine-plan-all/SKILL.md:20` | The parent mostly relays: plans are written ahead by 11 parallel planners, refreshed later against `main` (`kine-build-slice:25`), then handed to builders and reviewers. Interdependent tasks inside a slice go through briefs and summaries. | Phase 1 dispatches one planner per unit; build refresh exists because plans go stale. 84 of 446 commits (24 of the last 40) are `docs: record …` ledger commits (`git log`). | needs approval: trial one slice where the parent plans just-in-time from `PLAN.md` instead of using pre-written plans |
| A2 | `.claude/agents/*.md` | Case check per agent below. All five pass at least one case. | See section 3. | none |
| A3 | `kine-task/SKILL.md:20`, `docs/process/parallel-work.md` | Builders are split by owned files, not by task type. Reviewer and verifier are read-only. Agent descriptions do not state owned scope. | Owns lists disjoint per wave (`docs/plans/slice-2.md:125`). | none; optional: state "owns what the brief's Owns list names" in `kine-builder.md` |
| A4 | `kine-build-slice/SKILL.md:15,33-34`; `kine-task/SKILL.md:30` | Builder and reviewer always run back to back (the allowed exception). But a `light` review (spec compliance + guard result) repeats checks already run by the builder (`pnpm verify`, `guard.sh`), by the parent at integration (`:34`) and by the verifier (V1, V3). | Same gates run up to four times per task. | needs approval: eval a setup with no reviewer on `Review: light` tasks (keep it for `full`) |
| A5 | `.claude/agents/*.md` descriptions | Descriptions are distinct (planner, builder, reviewer, verifier, researcher). No overlap found pairwise. | Read all five frontmatters. | none |
| A6 | `.claude/agents/kine-builder.md`, `kine-planner.md` | Tools are explicit allowlists on all five. Models are tiered (Opus: planner, verifier; Sonnet: others). Builder and planner have the `Skill` tool and nothing forbids loading skills other than `kine-task` / `kine-slice-plan`; `kine-task` itself tells builders to use three superpowers skills (`:22,:25,:30`). No fork is used. AGENTS.md (7.5 KB) loads into every agent, including the researcher, which needs none of it (whether that can be switched off per agent was not verified). | frontmatter of all five agents | needs approval: add "load only `kine-task` and the superpowers skills it names" to builder and planner |
| A7 | `kine-build-slice/SKILL.md:33` | Reviewer findings go straight to the fix loop with no instruction for the parent to check each finding against the code first. Builder claims are re-checked (integration `pnpm verify` at `:34`; verifier "never accept a claim", `kine-verifier.md`). Researcher output is sourced with URL + quote. | line 33 | needs approval: add "parent confirms each reviewer finding in the diff before dispatching a fix" |
| B1 | `AGENTS.md:29-31,45-55,66` | Content that restates skills or process docs: the agent table (`:27-31`) repeats `docs/process/README.md:7-14`; the Superpowers table (`:43-53`) repeats the overrides table at `kine-build-slice:12-20`, `kine-task:22-30` and `kine-verify-slice:38`; `:54` repeats `kine-task:30-34`; `:55` repeats `kine-spec-change:22-24`; `:66` repeats `kine-spec-change`. | line pairs cited | needs approval: cut `AGENTS.md:23-55` to a short pointer plus the rules that exist nowhere else |
| B1 | `AGENTS.md:35-36`, `kine-external-facts/SKILL.md:19,28` | "Builders never browse the web" is also enforced by the builder's tool list, which has no WebFetch/WebSearch. | `.claude/agents/kine-builder.md:4` | needs approval: keep one statement only |
| B2 | `AGENTS.md:54`, `kine-task/SKILL.md:30` | "pnpm verify once it exists" is stale: the script exists. | `package.json:6`; `.github/workflows/ci.yml:50` | needs approval: drop the hedge in both |
| B2 | `AGENTS.md:20` vs `kine-plan-all/SKILL.md:14` | AGENTS.md names Group B as the only concurrency exception to one-slice-at-a-time, but Phase 0 builds Foundation and spikes at the same time. | both lines | needs approval: mention it in `AGENTS.md:20` |
| B2 | `docs/process/README.md:9-14` | Role table pins "Opus 5.5" / "Sonnet 5.5". Commit `63b61df` removed the pinned Sonnet version from researcher references elsewhere. | line 9-14 | needs approval: drop the version numbers |
| B3 | `AGENTS.md` | 7.5 KB paid in the parent and every sub-agent. Only lines 1-21, 57-62 and 68-74 are needed everywhere. | see B1 | needs approval (same change as B1) |
| B4 | `AGENTS.md:45-53` | Procedure sits at the "every session" layer but belongs in skills (builder-only parts) or `docs/process/README.md`. No MCP server is used where a skill would do (no `.mcp.json`). | file list | needs approval (same change as B1) |
| C1 | `.claude/skills/*` | Skills are 24-47 lines, project-specific, non-overlapping. Usage and cost not measured (`/skill-doctor` is interactive). `kine-plan-all` may already be spent: Phases 0-1 are done per the git history, but this was not confirmed. | `wc -l`; commit history | skipped (needs `/skill-doctor` output) |
| C2 | `AGENTS.md:54`, `kine-task:34`, `kine-verify-slice:26`, `.githooks/commit-msg` | "Conventional Commit, no AI attribution" is written in four places and enforced by the hook and `guard.sh` G7. Prose copies add cost and no safety. | listed lines | needs approval: keep the hook plus one sentence |
| D1 | `.claude/settings.json`, `~/.claude/settings.json` | No `permissions.deny` and no blocking hook at project or user level. "Push only when the human asks" (`AGENTS.md:49`) and "provider keys never in the renderer, logs, project files or events" (`:73`) rely on prose plus `guard.sh` G6 (source scan only). Commit rules and config protection are enforced by `.githooks/commit-msg` and `guard.sh` G7/G8. | `settings.json` has only `model`, `enabledPlugins`; user file has hooks but no `permissions` | needs approval: deny rules listed in section 4 |
| D2 | `.claude/` (first-party), `superpowers@claude-plugins-official` 7.0.2 | No instructions to send data, read secrets or run downloads in `.claude/`. Grep of the superpowers plugin cache for `curl`, `wget`, `base64`, `eval(`: only tests, a WebSocket key helper, and a documented GitHub issues lookup (`skills/diagnosing-superpowers/references/github-issues.md:17`). Other installed plugins were not scanned. | grep output | none |
| E1 | `kine-task/SKILL.md:10-26`, `kine-build-slice/SKILL.md:22-37` | Skills are step-by-step procedures. Most is project process the model cannot infer (waves, ledger, worktree lifecycle). Pre-flight (`kine-task:10-16`) is a procedure for older models; a Goal / Constraints / Done-when brief might do. | text | needs approval: trial a shortened `kine-task` against the eval set |
| E2 | `.claude/` | No example-copying prompts found. | read all agent and skill files | none |
| F1 | `kine-task/SKILL.md:28-30`, `kine-verify-slice/SKILL.md:18-30`, `scripts/guard.sh` | Strong: each task has a Test, gates, `guard.sh`, V1-V11 with evidence, UI screenshot diff ≤ 2 % per AGENTS.md. Gap: no check for the agent setup itself until this folder (`tasks.md`). | files cited | fixed: added `evals/agent-setup/tasks.md` (commit `802719d`) |
| G1 | `kine-plan-all/SKILL.md:20`, `kine-build-slice/SKILL.md:20,43`, `docs/plans/slice-2.md:10` | Fan-out is bounded: planners one per unit, builders capped by `Max parallel` (default 3), with a verified gate between waves. Group B runs five slices at once but is capped at 4 builders group-wide (`docs/plans/group-B.md:11`). The earlier "up to 15" estimate in the first draft of this report was wrong. | text | none (cap confirmed) |

## 3. Surviving sub-agents

| Agent | A2 case | Owned scope | Tools | Model |
|---|---|---|---|---|
| `kine-planner` | 2: parallel, disposable, one clean context per unit | its one `docs/plans/slice-<N>.md` | Read, Write, Edit, Glob, Grep, Bash, Skill | opus |
| `kine-builder` | 2 (parallel in a wave, own worktree, disjoint Owns); 1 (code context stays out of the parent) | the task's Owns list | Read, Write, Edit, Bash, Glob, Grep, Skill | sonnet |
| `kine-reviewer` | reviewer exception: sees only the diff | none (read-only) | Read, Grep, Glob, Bash | sonnet |
| `kine-verifier` | reviewer exception: independent end-of-slice check | none (read-only) | Read, Grep, Glob, Bash | opus |
| `kine-researcher` | 1 (only the answer matters) and 3 (only agent with web tools) | none; writes one findings file | Read, Write, WebFetch, WebSearch, Grep, Glob | sonnet |

Weakest case: `kine-builder` on single-task waves (no parallelism, so only case 1).

## 4. Needs Approval

1. **Deny rules** for `.claude/settings.json` (not applied; permission changes):
   `Read(./.env)`, `Read(./.env.*)`, `Bash(rm -rf:*)`, `Bash(git push:*)` (AGENTS.md:49 says push only on request), `Bash(git reset --hard:*)`. A `PreToolUse` hook is needed for anything a deny rule cannot express, for example "no key material in logs".
2. **AGENTS.md trim** (B1, B2, B3, B4, C2): cut `:23-55` to a pointer, fix `:54` and `:20`. Re-run E1-E10 twice before and after.
3. **Skip the reviewer on `Review: light` tasks** (A4). Re-run E1-E10 twice before and after; revert on any pass → fail.
4. **Just-in-time planning for one slice** (A1). This is the largest change and the only one with a real chance of cutting cost sharply. Trial on one slice, not all.
5. **Agent edits** (A6, A7): skill allowlist line on builder and planner; "parent confirms each reviewer finding" in `kine-build-slice`.
6. **Group B cap** (G1): confirm the value.
7. **No suspicious third-party content found.**

## 5. Regressions reverted

None: no structural change was attempted.

## 6. Re-audit trigger

Re-run this directive when a new model ships, when `.claude/agents/` or `.claude/skills/` gains a file, or when `AGENTS.md` grows past about 90 lines.

## Not run

`/context`, `/doctor`, `/usage`, `/skill-doctor` (interactive commands, unavailable here); all ten evals, twice each; usage and cost figures for any task.

## Applied (2026-11-30)

Originals of every changed file are in `.claude/_archive/2026-11-30/`; restore by copying back or `git revert <commit>`.

| ID | Change | Commit subject |
|---|---|---|
| D1 | `permissions.deny`: `.env`, `.env.*`, `rm -rf`, force push. `ask`: `git push`, `git reset --hard` (push stays possible on the human's request) | `chore(claude): add deny and ask rules for irreversible actions` |
| B1, B3, B4, B2 (`:20`, `:54`) | `AGENTS.md` 74 → 51 lines; agent and Superpowers tables replaced by pointers; Foundation ∥ spikes added to the concurrency exception; `pnpm verify` hedge removed | `docs(agents): trim AGENTS.md …` |
| B2, C2 | `kine-task`: stale hedge and duplicate attribution rule removed | `docs(skills): drop stale pnpm verify hedge …` |
| A6, A7, B2 | Builder and planner skill allowlist line; builder ownership line; parent confirms reviewer findings before a fix loop; pinned model versions dropped from `docs/process/README.md` | `docs(process): restrict builder and planner skills …` (four edits in one commit, not one each) |

Not applied: **A1** (just-in-time planning trial) and **A4** (skip the reviewer on light tasks). Both need the eval baseline first, and A4 removes an independent check. The `kine-task` shortening (E1) and the double "builders never browse the web" sentence in `kine-external-facts` were also left.

Checks run after the changes: `bash scripts/guard.sh` (see below). `pnpm verify` was not run: only docs, skills and settings changed. No evals were run.
