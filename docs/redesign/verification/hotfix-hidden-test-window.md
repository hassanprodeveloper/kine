# Verification: hotfix hidden test window (fc86dbf, parent 9a66b32)

Owner-requested hotfix, not a PLAN task. Branch `worktree-agent-a0ba3052471749461`. Verified at `git reset --hard fc86dbf`, `pnpm install --frozen-lockfile` (ok), `KINE_TEST_MODE=1 pnpm --filter @kine/desktop build` (ok). Host load average was 277 at the time of the runs (other agents).

## Diff (4 files, +41/-1)
- `apps/desktop/src/main/test-window.ts`: `shouldHideWindow(testMode, env) = testMode && env.KINE_SHOW_WINDOW !== '1'`.
- `apps/desktop/src/main/index.ts`: `hideWindow = shouldHideWindow(__KINE_TEST_MODE__, process.env)`; `show:false` spread into `BrowserWindow` options when hidden; `second-instance` returns early (no restore/focus) when hidden; on darwin when hidden: `app.setActivationPolicy('accessory')` + `app.dock?.hide()`.
- `apps/desktop/src/main/test-window.test.ts`: 4 cases (hide in test, `=1` opts in, `=0` does not, release never hides).
- `apps/desktop/e2e/smoke.spec.ts`: adds `expect(visible).toEqual([false])` (assertion added, nothing removed).
- No other `win.show()` / `showInactive` / `ready-to-show` / main-process `focus()` exists in `apps/desktop/src` (grep); only the gated `second-instance` `win.focus()` at `index.ts:151`.

## Checks
| Check | Command | Result |
|---|---|---|
| Smoke alone, window hidden | `npx playwright test e2e/smoke.spec.ts` (test build) | 9 passed; test 1 asserts `isVisible()` is `[false]` and passed. No visible window. |
| Full e2e | `npx playwright test` (test build) | 52 passed, 8 skipped (6 `packaged.spec` need `KINE_PACKAGED_APP`; 2 `media.spec` need `KINE_FFMPEG_DIR`; env-gated, pre-existing), exit 0, 9.9 min |
| Behavior suite | `FIXTURE_PORT=5197 npx playwright test -c playwright.behavior.config.ts` | 56 passed, exit 0. The one `✘` is `M1 k-chip` with `test.fail(true, ...)` (expected failure, pre-existing, not in diff). Live-app specs G8 (min size, bounds across relaunch), C7 live and H10 passed with the hidden window. |
| Uncached verify, run 1 | `TURBO_FORCE=true pnpm verify` | exit 1: `@kine/core` `script-extract.test.ts` "scenario ok ..." timed out at 5000 ms. The diff does not touch this package. Rerun alone 3 times: 17/17 passed each time (9-14 s). Timeout caused by host load. |
| Uncached verify, run 2 | `TURBO_FORCE=true pnpm verify` | exit 0; 10/10 tasks, 0 cached; schema 187, core 1328 (+13 skipped), desktop 345 tests passed; `guards: PASS` |
| Unit test | `pnpm exec vitest run src/main/test-window.test.ts` | 4 passed |
| Release bundle | after verify (no `KINE_TEST_MODE`), grep `apps/desktop/out/main/index.js` | `var hideWindow = shouldHideWindow(false, process.env)` (line 8695) is always false, so the `show:false`, accessory/dock-hide and second-instance early return are dead code. The only `__KINE_TEST_MODE__` left is in a comment. Release behaviour unchanged. |
| Test bundle | grep after test build | `show: false` (8709) and `setActivationPolicy("accessory")` (8750) present, gated on `hideWindow` |
| `KINE_SHOW_WINDOW=1` | unit test `lets KINE_SHOW_WINDOW=1 opt back in` | passes. **Not run live**: that would show a window on the owner's laptop. |
| Specs weakened | `git diff 9a66b32 fc86dbf` | none; one assertion added to smoke; no thresholds, skips or spec docs changed |

## Notes (not blocking)
- The hide path stays in the release bundle as dead code (`shouldHideWindow(false, …)`), not stripped. That is enough for "dead/absent". Inlining `__KINE_TEST_MODE__ &&` at the call site would let the bundler remove it.
- `KINE_SHOW_WINDOW` is documented only in code comments. Adding it to the e2e docs (14 §7 or `docs/process`) would help.
- `out/` in this worktree now holds the release build from `pnpm verify`.

RESULT: PASS
