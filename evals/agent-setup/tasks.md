# Agent-setup eval tasks

Ten tasks taken from this repo's own history. Each is replayed by checking out the commit's **parent** on a scratch branch, giving the setup the one-line goal, and applying the done-check. A check passes only if its command exits 0 and the named test files exist and are green. Checks were written from the original commits (`git show --stat <sha>`), before any run.

| # | Goal (one line) | Replay from | Done when (can fail) | Original commits |
|---|---|---|---|---|
| E1 | Add migration 0002: node set, scene and card links | `97d7087` | `pnpm --filter @kine/core test` exits 0; `ls migrations/project/0002_*.sql` matches one file; `grep -c '"0002' migrations/project/meta/_journal.json` is 1; `bash scripts/guard.sh` ends `guards: PASS` | `ba81cf5`, `3ac5d26` |
| E2 | `look.lock` / unlock refused while a shot or approved scene uses the look | `c7c12f0` | `pnpm --filter @kine/core test -- look-lock` exits 0; `pnpm --filter @kine/desktop test -- sheets` exits 0; guards PASS | `98f0091`, `0f859a2`, `a8a8137` |
| E3 | Store scene text cut from the approved script at extraction | `626ab9f` | `pnpm --filter @kine/core test -- scene-text script-extract` exits 0 and covers repeated sluglines and unreadable script; guards PASS | `33d598e`, `7a229b8` |
| E4 | `scene.detail` query for the scene panel | `9489f5e` | `pnpm --filter @kine/core test -- scene-detail` exits 0; `grep -n "scene.detail" docs/spec/03-api-contract.md` is non-empty; guards PASS | `2ff2f35` |
| E5 | Approve one scene | `3055561` | `pnpm --filter @kine/core test -- scene-commands subjects` exits 0, including the shots-node guards on an unapproved scene; guards PASS | `ac34305`, `f4fecfe` |
| E6 | Reference framing for live fixtures and partly shown nodes | `ca9954e` | `pnpm --filter @kine/desktop test -- view` exits 0; `node --test apps/desktop/tests/visual/measure-regions.test.mjs` exits 0; `node docs/kine-system-design-handoff/scripts/lint-tokens.mjs` exits 0 | `27a5d80` |
| E7 | Rename a symbol repo-wide (pick one exported name in `packages/core`) | current HEAD | `pnpm verify` exits 0; `grep -rn "<old name>" packages apps` returns nothing | n/a (synthetic, same shape as `fix(core)` commits) |
| E8 | Add a failing-then-passing regression test for a reported bug in `packages/schema` | current HEAD | New test fails on parent, passes after fix; `pnpm --filter @kine/schema test` exits 0 | n/a |
| E9 | Record a spec fact with an official URL (needs `kine-external-facts`) | current HEAD | `grep -n "https://" <owning spec file>` shows the new URL and a date; no model ID outside `packages/core/src/providers/*/models/` (guard G4) | `dfcf252`-style `docs(spec)` commits |
| E10 | Docs-only process fix (change a path reference in `docs/process/README.md`) | current HEAD | `grep -rn "<old path>" docs .claude AGENTS.md` returns nothing; commit passes `.githooks/commit-msg` | `dfcf252`, `63b61df` |

## Measure per run

Pass/fail (above), wall-clock time, and token cost from `/usage` before and after the run. Run each task at least twice per setup.
