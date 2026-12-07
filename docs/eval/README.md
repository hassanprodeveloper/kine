# Evaluation: real run procedure

The harness (`packages/core/src/eval/`, spec 14 §11) prepares one project folder per case × setting. You generate, review and check the takes in Kine; the harness never calls a provider and never reads a key. Only you spend credits.

1. **Write a run config** (for example `docs/eval/run.config.json`, not committed with prices you have not sourced). Fields: `mode: "real"`, `outDir`, `videoModelId`, `imageModelId`, `takesPerCell` (default 2), `cap {amount, unit}`, and `prices {<modelId>: {amount, unit, source}}` with an https `source` for each model. Prices are yours to supply; Kine ships none. Optional `cases` and `settings` narrow the run. `tooling/eval/ci.config.json` shows the shape.
2. **Prepare.** `bash tooling/eval/run.sh prepare <config.json> --confirm <quote>`. Without `--confirm` it prints the quote and refuses. It also refuses on a missing price, mixed units, a quote over the cap, or a `--confirm` that is not the quote. It writes the cell folders and `<outDir>/plan.md`.
3. **Import each cell folder** in Kine (`project.import`).
4. **Per cell, in this order:**
   1. Generate and lock the look sheets (`sheet.generate`, then `look.lock`). Only cells whose setting puts style in asset images use the style in them; lock the sheets in every cell so the cells match.
   2. Press Generate on the shot `takesPerCell` times (`card.generate`).
   3. On each take press Review (`take.review`) and Run checks (`take.runQc`).
5. **Collect.** `bash tooling/eval/run.sh collect <config.json>` writes `<outDir>/results.md`. A cell with no reviewed take reads `not run`.
6. **Report.** Copy `docs/eval/REPORT-TEMPLATE.md` to `docs/eval/<YYYY-MM-DD>-report.md`, paste `results.md` into it, watch the takes yourself, and fill in one decision per hypothesis.

A changed default is a `kine-spec-change` with a new DL row, never a code edit alone. H2 cannot be measured until Generate sends character refs (Q-V7-9, Q-V10-5).
