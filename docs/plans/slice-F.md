# Slice F — Foundation

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Slice 1, rows 1.01–1.05 (Phase 0, unit **F**).
Branch: `slice/F-foundation` · Base: `295cc4aed940689a83bb2ea161afac4783039965` · Max parallel: 3
Task branches / worktrees: `task/F/<id>` at `.worktrees/F-<id>` (unit id must be `F`: `scripts/guard.sh` G8 derives the plan path from `slice/<id>-…` / `task/<id>/…`, `scripts/guard.sh:56-58`).

## Goal

Phase 0, unit F = tasks 1.01–1.05 (`docs/spec/PLAN.md:9`): a pnpm + turbo monorepo with `@kine/schema`, `@kine/core` and `apps/desktop`; root `pnpm verify` (= `turbo run lint typecheck test build && bash scripts/guard.sh`) green; git hooks wired by `prepare`; a GitHub Actions CI workflow (ubuntu verify, macOS arm64 + Windows build/e2e); the schema base (envelope, `KineError`, IDs) with zod round-trip tests; the core package entry with a dependency-cruiser boundary that makes importing `electron` (or `react`) from core fail lint; and a secure Electron shell (contextIsolation, sandbox, CSP per 12-security, navigation and `window.open` blocked, `KINE_USER_DATA` overriding userData) proven by a Playwright Electron smoke launch. Unit `1` (plan `slice-1.md`) starts at wave 3 on top of this.

## Global constraints

Decision log (copied verbatim, `docs/spec/README.md`):
- DL-12: Headless engine runs in an Electron **utilityProcess**, not the main process; main keeps windows, keychain, protocol, OS integration.
- DL-22: Code is laid out so tasks rarely share an edit point: one file per command handler (`core/commands/<namespace>/<verb>.ts`), query, LLM step, model manifest, canvas node component and migration owner; registries discover them by convention (generated index or `import.meta.glob`) instead of hand-edited central lists. Remaining barrel files hold only `export … from` lines and merge by union (`.gitattributes`). Dependencies and root configs are added by the parent in wave-prep commits. Apps honour `KINE_USER_DATA` for isolated parallel e2e runs. Process: `docs/process/parallel-work.md`.
- DL-23 (context only): Group B concurrency; does not apply to unit F.
- DL-24: Package manager — **pnpm 12** pinned via `packageManager: "pnpm@12.11.2"`; dependency build scripts allowed with `allowBuilds` in `pnpm-workspace.yaml`. Human decision 2026-11-27.
- DL-25: Renderer origin — The packaged renderer loads only from a custom privileged **`app://`** scheme served by `protocol.handle`; `loadFile`/`file:` are never used. The `app://` origin is what main checks before handing the engine port to a window, and main sets the CSP header on `app://` responses (meta tag too). Human decision 2026-11-27.

AGENTS.md "Fixed architecture" (verbatim):
- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events.

Package boundaries (`docs/spec/01-architecture.md` §2 table, verbatim):

| Package | Depends on | Forbidden imports (lint-enforced via `eslint no-restricted-imports` + `dependency-cruiser` in CI) |
|---|---|---|
| `@kine/schema` | `zod` only | node:*, electron, react |
| `@kine/core` | `@kine/schema`, `better-sqlite3`, `drizzle-orm`, `undici`, `ulid`, `pino` | electron, react, anything under `apps/` |
| `apps/desktop` | both | renderer may import only `@kine/schema` (never `@kine/core`) |

Pinned toolchain (exact versions; source: npm registry `npm view <pkg> version|peerDependencies|engines`, research 2026-11-27, `scratchpad/research/npm-versions.md`; Q-F-1). Builders install exactly these, never "latest":

| Package | Version | Note |
|---|---|---|
| `turbo` | 2.11.13 | engines node >=20 |
| `typescript` | **6.0.3** | not 7.x: `typescript-eslint` 8.74.0 peer is `typescript >=4.8.4 <6.1.0`; dependency-cruiser supportedTranspilers exclude 7.0.x |
| `eslint` | 10.16.0 | flat config |
| `typescript-eslint` | 8.74.0 | peer eslint ^8.57 \|\| ^9 \|\| ^10 |
| `vitest` | 5.1.2 | peer vite ^6.4 \|\| ^7 \|\| ^8 |
| `dependency-cruiser` | 18.9.0 | engines node ^22 \|\| ^24 \|\| >=26 |
| `@types/node` | 24.19.4 | electron 45.5.0 depends on `@types/node ^24.9.0` |
| `zod` | 4.6.7 | |
| `react`, `react-dom` | 19.3.1 | 13-ui: React 19 |
| `@types/react` / `@types/react-dom` | 19.3.3 / 19.3.0 | |
| `electron` | 45.5.0 | 01 §2: Electron 45.x |
| `electron-vite` | 6.0.0 | Electron 45 support UNVERIFIED (Q-F-2) — proven by Task 1.05 |
| `vite` | 8.4.0 | electron-vite 6 peer ^6 \|\| ^7 \|\| ^8 |
| `@vitejs/plugin-react` | 6.3.0 | peer vite ^8 |
| `@playwright/test`, `playwright` | 1.65.1 | |

Shared exact values:
- Monorepo layout: `docs/spec/01-architecture.md` §2 tree (`package.json` "pnpm workspaces, turbo", `pnpm-workspace.yaml`, `turbo.json`, `packages/schema`, `packages/core`, `apps/desktop/src/{main,preload,engine,renderer}`, `tooling/` "eslint config, tsconfig base, …").
- TypeScript: "strict, project references, `moduleResolution: bundler`" — `docs/spec/01-architecture.md` §2 Toolchain.
- zod import form: `import * as z from "zod";` (https://zod.dev/api; research 2026-11-27).
- e2e: Playwright Electron, `_electron.launch({ args: [appPath], env })` from `playwright`, "experimental, Electron ≥ v21" — `docs/spec/14-testing.md` §7, https://playwright.dev/docs/api/class-electron. Isolation: "Fresh `userData` and projects root per test via `KINE_USER_DATA` … no fixed ports" — 14 §7.
- CI: `pull_request` → ubuntu (lint, typecheck, unit, contract), macOS arm64 + windows-latest (build test-app, integration, e2e); caching "pnpm store, turbo remote cache off (local cache per job)"; "No provider keys in CI" — `docs/spec/15-build-release.md` §6. macOS runner label = `macos-15` (Q-F-8; spec 15 §6 and PLAN 1.02 now say `macos-15`).
- Renderer origin (DL-25, Q-F-29): `app://kine`; packaged/built renderer entry `app://kine/index.html`.
- Unit S runs concurrently and adds throwaway code under `spikes/**` and `tooling/ffmpeg/**` (`spikes/protocol` has its own `package.json`, installed with `--ignore-workspace`). Unit F's workspace globs, lint, typecheck and test must never include them (Q-F-30). Already ignored on main: `.spike-out/`, `.worktrees/`.
- Every task ends green on `pnpm verify` and `bash scripts/guard.sh`, one Conventional Commit, no AI attribution (AGENTS.md; `.githooks/commit-msg`).

Consumed contracts: **none** — unit F is the first code on `main`; it consumes nothing from unbuilt units. It **produces** contracts unit 1 consumes: package names `@kine/schema`, `@kine/core`, `@kine/desktop`; `packages/schema/src/{envelope,errors,ids}.ts` exports (names in Task 1.03); turbo task names `lint`, `typecheck`, `test`, `build`, `e2e`; `.dependency-cruiser.cjs` rule names (Task 1.04); `apps/desktop/src/main/security.ts` helpers (Task 1.05; reused by 1.06 for the port-handoff origin check). Note for unit 1 / Task 1.06: electron-vite's documented route for the utilityProcess engine entry is `import enginePath from './engine?modulePath'` ("The default export with `?modulePath` suffix will be the worker bundle path", https://electron-vite.org/guide/dev; research 2026-11-27).

## Waves

Verified per `docs/process/parallel-work.md`: dependencies in earlier waves; Owns pairwise disjoint in wave 2 (four separate roots: `.github/`, `packages/schema/`, `packages/core/` + `.dependency-cruiser.cjs`, `apps/desktop/`); no DB schema in this unit; hot files: wave 1 is the scaffold that creates them (Q-F-11), wave 2 deps arrive in the wave-prep commit.

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| 1 | 1.01 | Cut `slice/F-foundation` from `295cc4aed940689a83bb2ea161afac4783039965`; packageManager pin per DL-24 (Q-F-9 answered) | Solo. 1.01 creates every hot file: package.json, pnpm-workspace.yaml, pnpm-lock.yaml, turbo.json, tsconfig.base.json, .gitignore, .dependency-cruiser.cjs, tooling/eslint/ (Q-F-11) |
| 2 | 1.02, 1.03, 1.04, 1.05 | Commit `chore(deps): add packages for slice F wave 2`: packages/schema/package.json (+ `zod@4.6.7`), apps/desktop/package.json (+ `electron@45.5.0`, `electron-vite@6.0.0`, `vite@8.4.0`, `@vitejs/plugin-react@6.3.0`, `react@19.3.1`, `react-dom@19.3.1`, `@types/react@19.3.3`, `@types/react-dom@19.3.0`, `@playwright/test@1.65.1`, `playwright@1.65.1`), pnpm-lock.yaml, pnpm-workspace.yaml (`allowBuilds` already holds `electron` + `esbuild` from 1.01); `pnpm install`. No host/system tool installs (Q-F-15) | 4 tasks, cap 3: dispatch 1.05, 1.03, 1.04 first; 1.02 takes the first free slot (Q-F-27). Integrate in plan order 1.02 → 1.03 → 1.04 → 1.05 |

## Answers & rulings

Human decisions (class D, answered 2026-11-27; no OPEN questions remain):

- Q-F-9 [D] (asked by Task 1.01) Spec 01 §2 said "pnpm 9 workspaces"; the machine has pnpm 12.11.2. Pin pnpm 12.11.2 or pnpm 9?
  → (a) pin `"packageManager": "pnpm@12.11.2"` in root `package.json`; build scripts via `allowBuilds`. Source: human 2026-11-27, DL-24; `docs/spec/01-architecture.md` §2 updated. Applies to: 1.01, 1.02.
- Q-F-10 [D] (asked by Task 1.05) Load the built renderer from a custom `app://` scheme or via `loadFile` (`file://`)?
  → (a) custom privileged `app://` scheme via `protocol.handle`; never `loadFile`/`file:`. CSP header on the `app://` `Response` is UNVERIFIED in Electron docs → proven by the 1.05 e2e, meta tag is the fallback. Source: human 2026-11-27, DL-25; `docs/spec/12-security.md` §3 updated ("the app origin is `app://<host>` (host fixed by task 1.05)"). Applies to: 1.05 (and 1.06 port check).

Answered external facts (class C):

- Q-F-1 [C] (asked by Task 1.01, 1.03, 1.04, 1.05) Toolchain versions and config facts.
  → Exact pins in the Global constraints table. turbo.json: `"$schema": "https://turborepo.dev/schema.json"`, top-level `tasks` ("Each key in the `tasks` object is the name of a task"), `globalDependencies` ("A list of globs that you want to include in all task hashes"), `dependsOn: ["^build"]`, `outputs` ("file glob patterns relative to the package's `package.json`"). vitest `--passWithNoTests` exists ("Pass when no tests are found"). zod: `import * as z from "zod";`. Source: research 2026-11-27 (`npm-versions.md`, `Q-F-1-6-7-8.md`): npm registry; https://turborepo.dev/docs/reference/configuration; https://vitest.dev/guide/cli; https://zod.dev/api. Applies to: all.
- Q-F-2 [C] (asked by Task 1.05; spec open item A-1) electron-vite.
  → electron-vite 6.0.0. Default entries `src/main/{index|main}.ts`, `src/preload/{index|preload}.ts`, `src/renderer/index.html`; output `out/` (`out/main`, `out/preload`, `out/renderer`); package.json `"main": "./out/main/index.js"`; config = object `{ main, preload, renderer }` (each a Vite config) via `defineConfig`; custom entries via `build.rollupOptions.input`; `externalizeDepsPlugin` is deprecated → `build.externalizeDeps` (on by default, do not import the plugin); dev URL `process.env['ELECTRON_RENDERER_URL']` guarded by `!app.isPackaged`; CLI `electron-vite dev|build|preview`. Output format: ESM when `"type": "module"` or `build.rollupOptions.output.format: 'es'` ("`es` is only supported on electron 28+"); an ESM preload must be unsandboxed with `.mjs` → a **sandboxed preload must be a single CJS bundle** (set `build.rollupOptions.output.format: 'cjs'` for preload; `build.externalizeDeps: false` for preload so it is fully bundled). Utility-process entry: `?modulePath` import (Task 1.06). **Electron 45 support is UNVERIFIED** (CHANGELOG v6.0.0 names Electron 42, 43, 44 only); config file name `electron.vite.config.ts` (docs show `.js`; `.ts` UNVERIFIED).
  → Ruling (parent): use electron-vite 6.0.0; Task 1.05's `electron-vite build` + Playwright launch **is the contract test that settles A-1** (and the `.ts` config name). If either fails, the builder returns `NEEDS_CONTEXT` → class D (plain Vite + esbuild, spec change). Source: research 2026-11-27 (`Q-F-2.md`): https://electron-vite.org/guide/dev, /guide/build, /config/, /guide/migration, /guide/dependency-handling, /guide/hmr-and-hot-reloading, /guide/cli, https://raw.githubusercontent.com/alex8088/electron-vite/master/CHANGELOG.md. Applies to: 1.05 (and 1.06 note).
- Q-F-3 [C] (asked by Task 1.05) Electron 45 APIs.
  → (1) `app.setPath`: "If the path specifies a directory that does not exist, an `Error` is thrown"; the docs require only `sessionData` to be overridden "before the `ready` event", and sessionData "By default this points to `userData`" → ruling: create the `KINE_USER_DATA` dir (`fs.mkdirSync(abs, { recursive: true })`) and call `app.setPath('userData', abs)` at module top level, before `ready`. (2) `webContents.getLastWebPreferences()` is **not documented → do not use**; the smoke test asserts behaviour instead. (3) `will-navigate` / `will-redirect` handlers take a `details` event with `url` (positional args are deprecated → read `details.url`); `will-redirect`: "Calling `event.preventDefault()` will prevent the navigation"; `will-frame-navigate` covers subframes. (4) `setWindowOpenHandler(() => ({ action: 'deny' }))` "cancels the creation of the new window". (5) Sandboxed preload may only `require('electron')` (`contextBridge`, `ipcRenderer`, …); "No Node.js built-in modules or Node.js globals"; single bundled file; `contextBridge.exposeInMainWorld(apiKey, api)`. (6) CSP: "CSP's preferred delivery mechanism is an HTTP header", example via `session.defaultSession.webRequest.onHeadersReceived` (after `whenReady`); "The header cannot be used with `file://`" → `<meta>`. CSP header on a `protocol.handle` `Response` and `onHeadersReceived` for custom schemes: NOT STATED → proven by the 1.05 e2e. (7) `protocol.registerSchemesAsPrivileged` only before `ready` and only once; privilege keys `standard`, `secure`, `bypassCSP`, `allowServiceWorkers`, `supportFetchAPI`, `corsEnabled`, `stream`, `codeCache`, `allowExtensions` (main-branch docs). (8) `app.enableSandbox()` exists ("all renderers will be launched sandboxed, regardless of the value of the `sandbox` flag"; "only … before app is ready") → ruling: call it as defence in depth, in addition to `sandbox: true`. Source: research 2026-11-27 (`Q-F-3.md`): https://www.electronjs.org/docs/latest/api/app, /api/web-contents, /tutorial/sandbox, /tutorial/esm, /api/context-bridge, /tutorial/security, /api/protocol, /api/structures/custom-scheme. Caveat: docs/latest not confirmed to be 45.x — the 1.05 e2e is the proof. Applies to: 1.05.
- Q-F-4 [C] (asked by Task 1.04) dependency-cruiser 18.9.0.
  → Config `.dependency-cruiser.cjs` (`module.exports = { forbidden: [...], options: {...} }`; literal shape UNVERIFIED as a quote, proven by the test). Rule = `{ name, comment, severity: 'error', from: {...}, to: {...} }` (severity default is `warn` → always set `error`). CLI exit code (default `--output-type err`) = "number of violations with severity `error`", 0 when clean. `from.path` / `to.path` are regexes on paths "from the current working directory" → **run depcruise from the repo root** (`--config ../../x` resolution UNVERIFIED). Unresolvable modules (core has no `electron` dep under pnpm): `to.couldNotResolve: true`, `to.dependencyTypes` (`unknown`, `npm-no-pkg`, …); how an unresolved module's path is represented is UNVERIFIED → each forbidden-module rule must cover both the resolved case (`to.path: "^(electron|react|react-dom)($|/)"`-style, plus `node_modules/(electron|react|react-dom)/`) and the unresolved case, and the fixture test proves which matches. `options.tsPreCompilationDeps: true` (type-only imports count). Programmatic API `import { cruise } from "dependency-cruiser"` is ESM, async; violation field shape UNVERIFIED → the test **spawns the CLI and asserts its exit code + rule name in output**, not the API. Source: research 2026-11-27 (`Q-F-4-5.md`): https://github.com/sverweij/dependency-cruiser doc/rules-reference.md, cli.md, api.md, options-reference.md, faq.md. Applies to: 1.01, 1.04.
- Q-F-5 [C] (asked by Task 1.01) pnpm 12.11.2.
  → Build scripts: `allowBuilds` map in `pnpm-workspace.yaml` (e.g. `allowBuilds: { electron: true, esbuild: true }`); `onlyBuiltDependencies` "removed in v11 and replaced by `allowBuilds`"; `strictDepBuilds` default `true` → unlisted build scripts fail the install; pnpm no longer reads the `pnpm` field of `package.json`. Root bins: "For workspaces, `<workspace root>/node_modules/.bin` is also added to the PATH". `packageManager: "pnpm@12.11.2"` → "pnpm switches to the pinned one" (pending Q-F-9). Source: research 2026-11-27 (`Q-F-4-5.md`): https://pnpm.io/settings, /settings/build, /cli/run, /package_json, /blog/releases/11.0; local `pnpm help install` (`--allow-build … appended to allowBuilds`). Applies to: 1.01, wave-2 prep.
- Q-F-6 [C] (asked by Task 1.05) Playwright Electron.
  → `_electron` is documented only from `playwright` (`const { _electron: electron } = require('playwright')`); experimental; "Supported Electron versions are: v21+"; launch options `args` ("You typically pass the main script name here"), `env` ("Defaults to `process.env`"), `executablePath`; `ElectronApplication.firstWindow()`, `evaluate()`, `windows()`, `close()` exist. Ruling (parent): runner `@playwright/test` 1.65.1 for `test`/`expect`; `_electron` imported from `playwright` 1.65.1; both devDeps of `apps/desktop`. Source: research 2026-11-27 (`Q-F-1-6-7-8.md`): https://playwright.dev/docs/api/class-electron, https://playwright.dev/docs/api/class-electronapplication. Applies to: 1.05.
- Q-F-7 [C] (asked by Task 1.03) ULID validation.
  → `z.ulid()` exists in zod v4 → use it (option a); no hand-written regex. Source: https://zod.dev/api (research 2026-11-27, `Q-F-1-6-7-8.md`). Applies to: 1.03.
- Q-F-8 [C] (asked by Task 1.02) GitHub Actions.
  → `actions/checkout@v7`; `pnpm/action-setup@v6` (`version` "Optional when `package.json` declares pnpm in `packageManager`"); `actions/setup-node@v7` with `cache: 'pnpm'` ("Package manager should be pre-installed" → pnpm/action-setup runs first). Runners: `ubuntu-latest` (x64, Ubuntu 24.04), `windows-latest` (x64), `macos-15` (arm64), `macos-15-intel` (x64); **`macos-14` is not listed** → CI uses `macos-15` where spec 15 §6 / PLAN 1.02 say `macos-14` (fact correction; spec 15 §6 and PLAN 1.02 already updated). Source: research 2026-11-27 (`Q-F-1-6-7-8.md`): https://github.com/actions/checkout, https://github.com/actions/setup-node, https://github.com/pnpm/action-setup, https://docs.github.com/en/actions/reference/runners/github-hosted-runners. Applies to: 1.02.

Rulings and sourced answers (binding for every task):

- Q-F-11 [B] (asked by planner, hot files) Who owns hot files in this unit? → Task 1.01 is alone in wave 1 and its deliverable *is* the hot files, so its builder creates root `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `turbo.json`, `tsconfig.base.json`, `.gitignore`, `tooling/eslint/`, the skeleton `.dependency-cruiser.cjs`, and the three package skeletons, and is the one builder allowed to run `pnpm add` (base toolchain only, exact pins from Q-F-1). From wave 2 on, the normal rule holds: the parent adds every wave-2 dependency in the wave-prep commit and builders never run `pnpm add`; each wave-2 task owns **its own package's** `package.json` for `scripts` / `exports` / `main` / `type` fields only, never dependency fields (so `pnpm install --frozen-lockfile` keeps passing). `.github/workflows/ci.yml` (a CI hot file) is owned by Task 1.02 because PLAN assigns it there and no wave-mate touches it. Source: `docs/process/parallel-work.md` "Hot files belong to the parent"; PLAN 1.01/1.02 Files. Applies to: all. Cost if wrong: a later dependency change needs one extra wave-prep commit; no rework.
- Q-F-12 [B] (Task 1.01, 1.03, 1.04) Internal package shape → `@kine/schema` and `@kine/core` are source-only workspace packages: `"type": "module"`, `"exports": { ".": "./src/index.ts" }`, no `build` script in unit F (turbo skips packages without the script); `typecheck` = `tsc --noEmit -p tsconfig.json`. `apps/desktop` (`@kine/desktop`) `build` = `electron-vite build`. TS project references are added when the first cross-package import appears (Task 1.06); unit F has none. Every package tsconfig `extends` `../../tsconfig.base.json` (`strict: true`, `moduleResolution: "bundler"`, `module: "ESNext"`, `noEmit` per package). `@kine/schema` tsconfig sets `"types": []` (no Node types: forbidden `node:*`). Source: 01 §2 Toolchain. Cost if wrong: switching to emitted `dist/` later touches three package.json files.
- Q-F-13 [B] (Task 1.01, 1.04) dependency-cruiser and base-tool wiring → base tools (`turbo`, `typescript`, `eslint`, `typescript-eslint`, `vitest`, `dependency-cruiser`, `@types/node`) are root devDependencies; their bins reach package scripts via the workspace-root `node_modules/.bin` on PATH (Q-F-5). Because depcruise paths are cwd-relative (Q-F-4), each package's `lint` runs it **from the repo root**: `eslint . && cd ../.. && depcruise <pkg-path>/src --config .dependency-cruiser.cjs` (`<pkg-path>` = `packages/schema`, `packages/core`, `apps/desktop`). 1.01 creates `.dependency-cruiser.cjs` with `forbidden: []` and `options: { tsPreCompilationDeps: true }`; turbo `globalDependencies` includes `.dependency-cruiser.cjs` and `tsconfig.base.json`. Task 1.04 owns the rules for all three packages — names `core-no-electron`, `core-no-react`, `core-no-apps`, `schema-only-zod-no-node`, `renderer-no-core`, `renderer-no-node`. Source: 01 §2 table; PLAN 1.04 Files; Q-F-4, Q-F-5. Cost if wrong: moving the depcruise call to a root turbo task = edit of root package.json + turbo.json.
- Q-F-14 [B] (Task 1.01, 1.02, 1.05) e2e task → `turbo.json` defines `e2e` (`dependsOn: ["build"]`, `cache: false`). `pnpm verify` stays exactly `turbo run lint typecheck test build && bash scripts/guard.sh` (binding, human) — e2e is **not** in verify. CI mac/win jobs run `pnpm turbo run build e2e` (14 §9: e2e required on mac + win). `@kine/desktop` script `e2e` = `playwright test`. Cost if wrong: rename of one turbo task.
- Q-F-15 [B] (Task 1.02) `actionlint` is not installed, Homebrew is absent, the parent installs no system tools, and there is no git remote → `actionlint` acceptance = **NOT RUN (not installed)**. Replacement local check with what is installed: a structural check with the system Ruby's bundled YAML parser (`/usr/bin/ruby -ryaml`, verified present on this Mac 2026-11-27; no install), which loads `.github/workflows/ci.yml` and asserts the shape listed in Task 1.02's acceptance (exits non-zero on any mismatch). The check is a one-off command run by the builder and verifier, not a committed script or repo dependency. "CI run" acceptance = **NOT RUN (no remote)**. Cost if wrong: an expression/syntax error that only actionlint would catch surfaces on the first real CI run.
- Q-F-16 [B] (Task 1.02) CI shape → `on: pull_request` and `push: branches: [main]`. Job `verify` on `ubuntu-latest`: `actions/checkout@v7` with `fetch-depth: 0` and, when the run is not on `main`, `git fetch origin main:main` so `scripts/guard.sh` G7/G8 (`git merge-base HEAD main`, `scripts/guard.sh:59,85`) see the real base; `pnpm/action-setup@v6` (no `version`, reads `packageManager`); `actions/setup-node@v7` with `node-version: 24`, `cache: 'pnpm'`; `pnpm install --frozen-lockfile`; `pnpm verify`. Job `build` matrix `os: [macos-15, windows-latest]`: same setup + install, then `pnpm turbo run build e2e`. No secrets, no provider keys (15 §6). Turbo remote cache off (default). Cost if wrong: workflow edit.
- Q-F-17 [B] (Task 1.02) Commitlint in CI (15 §7 "enforced by commitlint in CI") is not in the 1.02 row; local `.githooks/commit-msg` enforces it today. → Out of unit F; parked as `PLAN.md` PL-5. Cost if wrong: one extra CI step later.
- Q-F-18 [B] (Task 1.03) Envelope details the spec leaves open → (1) `type` fields are `z.string().min(1)` and `payload` is `z.unknown()`: the typed command/query map arrives with `schema/commands/*` and `KineClient` (1.06+), which narrow it; (2) the base `Event` schema `{ seq, ts, type, entityId, data, causedBy? }` (03 §2) lives in `envelope.ts` as `EventSchema` with `type: z.string()`; the event catalogue goes to `schema/events.ts` (Task 1.08); (3) include `{ kind: 'unsubscribe', id, stream }` (03 §1 lists it, the §1 shape omits it); (4) the 4 MB payload cap (03 §1) is enforced by the engine transport (1.06), not by the zod schema; (5) `Stream` = `'app'` or `project:<ULID>` (regex built from `z.ulid()` semantics: `^project:` + 26-char ULID; or `z.string().refine` delegating to `z.ulid()`). Cost if wrong: small schema edits before any consumer exists.
- Q-F-19 [B] (Task 1.03) IDs → `ids.ts` exports `UlidSchema = z.ulid()` (Q-F-7), type `Ulid` (unbranded `string`), and `LOCAL_DESKTOP_CLIENT_ID = 'local-desktop'` (03 §1: "V1 has one client `local-desktop`"). Cost if wrong: branding later is additive.
- Q-F-20 [A] (Task 1.03) `ErrorCode` values → exactly the 27 codes of `docs/spec/09-offline-errors.md` § Error taxonomy, `scope` = `'card'|'provider'|'llm'|'app'` (03 §8). Source: cited lines.
- Q-F-21 [B] (Task 1.04) `packages/core/src/index.ts` is a barrel (`export … from` lines only, union-merged per `.gitattributes`); unit F exports nothing functional — no engine API is invented before 1.06 defines it. The boundary test lives in `packages/core/test/boundaries.test.ts` with fixtures under `packages/core/test/fixtures/boundaries/` (fixtures excluded from tsc, eslint and `depcruise packages/core/src`; `scripts/guard.sh` already excludes `fixtures` dirs, `scripts/guard.sh:9`). Cost if wrong: file moves only.
- Q-F-22 [B] (all) Test layout → unit tests colocated as `src/**/*.test.ts`; fixtures in `packages/<pkg>/test/fixtures/`; e2e in `apps/desktop/e2e/` (matches PLAN 1.34/1.36 paths). Cost if wrong: file moves.
- Q-F-23 [A] (Task 1.05) Fuses are out of 1.05: they are flipped at package time in `afterPack` (12 §4, 15 §2) → Task 1.35. The smoke test launches the unpackaged built app (`electron` + `out/main/index.js`), where no fuse is flipped, so `EnableNodeCliInspectArguments` is on (Playwright needs it, 14 §7).
- Q-F-24 [B] (Task 1.05) Preload surface in 1.05 → the preload exists, is a single CJS bundle (Q-F-2), is wired with `sandbox: true` + `contextIsolation: true`, and exposes **nothing** yet; `window.kine` (`post / onMessage / onPortReset`, 03 §6) arrives with the port broker in Task 1.06 via `contextBridge.exposeInMainWorld('kine', …)` (Q-F-3). Cost if wrong: none (1.06 owns the bridge).
- Q-F-25 [B] (Task 1.05) Scope of security handlers → included: `app.enableSandbox()` before ready (Q-F-3), `setWindowOpenHandler(() => ({ action: 'deny' }))`, `will-navigate` + `will-frame-navigate` + `will-redirect` `preventDefault` unless `details.url` is the app origin (12 §3; Q-F-3), `session.setPermissionRequestHandler` deny-all (12 §3). Deferred to the first task that needs them, parked as `PLAN.md` PL-6: `shell.openExternal` https allowlist (host list not in spec), `app.requestSingleInstanceLock()` (01 §1; must not break parallel e2e runs with different `KINE_USER_DATA`), audio permission (slice 5). Cost if wrong: one later task adds them.
- Q-F-26 [B] (Task 1.05) `KINE_USER_DATA` and CSP → if the env var is a non-empty string, main resolves it to an absolute path, creates it (`mkdirSync` recursive, since `setPath` throws on a missing dir), and calls `app.setPath('userData', abs)` at module top level before `ready` (Q-F-3); honoured in every build (DL-22 does not restrict it to test builds). Unset/empty → Electron default. Pure helper `resolveUserDataDir(env): string | null` in `apps/desktop/src/main/user-data.ts` with a vitest unit. CSP → one static `<meta http-equiv="Content-Security-Policy">` in `src/renderer/index.html` with the exact 12 §3 string, plus the same value as a `Content-Security-Policy` header on every `app://` `Response` from `protocol.handle` (DL-25). `pnpm dev` (HMR) working under the strict CSP is **not** unit-F acceptance — if electron-vite dev breaks under it, the builder reports it (parked as `PLAN.md` PL-7). Cost if wrong: dev-only CSP tweak later.
- Q-F-27 [B] (parent) Wave 2 has 4 tasks with Max parallel 3 → dispatch 1.05 (longest, most questions), 1.03, 1.04 first; 1.02 takes the first free slot. Integration stays in plan order. Cost if wrong: minutes.
- Q-F-29 [B] (Task 1.05; host left to 1.05 by 12 §3 "host fixed by task 1.05") App origin → scheme `app`, host `kine`: origin `app://kine`, renderer entry `app://kine/index.html`, assets `app://kine/<path>` served from `out/renderer` (relative to the built main, resolved with `path.relative` rejecting `..` / absolute escapes → 404, as in the docs' `app` scheme example). Privileges `{ standard: true, secure: true, supportFetchAPI: true }` (12 §3); no `bypassCSP`. `isAppOrigin(url)` = `new URL(url).origin === 'app://kine'` (or the dev server origin when `!app.isPackaged && ELECTRON_RENDERER_URL`). Exported constants `APP_SCHEME = 'app'`, `APP_HOST = 'kine'`, `APP_ORIGIN = 'app://kine'` from `apps/desktop/src/main/security.ts` for 1.06. Cost if wrong: one constant change before 1.06 consumes it.
- Q-F-30 [B] (Task 1.01; parent fact: unit S adds `spikes/**`, `tooling/ffmpeg/**`) Exclusion of spike code → by construction: `pnpm-workspace.yaml` lists `packages/*`, `apps/*` and **`tooling/eslint`** explicitly (no `tooling/*` glob, so `tooling/ffmpeg` is never a workspace package; `spikes/**` is not matched); there is no root-level eslint/tsc/vitest run — every lint/typecheck/test runs per workspace package over its own dir; turbo only runs workspace packages; depcruise is given explicit `<pkg>/src` paths. Unit F adds no formatter (none in the spec). Cost if wrong: a spike file breaks `pnpm verify` → add a negation glob.
- Q-F-28 [B] (Task 1.05) Module format of `apps/desktop` → `"type": "module"` (consistent with the other packages); main builds as ESM (Electron 28+, Q-F-2); preload is forced to a single CJS bundle via `build.rollupOptions.output.format: 'cjs'` + `build.externalizeDeps: false` in the `preload` section; main points `webPreferences.preload` at the file electron-vite actually emits in `out/preload/` (the e2e proves the preload loads, e.g. no preload error in the console). Cost if wrong: config tweak in one file.

- Q-F-31 [B] (raised by review of Task 1.01) `pnpm-workspace.yaml` carries `minimumReleaseAgeExclude` for `eslint@10.16.0` and `@eslint/config-array@0.23.7`.
  → Accepted: the Q-F-1 exact pins are newer than pnpm 12's minimum-release-age gate; excluding exactly those two versions keeps the gate for everything else. Source: parent ruling 2026-11-27. Applies to: all. Cost if wrong: two freshly released packages bypass the supply-chain delay; remove the entries once they age past the gate.

- Q-F-32 [B] (raised by review of Task 1.05) Q-F-29 says "compare `.origin` with `app://kine`", but WHATWG URL gives `.origin === 'null'` for non-special schemes such as `app:`.
  → `isAppOrigin` compares `protocol === 'app:'` and `host === 'kine'`; `.origin` is used only for the http(s) dev-server URL. Task 1.06's port check reuses `isAppOrigin`, never `.origin`. Source: parent ruling 2026-11-27 (review of 1.05). Applies to: 1.05, 1.06. Cost if wrong: one helper change.

- Q-F-33 [B] (raised by kine-verifier, slice-F D1) `apps/desktop/src/main/index.ts` serves `app://` files with `net.fetch(pathToFileURL(file))`, i.e. main builds `file:` URLs internally, against DL-25 "`loadFile`/`file:` are never used" and 12 §3 "`file:` is not allowed anywhere".
  → Serve `app://` from disk with `node:fs/promises` (`readFile` or a stream) and an explicit `Content-Type` map for the extensions electron-vite emits (`.html`, `.js`, `.mjs`, `.css`, `.json`, `.map`, `.svg`, `.png`, `.jpg`, `.webp`, `.woff`, `.woff2`, `.ico`; unknown → `application/octet-stream`), keeping `resolveAppFile` containment, the CSP header and 404 rules; no `file:` URL anywhere in main. Fix commit `fix(desktop): serve app scheme without file urls`. Source: DL-25, parent ruling 2026-11-27. Applies to: 1.05, 1.06. Cost if wrong: a small MIME map to maintain.
- Q-F-34 [B] (kine-verifier V8, slice-F D2) build/test tooling sat under `dependencies` in `apps/desktop/package.json`.
  → Parent moved everything except `react`/`react-dom` to `devDependencies` (commit `chore(deps): move desktop build tooling to dev dependencies`). Source: Q-F-6. Cost if wrong: none at runtime (vite bundles); 1.35 packaging may revisit.

## Tasks

### Task 1.01 — Monorepo scaffold

- **Implements:** `docs/spec/PLAN.md:120` "`pnpm i && pnpm turbo run lint typecheck test build` green with empty packages; root `pnpm verify` = `turbo run lint typecheck test build && bash scripts/guard.sh`; `prepare` script runs `git config core.hooksPath .githooks`". `docs/spec/01-architecture.md` §2: "package.json pnpm workspaces, turbo · pnpm-workspace.yaml · turbo.json · packages/ schema/ core/ · apps/ desktop/ · tooling/ eslint config, tsconfig base". 01 §2 Toolchain: "TypeScript strict, project references, `moduleResolution: bundler`".
- **Exact values:**
  - Root scripts (human, binding; PLAN 1.01): `"verify": "turbo run lint typecheck test build && bash scripts/guard.sh"`, `"prepare": "git config core.hooksPath .githooks"`.
  - `packageManager`: `"pnpm@12.11.2"` (DL-24).
  - Root devDependencies, exact: `turbo@2.11.13`, `typescript@6.0.3`, `eslint@10.16.0`, `typescript-eslint@8.74.0`, `vitest@5.1.2`, `dependency-cruiser@18.9.0`, `@types/node@24.19.4` (Q-F-1, Q-F-13).
  - `pnpm-workspace.yaml`: `packages: [packages/*, apps/*, tooling/eslint]` (Q-F-30); `allowBuilds: { electron: true, esbuild: true }` (Q-F-5).
  - Package names: `@kine/schema`, `@kine/core` (01 §2 table), `@kine/desktop`, `@kine/eslint-config` for `tooling/eslint` (Q-F-11).
  - `turbo.json` (Q-F-1, Q-F-13, Q-F-14): `"$schema": "https://turborepo.dev/schema.json"`, `globalDependencies: ["tsconfig.base.json", ".dependency-cruiser.cjs"]`, `tasks`: `build` (`dependsOn: ["^build"]`, `outputs: ["dist/**", "out/**"]`), `lint`, `typecheck`, `test`, `e2e` (`dependsOn: ["build"]`, `cache: false`).
  - `tsconfig.base.json`: `strict: true`, `moduleResolution: "bundler"`, `module: "ESNext"` (01 §2; Q-F-12).
  - ESLint flat config `no-restricted-imports` presets from the 01 §2 boundary table: `schema` forbids `node:*`, `electron`, `react`, `react-dom`; `core` forbids `electron`, `react`, `react-dom`, `apps/*` paths; `renderer` forbids `@kine/core` and `node:*` (also G1/G2, `scripts/guard.sh:30-36`).
  - Per-package scripts: `lint` = `eslint . && cd ../.. && depcruise <pkg-path>/src --config .dependency-cruiser.cjs` (Q-F-13); `test` = `vitest run --passWithNoTests`; `typecheck` = `tsc --noEmit -p tsconfig.json`.
  - `.dependency-cruiser.cjs` skeleton: `module.exports = { forbidden: [], options: { tsPreCompilationDeps: true } }` (Q-F-4).
  - `.gitignore` additions: `test-results/`, `playwright-report/`, `*.tsbuildinfo` (existing entries kept).
- **Interfaces:** creates the workspace, package names and turbo task names consumed by every later task.
- **Depends on:** none.
- **Owns:** package.json, pnpm-workspace.yaml, pnpm-lock.yaml, turbo.json, tsconfig.base.json, .gitignore, .dependency-cruiser.cjs, tooling/eslint/package.json, tooling/eslint/index.js, packages/schema/package.json, packages/schema/tsconfig.json, packages/schema/eslint.config.js, packages/schema/src/index.ts, packages/core/package.json, packages/core/tsconfig.json, packages/core/eslint.config.js, packages/core/src/index.ts, apps/desktop/package.json, apps/desktop/tsconfig.json, apps/desktop/eslint.config.js, apps/desktop/src/main/index.ts
- **Needs deps:** none from the parent — this task adds the root base toolchain itself with the exact pins above (Q-F-11).
- **Files:** Owns + read `scripts/guard.sh`, `.githooks/commit-msg`, `.gitattributes`, `docs/spec/01-architecture.md`.
- **Steps:**
  - Root `package.json` (private, `packageManager`, scripts `verify`/`prepare`, base devDeps with exact versions), `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.gitignore` additions.
  - `tooling/eslint`: shared flat-config package (`@kine/eslint-config`) exporting a base config (typescript-eslint) and the three boundary presets.
  - Three package skeletons with `package.json` (`"type": "module"`, scripts `lint`, `typecheck`, `test`; desktop also a placeholder `build` = `tsc --noEmit -p tsconfig.json` until 1.05), `tsconfig.json` extending the base, `eslint.config.js` using the right preset (desktop: renderer preset scoped to `src/renderer/**`, `out/` ignored), `@kine/eslint-config: "workspace:*"` devDependency, and a placeholder `src/index.ts` / `src/main/index.ts` containing `export {};`.
  - Skeleton `.dependency-cruiser.cjs`.
  - `pnpm install` → `pnpm turbo run lint typecheck test build` → `pnpm verify`; commit.
- **Acceptance:**
  - `pnpm install` exits 0 and afterwards `git config --get core.hooksPath` prints `.githooks`.
  - `pnpm turbo run lint typecheck test build` exits 0 with all three packages in the run.
  - `pnpm verify` exits 0 and prints `guards: PASS`.
  - `pnpm install --frozen-lockfile` exits 0 (lockfile committed and consistent).
  - Every root devDependency version in `package.json` is an exact pin equal to the Global constraints table.
  - Spike code excluded (Q-F-30): `pnpm ls -r --depth -1` lists only the root, `@kine/schema`, `@kine/core`, `@kine/desktop`, `@kine/eslint-config`; with a throwaway file `spikes/tmp-check.ts` and `tooling/ffmpeg/tmp-check.ts` containing a type error, `import 'electron'` and `console.log(1)`, `pnpm turbo run lint typecheck test build` still exits 0 (files removed afterwards; `bash scripts/guard.sh` does not scan `spikes/`, and its G6 scan of `tooling` only looks for secrets).
  - `.gitignore` keeps `.spike-out/` and `.worktrees/` (already on main) and adds only the entries above.
  - "CI smoke": NOT RUN (no CI until 1.02, no remote).
- **Test:** `pnpm install && git config --get core.hooksPath && pnpm turbo run lint typecheck test build && pnpm verify` — all exit 0, last line `guards: PASS`.
- **Review:** light
- **Commit:** `chore: scaffold pnpm turbo monorepo`
- **Known questions:** Q-F-1, Q-F-4, Q-F-5, Q-F-9, Q-F-11, Q-F-12, Q-F-13, Q-F-14, Q-F-22, Q-F-30

### Task 1.02 — CI pipeline

- **Implements:** `docs/spec/PLAN.md:121` "`pnpm verify` (incl. `scripts/guard.sh`) on ubuntu; build on macos-15 + windows" (Q-F-8). `docs/spec/15-build-release.md` §6: "PR → ubuntu: lint, typecheck, unit, contract · macos arm64: build test-app, integration, e2e · windows-latest: build test-app, integration, e2e"; "Caching: pnpm store, turbo remote cache off (local cache per job)"; "No provider keys in CI".
- **Exact values:** `actions/checkout@v7`, `pnpm/action-setup@v6` (no `version` input), `actions/setup-node@v7` with `node-version: 24`, `cache: 'pnpm'`, after pnpm setup (Q-F-8); runners `ubuntu-latest`, `macos-15`, `windows-latest` (Q-F-8); Node 24 (01 §1 "Utility process (Node 24)"); job layout, `fetch-depth: 0` + local `main` ref (Q-F-16); mac/win step `pnpm turbo run build e2e` (Q-F-14).
- **Interfaces:** none (consumes root `verify` script and turbo tasks from 1.01).
- **Depends on:** 1.01
- **Owns:** .github/workflows/ci.yml
- **Needs deps:** none (no host tool installs, Q-F-15).
- **Files:** Owns + read `package.json`, `turbo.json`, `scripts/guard.sh`.
- **Steps:**
  - Write `ci.yml` with jobs `verify` (ubuntu) and `build` (matrix `macos-15`, `windows-latest`) per Q-F-16.
  - Run the Ruby structural check (Test line); `pnpm verify`; commit.
- **Acceptance:**
  - `actionlint`: **NOT RUN (not installed, Q-F-15)**.
  - The Ruby structural check below exits 0.
  - The workflow triggers on `pull_request` and `push` to `main`; job `verify` runs on `ubuntu-latest` and its last step is `pnpm verify`; job `build` matrix contains exactly `macos-15` and `windows-latest` and runs `pnpm turbo run build e2e`; `pnpm/action-setup@v6` precedes `actions/setup-node@v7` in every job; every install uses `--frozen-lockfile`; `grep -c 'secrets\.' .github/workflows/ci.yml` prints 0.
  - `pnpm verify` exits 0.
  - CI run: **NOT RUN (no remote)**.
- **Test:** `/usr/bin/ruby -ryaml -e 'w=YAML.load_file(".github/workflows/ci.yml"); on=w["on"]||w[true]; j=w["jobs"]; ok = on.key?("pull_request") && on["push"]["branches"]==["main"] && j["verify"]["runs-on"]=="ubuntu-latest" && j["verify"]["steps"].last["run"].to_s.strip=="pnpm verify" && j["build"]["strategy"]["matrix"]["os"].sort==["macos-15","windows-latest"] && j["build"]["steps"].any?{|s| s["run"].to_s.include?("pnpm turbo run build e2e")} && j.values.all?{|x| u=x["steps"].map{|s| s["uses"].to_s}; u.index{|v| v.start_with?("pnpm/action-setup@v6")} < u.index{|v| v.start_with?("actions/setup-node@v7")}}; abort("ci.yml structure mismatch") unless ok; puts "ci.yml ok"' && pnpm verify` — prints `ci.yml ok`, then `guards: PASS`. (Ruby's YAML may parse the `on:` key as boolean `true`, hence `w[true]`.)
- **Review:** light
- **Commit:** `ci: add lint typecheck test build workflow`
- **Known questions:** Q-F-8, Q-F-9, Q-F-14, Q-F-15, Q-F-16, Q-F-17

### Task 1.03 — Schema package base

- **Implements:** `docs/spec/PLAN.md:122` "Envelope + KineError zod types exported". `docs/spec/03-api-contract.md` §1:
  ```
  Envelope =
   | { kind:'command', id: ULID, clientId: string, stream:'app'|`project:${ULID}`, type: CommandType, payload: unknown, sentAt: number }
   | { kind:'query',   id: ULID, clientId: string, stream, type: QueryType, payload }
   | { kind:'subscribe', id: ULID, stream, afterSeq: number | null }
   | { kind:'result', id: ULID, ok: true, data } | { kind:'result', id, ok:false, error: KineError }
   | { kind:'frame', stream, fromSeq: number, toSeq: number, events: Event[] }
   | { kind:'stream.reset', stream, reason:'compacted'|'schema' }
  ```
  03 §2: `Event = { seq: number, ts: number, type: EventType, entityId: string, data: unknown, causedBy?: ULID }`. 03 §8: `KineError = { code: ErrorCode, message: string, retryable: boolean, scope?: 'card'|'provider'|'llm'|'app', provider?: string, providerCode?: string, providerMessage?: string, attempt?: number, at: number }`.
- **Exact values:**
  - `ErrorCode` (27, `docs/spec/09-offline-errors.md` § Error taxonomy): `network_unreachable`, `timeout`, `rate_limited`, `quota_exhausted`, `auth_invalid`, `permission_denied`, `model_not_enabled`, `model_unavailable`, `content_rejected`, `real_person_detected`, `invalid_request`, `provider_error`, `provider_overloaded`, `submit_unconfirmed`, `result_expired`, `download_failed`, `disk_full`, `llm_not_installed`, `llm_signed_out`, `llm_limit`, `llm_invalid_output`, `llm_failed`, `llm_capability_missing`, `locked`, `preflight_failed`, `dependency_blocked`, `internal`.
  - `scope`: `card | provider | llm | app` (03 §8). `stream.reset` reasons: `compacted | schema` (03 §1). Client id `local-desktop` (03 §1).
  - zod 4.6.7, `import * as z from "zod"`; `z.ulid()`, `z.discriminatedUnion`, `z.literal`, `z.infer` (https://zod.dev/api; Q-F-1, Q-F-7).
  - Open details ruled in Q-F-18, Q-F-19.
- **Interfaces:** exports from `@kine/schema` (via `src/index.ts` barrel): `UlidSchema`, `Ulid`, `LOCAL_DESKTOP_CLIENT_ID`, `StreamSchema`, `Stream`, `EventSchema`, `Event`, `EnvelopeSchema`, `Envelope`, plus per-kind schemas `CommandEnvelopeSchema`, `QueryEnvelopeSchema`, `SubscribeEnvelopeSchema`, `UnsubscribeEnvelopeSchema`, `ResultEnvelopeSchema`, `FrameEnvelopeSchema`, `StreamResetEnvelopeSchema`; `ERROR_CODES` (readonly tuple), `ErrorCodeSchema`, `ErrorCode`, `KineErrorSchema`, `KineError`. `EnvelopeSchema` discriminates on `kind` (result: on `ok` within).
- **Depends on:** 1.01
- **Owns:** packages/schema/package.json, packages/schema/tsconfig.json, packages/schema/eslint.config.js, packages/schema/vitest.config.ts, packages/schema/src/index.ts, packages/schema/src/ids.ts, packages/schema/src/ids.test.ts, packages/schema/src/errors.ts, packages/schema/src/errors.test.ts, packages/schema/src/envelope.ts, packages/schema/src/envelope.test.ts
- **Needs deps:** `zod@4.6.7` in `packages/schema` (wave-2 prep).
- **Files:** Owns + read `docs/spec/03-api-contract.md`, `docs/spec/09-offline-errors.md`.
- **Steps (TDD, required for schema):**
  - `ids.test.ts` first: a valid ULID accepted; 25-char string, 27-char string and a string with `U` rejected → implement `ids.ts` with `z.ulid()`.
  - `errors.test.ts`: every one of the 27 codes parses; unknown code rejected; missing `at`/`retryable` rejected; round-trip `parse(x)` deep-equals `x` for a full and a minimal `KineError` → implement `errors.ts`.
  - `envelope.test.ts`: one valid sample per kind (incl. both `result` variants and `unsubscribe`) round-trips unchanged; rejects missing `clientId` on command, bad `kind`, `stream: 'project:nope'`, `afterSeq: 'x'` (spec types it only as `number | null`; add no further bounds), `reason: 'other'` → implement `envelope.ts`.
  - Barrel `src/index.ts`: `export * from './ids'` etc. only.
  - `vitest.config.ts` only if defaults do not pick up `src/**/*.test.ts`.
- **Acceptance:**
  - `pnpm --filter @kine/schema test` passes: round-trip for every envelope kind, `KineError` with all 27 codes, ULID positive/negative cases.
  - `EnvelopeSchema`, `KineErrorSchema`, `ErrorCodeSchema`, `UlidSchema` and their inferred types are importable from `@kine/schema` (barrel).
  - `packages/schema/src` imports only `zod` (eslint + depcruise + guard G1 green).
  - `pnpm verify` exits 0.
- **Test:** `pnpm --filter @kine/schema test && pnpm verify` — all tests pass, `guards: PASS`.
- **Review:** full (protocol contract)
- **Commit:** `feat(schema): add envelope and error types`
- **Known questions:** Q-F-1, Q-F-7, Q-F-12, Q-F-18, Q-F-19, Q-F-20, Q-F-22

### Task 1.04 — Core package base + boundaries

- **Implements:** `docs/spec/PLAN.md:123` "Importing `electron` in core fails CI". `docs/spec/01-architecture.md` §1 Engine "Must never: Import `electron` (enforced), touch windows"; §2 boundary table (Global constraints); §4 V2-1 "All in `@kine/core`, no electron import · Check: dependency-cruiser rule in CI".
- **Exact values:**
  - Forbidden per package (01 §2 table): core (`^packages/core/`) → `electron`, `react`, `react-dom`, anything under `apps/`; schema (`^packages/schema/src`) → Node builtins / `node:*`, `electron`, `react`; desktop renderer (`^apps/desktop/src/renderer`) → `@kine/core` (`packages/core`), Node builtins / `node:*`.
  - Rule names (Q-F-13): `core-no-electron`, `core-no-react`, `core-no-apps`, `schema-only-zod-no-node`, `renderer-no-core`, `renderer-no-node`; all `severity: 'error'`.
  - dependency-cruiser 18.9.0 facts (Q-F-4): paths are cwd-relative → always run from repo root; exit code = number of `error` violations; forbidden-module rules cover the resolved (`to.path`) and unresolved (`to.couldNotResolve` / `to.dependencyTypes`) cases; `options.tsPreCompilationDeps: true`; test uses the CLI, not the API.
  - Note: the vendor-LLM placement rule (08 "dependency-cruiser rule in CI") belongs to Task 1.21, not here.
- **Interfaces:** `packages/core/src/index.ts` barrel (Q-F-21); `.dependency-cruiser.cjs` rule set used by every package's `lint` (wired in 1.01).
- **Depends on:** 1.01
- **Owns:** .dependency-cruiser.cjs, packages/core/package.json, packages/core/tsconfig.json, packages/core/eslint.config.js, packages/core/vitest.config.ts, packages/core/src/index.ts, packages/core/test/boundaries.test.ts, packages/core/test/fixtures/boundaries/imports-electron.ts, packages/core/test/fixtures/boundaries/imports-react.ts
- **Needs deps:** none (dependency-cruiser and vitest are root devDeps from 1.01).
- **Files:** Owns + read `scripts/guard.sh`, `tooling/eslint/index.js`, `docs/spec/01-architecture.md`.
- **Steps (TDD):**
  - Fixtures `imports-electron.ts` (`import 'electron'`) and `imports-react.ts` (`import 'react'`); exclude `test/fixtures/**` from core tsconfig and eslint config.
  - `boundaries.test.ts` first: spawn `depcruise packages/core/test/fixtures/boundaries/<file> --config .dependency-cruiser.cjs` with `cwd` = repo root (resolved from the test file location) and assert non-zero exit + output containing `core-no-electron` / `core-no-react`; also assert `depcruise packages/core/src` exits 0. Red against the empty skeleton config.
  - Fill `.dependency-cruiser.cjs` with the six rules (resolved + unresolved variants) → green. If neither variant matches the unresolved fixture, stop with `NEEDS_CONTEXT` (the unresolved path shape is UNVERIFIED, Q-F-4).
  - Negative check by hand (not committed): add `import 'electron'` to `packages/core/src/index.ts` → `pnpm --filter @kine/core lint` exits non-zero naming `core-no-electron`; revert.
- **Acceptance:**
  - `pnpm --filter @kine/core test` passes, including both violation assertions and the clean-src assertion.
  - With a temporary `import 'electron'` in `packages/core/src/index.ts`, `pnpm --filter @kine/core lint` and `pnpm verify` both exit non-zero (dep-cruiser `core-no-electron`; guard G1 also fires); reverted afterwards (builder reports the command output).
  - `pnpm --filter @kine/schema lint` still exits 0 with the new rules.
  - `pnpm verify` exits 0.
- **Test:** `pnpm --filter @kine/core test && pnpm verify` — pass, `guards: PASS`; plus the negative check above.
- **Review:** full (architecture enforcement)
- **Commit:** `feat(core): add engine entry and import boundaries`
- **Known questions:** Q-F-4, Q-F-12, Q-F-13, Q-F-21, Q-F-22

### Task 1.05 — Electron shell, secure defaults

- **Implements:** `docs/spec/PLAN.md:124` "Window opens; `KINE_USER_DATA` overrides userData (DL-22); contextIsolation/sandbox/CSP per [12](12-security.md); nav + window-open blocked". `docs/spec/12-security.md` §3 (table + CSP block). `docs/spec/14-testing.md` §7 Launch/Isolation. Also the contract test for spec open item A-1 (electron-vite on Electron 45, Q-F-2).
- **Exact values:**
  - webPreferences (12 §3): `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `nodeIntegrationInWorker: false`, `webSecurity: true`, `allowRunningInsecureContent: false`; plus `app.enableSandbox()` before ready (Q-F-3, Q-F-25).
  - CSP (12 §3, exact):
    ```
    default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
    img-src 'self' app-media: data: blob:; media-src 'self' app-media: blob:;
    connect-src 'self'; font-src 'self'; object-src 'none'; frame-src 'none';
    base-uri 'none'; form-action 'none'
    ```
    delivered as meta tag + `Content-Security-Policy` header on the `app://` `Response` (12 §3, DL-25; header support UNVERIFIED → proven by the e2e, meta tag is the fallback).
  - New windows: `setWindowOpenHandler(() => ({ action: 'deny' }))`. Navigation: `will-navigate`, `will-frame-navigate`, `will-redirect` → `event.preventDefault()` unless `details.url` is the app origin (12 §3; Q-F-3). Permissions: `session.setPermissionRequestHandler` deny all (12 §3).
  - Remote content: none; renderer loads only bundled files from `app://kine/index.html` (DL-25, Q-F-29); dev server only in dev builds via `!app.isPackaged && process.env['ELECTRON_RENDERER_URL']` (12 §3; Q-F-2).
  - `KINE_USER_DATA`: Q-F-26 (mkdir + `app.setPath('userData', abs)` before ready).
  - electron-vite 6.0.0: entries `src/main/index.ts`, `src/preload/index.ts`, `src/renderer/index.html`; output `out/`; `"main": "./out/main/index.js"`; `defineConfig({ main, preload, renderer })`; no `externalizeDepsPlugin`; preload CJS single bundle (Q-F-2, Q-F-28).
  - Playwright 1.65.1: `test`/`expect` from `@playwright/test`; `_electron` from `playwright`; `electron.launch({ args: ['out/main/index.js'], env: { ...process.env, KINE_USER_DATA: <tmp> } })`; `firstWindow()`, `evaluate()`, `windows()`, `close()` (Q-F-6).
  - Electron 45.5.0, React 19.3.1 (`createRoot`).
  - No `console.log` in `apps/desktop/src` (guard G9); no `file://` in `apps/desktop/src/renderer` (guard G5).
- **Interfaces:** `apps/desktop/src/main/index.ts` creates the window; `resolveUserDataDir(env)` in `src/main/user-data.ts`; `APP_SCHEME`, `APP_HOST`, `APP_ORIGIN`, `isAppOrigin(url)` + `applySecurityHandlers(webContents)` in `src/main/security.ts` (reused by 1.06 for the port-handoff origin check, 12 §3 "Port handoff"). Preload exposes nothing (Q-F-24).
- **Depends on:** 1.01
- **Owns:** apps/desktop/package.json, apps/desktop/tsconfig.json, apps/desktop/tsconfig.node.json, apps/desktop/tsconfig.web.json, apps/desktop/eslint.config.js, apps/desktop/electron.vite.config.ts, apps/desktop/playwright.config.ts, apps/desktop/src/main/index.ts, apps/desktop/src/main/security.ts, apps/desktop/src/main/security.test.ts, apps/desktop/src/main/user-data.ts, apps/desktop/src/main/user-data.test.ts, apps/desktop/src/preload/index.ts, apps/desktop/src/renderer/index.html, apps/desktop/src/renderer/main.tsx, apps/desktop/src/renderer/App.tsx, apps/desktop/e2e/smoke.spec.ts
- **Needs deps:** in `apps/desktop` (wave-2 prep): `electron@45.5.0`, `electron-vite@6.0.0`, `vite@8.4.0`, `@vitejs/plugin-react@6.3.0`, `react@19.3.1`, `react-dom@19.3.1`, `@types/react@19.3.3`, `@types/react-dom@19.3.0`, `@playwright/test@1.65.1`, `playwright@1.65.1`; `allowBuilds` for `electron`/`esbuild` (from 1.01).
- **Files:** Owns + read `docs/spec/12-security.md`, `docs/spec/14-testing.md`, `scripts/guard.sh`.
- **Steps:**
  - Unit tests first for the pure helpers: `user-data.test.ts` (unset/empty → null; relative → absolute; absolute kept) and `security.test.ts` (`isAppOrigin` true for `app://kine/index.html` (Q-F-29), false for `https://example.com`, `file:///x`, `about:blank`; the window-open handler returns `{ action: 'deny' }`).
  - `electron.vite.config.ts` (main; preload with `output.format: 'cjs'` + `externalizeDeps: false`; renderer with `@vitejs/plugin-react`); `package.json` `main`, scripts `build` = `electron-vite build`, `dev` = `electron-vite dev`, `e2e` = `playwright test`, `test` = `vitest run --passWithNoTests`.
  - `src/main/index.ts`: apply `KINE_USER_DATA` first; `app.enableSandbox()`; register the privileged `app` scheme before `ready` and, after ready, `protocol.handle('app', …)` serving `out/renderer` for host `kine` with the CSP header and a path-escape check (Q-F-29); never `loadFile`/`file:` (DL-25); create one `BrowserWindow` with the 12 §3 webPreferences and the preload; apply nav/window-open/permission handlers; load the dev URL in dev, `app://kine/index.html` otherwise.
  - `src/renderer/index.html` with the exact CSP meta; `main.tsx` + `App.tsx` render a minimal placeholder (heading "Kine") with React 19 `createRoot`.
  - `e2e/smoke.spec.ts` + `playwright.config.ts` (per-test temp `KINE_USER_DATA`, no fixed ports).
  - If `electron-vite build` or the launch fails on Electron 45 → stop with `NEEDS_CONTEXT` (Q-F-2), do not switch tools.
- **Acceptance (all asserted in `e2e/smoke.spec.ts` unless noted):**
  - `electron-vite build` (6.0.0) succeeds with `electron.vite.config.ts` and Electron 45.5.0, producing `out/main`, `out/preload`, `out/renderer` (settles A-1 / Q-F-2; builder reports the output).
  - Launching the built app opens exactly one window whose renderer shows the placeholder.
  - With `KINE_USER_DATA=<tmp dir>`, `electronApp.evaluate(({ app }) => app.getPath('userData'))` equals the absolute tmp path.
  - Renderer isolation by behaviour (no `getLastWebPreferences`, Q-F-3): in the page `typeof require === 'undefined'`, `typeof process === 'undefined'`, `typeof module === 'undefined'`.
  - The renderer document has a CSP meta whose content equals the 12 §3 string (whitespace-normalised); an injected inline `<script>` does not execute and a `securitypolicyviolation` event fires. The window URL is `app://kine/index.html`, and the `index.html` response carries the same `Content-Security-Policy` header (assert via the main process, e.g. `electronApp.evaluate` + `net.fetch('app://kine/index.html')` reading `headers.get('content-security-policy')`, or a `page.on('response')` listener). If the header cannot be observed, record the UNVERIFIED result in the report and keep the meta tag (fallback per 12 §3); do not fail silently.
  - `app://kine/../../etc/hosts`-style escape requests return 404 (unit test on the path resolver or e2e fetch).
  - `window.open('https://example.com')` returns `null` and `electronApp.windows().length` stays 1.
  - `location.href = 'https://example.com'` leaves the window URL unchanged (navigation prevented).
  - `pnpm --filter @kine/desktop test` passes (helper units); `pnpm verify` exits 0 (G2, G5, G9 green).
  - Run locally on macOS x86_64 (Intel); mac arm64 / Windows runs: NOT RUN (no remote, no Windows machine).
- **Test:** `pnpm --filter @kine/desktop build && pnpm --filter @kine/desktop e2e && pnpm --filter @kine/desktop test && pnpm verify` — Playwright reports all smoke tests passed; `guards: PASS`.
- **Review:** full (security)
- **Commit:** `feat(desktop): add secure electron shell`
- **Known questions:** Q-F-2, Q-F-3, Q-F-5, Q-F-6, Q-F-10, Q-F-14, Q-F-22, Q-F-23, Q-F-24, Q-F-25, Q-F-26, Q-F-28, Q-F-29
