# EX-F01 review

- Gate: `out/gate/EX-F01/summary.txt` shows PASS (verify ok). The behavior check is skipped because the card has no IDs.
- Scope: the diff touches only `TreatmentDraftDirty.test.tsx` and `EX-F01.report.md`, which are the card's Files. No product code, other tests or config changed.
- Cause fix: `userEvent.setup()` at `TreatmentDraftDirty.test.tsx:~30`. An `afterEach` with `cleanup()` and an awaited `act` flush at lines 19-25. Both are named in the card.
- Evidence: the report quotes the 20 consecutive runs and the loaded full run (`KINE_GATE_MAX_WORKERS=16`) with no Errors line. I did not re-run these, per instructions.
- UI: no renderer or CSS change, so no shots, DUX rows, copy or shared-component impact. No behavior specs are affected.
- Advisory: the test imports `valid` from `./TreatmentForm.test`. This is old and outside the card. The report's 20-run claim is a summary, not pasted output; it is acceptable.
- `probe.txt` and `DESIGN-CHECKS.md` do not exist. They are not needed for a test-only change (plan gap, no failure).

RESULT: PASS
