# Baseline

**Status: not run.** No task in `tasks.md` has been executed on the current setup. No pass rate, time or token figure exists yet, and none is estimated here.

## Why

- E1–E6 each need a full planner → builder → reviewer cycle on the Opus parent. Two runs of ten tasks is many hours of agent time and a large share of a usage window. That spend needs the owner's go-ahead.
- `/context`, `/doctor` and `/usage` are slash commands for an interactive session. This session is non-interactive, so they were not run. Baseline context % is therefore unrecorded.

## What is recorded instead

| Item | Value | Evidence |
|---|---|---|
| Custom agents | 5 | `.claude/agents/*.md` |
| Project skills | 7 (252 lines total) | `.claude/skills/*/SKILL.md` |
| `AGENTS.md` | 74 lines, 7495 bytes, loaded every session | `AGENTS.md`; `CLAUDE.md` is one line (`@AGENTS.md`) |
| Slash commands, `.mcp.json`, nested `CLAUDE.md`, `.cursorrules`, copilot file | none | `find` over the repo |
| `.claude/settings.json` | `model` and `enabledPlugins` only: no `permissions`, no hooks | `.claude/settings.json` |
| Plan files | 13 files, 6534 lines | `wc -l docs/plans/*.md` |
| `bash scripts/guard.sh` | `guards: PASS` | run 2026-11-30 on this branch |

## To record the baseline

In an interactive session on `main`'s current setup: run `/context` in a fresh session, `/doctor`, `/usage`, then run E1–E10 twice each and fill a results table here.
