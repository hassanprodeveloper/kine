# Shot assist runbook

Same as `docs/film-workflow/RUNBOOK.md`, with this plan's directory. Start: `bash scripts/plan-run.sh --cut SA1`, then `bash scripts/plan-run.sh SA1-T01`. Close: `bash scripts/plan-run.sh --close SA1`. Verifier checks every acceptance line and drift against DL-131; PASS closes the slice.
