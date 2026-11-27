# Q-F-2 findings (checked 2026-11-27)

Note: quotes below came through a fetch-and-summarize tool, so wording is as returned by it; re-check any load-bearing quote against the page.

## 1. Electron 45 support
- UNVERIFIED. No official page states a min or max Electron version for 6.x.
- CHANGELOG v6.0.0: "perf: build compatibility target for Electron 42, 43, 44" (https://raw.githubusercontent.com/alex8088/electron-vite/master/CHANGELOG.md). Electron 45 is not mentioned.
- Config reference (https://electron-vite.org/config/): main/preload target is "`node*`, automatically match Node compatible target for Electron"; renderer target is "`chrome*`, automatically match Chrome compatible target". "`es` is only supported on electron 28+".
- Getting started (https://electron-vite.org/guide/): "Requires Node.js version 20.19+, 22.12+ and Vite version 5.0+". This page text is not updated for Vite 8 and conflicts with the npm peer range ^6||^7||^8.
- v6.0.0 breaking changes: "fix(deps)!: update vite to v8".

## 2. Layout, output, config
- Default entries (https://electron-vite.org/guide/dev): "Main process: `<root>/src/main/{index|main}.{js|ts|mjs|cjs}`", "Preload script: `<root>/src/preload/{index|preload}.{js|ts|mjs|cjs}`", "Renderer: `<root>/src/renderer/index.html`".
- Output (https://electron-vite.org/guide/build): "By default, the build output will be placed at `out` (relative to project root)." Layout is out/main, out/preload, out/renderer. Override with `--outDir` or `build.outDir`.
- package.json main (https://electron-vite.org/guide/): `"main": "./out/main/index.js"`.
- Config file: `electron.vite.config.js` in the project root. The docs say .js; a .ts config is not confirmed on the pages I fetched. UNVERIFIED for `.ts`.
- Shape (https://electron-vite.org/config/): an object with `main`, `preload`, `renderer`, each a Vite config. It is shown both as a plain `export default` and with a `defineConfig` helper.
- Custom paths (https://electron-vite.org/guide/dev): "If entry points aren't found in the default locations, the build throws an error", fixed by setting `build.rollupOptions.input` (per section). Renderer root defaults to `src/renderer`.
- Your proposed paths (src/main/index.ts, src/preload/index.ts, src/renderer/index.html) are already the defaults.

## 3. Output format and sandboxed preload
- Dev guide (https://electron-vite.org/guide/dev): "Electron supports ES modules beginning in Electron 28." ESM is enabled by `"type": "module"` in package.json or `build.rollupOptions.output.format` set to `es`. Without either, the default is CJS. This is inferred; no page states the default outright (UNVERIFIED as a literal statement).
- Troubleshooting (https://electron-vite.org/guide/troubleshooting): "if Electron supports ESM (Electron 28+), it will be built as ESM"; otherwise CJS with a `.cjs` extension.
- Sandbox, dev guide: "From Electron 20 onwards, preload scripts are sandboxed by default and no longer have access to a full Node.js environment." Workarounds: `sandbox: false` in `webPreferences`, or fully bundle dependencies into a single preload (`build.externalizeDeps: false`).
- ESM preload, dev guide: "Electron's preload scripts must be unsandboxed and use the `.mjs` extension." So an ESM preload needs `sandbox: false`; a sandboxed preload must stay CJS. The page does not literally say "sandbox:true requires CJS". It is implied by this ESM rule.
- Config reference: "`es` is only supported on electron 28+".

## 4. Extra main entry (utilityProcess)
- Dev guide (https://electron-vite.org/guide/dev): electron-vite "supports using Electron UtilityProcess API or Node.js child_process to fork a child process." "The child process can be imported with `?modulePath` suffix." "The default export with `?modulePath` suffix will be the worker bundle path."
- `build.rollupOptions.input` is documented for multiple preload and renderer entries ("multiple html files or preload files"). It was not shown for main, but it is a standard Vite/Rollup option per build.
- UNVERIFIED: an official example of a second main input like `src/engine/index.ts`. The documented route is `import enginePath from './engine?modulePath'`.

## 5. externalizeDepsPlugin
- Migration page (https://electron-vite.org/guide/migration): "The `externalizeDepsPlugin` is deprecated." "In v5, you can use `build.externalizeDeps` to customize this behavior." "This feature is enabled by default, so you no longer need to import the plugin."
- Dependency handling (https://electron-vite.org/guide/dependency-handling): "Before `electron-vite 5`, you should configure it using the `externalizeDepsPlugin`." Options are `build.externalizeDeps.exclude`, `build.externalizeDeps.include`, and `externalizeDeps: false` to fully bundle.
- CHANGELOG v5.0.0: "feat(config): add `build.externalizeDeps` and `build.bytecode` config options". The v6 changelog does not mention it.
- Function-based nested config for main/preload/renderer is no longer supported since v5 (migration page).

## 6. Dev URL and CLI
- HMR page (https://electron-vite.org/guide/hmr-and-hot-reloading): `if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) { mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])`. "The variable `ELECTRON_RENDERER_URL` is the local URL where Vite is running."
- CLI (https://electron-vite.org/guide/cli):
  - `electron-vite` (aliases `dev`, `serve`): "Builds the main process and preload scripts, starts a renderer dev server, and launches the Electron app."
  - `electron-vite build`: builds all three parts.
  - `electron-vite preview`: builds all three parts, then launches Electron. It has `--skipBuild` and `--noSandbox`.
  - Universal options: `--outDir`, `-c/--config`, `-m/--mode`, `-w/--watch`, `--sourcemap`, `--entry`.
  - Dev-only options: `--noSandbox`, `--rendererOnly`, `--inspect`, `--inspectBrk`.

## 7. Electron custom scheme (https://www.electronjs.org/docs/latest/api/protocol)
- `protocol.registerSchemesAsPrivileged`: "Registers the `scheme` as standard, secure, bypasses content security policy for resources". It must be called before the `ready` event and only once. "Specify a privilege with the value of `true` to enable the capability."
- `protocol.handle`: "Register a protocol handler for `scheme`. Requests made to URLs with this scheme will delegate to this handler". It returns a `Response` or `Promise<Response>`.
- The docs include a custom `app` scheme example that serves files (`path.resolve(__dirname, pathname)`) with a check that rejects path escapes. A separate example returns `net.fetch(url.pathToFileURL(...))`.
- Privileges (https://www.electronjs.org/docs/latest/api/structures/custom-scheme), all boolean, default false: standard, secure, bypassCSP, allowServiceWorkers, supportFetchAPI, corsEnabled, stream, codeCache, allowExtensions. Only codeCache has a description: "Enable V8 code cache for the scheme, only works when `standard` is also set to true."
- Whether the example is explicitly for a packaged renderer is not stated. The docs do not say "packaged app" in the quotes I got.
