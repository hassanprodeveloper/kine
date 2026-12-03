# Phase 2: status at pause (2026-11-28)

> **Superseded (2026-12-03).** Status at HEAD lives in the active plan, [`docs/film-workflow/`](film-workflow/README.md). Everything this file lists as remaining was audited against the code and carried into slices V13–V16 there (`docs/film-workflow/DECISIONS.md`, 2026-12-03). Kept as history.

Phase 2 (Build) is **paused** so the application can be redesigned. This file records:
- what is built and verified;
- what is half-built, and where it is parked;
- what remains;
- how to resume once the new design, spec and plans exist.

The planning sources this file refers to stay in place. Phase 2 resumes from them after they are rewritten for the new design: `docs/spec/*`, `docs/spec/PLAN.md` and `docs/plans/slice-*.md`.

## 1. Where the code is

| Branch | Holds |
|---|---|
| `main` (origin) | Phase 0, units F and S, at `1bf8164`. Not yet updated with Phase 2. |
| **`development`** | Everything merged in Phase 2: slice 1 (verified) plus slice 2 waves 1–2 (reviewed and green, but the slice is **not verified**). It is cut from `origin/main`. The open PR `development → main` carries it; do not merge it until the owner decides. |
| `slice/01-thin-path` | Slice 1 as verified. Identical to the slice-1 part of `development`. |
| `slice/02-characters-identity` | Slice 2 so far. Identical to `development` minus this file. |
| `task/02/2.01`, `task/02/2.08`, `task/02/2.09` | **Unfinished, unreviewed** builder work, parked as one `chore(wip): …` commit each. **Not** in `development`. |
| `task/03/plan-refresh` | An unfinished early refresh of `docs/plans/slice-3.md`, parked as WIP. **Not** in `development`. |

Every task commit is one Conventional Commit with no AI attribution. The only exceptions are the four parked WIP commits, which were committed with `--no-verify`.

**Synced with `main` (2026-11-28).** `development` now also contains PR #1 (`docs/studio-home`): the Phase 3 Studio spec, `docs/spec/16-studio.md`, decisions DL-40…DL-46 and unit H in PLAN. The Phase 2 decision first numbered DL-40 (the optional llm `backend` field and the `app.ping` shape) was renumbered **DL-47** when the two branches were merged. In 13-ui §3 the Home row is now Studio, and the projects list moves to the sidebar, so the redesign should plan against both.

## 2. Done

### Phase 0, before Phase 2
- Unit F (foundation, tasks 1.01–1.05): ✅ `docs/verification/slice-F.md`.
- Unit S (spikes S1–S3): ✅ `docs/verification/slice-S.md`. Live BytePlus runs are NOT RUN (no key; DL-26, DL-32).

### Slice 1, thin path: ✅ verified 2026-11-28
Report: `docs/verification/slice-1.md`. It passed after one fix wave (DL-47 plus the CI ffmpeg ordering fix).

- **Engine:** a headless `@kine/core` engine in an Electron utilityProcess behind a MessagePort bridge (KineClient). It includes:
  - an event log, stream hub and command journal;
  - `app.db` and `project.db` (better-sqlite3 13.1.1 + drizzle; migrations in `migrations/{app,project}`);
  - a project lock;
  - stale-node interruption on open.
- **LLM:** a pluggable `LlmBackend` layer with the `claude-cli` backend (detect, auth, login, DL-28 env strip, Windows `.cmd` rule DL-39). It also has:
  - a step runner with orphan-PID sweep and retry/resume;
  - chunked scene extraction (DL-27).
- **Providers:**
  - BytePlus client with redaction;
  - Seedance 2.5 manifest and rules DSL;
  - submitter that never auto-retries a create that may have billed (DL-29);
  - tracker with limiter and adaptive poller;
  - downloader (`.part`, sha256);
  - recovery of unknown submits.
- **Media:** an ffmpeg proxy/poster queue with VP9 fallback (DL-31), and `app-media://` with Range support.
- **UI (to be replaced by the redesign):**
  - dark tokens (DL-38, replaced by DL-48) and bundled Geist;
  - onboarding wizard, projects home and React Flow root canvas;
  - script editor and approve, scenes list, scene shots canvas;
  - shot card (badge, ticker, poster, 4-player hover pool) and take detail overlay.
- **Packaging:** electron-builder 26.18.1 with fuses, ad-hoc mac signing and unsigned NSIS. `release.yml` makes a draft release only on a `v*` tag. Packaged checks passed on mac arm64, mac x64 and Windows (GATE-PACKAGED).
- **Measured:**
  - Full e2e: 50 passing.
  - Open a 500-node project: 621 ms (budget 1500).
  - One update causes one card render.
  - Pan/zoom p95 is about 18.5 ms against a 16.7 ms budget. This is warn-only until 3.21.

### Slice 2, characters and identity: partly built, **not verified**
The plan was refreshed against slice-1 code (`docs/plans/slice-2.md`, rulings Q-2-39…Q-2-76). Each merged task was reviewed and its review findings fixed. Each was then integrated with `pnpm verify`, `scripts/guard.sh` and the full desktop e2e all green; the last gate ran 52 e2e tests, 8 skipped.

| Task | What | Commit on `development` |
|---|---|---|
| 2.02 | Subjects and looks domain; project.db migration `0001`; all slice-2 zod contracts | `0a18480` (+ `e85bd1d` test fixture fix) |
| 2.04 | Style node, project style block and per-scene override | `bd4f33f` |
| 2.05 | Seedream 5.5 adapter (sync); b64 save capped at 64 MiB; sync recovery | `d5fa41a` |
| 2.10 | BytePlus AK/SK credential plus control-plane signer and onboarding section (with Remove) | `79dbcfe` |
| 2.03 | Sheet nodes on the root canvas; subjects/looks/identities store slices | `11d10b3` |
| 2.06 | `sheet.generate` (three-view template, shared `createTakes`) | `26459fa` |
| 2.07 | `sheet.upload` (main-process file dialog, sniff + probe, atomic copy) | `b93b236` |
| 2.11 | Identity registration in the BytePlus asset library, with polling resumed on open | `34a0951` |
| — | Geist e2e flake fix; turbo cache invalidation fix (Q-2-74) | `24286f2`, `b34ba77` |

Slice-2 UI is behind the dev flag `settings.dev.flags.characters` (`useDevFlag(CHARACTERS_FLAG)`), and task 2.15 removes that flag.

## 3. Remaining

### Slice 2 (finish, then verify)
| Task | State | Depends on |
|---|---|---|
| 2.01 Extract subjects (persist `subjects[]`, sheet and style nodes; RootCanvas re-fit, Q-2-72) | WIP on `task/02/2.01`: code started, not reviewed, gates not run | 2.03 ✅ |
| 2.08 Lock look and derived look | WIP on `task/02/2.08`: core started, no UI | ✅ |
| 2.09 Panel crops (core + CropEditor) | WIP on `task/02/2.09`: verify was green, e2e not run, not reviewed | ✅ |
| 2.12 Auto-attach refs to shots | not started | 2.08 |
| 2.11a Re-render sheet and lock as new look | not started | 2.08, 2.09 |
| 2.13 Pre-flight rules v1 | not started | 2.12 |
| 2.14 film.md update after sheets | not started | 2.08 |
| 2.15 Slice e2e, upload e2e (Q-2-76) and flag removal | not started | all |
| Slice-2 verification (`kine-verify-slice`) | not run | — |

### Later units, all untouched
| Unit | Tasks | Notes |
|---|---|---|
| Slice 3 | 27 | Its early plan refresh is parked on `task/03/plan-refresh`; re-run it against the new spec. |
| B.00 | 3 | |
| Group B: slices 4 (MOV export), 5 (voices), 6 (keyframes), 7 (skills), 8 (idea) | 9 + 7 + 7 + 11 + 4 | Parallel (DL-23). |
| Slice 9 | 23 | GATE-C and GATE-R (PL-16). |

Phase 2 is done when every unit is verified and merged, CI is green on mac and Windows, and the pre-release checklist is listed.

## 4. Impact of the redesign

**Kept:** the host RPC and vault, packaging and CI, the store and the transport. Core commands, queries and migrations change where `workflow-requirements.md` requires (see `docs/redesign/ANALYSIS.md`).

The renderer talks to the engine only through KineClient commands, queries and events.

**To be replaced or revised:**
- **Renderer UI:** everything in `apps/desktop/src/renderer/` except the store and transport.
  - `ui/*` primitives: AppFrame, Badge, Button, EmptyState, Gallery, IconButton, Input, NavRow, Panel, SectionHeader, TextArea, Tooltip.
  - Styles: `styles/tokens.css` and `base.css`.
  - Screens: `onboarding/*`, `home/*`, `canvas/{ProjectScreen,RootCanvas,SceneCanvas}.tsx`, `nodes/*` (Script, Scenes, Sheet, Style, Shots, ShotCard; Style and ShotCard are removed or rebuilt, not restyled), `cards/GenerationCard.tsx`, `overlay/Overlay.tsx` and `sheets/*`.
  - Keep the store (`store/*`), `main.tsx` wiring and `project-stream`. Their rules still hold: field selectors and one-update-one-render (Q-1-106).
- **Spec and decisions:**
  - `docs/spec/13-ui.md` (screens, §4 nodes, §14 visual design).
  - DL-38 (dark-only token table and Geist typography).
  - The DL-38 rows in `docs/process/review-checklists.md`.
  - Guard **G10** in `scripts/guard.sh`, which bans raw colour, font-size and line-height literals. Keep or adapt it to the new token system.
- **E2E specs that assert UI text, roles or layout:** these need updating with the new screens. They are `apps/desktop/e2e/`:
  - `smoke`, `ui`, `onboarding-*`, `home`, `canvas`, `script`, `scenes`, `shots`, `shot-card`, `overlay`, `style-node`, `sheet-node` and `thin-path`.
  - `engine`, `vault`, `media`, `recovery` and `packaged` are mostly engine-level.
- **Plans:** the renderer tasks still to come (2.01's canvas part, 2.09 CropEditor, 2.11a, 2.15, and every later UI task) must be rewritten against the new 13-ui spec.

## 5. Decisions made in Phase 2

These are the decisions the owner should know about when rewriting the spec. Every one is recorded, with its reason and its cost if wrong, in `docs/spec/README.md` (DL rows) or in the plan's `## Answers & rulings`.

| Id | Decision | Reason |
|---|---|---|
| DL-38 (+ typography) | Dark-only UI, token table, Geist | Owner input |
| DL-39 | Windows npm `claude.cmd`: detect and auth only; LLM steps need `claude.exe` | Step arguments can't pass safely through `cmd.exe` (Q-1-67/70) |
| DL-47 | `backend` optional on llm commands; `app.ping` → `{pong, at}` | Spec/code drift found by slice-1 verification (V6) |
| Q-1-116, Q-1-119 | Store owns `ui.sceneId` and `ui.overlayTakeId` navigation | Single navigation state, no per-component stores |
| Q-1-117 / PL-28 | Windows CI runs only the media tests and e2e; the core unit suite is POSIX-only | Fakes use shell scripts and signals |
| Q-1-120 | "Needs check" card offers Resubmit (with a "may charge twice" confirm) or Abandon | 09:92; DL-29 |
| Q-1-121 | `thinPath` flag removed; the generic `dev.flags` mechanism kept | PLAN "unfinished UI behind a flag" rule |
| Q-1-122 | CI provisions ffmpeg before e2e | Media e2e had never run on Windows |
| Q-2-68, Q-2-73 | Sync provider recovery: `downloading` → `lost`, `submitting` → `unknown`; b64 decoded in chunks with a 64 MiB cap | 04 §3; 07:203 |
| Q-2-69 | Soft-deleting a subject emits `node.removed`, and the snapshot hides its sheet node; no rows deleted | Non-destructive soft delete |
| Q-2-70 | AK/SK Remove control; `testKey` reason `auth_invalid` / `permission_denied` | 12 §2; 09 §9 |
| Q-2-74 | `turbo.json`: `typecheck`/`test` depend on `^typecheck` | A stale cache had hidden a red desktop test |
| Q-2-75 | Identity `CreateAsset` 5xx or no id → no retry, with "may have created" wording; poll errors reported; fail after 5 in a row | DL-29; no swallowed errors |
| Q-2-76 | Kine safety bound: sheet upload capped at 64 MiB | Not a provider fact |

Owner answers given in Phase 2:
- React Flow 13.0.0 exempted from the 14-day pin rule.
- GATE-S2 S2.4 skipped (fallbacks shipped).
- Windows needs a native `claude.exe` (DL-39).
- Speed-ups: 3 e2e workers per gate, one gate per batch, pipelined dispatch, next-slice plan refreshed in parallel.

## 6. Open items and pre-release checks

**Parking lot:** `docs/spec/PLAN.md` Open items PL-17…PL-35. The ones most relevant to the redesign:
- PL-17: engine error screen.
- PL-29: offline banner, deferred to 3.22.
- PL-34: sheet UI polish.

**PL-19 has a deadline:** re-pin the BtbN ffmpeg build to the November month-end autobuild **by 2026-12-10**. The daily pin expires.

**Not run:**
- **PRE-RELEASE-S1:** the BytePlus live re-run. It needs a key; see `docs/plans/slice-1.md` § PRE-RELEASE-S1.
- **G2-A / G2-B / G2-C:** Seedream matrix, trusted-output probe and control-plane live check. Commands are in `docs/plans/slice-2.md` § Live checks.
- Mac VP9 timing.
- Gatekeeper first launch on a clean Mac.
- The `pnpm dev` CSP launch.
- `perf.yml` in CI. It runs only once on the default branch.

No paid provider call has been made.

## 7. How to run and test

```bash
pnpm install
pnpm dev                                    # run the app (dev)
pnpm verify                                 # lint, typecheck, unit, build + guard
KINE_TEST_MODE=1 pnpm --filter @kine/desktop build
pnpm --filter @kine/desktop exec playwright test --workers=3   # full e2e (rebuild in test mode after verify)
pnpm --filter @kine/desktop e2e:perf        # perf budgets (warn-only)
bash tooling/ffmpeg/provision.sh <darwin-arm64|darwin-x64|win32-x64>   # bundle ffmpeg; media e2e needs KINE_FFMPEG_DIR
```

To see slice-2 UI, turn the flag on: `settings.update {patch: {"dev.flags": {"characters": true}}}`.

## 8. How to resume Phase 2

1. **Rewrite the spec for the new design.** Use `kine-spec-change`: start with 13-ui (screens, nodes, visual system), replace or amend DL-38, and update the review checklists and G10.
2. **Rebuild the slice-1 and slice-2 renderer against the new design.** This is a new plan unit. Re-run the affected e2e specs listed in §4.
3. **Rewrite the remaining slice-2 tasks against the new spec** (`kine-slice-plan` refresh). Then pick up the WIP branches:
   - `task/02/2.08` (core only): likely reusable.
   - `task/02/2.01`: its core part is reusable; redo its canvas part.
   - `task/02/2.09`: core `crops.ts` is reusable; redo CropEditor.

   Rebase each WIP branch, finish it, review it, and integrate it.
4. **Verify slice 2** (`kine-verify-slice`, with `pnpm turbo run lint typecheck test build --force` for V1). Merge it, then log it in Traject.
5. **Continue** with slice 3 → B.00 → Group B → slice 9 per `docs/spec/PLAN.md`. Refresh each plan first. The slice-3 early refresh on `task/03/plan-refresh` can serve as a starting point.

**Process lessons to keep:**
- Run the full e2e for every integrated batch, rebuilding in test mode after `pnpm verify`.
- In e2e, use condition waits instead of sleeps, and park the pointer before hover checks.
- Use a fresh `--output` directory for each parallel Playwright run.
- Re-run PL-32 load timeouts alone before acting on them.
- Never trust a cached green that is older than its upstream change (Q-2-74).
