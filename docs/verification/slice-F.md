# Verification — unit F (Foundation), tasks 1.01–1.05

**Verdict: PASS** (re-verified 2026-11-27 at `bd163d8`; V8, V9 and D1 resolved by the fix wave; see "Re-verification 2026-11-27" at the end). Original run: FAIL on V8 and V9 at `0b17eb3`.

- Branch `slice/F-foundation`, checked at `0b17eb3`; MERGE_BASE..HEAD = `503a700..0b17eb3`. Run in `.worktrees/F-int`. A throwaway clone at the same commit was used for the negative and mutation checks (the checked-out worktree was not edited).
- Environment: macOS 26.7.1, x86_64, Node v24.21.0, pnpm 12.11.2, Electron 45.5.0 (`apps/desktop/node_modules/electron/package.json`).
- NOT RUN, with accepted reasons: GitHub CI run (no git remote), macOS arm64 / Windows e2e (no such machine), `actionlint` (not installed, Q-F-15). V10 perf: N/A for unit F (perf arrives with 1.34).

## Checklist

| # | Check | Result | Evidence |
|---|---|---|---|
| V1 | Gates | PASS | `pnpm install --frozen-lockfile` exit 0. `pnpm turbo run lint typecheck test build --force`: exit 0, `Tasks: 10 successful, 10 total`, `Cached: 0 cached`; depcruise `no dependency violations` for core, schema and desktop; vitest schema 24/24, core 3/3, desktop 11/11. `pnpm verify`: exit 0, G1–G9 ok, `guards: PASS`. `bash scripts/guard.sh`: exit 0, `guards: PASS`. |
| V2 | Slice e2e | PASS | `cd apps/desktop && KINE_USER_DATA=<worktree>/.kine-test-data pnpm e2e` gave `8 passed (25.5s)`: opens one window at app://kine/index.html; KINE_USER_DATA overrides userData; renderer has no node globals; CSP meta, header and enforcement; path escape returns 404; window.open is denied; off-origin navigation is prevented; preload loads without error. Mutation check in the clone: making the nav guard a no-op and the window-open handler `allow` made both related tests fail (`2 failed`), so those tests do catch a broken guard. |
| V3 | Acceptance | PASS (NOT RUN items listed below) | Per-task table below. |
| V4 | Drift | PASS, with divergences | Divergences D1–D8 below. None contradicts a spec line outright. D1 needs a human ruling. |
| V5 | Grounding | PASS | Pins match `docs/spec/01-architecture.md:109` (npm registry, `docs/research/2026-11-27/npm-versions.md`). Actions `checkout@v7`, `pnpm/action-setup@v6`, `setup-node@v7` and the runner labels match Q-F-8 / `15-build-release.md:72` (URL given). The turbo `$schema` matches Q-F-1. Electron APIs (`protocol.registerSchemesAsPrivileged/handle`, `net.fetch`, `app.enableSandbox`, `setWindowOpenHandler`, `will-navigate/-frame-navigate/-redirect`, `setPermissionRequestHandler`) match Q-F-3 and 12 §3 URLs. The UNVERIFIED items have contract tests: electron-vite 6 on E45 (build + e2e launch), the CSP header on the `app://` Response (`smoke.spec.ts:56-60`), and the shape of an unresolved depcruise module (`packages/core/test/boundaries.test.ts:18-28`). Minor: `import.meta.dirname` (`src/main/index.ts:25,49`) and the `preload-error` event (`e2e/smoke.spec.ts:107`) are not cited in the spec or rulings, but the e2e run proves they work. |
| V6 | Contract | PASS | `packages/schema/src/envelope.ts:6-88` matches 03 §1 (`docs/spec/03-api-contract.md:17-25`) plus `unsubscribe` (03 §1 table; Q-F-18(3)). `EventSchema` matches 03 §2. `KineErrorSchema` (`errors.ts:38-48`) matches 03 §8 (`03-api-contract.md:163-164`). The 27 `ERROR_CODES` diff as identical to the 09 § Error taxonomy (scripted diff: `SAME`). The slice adds no commands, events or tables. |
| V7 | Commits | PASS | Task commits: `af42f19 chore: scaffold pnpm turbo monorepo`, `08b66ec ci: add lint typecheck test build workflow`, `a0e62a4 feat(schema): add envelope and error types`, `5c1aa99 feat(core): add engine entry and import boundaries`, `6765e1c feat(desktop): add secure electron shell`. Each matches its plan Commit line, one per task. Parent commits (`bdd7f91`, `5bf0350`, `ce579fe`, `0b17eb3`) are rulings, wave-prep and parking. All 9 messages pass `.githooks/commit-msg`; a grep for co-authored/claude/generated/anthropic finds nothing. As a sanity check, the hook rejects a non-conventional message and a `Co-Authored-By: Claude` trailer (both exit 1). |
| V8 | Rulings | **FAIL** | All Q-F-1…Q-F-32 are honoured (list below) except **Q-F-6**: "`@playwright/test` … `_electron` imported from `playwright` …; **both devDeps of `apps/desktop`**". In `apps/desktop/package.json` (wave-prep `ce579fe`) they sit under `"dependencies"`, together with `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react` and `@types/*`. Spec-changing answers have DL entries: Q-F-9 is DL-24 (`docs/spec/README.md:55`), Q-F-10 is DL-25 (`README.md:56`). |
| V9 | Open items | **FAIL** | Parked ideas are present: PL-5, PL-6, PL-7 (on main) and PL-8 (added by `0b17eb3`, `docs/spec/PLAN.md:400`). But the UNVERIFIED markers that 1.05's evidence now settles were **not updated**: `docs/spec/01-architecture.md:172` A-1 is still fully open, `01-architecture.md:108` still says "electron-vite 6.0.0 on Electron 45 UNVERIFIED", and `docs/spec/12-security.md:52` still says the CSP header on custom-scheme responses is "UNVERIFIED … proven by task 1.05's e2e". A-1 is only partly settled, so it should be narrowed rather than closed (see "What a human should look at"). |
| V10 | Perf | N/A | Unit F has no perf job (1.34). |
| V11 | Clean workspace | PASS | `git branch --list 'task/F/*'` is empty. `git worktree list` shows only `.worktrees/F-int` (the parent's integration checkout) for unit F. The `S-int`, `S-S1.4` and `S-S2.3` worktrees and `task/S/*` branches belong to unit S. |

## V3 — acceptance per task

**1.01 Monorepo scaffold**
- `pnpm install` exits 0 and sets hooksPath. In a fresh clone at `0b17eb3`, `git config --get core.hooksPath` returned nothing before install (exit 1). After `pnpm install` (exit 0) it prints `.githooks` (`package.json` `prepare`).
- `pnpm turbo run lint typecheck test build` exits 0 with all three packages (10 tasks across `@kine/schema`, `@kine/core` and `@kine/desktop`): PASS.
- `pnpm verify` exits 0 and prints `guards: PASS`: PASS. The `verify` script equals the PLAN string exactly (`package.json`).
- `pnpm install --frozen-lockfile` exits 0: PASS.
- Root devDeps are exact pins equal to the Global constraints table: PASS (`package.json` devDependencies, 7 entries).
- Spike exclusion: in the clone, `pnpm ls -r --depth -1` lists only root, `@kine/desktop`, `@kine/core`, `@kine/schema` and `@kine/eslint-config`. With `spikes/tmp-check.ts` and `tooling/ffmpeg/tmp-check.ts` (each containing `import 'electron'`, a type error and `console.log(1)`), `pnpm turbo run lint typecheck test build --force` still exits 0 (10/10) and `guard.sh` reports `guards: PASS`. Files removed afterwards: PASS.
- `.gitignore` keeps `.spike-out/` and `.worktrees/` and adds only `test-results/`, `playwright-report/` and `*.tsbuildinfo` (`git diff 503a700..HEAD -- .gitignore`): PASS.
- CI smoke: NOT RUN (no remote).

**1.02 CI pipeline**
- `actionlint`: NOT RUN (`which actionlint`: not found; Q-F-15).
- Ruby structural check (the exact plan command) prints `ci.yml ok`, exit 0: PASS.
- Triggers are `pull_request` and push to `main`; `verify` runs on `ubuntu-latest` and ends with `pnpm verify`; the build matrix is `[macos-15, windows-latest]` and runs `pnpm turbo run build e2e`; action-setup comes before setup-node in both jobs; both installs use `--frozen-lockfile` (`ci.yml:26,42`); `grep -c 'secrets\.'` gives 0: PASS.
- `pnpm verify` exits 0: PASS. CI run: NOT RUN (no remote).

**1.03 Schema package base**
- `pnpm --filter @kine/schema` tests pass, 24/24: one round-trip per kind including both result variants and unsubscribe (`envelope.test.ts:8-30`), all 27 codes (`errors.test.ts`), and positive/negative ULID cases (`ids.test.ts`). Rejections covered: missing clientId, bad kind, `project:nope`, `afterSeq: 'x'`, `reason: 'other'`. PASS.
- Barrel exports `EnvelopeSchema`, `KineErrorSchema`, `ErrorCodeSchema`, `UlidSchema` and their types (`packages/schema/src/index.ts:1-3`, `package.json` `exports`): PASS. No test imports them by the package name `@kine/schema` yet (the first consumer is 1.06).
- Schema imports only `zod`: eslint, depcruise and G1 are green: PASS.

**1.04 Core package base + boundaries**
- `@kine/core` tests 3/3: both violation assertions and the clean-src assertion (`boundaries.test.ts:18-34`): PASS.
- Negative check in the clone, adding `import { app } from 'electron'` to `packages/core/src/index.ts`:
  - `pnpm --filter @kine/core lint` exits 1 via eslint `no-restricted-imports`. Because of `&&`, depcruise is not reached in this script.
  - Standalone `depcruise packages/core/src --config .dependency-cruiser.cjs` exits 1 with `error core-no-electron`.
  - `guard.sh` reports `✗ G1 … guards: FAIL`, and `pnpm verify` exits 1. Reverted afterwards.
  - PASS. With a bare `import 'electron'`, eslint still fails but G1 does not fire: this is the known PL-8 gap.
- `@kine/schema` lint still exits 0: PASS.

**1.05 Electron shell, secure defaults**
- `electron-vite build` (6.0.0, `electron.vite.config.ts`, Electron 45.5.0) produces `out/main/index.js` (ESM, 4.17 kB), `out/preload/index.cjs` and `out/renderer/index.html` + assets: PASS. This settles the build/launch part of A-1.
- One window showing the placeholder `h1` "Kine" (e2e test 1): PASS.
- userData equals the tmp dir (e2e test 2, realpath compare): PASS.
- `require`, `process` and `module` are undefined in the page (e2e test 3): PASS.
- CSP meta equals the 12 §3 string; the `index.html` header equals it; an inline script does not run and `securitypolicyviolation` fires; the URL is `app://kine/index.html` (e2e tests 1 and 4): PASS.
- Escape requests return 404 (e2e test 5, plus the `resolveAppFile` units in `security.test.ts:37-45`): PASS.
- `window.open` returns null and there is still one window (e2e test 6): PASS.
- Navigation is prevented (e2e test 7): PASS. Mutation-checked, see V2.
- Desktop tests 11/11 and `pnpm verify` exit 0: PASS.
- Platforms: macOS x86_64 PASS; mac arm64 and Windows NOT RUN.

## V8 — rulings honoured (code refs)
- Q-F-1: pins.
- Q-F-2: `.ts` config; no `externalizeDepsPlugin`; preload `format: 'cjs'` + `externalizeDeps: false` (`electron.vite.config.ts:7-11`).
- Q-F-3: `setPath` before ready (`src/main/index.ts:14-18`); `enableSandbox` (`:20`); no `getLastWebPreferences`.
- Q-F-4/Q-F-13: six rule names, `severity: 'error'`, resolved and unresolved variants (`.dependency-cruiser.cjs:5-51`); the test spawns the CLI from the repo root.
- Q-F-5: `allowBuilds` in `pnpm-workspace.yaml`.
- Q-F-6: only partly honoured (deps placement, see V8 row).
- Q-F-7/Q-F-19: `ids.ts`.
- Q-F-8/Q-F-16: `ci.yml`.
- Q-F-9: `packageManager`.
- Q-F-10/Q-F-29: `app://kine` and `APP_*` constants (`security.ts:4-6`); privileges (`index.ts:21-23`); `path.relative` escape check (`security.ts:57-59`).
- Q-F-11: 1.05 changed only scripts/main in `apps/desktop/package.json` (`git show 6765e1c`).
- Q-F-12: source-only schema/core, no build.
- Q-F-14: `turbo.json` `e2e`; `verify` unchanged.
- Q-F-15: NOT RUN recorded.
- Q-F-17: PL-5.
- Q-F-18: `type` min(1), unknown payload, unsubscribe, no 4 MB cap in schema.
- Q-F-20: 27 codes.
- Q-F-21: core barrel and fixture excludes.
- Q-F-22: layout.
- Q-F-23: no fuses.
- Q-F-24: empty preload.
- Q-F-25: handlers (`security.ts:64-75`); deferrals in PL-6.
- Q-F-26: `user-data.ts`, mkdir, meta + header; PL-7.
- Q-F-28: `"type": "module"`, CJS preload path `../preload/index.cjs`.
- Q-F-30: proven above.
- Q-F-31: `minimumReleaseAgeExclude`.
- Q-F-32: `security.ts:28`.

## Divergences (V4)

- **D1** (ruling needed): `src/main/index.ts:33` serves renderer files with `net.fetch(pathToFileURL(file))`, so main uses `file:` URLs internally. DL-25 says "`loadFile`/`file:` are never used" and 12 §3 says "`file:` is not allowed anywhere (V2-4)". The renderer never sees `file:`, and this is the Electron protocol-docs pattern that 12 §3 cites. A reviewer reading only the spec could read it either way. Either clarify the spec ("renderer never loads `file:`") or read with `fs`. Also confirm at 1.35 that this works with the `GrantFileProtocolExtraPrivileges` fuse off and with asar.
- **D2**: `apps/desktop` dependencies are under `dependencies`, not devDependencies (Q-F-6; V8 FAIL). Packaging (1.35) will likely want build tools and `electron` as devDependencies.
- **D3**: the CSP header is proven only as present on the `protocol.handle` Response, read via main-process `net.fetch`. The enforcement test cannot tell whether the header or the meta tag enforces it. The 12 §3 wording "header support … proven by 1.05" is only partly met (delivered, not shown to be applied).
- **D4**: the preload bundle is 0 bytes (Q-F-24, nothing exposed). The "sandboxed preload must be a single CJS bundle" part of A-1 is therefore only trivially exercised; real proof comes with 1.06's `contextBridge` code.
- **D5**: `devUrl` is honoured whenever `!app.isPackaged && ELECTRON_RENDERER_URL` is set (`index.ts:26`), including a built-but-unpackaged run. The e2e strips that variable (`smoke.spec.ts:11-15`). This is per Q-F-2; noted because an inherited env var would make an arbitrary origin "app origin" in unpackaged runs.
- **D6**: the `app://kine/../../etc/hosts` case in e2e test 5 is normalised by the URL parser to `etc/hosts` (and 404s as missing). The real escape coverage is the `%2f` and `%5C` variants (`security.test.ts:38-42`).
- **D7** (minor, ledger-deferred): `StreamSchema` uses refine + transform (`envelope.ts:6-15`); `Event` shadows the DOM `Event` type name.
- **D8** (minor): desktop scripts differ in form from the plan text, with equivalent effect: `typecheck` runs two tsc projects (node/web), `test` is scoped to `src`, and `tsconfig.json` is a solution-style references file.

## What a human should look at

1. Rule on D1: is main-side `net.fetch(file://…)` acceptable under DL-25 / 12 §3, or must the `app://` handler read files with `fs`?
2. Fix V8 with a parent deps commit: move `@playwright/test`, `playwright` (Q-F-6) and probably `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react` and `@types/*` to `devDependencies` in `apps/desktop/package.json`, then `pnpm install` to update the lockfile.
3. Fix V9 with spec edits:
   - `01-architecture.md:172` A-1 → narrow to "build + launch on Electron 45.5.0 and the `.ts` config name proven by 1.05 (`6765e1c`, smoke e2e 8/8); remaining: utilityProcess `?modulePath` and a non-empty sandboxed CJS preload (1.06)".
   - `01-architecture.md:108`: drop or narrow its UNVERIFIED note.
   - `12-security.md:52`: the header is delivered on the `app://` Response (e2e), but enforcement is not shown separately from the meta tag (D3).
4. PL-8 remains open: G1 misses bare side-effect imports, and there are no fixture tests for the schema or renderer depcruise rules.
5. CI has never run (no remote): the macOS arm64 / Windows e2e and the workflow syntax (no actionlint) will be first exercised on push.

## Re-verification 2026-11-27

Scope: fix wave `bac7276`, `c789b9b`, `5c9b247`, `bd163d8`. Checked at `bd163d8`; MERGE_BASE..HEAD = `503a700..bd163d8`, in `.worktrees/F-int` (the working tree is clean apart from this report). Rows not listed keep their earlier result: V3 PASS, V4 PASS (D2–D8 as above), V5 PASS, V6 PASS, V10 N/A.

| # | Check | Result | Evidence |
|---|---|---|---|
| V1 | Gates | PASS | `pnpm install --frozen-lockfile` exit 0 ("Lockfile is up to date"). `pnpm turbo run lint typecheck test build --force` exit 0: `Tasks: 10 successful, 10 total`, `Cached: 0 cached`; depcruise `no dependency violations` for core, schema and desktop; vitest schema 24/24, core 3/3, desktop 16/16 (5 new `mimeFor`/`serveAppRequest` tests). `pnpm verify` exit 0. `bash scripts/guard.sh` exit 0, `guards: PASS`. |
| V2 | Slice e2e | PASS | `cd apps/desktop && KINE_USER_DATA=<worktree>/.kine-test-data pnpm e2e` gave `8 passed (8.4s)`, the same 8 tests as before. Test 1 renders the React `h1` from the fs-served JS module, so the MIME map serves the module script correctly. Test 4 still reads the exact CSP header on the `app://` Response. |
| V7 | Commits | PASS | Fix-wave commits: `chore(deps): move desktop build tooling to dev dependencies`, `docs(spec): record electron-vite and app scheme csp evidence`, `docs(plan): answer Q-F-33 and Q-F-34`, `fix(desktop): serve app scheme without file urls`. All 4 pass `.githooks/commit-msg` (exit 0). `bd163d8` matches the commit text that Q-F-33 prescribes. A grep for co-authored/claude/generated with/anthropic over all `503a700..HEAD` messages returns 0. These are extra commits beyond the plan's one commit per task; kine-verify-slice allows fix-wave commits. |
| V8 | Rulings | PASS | Q-F-6 / Q-F-34: `apps/desktop/package.json` now has only `react` and `react-dom` in `dependencies`. `@playwright/test`, `playwright`, `electron`, `electron-vite`, `vite`, `@vitejs/plugin-react`, `@types/react*` and `@kine/eslint-config` are in `devDependencies`, and the lockfile was updated in the same commit (`bac7276`; frozen install exit 0). Q-F-33: `protocol.handle` delegates to `serveAppRequest` (`apps/desktop/src/main/index.ts`, single line in `registerAppProtocol`). `serveAppRequest` (`security.ts:85-99`) uses `readFile` from `node:fs/promises`, keeps the `resolveAppFile` containment, sets `Content-Type` from the explicit `MIME` map (`security.ts:64-78`; the 13 extensions named in Q-F-33; unknown extensions get `application/octet-stream`, `security.ts:81-83`) and the `CSP` header, and returns 404 on null or a read error. `grep -rnE 'file:\|pathToFileURL\|loadFile\|net\.fetch' apps/desktop/src` (non-test files) matches only a `mimeFor(file: string)` parameter and a doc comment. The bundled `out/main/index.js` has 0 matches for `pathToFileURL\|file://\|loadFile`. Q-F-33 and Q-F-34 are recorded in `docs/plans/slice-F.md` `## Answers & rulings`. |
| V9 | Open items | PASS | `docs/spec/01-architecture.md:108`: the UNVERIFIED note is replaced by "verified 2026-11-27 by task 1.05 … Remaining checks in A-1". `01-architecture.md:172` A-1 is narrowed to "Partly settled"; what remains for task 1.06 is the utilityProcess `?modulePath` entry and a non-empty sandboxed CJS preload. `docs/spec/12-security.md:52`: the header is "verified … carries the exact CSP header (read via main-process `net.fetch`)", with the explicit caveat that the test does not tell header enforcement from meta enforcement, so both stay. This matches D3. `docs/spec/PLAN.md:397-400`: PL-5, PL-6, PL-7 and PL-8 are present. |
| V11 | Clean workspace | PASS | `git branch --list 'task/F/*'` is empty. `git worktree list` shows only `.worktrees/F-int` (`slice/F-foundation` at `bd163d8`, the parent's integration checkout) for unit F. `S-int`, `S-S1.7`, `S-S2.4` and `S-S3.4` belong to unit S. |

### Divergences after the fix wave
- **D1: resolved** by Q-F-33. Main no longer builds `file:` URLs. `app://` is served from disk with `node:fs/promises`, so the DL-25 literal "`loadFile`/`file:` are never used" (`docs/spec/README.md:56`) and 12 §3 "Never `loadFile`/`file:`" (`12-security.md:44`) and "`file:` is not allowed anywhere" (`12-security.md:61`) are met. The 1.35 follow-up (asar + fuses) remains, but it is simpler now because `fs.readFile` reads from asar transparently in Electron. That is an expectation, not verified here.
- **D2: resolved** by Q-F-34 (see V8).
- **D3**: the spec now states the limitation explicitly (12 §3). No action is needed.
- D4–D8 are unchanged.

### Remaining for a human (non-blocking)
- PL-8 (G1 side-effect import gap) is still parked.
- CI has never run (no remote). macOS arm64 / Windows e2e, `actionlint` and the GitHub CI run are NOT RUN, as before.

