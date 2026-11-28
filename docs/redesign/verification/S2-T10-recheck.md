# Re-verification: S2-T10 Project screen layout host (under Build amendment 2)

- Commit judged: `615f9ee`. Tree used: `4bbec14` (S2-T10 + hidden-window hotfix `a3b5b2a` + S2-T10b). `git diff 615f9ee a3b5b2a` touches only `src/main/index.ts`, `src/main/test-window*.ts` and `e2e/smoke.spec.ts` (window `show:false` in test builds); S2-T10b touches only test/visual tooling and the G6 spec. No renderer code differs from `615f9ee`, so the live screen judged is S2-T10's.
- Previous report: `docs/redesign/verification/S2-T10.md` (on `feature/app-design-system-update`), RESULT: FAIL on one criterion only — live-seeded title bar 2.58 % (Ruling 1, plan gap).
- New rule: PLAN.final §3 tab-strip mask (Build amendment 2) and S2-T10's amended acceptance (line 343): the title bar is measured with the tab-strip mask; S2-T10 is judged on the box `410,0,340,44`, which S2-T10b's test proves equals the measured `regions/canvas-app-view.masks.txt`.

## Gates (re-run by the verifier on `4bbec14`)

Same runs as `S2-T10b.md`: uncached verify exit 0 (`Cached: 0 cached, 10 total`, guards PASS, 1 baseline lint warning); desktop 352 / core 1328+13 skipped / schema 187 unit tests pass; behavior 59 passed (G6 live, M8 live, M8 live-seeded pass); e2e 51/8/1 with `shot-card.spec.ts:174` passing 3/3 alone (load flake) = 52/8/0 baseline; region test 6/6.

## Region checks (live-seeded `canvas-app-view`, `FIXTURE_PORT=5234`)

`shot.mjs "http://localhost:5234/?fixture=canvas-app-view&source=live" out/cav.live.png 1440 900`; full screen 6.48 % (not gated, same as before). Static `?fixture=canvas-app-view` full screen 0.40 % (unchanged from baseline).

`bash tests/visual/regions.sh <ref> out/cav.live.png cavlm -m tests/visual/regions/canvas-app-view.masks.txt <regions>` (mask file contents: `tabstrip 410 0 340 44`):

| Region | Box | With `-m` | Without mask | ≤ 2 % |
|---|---|---|---|---|
| Title bar | 0 0 1440 44 | **0.61 %** (386 px) | 2.58 % (1636 px) | yes |
| Status bar | 0 872 1440 28 | 1.87 % (755 px) | 1.87 % | yes |
| Outline head | 0 44 240 84 | 0.43 % | 0.43 % | yes |
| Outline right border | 236 44 8 828 | 0.44 % | 0.44 % | yes |
| Outline empty body | 0 640 236 232 | 0.00 % | 0.00 % | yes |
| Inspector left border | 1116 44 8 828 | 0.26 % | 0.26 % | yes |
| Inspector empty body | 1124 700 316 120 | 0.00 % | 0.00 % | yes |
| Share | 1340 0 100 44 | 0.82 % | 0.82 % | yes |
| Full screen (diagnostic, not gated) | 0 0 1440 900 | 6.38 % | 6.48 % | n/a |

The non-crossing regions are identical with and without the mask, as §3 requires. The numbers match the previous verifier's exactly.

## Visual review of the masked box (§3 requires it on canvas and scene screens)

Cropped and enlarged title bars of `out/cav.live.png` and the reference PNG, and the masked diff:
- Live 410-580: the active project tab "The Last Ferry" with the film glyph, the `×` close glyph and the accent underline across the tab width, the same as the reference's active tab (which sits one slot right, 750-920, after "Card Film").
- Home (240-410): home glyph and label, no close control, no underline. The masked diff shows only anti-alias pixels on the Home glyph/label and on "Kine", plus the drawn traffic lights (native in the app, `hiddenInset`), as recorded before (static title bar is 1.00 % for the same reasons).
- Right of the box (750-1440): identical apart from Share's 0.82 %.

## Acceptance

| Criterion | Evidence | Status |
|---|---|---|
| Live-seeded title bar ≤ 2 % with the tab-strip mask | 0.61 % with the measured box `410 0 340 44` (= the previous verifier's box; S2-T10b test passes) | PASS |
| Status bar and panel frames ≤ 2 % | 1.87 %, 0.43 %, 0.44 %, 0.00 %, 0.26 %, 0.00 % | PASS |
| Outline/Assets, Canvas/List, Share drawn and inert (U26) | `M8 live-seeded` spec passes; visual review unchanged | PASS |
| G6 and M8 behavior specs pass on the live app | G6 live (now also asserting `k-tab--active`), M8 live, M8 live-seeded pass | PASS |
| Standard and UI gates | above | PASS |
| Docs `docs/spec/13-ui.md` project screen section | unchanged since the previous report, which found it matching | PASS |

The previous report's Ruling 1 is resolved by amendment 2 (§3 mask, Q19, A-17). Its Ruling 2 (fixture seed, C1 probe point, README) stands. Its optional fix 2 (seed comment at `fixtures/live/seed.ts:131`) remains open and non-blocking.

RESULT: PASS
