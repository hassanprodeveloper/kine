# Evaluation harness

`bash tooling/eval/run.sh prepare <config.json>` writes one project folder per case × setting under `outDir` plus `plan.md`; open them in the app, generate and review the takes yourself.
`bash tooling/eval/run.sh collect <config.json>` reads the reviewed takes back into `results.md`; a cell with no reviewed take reads `not run`.
`bash tooling/eval/run.sh ci tooling/eval/ci.config.json` runs both on a temp dir with no provider and no key. See `docs/film-workflow/OPEN.md` Q-V10-1.
