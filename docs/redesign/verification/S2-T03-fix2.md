# Verification: S2-T03 fix, attempt 2 (`3b7626d`)

- Commit: `3b7626d` "test(desktop): select the sheet node before editing it under W8 stacking (S2-T03)", on top of `49144ba` (S2-T03) and `ba83c89` (its first verification record).
- The verifier worktree ran `git reset --hard 3b7626d`, then `pnpm install --frozen-lockfile` (exit 0), then `KINE_TEST_MODE=1 pnpm --filter @kine/desktop build` (exit 0, better-sqlite3 rebuilt).
- Task row: `docs/redesign/PLAN.final.md:159-169`. Test rule: `PLAN.final.md:41`.
- Diff `49144ba..3b7626d`: product code is unchanged. The commit adds 7 lines to `apps/desktop/e2e/sheet-node.spec.ts` (`:122-127`). The other changes in the range are docs only (`LEDGER.md`, `verification/S2-T03.md`).

## Gates (run by the verifier)

| Check | Command | Result |
|---|---|---|
| Full e2e suite | `cd apps/desktop && FIXTURE_PORT=5219 KINE_TEST_MODE=1 npx playwright test --reporter=line` | exit 0. **52 passed, 8 skipped, 0 failed** (4.4 min). `sheet-node.spec.ts:84` passed. The skips depend on the environment and were already there: `packaged.spec.ts` (needs `KINE_PACKAGED_APP`), `media.spec.ts` (needs `KINE_FFMPEG_DIR`), and `onboarding-cli.spec.ts:166` (a real claude is installed) |
| Root cause of the regression | Ran the `49144ba` version of the spec as a temporary file (`e2e/zz-old-sheet.spec.ts`, deleted afterwards) against this build, with `--retries=0` | 1 failed. Playwright reports `react-flow__node-sheet … (second sheet node) subtree intercepts pointer events` on "Save fields". This confirms the builder's diagnosis: the second sheet node covers Esme's lower half |
| Standard gates | `TURBO_FORCE=true pnpm verify` | exit 0. `Tasks: 10 successful, 10 total`, `Cached: 0 cached, 10 total`, `guards: PASS` |
| Lint | part of verify | 0 errors, 1 warning (the accepted baseline warning, `media-protocol.ts:78`) |
| Unit tests | part of verify | core 1325 passed / 13 skipped, desktop 342 passed, schema 187 passed. These match the S2-T03 verification |
| Working tree after the runs | `git status --short` | clean (only this report is added) |

## Judgment: is this a valid spec update, a weakened test, or a hidden product bug?

**A valid spec update. Nothing was weakened.**

- **Assertions.** Every original assertion stays, unchanged and in its original order. The commit adds one user action (a click on the "Esme" title in the node header) and two new assertions: exactly one sheet node is `.selected`, and that node is Esme. Nothing was deleted, skipped, given a longer timeout, or switched to `force: true`. This meets `PLAN.final.md:41`.
- **The added action is something a user does.** React Flow raises the selected node, which is the default behavior with `elevateNodesOnSelect`. The click lands on the node title (`NodeFrame` title, `SheetNode.tsx:76`), which has no handler of its own, so later steps are unaffected. Esme stays selected through "Add look" and the Lock dialog, and the relaunch half of the spec does not depend on it.
- **The layout is what the plan asks for.** `SHEET_NODE_H = 310` and the stacking formula are fixed by the row (`PLAN.final.md:166`) and pinned by `layout-constants.test.ts`. Making sheet nodes shorter or spacing them differently to dodge the overlap would break W8 and the row.
- **The overlap is a known interim state, not a hidden bug a user would see.**
  - Today's sheet node body (the fields form plus look rows) renders only under the dev flag `dev.flags.characters`. With the flag off, the bodies are empty (`sheet-node.spec.ts:100-103`), so no overlap occurs.
  - S2-T17 removes the flag and redraws the node to the 310 px reference (`PLAN.final.md:421-428`). S2-T17 also already owns the rewrite of this spec (`:423`, `:992`).
  - The overlap is therefore limited to a dev-flag surface that is temporary and already scheduled for replacement.

## Deviations and notes (not blocking)

1. **The commit edits a file outside the row's Files list.** `sheet-node.spec.ts` is not in S2-T03's Files list, and `PLAN.final.md:992` assigns this spec only to S2-T06, S2-T15, S2-T17 and S4-T01. Without this edit the task cannot stay green under its own required layout, and the edit is the smallest one that works. The parent should record it as a ruling in `LEDGER.md`.
2. **Forward risk for S2-T17.** Its acceptance checks region diffs at the reference size, but nothing asserts that live sheet nodes do not overlap. A live node can grow past 310 px: a node with many looks or variant chips, or one showing both the "Verified for Seedance" and "Voice reference" lines. In that case the overlap stays in the shipped product. Suggestion for S2-T17's verification:
   - Assert that adjacent sheet nodes' bounding boxes do not intersect on the live-seeded canvas.
   - When S2-T17 rewrites the spec, drop the select-first step from `sheet-node.spec.ts:122-127` so the spec would catch an overlap again.
3. The `test-results/ui/sheet-node.png` screenshot is taken at a zoom where the nodes show only their headers. It shows Esme selected and the two sheets stacked in one column, and it does not show the overlap.

RESULT: PASS
