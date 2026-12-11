# EX-F01 report

Understanding: the file used `userEvent.click` without `setup()` and never unmounted (no vitest globals, so RTL does not auto-clean). Fix in the test file only: `userEvent.setup()`, and `afterEach` with `cleanup()` plus an awaited `act` flush.

Evidence:
- 20 consecutive `pnpm --filter @kine/desktop exec vitest run src/renderer/treatment`: each "Tests 21 passed (21)", no Errors/Unhandled lines.
- Full desktop `vitest run` with `KINE_GATE_MAX_WORKERS=16` (the gate maps it to `VITEST_MAX_WORKERS`): "Tests 1851 passed | 1 skipped (1852)", no "Errors" line.
- No UI change; no design contract or shots apply.
