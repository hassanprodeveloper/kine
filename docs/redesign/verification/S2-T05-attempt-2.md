# S2-T05 verification, attempt 2: migration 0002 (node set, scene and card links)

- Commits under test: `1c86c00` (attempt 1) and `ef51f0a` (the fix). I set up the worktree with `git reset --hard ef51f0a` and `pnpm install --frozen-lockfile`.
- Prior FAIL: `docs/redesign/verification/S2-T05.md` on `feature/app-design-system-update`. Mutant M5 survived there, so the "locked before approved" order of the `script_version_id` backfill was untested.
- Owner rules for this session: no Playwright, no Electron and no build. Verification is code review plus the gates.
- Everything in attempt 1 that the prior report checked and passed is unchanged, because `ef51f0a` touches only the test fixture. I did not re-review it.

## 1. The fix (`ef51f0a`)

- It changes one file, `packages/core/src/project/__fixtures__/v2-db.ts` (+3/-2). Production SQL and code are untouched.
- In the `locked` variant, `sv1` is now approved (`approved_at = 5`), `sv2` is unapproved, and `script_locked_version_id = 'sv2'`. The test still expects `sv2` (`migrate-0002.test.ts:28`). That expectation can only hold if the locked version wins over the approved one.
- The other variants are unchanged. In `approved`, `sv1` is approved and `sv2` is not, as before. In `none`, both are unapproved.
- The assertions were not weakened, and no threshold or skip was added.
- The prior fix list item 2 (cosmetic wording in `shots-cards.test.ts`) was optional and was not done. It does not block.

## 2. Gates

| Command | Result |
|---|---|
| `pnpm turbo run lint typecheck test --force` | `Tasks: 9 successful, 9 total`. schema 188 passed. core 1343 passed and 14 skipped (1357). desktop 354 passed. The one lint warning is the existing desktop one (an unused eslint-disable at line 78), which this task does not touch. |
| `bash scripts/guard.sh` | `guards: PASS` |

## 3. Mutation run

I ran `mut.sh` from the scratchpad. For each mutant it edits `migrations/project/0002_safe_stephen_strange.sql`, runs `vitest run src/project/migrate-0002.test.ts`, and restores the file from a copy (`cmp` confirmed the restore). Afterwards `git status --short` was empty.

| Mutant | Result |
|---|---|
| **M5**: the locked-version source is disabled (`p.script_locked_version_id WHERE 0`) | **Killed.** 1 failed, 4 passed. The failing test is the `script locked` variant: `expected [{id:'A', v:'sv1'}…] to deeply equal [{id:'A', v:'sv2'}…]`. |
| M3: the look freeze is reversed (`ORDER BY l.id DESC`) | Killed (3 failed) |
| M9: `studio` is dropped from the type CHECK | Killed (3 failed) |
| M10: `shot` rows are kept in the copy | Killed (4 failed) |

The other 9 mutants that attempt 1 killed were not re-run. The fix only touches the version fields of the fixture, which those mutants do not depend on. One more: M4 (drop the approved-version fallback) is still covered by the unchanged `approved` variant.

## 4. The reported `@kine/core#test` failure

- The builder's first `pnpm verify` failed once in `@kine/core#test`, and the cause was not captured.
- I ran core 4 times: once in the turbo gate and 3 times on its own (`cd packages/core && npx vitest run`). Every run gave `113 passed | 1 skipped` files and `1343 passed | 14 skipped` tests, with no FAIL and no unhandled error.
- I could not reproduce it, and nothing in core is failing now. It is most likely a timing flake: several core tests take 1 to 2 s each. I cannot name a cause because the first failure was never captured.

## Result

The fix closes the gap the prior FAIL found, and all gates are green.

RESULT: PASS
