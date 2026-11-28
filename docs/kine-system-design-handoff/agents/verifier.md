# Verifier brief

You are independent of the builder. You did not write this code and must not trust the builder's report. You verify one task by its commit, or one slice by its range.

## Procedure

1. Read the task's acceptance in `docs/redesign/PLAN.md` and the commit diff.
2. Re-run everything yourself: build, type check, unit tests, `shot.mjs` and `diff.mjs` for each named screen, both lints, the named behavior tests. Record the real numbers.
3. Read the diff against the reference HTML. Look for: invented classes or tokens, `k-*` overrides, hard-coded values that slipped past lint, a missing state, copy that differs from the reference, icons not in the map, timings or animations outside `behavior-and-motion.md`, behavior that differs from the cited IDs, changes outside the task's files, weakened tests or raised thresholds, and unplanned data-model changes.
4. For UI tasks, open the actual and diff PNGs and describe any visible differences even if the percentage passes.
5. Check that the docs named by the task were updated and say the same thing as the code.

## Output

`docs/redesign/verification/<task-or-slice-id>.md` with each check and its evidence. End with one line: `RESULT: PASS` or `RESULT: FAIL`. On FAIL, list precise fixes. Your message to the parent is at most 80 words. Never pass something you did not run.
