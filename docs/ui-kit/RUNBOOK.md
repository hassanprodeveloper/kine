# UI kit runbook

Same as `docs/film-workflow/RUNBOOK.md` (run rows, stops, `--answer`, `--finish`, `--close`, card format, owner test rules), with this plan's directory.

```
bash scripts/plan-run.sh P0-T01
```

P0 has no slice close: the owner opens the spike screenshots (`out/gate/P0-T01/`) or `pnpm fixtures` → `?fixture=ui-kit-spike`, and records go or no-go in `DECISIONS.md`. On go: `bash scripts/plan-run.sh --cut U0`.

Slice close (U0 onward): `bash scripts/plan-run.sh --close <slice>`. The verifier's PASS closes the slice; no owner screenshot stop (DL-125). Design findings become fix rows in the same slice. Passing shots become the screens' rows in `apps/desktop/tests/visual/baseline.tsv`. Then the next slice is cut and run at once.
