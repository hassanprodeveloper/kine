# 01 — Architecture

## 1. Process model

```mermaid
flowchart LR
  subgraph Renderer["Renderer (sandboxed, contextIsolation)"]
    UI[React 19 + React Flow v13<br/>Zustand store]
    Client[KineClient<br/>packages/schema/client]
  end
  subgraph Preload
    Bridge["window.kine<br/>(port relay only)"]
  end
  subgraph Main["Main process"]
    Win[Windows, tray, menus]
    Vault[SecretVault<br/>safeStorage async]
    Proto["app-media:// handler<br/>(Range/206)"]
    Sup[Engine supervisor]
    OS[Dialogs, notifications,<br/>shell, updater]
  end
  subgraph Engine["Utility process (Node 24)"]
    Core[packages/core]
    DB[(project.db / app.db<br/>better-sqlite3)]
    Track[Generation tracker]
    Ad[Provider adapters]
    CLI[Claude CLI runner]
    FF[ffmpeg runner]
  end
  UI --> Client --> Bridge
  Bridge <-->|MessagePort A| Core
  Sup <-->|parentPort: host RPC| Core
  Proto -->|media.resolve via parentPort| Core
  Core --> DB
  Ad -->|HTTPS| Providers[(Provider APIs)]
  CLI -->|spawn| Claude[(user's claude CLI)]
  FF -->|spawn| FFbin[(bundled ffmpeg LGPL)]
```

| Process | Owns | Must never |
|---|---|---|
| Renderer | Drawing, local UI state, store of entities received via events | Hold keys, make network calls, see file paths, import Node APIs |
| Preload | Receive `MessagePort` from main, expose `window.kine` (send, onFrame) | Contain business logic |
| Main | BrowserWindows, tray, single-instance lock, `safeStorage`, `app-media://`, dialogs, `shell.*`, OS notifications, auto-update, engine lifecycle | Do SQLite, polling, ffmpeg, HTTP to providers (keeps main event loop free) |
| Engine (utilityProcess) | All business logic: DB, commands, events, tracker, adapters, CLI runner, ffmpeg, files, connectivity | Import `electron` (enforced), touch windows |

Decisions:

- **Engine in `utilityProcess`** (DL-12): `utilityProcess.fork` runs full Node and is "the recommended alternative" to `RunAsNode` fork once fuses are flipped. https://www.electronjs.org/docs/latest/api/utility-process · https://www.electronjs.org/docs/latest/tutorial/fuses
- **Renderer ↔ engine direct**: main creates `MessageChannelMain`, sends one port to the engine and one to the renderer (`webContents.postMessage`). Main is not on the hot path. https://www.electronjs.org/docs/latest/tutorial/message-ports
- **Main ↔ engine "host RPC"** over `parentPort` for: `secrets.get`, `notify`, `media.resolve` (reverse direction), `dialog.*`, `shell.trashItem`, `net.isOnline` hints, `powerMonitor` suspend/resume.
- Custom protocols are not available inside utilityProcess (https://www.electronjs.org/docs/latest/api/net), so `app-media://` lives in main and asks the engine for `assetId → absolute path` (LRU cache 10k entries, invalidated by `asset.*` events).
- Engine crash: supervisor restarts it (max 3 in 60 s, then error screen). Renderer resubscribes with `afterSeq` and catches up ([03](03-api-contract.md#5-resumable-stream)).
- **Single instance**: `app.requestSingleInstanceLock()`; one window per open project; opening an already-open project focuses its window.

## 2. Monorepo

```
kine/
  package.json            pnpm workspaces, turbo
  pnpm-workspace.yaml
  turbo.json
  packages/
    schema/               zod: entities, commands, queries, events, errors, manifest schema, LLM step schemas, KineClient
    core/                 headless engine (no electron/react)
      src/
        app/              app.db, registry, settings
        project/          open/close, lock, migrations
        commands/         <namespace>/<verb>.ts — one file per command, auto-registered (DL-22)
        queries/          <name>.ts — one file per query, auto-registered
        events/           event log, seq, batching
        domain/           pure rules: state machines, locking, chaining, preflight
        providers/        <provider>/client.ts, <provider>/models/*.ts, adapters
        tracker/          pollers, limiter, backoff, reconcile
        llm/              backend-agnostic LLM layer ([08](08-llm-backends.md))
          steps/          step definitions (schemas, instructions, context builders)
          runner.ts       llm_run, retries, validation, node states
          registry.ts     LlmBackend registry + selection
          backends/
            claude-cli/   V1 backend (only one built)
            <future>/     anthropic-api, codex-cli, openai-compatible, local
        media/            ffmpeg, proxies, frames, export, edl/fcpxml
        storage/          paths, atomic writes, download, cleanup, sidecars
        skills/
        connectivity/
        host/             Host interface (implemented by desktop)
  apps/
    desktop/
      src/main/           electron main
      src/preload/
      src/engine/         utilityProcess entry: builds Host adapter, starts core
      src/renderer/       React app
      resources/          ffmpeg binaries, starter skills, licenses
      electron-builder.yml
  tooling/                eslint config, tsconfig base, seed generator, fixture recorder
```

| Package | Depends on | Forbidden imports (lint-enforced via `eslint no-restricted-imports` + `dependency-cruiser` in CI) |
|---|---|---|
| `@kine/schema` | `zod` only | node:*, electron, react |
| `@kine/core` | `@kine/schema`, `better-sqlite3`, `drizzle-orm`, `undici`, `ulid`, `pino` | electron, react, anything under `apps/` |
| `apps/desktop` | both | renderer may import only `@kine/schema` (never `@kine/core`) |

Toolchain decisions:

| Item | Decision | Source / note |
|---|---|---|
| Electron | 45.x (Node 24.22). Upgrade to 46 after stable (2027-01-05, tentative) | https://releases.electronjs.org/ · https://releases.electronjs.org/schedule |
| Package manager / build | pnpm 12 workspaces (`packageManager: "pnpm@12.11.2"`, DL-24) + turbo; `electron-vite` bundles main/preload/engine/renderer. Dependency build scripts allowed via `allowBuilds` in `pnpm-workspace.yaml` (pnpm ≥11; `onlyBuiltDependencies` removed) | https://pnpm.io/settings · local `pnpm help install` (12.11.2). `electron-vite` 6.0.0 on Electron 45: its docs name only 42–44, but **verified 2026-11-27** by task 1.05 (`electron-vite build` + Playwright launch on Electron 45.5.0, macOS x64; `docs/verification/slice-F.md`). Remaining checks in A-1 |
| Pinned toolchain (scaffold, 2026-11-27) | turbo 2.11.13 · typescript 6.0.3 (typescript-eslint 8.74.0 requires `<6.1.0`; 7.x excluded) · eslint 10.16.0 · typescript-eslint 8.74.0 · vitest 5.1.2 · dependency-cruiser 18.9.0 · zod 4.6.7 · react/react-dom 19.3.1 · @types/node 24.19.4 · electron 45.5.0 · electron-vite 6.0.0 · vite 8.4.0 · @vitejs/plugin-react 6.3.0 · @playwright/test + playwright 1.65.1 | npm registry (`npm view`), recorded in `docs/research/2026-11-27/npm-versions.md` |
| TypeScript | strict, project references, `moduleResolution: bundler` | — |
| SQLite | `better-sqlite3` 13.x + `drizzle-orm` 0.45.x stable (not 1.0 RC); rebuild with `@electron/rebuild` | https://www.npmjs.com/package/better-sqlite3 · https://orm.drizzle.team/docs/get-started-sqlite · https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules |
| zod | v4 (`z.toJSONSchema` used for Claude `--json-schema`) | version pinned at scaffold |
| HTTP | `undici` (fetch + `MockAgent` for contract tests) | — |
| IDs | ULID strings | sortable, generated client- or engine-side |

## 3. Core boundaries (ports)

`packages/core` talks to the outside only through injected interfaces, so V2 can host it elsewhere.

| Port (interface in `core/src/host`) | Desktop implementation | V2 note |
|---|---|---|
| `SecretStore.get(provider, kind)` | host RPC → main → `safeStorage.decryptStringAsync` | Same desktop host |
| `Notifier.notify(event)` | host RPC → `new Notification()` | Also push to paired devices |
| `Clock`, `Timers` | Node | fake in tests |
| `Http` | undici | — |
| `ProcessRunner` | `child_process.spawn` (LLM CLIs such as `claude`, ffmpeg, ffprobe) | — |
| `FileSystem` | `node:fs` | — |
| `Paths` | `{ userData, projectsRoot, resources, temp }` from main at fork | — |
| `Transport` | MessagePort server | WebSocket server (V2) |

## 4. V2 mobile-readiness constraints

| # | Constraint (V1 must) | How V1 satisfies it | Check |
|---|---|---|---|
| V2-1 | Business logic headless | All in `@kine/core`, no electron import | dependency-cruiser rule in CI |
| V2-2 | One typed API | Renderer uses only `KineClient` over commands/queries/events ([03](03-api-contract.md)) | Lint: renderer cannot import `@kine/core` |
| V2-3 | Resumable stream | Per-project `seq`, `subscribe(afterSeq)` | Contract test: reconnect replay |
| V2-4 | Media by ID | `app-media://` only; no `file://` in renderer; CSP blocks `file:` | e2e asserts no `file:` URLs |
| V2-5 | Client identity | Every command carries `clientId`; V1 = `local-desktop`; handlers receive `ctx.client` with `permissions` | Unit test: handler gets ctx |
| V2-6 | Works windowless | Engine independent of windows; tray mode keeps it alive (DL-18) | e2e: close window, job completes |
| V2-7 | Notifications are events | `notification.raised` event → desktop host maps to OS notification | Unit test |
| V2-8 | Proxies small & HTTP-friendly | H.264 MP4 proxies with `+faststart` ([10](10-storage-media.md)) | — |
| V2-9 | No renderer-only state that matters | Undo stacks, autopilot progress, approvals live in engine | — |

## 5. Runtime flows (reference)

```mermaid
sequenceDiagram
  participant R as Renderer
  participant E as Engine
  participant P as Provider
  R->>E: command card.generate {cmdId, cardId, overrides}
  E->>E: tx: take+attempt(waiting) + events
  E-->>R: result {takeId}
  E-->>R: frame [take.upserted, attempt.updated]
  E->>E: limiter slot → attempt submitting (persist idemKey)
  E->>P: POST create task
  P-->>E: {id}
  E->>E: tx: job submitted
  loop adaptive poll
    E->>P: GET status (batched)
  end
  E->>P: GET video_url (download .part → rename)
  E->>E: proxy + poster (ffmpeg) → attempt succeeded
  E-->>R: frame (≤250 ms batch)
```

## Open items

| # | Item |
|---|---|
| A-1 | **Partly settled 2026-11-27** (task 1.05): `electron-vite` 6.0.0 builds and launches on Electron 45.5.0 with `electron.vite.config.ts`; the sandboxed preload builds as a single CJS bundle (empty so far). Still open, for task 1.06: bundling the utilityProcess entry (documented route `import x from './engine?modulePath'`, https://electron-vite.org/guide/dev) and a non-empty sandboxed CJS preload (ESM preload unsupported with sandbox, https://www.electronjs.org/docs/latest/tutorial/esm). Failure → class D: plain Vite + esbuild. |
| A-2 | Measure MessagePort throughput for snapshot payloads (>5 MB for 1,500 shots); if slow, page snapshots per scene. |
| A-3 | Electron 46 upgrade (Node 26: `node:sqlite` `DatabaseSync` rename) — not needed for V1. |
