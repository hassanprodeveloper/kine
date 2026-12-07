# Contributing to Kine

Thanks for helping. Kine is an Electron desktop AI film studio (script → shots → export). It uses your own provider keys and your own Claude Code account, and has no server.

## Set up

```sh
pnpm install
git config core.hooksPath .githooks   # checks commit subjects
pnpm verify                           # lint, typecheck, tests, build, guards
```

`pnpm verify` must be green before you open a pull request. Behavior specs run with `pnpm --filter @kine/desktop behavior <spec files>`.

## How the code is laid out

- `packages/schema`: zod contracts.
- `packages/core`: the headless engine. It imports neither `electron` nor `react`.
- `apps/desktop`: the Electron shell and the React renderer.

The renderer reaches the engine only through the typed bridge. Provider keys stay in the OS vault in the main process and never reach the renderer, logs, project files or events.

## Rules for changes

- **Spec first.** `docs/spec/` is the source of truth; the decision log is in `docs/spec/README.md`. If the spec is wrong or blocks you, change the spec in the same pull request and say why.
- **UI uses the kit.** Every control comes from the React Aria kit in `apps/desktop/src/renderer/ui/kit/`, themed with the tokens in `docs/kine-system-design-handoff/`. No raw `<button>`, `<input>`, `<select>` or `<textarea>` outside the kit, no hard-coded colours, sizes, radii or shadows, and spacing from the 4 px `--spacing-N` scale. `scripts/guard.sh` and the design lints enforce this.
- **External facts need a source.** Model IDs, limits and parameters live only in the manifests under `packages/core/src/providers/*/models/`, with a source URL.
- **Tests.** Logic in `packages/core` and `packages/schema` is test-first. UI behavior has a Playwright spec under `apps/desktop/tests/behavior/`.
- **Commits** follow Conventional Commits (`feat(scope): ...`, `fix: ...`, `docs: ...`). One logical change per commit.

## Pull requests

Keep them small and focused. Describe what changed and how you checked it (quote the command and its result). Link the issue. Do not include secrets, personal paths or provider keys.

By contributing you agree your work is released under the [MIT licence](LICENSE).
