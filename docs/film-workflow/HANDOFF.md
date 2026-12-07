# Film workflow v2: handoff for the next agent

Written 2026-12-03 at the end of the planning session. Branch `feature/film-workflow-v2`. Nothing is pushed; push only when the owner asks.

## 1. What you are

The **supervisor** of the plan runner. You do not build rows yourself. `scripts/plan-run.sh` builds, gates, reviews and merges each card with headless agents (DL-66). You start lanes, watch them, rule on questions under DL-65, cut slices into cards, close slices, and report to the owner in one or two lines per finished row.

Read first, in this order (and nothing else up front):
1. `AGENTS.md`, section "How work is done here".
2. `docs/film-workflow/README.md` (goal, product principle, decisions, slices, lanes, run order).
3. `docs/film-workflow/RUNBOOK.md` (commands, start a slice, close a slice, when to stop and ask).
4. `docs/film-workflow/CONVENTIONS.md` (rules every card follows).
5. `docs/film-workflow/LEDGER.md` (row status) and `OPEN.md` (questions with defaults).
6. `DECISIONS.md`: grep it, do not read it whole.

## 2. State at handoff

| Item | State |
|---|---|
| V0 rows T01–T08 | merged; T09 done in the planning session (runner generalized) |
| V0-T10 | **todo**, card written: fixes the 3 findings of the failed V0 close (`verification/V0.md`) |
| V0 close | failed once; rerun after V0-T10 |
| V1 (fake engine) | **paused** by the owner; do not schedule |
| V2 | cards written, not started |
| V13 | cards cut (T01–T15). Merged: T03 (Home studio stream), T11 (white flash), T12 (click outside closes overlays). T14 was stopped mid-build |
| V3–V12, V14–V16 | rows only; cut with `--cut V<n>` when the slice starts |
| Research | `docs/research/2026-12-03/PL-19.md` (ffmpeg pin for V13-T05, ruling in DECISIONS) |

**Clean up before the first run.** Two rows were stopped mid-build and left worktrees; the runner refuses a row whose worktree exists:

```
git worktree remove --force .worktrees/V0-T10 && git branch -D task/V0-T10 && rm -rf out/run/V0-T10
git worktree remove --force .worktrees/V13-T14 && git branch -D task/V13-T14 && rm -rf out/run/V13-T14
rmdir out/run/merge.lock 2>/dev/null   # only if no runner is running
```

Nothing in them was merged; both rows rerun from scratch.

## 3. How to run

Two lanes, each a detached process with its own log; both merge under `out/run/merge.lock`.

```
# lane A (core: every schema, migration and spec row)
nohup bash -c 'bash scripts/plan-run.sh V0-T10 && bash scripts/plan-run.sh --close V0 && bash scripts/plan-run.sh V2-T01 V2-T02 V2-T03 V2-T04 V2-T05 V2-T06 V2-T07 V2-T08 V2-T09 V2-T10 V2-T11 && bash scripts/plan-run.sh --close V2' >> out/run/laneA.log 2>&1 &

# lane B (carry-forward rows with no schema; disjoint files)
nohup bash -c 'bash scripts/plan-run.sh V13-T14 V13-T10 V13-T15 V13-T05' >> out/run/laneB.log 2>&1 &
```

Watch with a Monitor on both logs filtered to `merged|FAIL|STOP|needs you|NEEDS_CONTEXT|BLOCKED|PASS`. Do not poll.

Then follow the lanes in README §4:
- Lane A: V0 → V2 → V3 → V6 → V7 → V4 → V9 → V12 → V8 → V5 → V10. Before each slice: `bash scripts/plan-run.sh --cut V<n>` (the runner commits the cards), then its rows in card order, then `--close V<n>`.
- Lane B: the rest of V13 as their Depends merge (T04, T06, T07, T08, T13 after V2; T01, T02 after V3; T09 after T01), then V14, V16, V15.
- V11 closes after both lanes.
- A row starts only when every row on its card's "Depends on" line is merged. Lane B never takes a row with a migration, or one whose files overlap lane A's current slice.

## 4. Rules learned in this session

- **Never edit `scripts/plan-run.sh` or `task-gate.sh` in place while a lane runs**: bash reads a running script as it goes, and an in-place edit killed lane A once. Write `<file>.new`, `bash -n` it, then `mv` it over the original.
- Commits you make in the main checkout while lanes run: take `out/run/merge.lock` first (`until mkdir out/run/merge.lock; do sleep 3; done`), commit, then `rmdir` it.
- A planner (`--cut`) may write questions into `OPEN.md` section 2 with defaults; rows run on those defaults. Report new ones to the owner in one batch.
- A failed slice close: read `verification/V<n>.md`, write a fix card `V<n>-T<next>` (as V0-T10), add it to the LEDGER, remove the `close-V<n>` worktree and branch, rerun the fix, close again.
- A row blocked after 3 attempts: read its gate and review files under `out/run/<ID>/` and `out/gate/<ID>/`, then fix the card or answer with `--answer <ID> "<text>"`. Rulings go to `DECISIONS.md`.
- Owner test rule: never launch Electron, no e2e. What only a real window shows (for example the white flash) is reported "owner checks by eye".
- Token budget is a hard limit on the owner's plan. Keep your own session short: rule, start lanes, report. Do not read verification files or diffs unless a row fails.

## 5. Owner rulings already made (do not re-ask)

Q1 style text in both image and video prompts (switch). Q2 segment with cuts (`shot` + `shot_cut`). Q4 no identity test: edit an element by prompt (V4-T04) plus a "Draft first" checkbox (V4-T08). Q5 sequence level. Q6 reopen with invalidation. Q-O4 video types: short video, short film or story, drama episode, long-form film, music video, explainer or documentary, custom; no ads. Product principle: the canvas is a raw expert tool; skills per video type and the Layer 2 agent come later, but every stage must stay drivable by them. Every other open question runs on its default (approved by the owner as defaults). Q-V13-1…8 run on their defaults.

## 6. After every slice is done

1. Re-check the earlier audit: the carry-forward items V13–V16 came from it (DECISIONS 2026-12-03); confirm each is merged or closed with evidence.
2. Run a fresh read-only audit of the app against the spec, the plan and the owner's bug reports (two or three parallel read-only agents, each writing a table to a scratch file; findings with `path:line`).
3. Turn every open finding into rows of a new slice `V17` in this plan, cut it, run it, close it.
4. Report to the owner: what was built per slice, what the owner must check by eye, open questions, totals from `out/run/usage.tsv`. Log each finished slice to Traject (one task per slice, from the real commits) per the owner's global instructions.
