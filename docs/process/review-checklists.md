# Review checklists (full tier)

Used by `kine-reviewer` when a task is `Review: full`, and by `kine-verifier` for V4/V5 spot checks. Report each finding with `path:line` and a severity. Adapted for Kine from ECC 2.2.3 agents `typescript-reviewer`, `react-reviewer` and `security-reviewer` (MIT, https://github.com/affaan-m/ECC); web-server items that do not apply to a local Electron app are dropped, Kine-specific items added.

Severity → verdict: any **Critical** or **Important** → `Quality: changes`; Minor only → approved with notes.

## TypeScript — all `.ts`/`.tsx` in the diff

| Severity | Check |
|---|---|
| Important | `any` without a one-line justification; use `unknown` + narrowing or a precise type |
| Important | `value!` non-null assertion without a preceding guard |
| Important | `as` casts that silence a type error instead of fixing the type |
| Important | Any `tsconfig*.json` change that weakens strictness |
| Important | Floating promise: `async` call without `await`/`.catch()`, especially in event handlers, timers, constructors |
| Important | `array.forEach(async …)`; use `for…of` or `Promise.all` |
| Important | Empty or swallowing `catch`; errors must become a `KineError` or be rethrown |
| Important | `JSON.parse` on external/stored data without try/catch **and** zod validation |
| Important | `throw` of a non-`Error` value |
| Important | Data crossing a boundary (IPC/port message, provider response, CLI output, DB JSON column, file read) not validated with its zod schema |
| Minor | Sequential `await` in a loop for independent work (parallelise unless a limiter/order rule applies) |
| Minor | Exported function without an explicit return type |
| Minor | `==` instead of `===`; `var`; module-level mutable state outside a documented store |
| Minor | Magic numbers/strings that belong in a manifest, settings or a named constant |

## React — `.tsx` in `apps/desktop/src/renderer/`

| Severity | Check |
|---|---|
| Critical | `dangerouslySetInnerHTML`, or `href`/`src` built from data without scheme validation (`javascript:`, `data:`) |
| Critical | Hook called conditionally, in a loop, after an early return, or outside a component/custom hook |
| Critical | State mutated in place (`state.push`, `obj.x = …` then `set(obj)`), including Zustand updates |
| Important | Missing/incomplete deps in `useEffect`/`useMemo`/`useCallback`; any `exhaustive-deps` disable without a reason comment |
| Important | Effect without cleanup (subscriptions, `onFrame` listeners, intervals, video elements) |
| Important | Effect used to compute derived state; compute during render or in a selector |
| Important | `key={index}` in a dynamic list |
| Important | Store read that returns a new object/array each call without shallow equality (re-renders every frame) — [13-ui](../spec/13-ui.md) store rules |
| Important | React Flow node reading the `nodes` array, `nodeTypes` defined inside a component, or node `data` holding more than IDs |
| Important | Interactive `<div onClick>` instead of `<button>`; input without label; image without `alt` |
| Minor | Long list (50+) not virtualized; heavy work in render without memo; inline object/function props to memoized children |
| Important | Raw colour (hex/rgb/hsl), spacing, `font-size` or `line-height` literal in a component instead of a 13 §14 token (DL-38, typography amendment); any font loaded from outside the app origin |
| Important | New surface/border/text colour not in the 13 §14.1 token set; any light-theme / `prefers-color-scheme` / theme-toggle code (DL-38) |
| Minor | Interactive element missing a hover, `:focus-visible` or disabled state (13 §14.2) |

## Security — Kine threat model ([12-security](../spec/12-security.md))

| Severity | Check |
|---|---|
| Critical | Key/secret in source, logs, events, project files, error messages or renderer state (`scripts/guard.sh` G6 + manual read of logging calls) |
| Critical | `child_process` with a shell (`exec`, `shell: true`) or arguments built from strings; must be `spawn(file, argsArray)` with validated paths |
| Critical | File path from a command/event/DB used without `path.resolve` + "inside project root" check (path traversal) |
| Critical | `app-media://` handler serving anything not resolved by asset ID, or leaking absolute paths |
| Critical | Renderer gains Node/Electron access: `nodeIntegration`, `contextIsolation: false`, `sandbox: false`, extra preload surface beyond `window.kine` |
| Critical | LLM CLI invoked with write/exec tools, without `--disallowedTools`, or with auth env vars added ([08](../spec/08-llm-backends.md)) |
| Important | Inbound envelope or payload not zod-validated in the engine |
| Important | SQL built by string concatenation instead of drizzle/bound parameters |
| Important | Navigation, `window.open` or `shell.openExternal` without the allowlist |
| Important | Zip/folder import without zip-slip and size/count caps |
| Important | Provider raw response or URL forwarded into events or the renderer |
| Minor | New dependency without a reason in the task; `pnpm audit --audit-level=high` finding introduced by the diff |
