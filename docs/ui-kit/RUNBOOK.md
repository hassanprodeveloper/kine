# UI kit runbook

Same as `docs/film-workflow/RUNBOOK.md` (run rows, stops, `--answer`, `--finish`, `--close`, card format, owner test rules), with this plan's directory.

```
bash scripts/plan-run.sh P0-T01
```

P0 has no slice close: the owner opens the spike screenshots (`out/gate/P0-T01/`) or `pnpm fixtures` → `?fixture=ui-kit-spike`, and records go or no-go in `DECISIONS.md`. On go: `bash scripts/plan-run.sh --cut R0`.

Slice close for R1 onward: the owner approves the screenshots the verifier lists; approved shots become the screens' rows in `apps/desktop/tests/visual/baseline.tsv` (DL-124 (4)).
