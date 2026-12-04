# Evaluation harness

`bash tooling/eval/run.sh prepare <config.json>` writes one project folder per case × setting under `outDir` plus `plan.md`; open them in the app, generate and review the takes yourself.
`bash tooling/eval/run.sh collect <config.json>` reads the reviewed takes back into `results.md`; a cell with no reviewed take reads `not run`.
`bash tooling/eval/run.sh ci tooling/eval/ci.config.json` runs both on a temp dir with no provider and no key. See `docs/film-workflow/OPEN.md` Q-V10-1 and the real-run procedure in `docs/eval/README.md`.

Budget: the config carries `cap` and a `prices` entry (amount, unit, https source) per model, supplied by you; Kine ships no prices. `prepare` prints the quote and refuses, writing nothing, on a missing price, mixed units, a quote over the cap, or a missing/wrong `--confirm`: `bash tooling/eval/run.sh prepare <config.json> --confirm <quote>`. Quote = video takes per cell plus one look-sheet take per case subject for cells whose setting puts style in asset images.
