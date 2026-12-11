#### EX-F01 Stop the TreatmentDraftDirty unit test failing under load
- Goal: `apps/desktop/src/renderer/treatment/TreatmentDraftDirty.test.tsx` passes every test but sometimes ends the desktop vitest run with an uncaught `ReferenceError: window is not defined` from react-dom's scheduler (`performWorkUntilDeadline`) after the jsdom environment is torn down. It happens under load (parallel gates) and turns `pnpm verify` red although all tests passed (E3 close 1 advisory 1; E5-T04b re-gate 2026-12-11). Make the file leave no React work scheduled after it ends.
  (1) Find the cause in this file (for example: `userEvent` without `setup()`, a pending `waitFor`, no `cleanup`/unmount, a modal or query promise resolving after the test). Fix it in the test file only: unmount and flush pending work (`cleanup()` in `afterEach`, `await act(async () => {})` or `vi.runAllTimers` as fits), and await every promise the component starts.
  (2) Do not change product code, other tests, or the vitest config. If the cause is not in this file, stop with NEEDS_CONTEXT and report what you found.
- Files: `apps/desktop/src/renderer/treatment/TreatmentDraftDirty.test.tsx`; `docs/editor/verification/EX-F01.report.md`.
- Depends on: none.
- Refs: `docs/editor/verification/E3.advisory.md` item 1.
- IDs: none.
- Data/IPC: none.
- Acceptance: `bash scripts/task-gate.sh EX-F01` is green; `pnpm verify` is green.
  - The report quotes 20 consecutive runs of `pnpm --filter @kine/desktop exec vitest run src/renderer/treatment` with no uncaught error, and one full desktop `vitest run` with `KINE_GATE_MAX_WORKERS` raised to load the machine, with "Errors" absent.
