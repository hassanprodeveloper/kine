# Verification: S2-T16 Script node, attempt 3

- Commit: `86364f9` (parent `dc3d01e` = attempt 2, on `abcf4cd` hotfix, on `16cc87b` attempt 1). Branch: `worktree-agent-a54e3ee470e321061`.
- Setup: `git reset --hard 86364f9`; `pnpm install --frozen-lockfile` exit 0.
- Row: S2-T16 in `PLAN.final.md` (`feature/app-design-system-update`, lines 511-542), Build amendment 3: Open inert (U28), whole text in the 240 px box, A-18 bold before and after approval.
- Prior FAIL: `docs/redesign/verification/S2-T16-attempt2.md` (commit `9846978`). Fix list: (1) bold runs before approval plus a unit test; (2) `13-ui.md` Script row.
- Fixture server `FIXTURE_PORT=5245`: I started it and stopped it (my own background task only). Electron not launched; e2e not run.

## Gates

| Check | Command | Result |
|---|---|---|
| Standard gates | `pnpm verify` (turbo cache) | exit 0. `Tasks: 10 successful, 10 total`, 10 cached. `guards: PASS` |
| Lints | part of verify | 0 errors, 1 warning (baseline `media-protocol.ts:78`). `token lint: clean`, `motion lint: clean` |
| Unit tests | part of verify | schema 187 passed. core 1328 passed, 13 skipped. desktop 361 passed in 40 files (360 at attempt 2, +1 new test) |
| Unit tests, uncached re-run | `npx vitest run src/renderer/nodes/ScriptNode.test.tsx src/renderer/nodes/script` | 2 files, 26 tests passed |
| Fixture behavior specs | — | **Not run (owner rule).** The coordinator's later rule skips every Playwright spec. Before that rule arrived, one run had already finished: `FIXTURE_PORT=5245 pnpm behavior <31 fixture files>` exit 0, `Running 45 tests`, `45 passed`. That run is recorded here but is not used for the verdict |
| C7 live LOD fixture spec | — | Pending S2-T10d: `C7-live-lod-script-scenes.fixture.spec.ts` does not exist at `86364f9`. Not run (owner rule) |
| e2e | — | Not run (§3 e2e-skip rule, owner rule) |

## Visual: canvas-full-pipeline

| Measure | Result |
|---|---|
| Static full screen | 0.14 % (7666 px), equal to baseline |
| Static Script region `k-node--script.0 440 80 340 334`, unmasked | 0.35 % (399 px), equal to `baseline.md`, so not raised |
| Static Script region, Duplicate mask `524,375,177,28` (Q3) | 0.22 % (248 px) |
| Live-seeded full screen | 5.40 % (printed only; the reference has no app chrome) |
| **Live-node-box gate (`regions.sh -l`)** | **Pending S2-T10c.** `measure-regions.mjs` has no `--live` option at `86364f9`. Recorded as pending, not failed |
| Informational: live box measured by selector in headless Chromium | box `840,349,340,334`, viewport `matrix(1,0,0,1,220,305)`, **dx dy = 400 269**. Unmasked 1.16 % (1318 px). Masked 0.84 % (953 px), with the Duplicate mask moved to `924,644,177,28` |

The PNGs (`out/visual/liveS.{ref,act}.png`) match on the header, the Approved badge, the `k-doc` with bold "INT. FERRY DECK - DAWN" and "MARA", the lock note and Open. Two differences remain: the seed counts (6 scenes / 2 characters / 1 location, against 64 / 6 / 14) and the masked Duplicate button.

## Acceptance and the prior fix list

1. **Fix 1, A-18 bold before approval: PASS.**
   - In `ScriptNode.tsx`, the pre-approval preview now renders `previewRuns(shown.text)` as `<b>` runs and plain React text. There is no `dangerouslySetInnerHTML` (grep). The fallback `'Loading…'` is kept, and the wrapper is unchanged (`.preview nodrag nowheel`).
   - A new unit test (`ScriptNode.test.tsx:127`) uses `approval: 'none'` and asserts `<b>INT. DECK - DAWN</b>`, `<b>MARA</b>` and `line 30`. It passes.
2. **Fix 2, `13-ui.md:76`: PASS.**
   - The row now lists the pre-approval actions Paste ("Save script"), "Paste new", Edit and Approve.
   - It says sluglines and cues are bold before approval too.
   - It also says: the whole text in the 240 px box before and after approval; no excerpt; the lock note; Open drawn and inert; Duplicate hidden until Q3; Generate dropped.
3. **Open is inert (U28): PASS.**
   - Live DOM: one button, "Open", with `aria-expanded` null.
   - Clicking it in headless Chromium left the preview `innerHTML` unchanged, and `__kineFixtureCommands` stayed `[]`.
   - `ScriptNodeView` keeps its existing optional `onOpen` from `615f9ee`; the live node passes none.
4. **Whole text in the 240 px box: PASS.**
   - Live wrapper: `_preview_* nodrag nowheel`, `max-height:240px`, `overflow:auto`, height 134 px.
   - The 30-line unit test passes for both `none` and `locked`.
5. Approved node read-only; pre-approval picker, Save script, Edit, Paste new and Approve as today: PASS (unit tests unchanged and passing).
6. Files: the commit touches only `ScriptNode.tsx`, `ScriptNode.test.tsx` and `13-ui.md`, all in the row's list. No data-model or IPC change, and no test was weakened.

## Pending (not builder fixes)

- Live-node-box region gate after S2-T10c (expect about 0.84 % masked at dx dy 400 269).
- C7 live fixture spec after S2-T10d.

RESULT: PASS
