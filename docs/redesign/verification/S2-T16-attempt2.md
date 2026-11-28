# Verification: S2-T16 Script node, attempt 2

- Commit: `dc3d01e`. Its parent `abcf4cd` is the hidden-test-window hotfix, applied on attempt 1 `16cc87b`. Branch: `worktree-agent-a38c7e40e0c51910e`.
- Setup:
  - `git reset --hard dc3d01e`
  - `pnpm install --frozen-lockfile`: exit 0.
- Row: the S2-T16 row in `PLAN.final.md` (`feature/app-design-system-update`), plus the uncommitted Build amendment 3 in the owner checkout:
  - the S2-T16 "Open and preview ruling"
  - U28 (`:1173`)
  - A-18 (`:1220`)
  - live node regions (`:68-72`)
  - the e2e-skip rule (`:49`)
- Prior FAIL: `docs/redesign/verification/S2-T16.md` (owner checkout).
- Fixture server: `FIXTURE_PORT=5240`. I started it and I stopped it (PIDs 51938/51943/51944/51953/51954 only). Electron was not launched and e2e was not run (owner rule).

## Gates

| Check | Command | Result |
|---|---|---|
| Standard gates | `pnpm verify` (turbo cache) | exit 0. `Tasks: 10 successful, 10 total` (10 cached). `guards: PASS` |
| Lint, including the design lints | part of verify | 0 errors. 1 warning: the baseline `media-protocol.ts:78`. `token lint: clean`, `motion lint: clean` |
| Unit tests | part of verify | schema 187 passed. core 1328 passed, 13 skipped. desktop 360 passed in 40 files |
| Fixture behavior specs | `cd apps/desktop && FIXTURE_PORT=5240 pnpm behavior $(grep -LE "live-app\|launchApp\|_electron\|electron\.launch\|out/main" tests/behavior/*.spec.ts)` | exit 0. **45 passed** (31 files). `C7-level-of-detail`: 2/2 passed |
| C7 live LOD fixture spec (`C7-live-lod-script-scenes.fixture.spec.ts`) | — | **Pending S2-T10d.** The file does not exist at `dc3d01e`. The app-launching `C7-live-lod-script-scenes.spec.ts` was not run (owner rule) |
| e2e | — | Not run (§3 e2e-skip rule) |

## Visual: canvas-full-pipeline

The Script region is `k-node--script.0 440 80 340 334`. The mask is the Duplicate box `524,375,177,28` (A-17, Q3).

| Measure | Result |
|---|---|
| Static, full screen | 0.14 % |
| Static Script region, unmasked / masked | 0.35 % / 0.22 %. The unmasked number equals `baseline.md` (0.35 %), so it is not raised |
| Live-seeded, full screen | 5.40 %. Printed only: the reference artboard has no app chrome (Build amendment 3) |
| Live-seeded Script region at the reference box | 6.67 % / 6.34 %. This measures the viewport offset, not the node |
| **Live-node-box gate (`regions.sh -l`)** | **Pending S2-T10c.** At `dc3d01e`, `measure-regions.mjs --live` and `regions.sh -l` do not exist. Not failed (per the brief) |
| Informational: live box measured by selector | The live box is `840,349,340,334`. Viewport `matrix(1,0,0,1,220,305)`. **dx dy = 400 269.** Unmasked 1.16 %. Masked 0.84 %, with the Duplicate mask moved to `924,644,177,28` |

What the PNGs show (`apps/desktop/out/visual/ownU.{ref,act}.png`):
- These match the reference: the header, the Approved badge, the `k-doc` with bold "INT. FERRY DECK - DAWN" and "MARA", the read-only note with the lock, and Open.
- These differ: the seed counts ("6 scenes / 2 characters / 1 location" against "64 / 6 / 14") and the absent Duplicate button (masked).
- The 7-line seed fits under the cap. The live wrapper is `_preview_* nodrag nowheel`, with `max-height:240px`, `overflow:auto`, and a height of 134 px.

## Acceptance and the prior fix list

1. **Open is inert (U28): PASS.**
   - The `open` prop, `aria-expanded`, the toggle state and the handler are all removed (`ScriptNode.tsx`, `ScriptNodeView.tsx` diff).
   - Live DOM: one button, "Open", with `aria-expanded` null.
   - In headless Chromium, clicking it changed the node markup only by React Flow's `k-node--selected` (the node click). The preview did not change.
   - The unit test asserts that `onOpen` is undefined and that there is no `aria-expanded`.
2. **Preview is the whole text in the 240 px box, before and after approval: PASS.**
   - `ScriptNode.module.css` is restored to `.preview` only.
   - The 30-line unit test passes for `none` and `locked`, wrapper `preview … nodrag nowheel`.
   - `ScriptNodeView` has an optional `previewClass` and no wrapper when it is absent, so the static region is unchanged.
3. **A-18 bold sluglines and cues before approval: FAIL.**
   - A-18 (`PLAN.final.md:1220`) says: "The Script preview bolds upper-case lines … as `<b>` runs … over the whole text in today's 240 px scroll box, **before and after approval**."
   - The row's ruling places the `<b>` runs under "Preview: … before and after approval".
   - The pre-approval branch renders plain text: `ScriptNode.tsx`, the pre-approval preview is `{shown.text ?? 'Loading…'}`, with no `previewRuns`. Attempt 1 bolded it, and this commit removed that.
   - The commit body confirms the change: "Sluglines and cues stay bold on the approved node".
   - No test covers bold before approval.
4. Approved node is read-only: PASS (unit tests). The C7 header-only unit test: PASS.
5. Pre-approval picker, Save script, Edit, Paste new and Approve as today: PASS. The existing unit tests are unchanged, and no test was weakened. The removed Open/excerpt tests were replaced in the same commit by tests of the new behavior.
6. Files: within the row's list (`R/nodes/ScriptNode.tsx`, `.module.css`, `script/preview.*`, `ScriptNodeView.tsx`, tests, `13-ui.md`). No data-model or IPC change. Counts still come from the snapshot.
7. **Docs (`13-ui.md:76`): FAIL (minor).**
   - These are correct: the whole text in a 240 px box before and after approval, no excerpt or toggle, Open inert, Duplicate hidden until Q3, and Generate dropped.
   - The row requires the pre-approval actions "Paste ("Save script"), "Paste new", Edit and Approve". The doc lists only "Paste, Edit, Approve": "Paste new" is missing.
   - The doc says "sluglines and cues bold" only in the approved half. Fix 1 must keep the doc in step.

## Fix list

1. `R/nodes/ScriptNode.tsx`, pre-approval preview: render `previewRuns(shown.text)` as `<b>` runs inside the existing `.preview nodrag nowheel` wrapper, as the approved node does (A-18). Keep plain-text escaping and 'Loading…'. Add a unit test: before approval, an upper-case line renders as `<b>…</b>` and the whole 30-line text is still present.
2. `docs/spec/13-ui.md:76`:
   - List the pre-approval actions as Paste ("Save script"), "Paste new", Edit, Approve.
   - State that sluglines and cues are bold before approval too.
3. Pending, not a builder fix:
   - The live-node-box region gate is judged after S2-T10c merges. The expected value is about 0.84 % masked at dx dy 400 269.
   - The C7 live fixture spec is judged after S2-T10d.

RESULT: FAIL
