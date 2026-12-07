# UI kit runbook

Same as `docs/film-workflow/RUNBOOK.md` (run rows, stops, `--answer`, `--finish`, `--close`, card format, owner test rules), with this plan's directory.

```
bash scripts/plan-run.sh P0-T01
```

P0 has no slice close: the owner opens the spike screenshots (`out/gate/P0-T01/`) or `pnpm fixtures` → `?fixture=ui-kit-spike`, and records go or no-go in `DECISIONS.md`. On go: `bash scripts/plan-run.sh --cut U0`.

Slice close (U0 onward): `bash scripts/plan-run.sh --close <slice>`. The verifier's PASS closes the slice; no owner screenshot stop (DL-125). Design findings become fix rows in the same slice. Passing shots become the screens' rows in `apps/desktop/tests/visual/baseline.tsv`. Then the next slice is cut and run at once.

### Verifier design check at slice close (DL-125)

1. Take full-page shots (`node docs/kine-system-design-handoff/scripts/shot.mjs`) of every fixture the slice touched, dark and light, into `out/gate/<slice>/`.
2. Judge them against the kit design system: component look, spacing and states as in `apps/desktop/src/renderer/ui/kit/` and the React Aria starter. One accent and one selected-state treatment throughout, with clear primary, secondary, quiet and disabled buttons.
3. Judge them against `.claude/skills/apple-design/SKILL.md` (Lenses 1, 2 and 4) and `.claude/skills/native-feel/references/06-native-conventions.md`.
4. DL-128: a finding fails the close only if it is a blocker: a red gate, a card acceptance line not met, spec drift, a Lens 1 accessibility failure, or an overlay without a surface. Fix list and RESULT: FAIL for blockers only. Every other finding goes to `docs/ui-kit/verification/<slice>.advisory.md` (rule number, screen, measured value) and U10 works through those files. A slice with no blocker is RESULT: PASS.
