# Spike: warm session vs replay (FB0-T02)

## Purpose
Measure on the owner's own Claude Code the facts spec 18 §4.7 items 1–4 need, and close UV-FB-1 and UV-FB-2 (§8): do resumed turns with a per-turn `--json-schema` still return `structured_output`, which cache lifetime the CLI reports (1 h or 5 min), what a warm session saves against replaying the pack, and whether a model switch on one turn (`--model sonnet`) keeps the session. Until the result is recorded, warm mode stays off (FB-R4).

## Command
```
bash scripts/spikes/film-brain-warm.sh <out-dir> [--dry-run] [--record <fixtures-dir>]
```
`<out-dir>` must be outside the repo. Try `--dry-run` first: it prints the 15 planned command lines and runs nothing. For the live run add `--record packages/core/src/llm/backends/claude-cli/__fixtures__/warm`. The binary is `${CLAUDE_BIN:-claude}`.

## Cost
15 live calls on `opus` (one on `sonnet`), effort `medium`, text only, no tools: (a) 5 replay calls, (b) 5 session calls, (c) 5 session calls with a model switch on turn 03. Each call carries a ~1K-word context pack. The table prints `total_cost_usd` per call.

## What it does not read
Nothing under the Claude config dir, no credential, no environment dump, no project file. It prints only the table fields and the results block; raw results and stderr go to `<out-dir>`.

## Recording
Paste the printed results block into `docs/film-brain/DECISIONS.md` under "Results recorded by owner-run rows" and fill the `Token cap (est_tokens)` line from the numbers (well under ~367K). If the owner does not run it, the parent appends "FB0-T02: owner has not run it: warm mode stays off" at slice close (A-FB0-T02-1).

## Results
