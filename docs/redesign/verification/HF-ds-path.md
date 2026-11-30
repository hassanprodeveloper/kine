VERDICT: PASS

# HF-ds-path verification (commit d26b53c, merged as e222dc8)

Independent verifier (Opus), 2026-11-30. Saved by the orchestrator from the verifier's report.

- Gates: `pnpm turbo run lint typecheck test --force` exit 0 (9/9, 0 cached; core 1400 passed, 14 skipped); `bash scripts/guard.sh` PASS; `node --test tests/visual/measure-regions.test.mjs` 30/30.
- Acceptance: `DS_DIR = REF/ds/kine` serves `ds/kine/<path>` CSS and fonts (`measure-regions.mjs:61, :76-81`); `--bg` read from `DS_DIR/tokens.css`; README `:34,36` updated; new test asserts tokens, bundle and both fonts exist; no other code assumes the old layout (grep); measure-regions on all 9 screens leaves all 29 region files byte-identical; static scene-review full 3.29 % and k-detail 0.35 % equal baseline; handoff untouched.
- Mutation: DS_DIR back to `REF/ds` → 5/30 tests fail and measure-regions exits 1 (stylesheet 404); reverted, git status clean; fixture server (port 5437) stopped.
- Diff review: 3 tooling files only; no weakened assertions; Conventional commit with task ID, no AI attribution.
- Non-blocking: prose still names the old layout in `PLAN.final.md:140,1391`, `PLAN.md:140`, `DOC-SYNC.md:19` → handed to amendment 6 / S2 docs-sync.
- Not run: lint-tokens/lint-motion (no UI files), Playwright, Electron, pnpm verify (builder gate).
