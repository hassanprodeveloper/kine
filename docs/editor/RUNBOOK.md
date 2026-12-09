# Editor runbook

Same as `docs/film-workflow/RUNBOOK.md` and `docs/ui-kit/RUNBOOK.md` (run rows, stops, `--answer`, `--finish`, `--close`, card format), with this plan's directory. Cut a slice into cards, run its rows, then close it:

```
bash scripts/plan-run.sh --cut E0
bash scripts/plan-run.sh E0-T01
bash scripts/plan-run.sh --close E0
```

Slice close: the Opus verifier runs every gate and acceptance line and checks drift against DL-134. A finished slice is logged to Traject as one task (global rule). The runner reads `docs/process/active-plan`; see Q-E0-1 before running.
