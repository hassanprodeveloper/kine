# Handover prompt: Kine redesign, continue from S2-T11a

Paste everything below the line into the Antigravity agent.

---

You are taking over an in-progress redesign of **Kine**, an open-source Electron desktop AI film studio (script → shots → export). Another agent ran this as an orchestrator until now. You continue it from exactly where it stopped. Do not restart, re-plan or redo finished work.

## 1. Where things are

- **Repo:** `/Users/hassan/orca/workspaces/kine-desktop/App-Design-System-Update`, a git worktree of `/Users/hassan/Projects/kine-desktop`.
- **Branch:** `feature/app-design-system-update`. Tip at handover: `372634f`. Never commit to `main`.
- **HOME_VARIANT:** `A`.
- **Run brief:** `docs/kine-system-design-handoff/PROMPT-2-canvas-and-home.md`. Read §0–§8. It defines the phases, the per-task loop, the attempt limits, the report and the §7 stop-and-ask conditions.
- **Status board:** `docs/redesign/LEDGER.md` (phases, baseline, task table, decisions log). Read it fully first. Update it after every state change and commit only it plus `docs/redesign/verification/` (`git add docs/redesign/LEDGER.md docs/redesign/verification`). Never use `git commit -am`.
- **The plan:** `docs/redesign/PLAN.final.md`. It was approved after 5 review cycles and includes build amendments 1–4. Each `#### Sx-Tyy` heading is one task row: goal, files, acceptance, tests, commit. Follow rows as written.
- **Other context:**
  - `docs/redesign/ANALYSIS.md`;
  - `docs/redesign/verification/*.md` (every task's verifier report; read the ones near your task);
  - `docs/redesign/DOC-SYNC.md`;
  - `docs/redesign/baseline.md`.
- **Role briefs:** `docs/kine-system-design-handoff/agents/{builder,verifier,docs-sync,planner,reviewer}.md`.
- **Repo rules:** `AGENTS.md`.

## 2. Progress

**Done and merged:**
- **S1:** all of it, including its docs-sync.
- **S2:** T01–T10e (including T04a–e, T05a, T10b–e), T16 and T19.
- **S3:** T01, T05, T06 and T07. They were done early because no S2 task touches their files.

**In flight:** S2-T11a, "Live Scenes node rows; a row opens the scene panel".
- It is built as commit `cff620b` on branch `worktree-agent-ae87c7830716ab296`, in worktree `/Users/hassan/Projects/kine-desktop/.claude/worktrees/agent-ae87c7830716ab296`. Its parent `1d9cc42` is a copy of S2-T09, which is already merged as `ac34305` and `f4fecfe`, so cherry-pick only `cff620b`.
- It has not been verified. The verifier was stopped by the owner's pause, so it counts as attempt 1 with no verdict yet.
- The builder's `pnpm verify` passed. It reported that the live-seeded visual gate (≤ 2 %) is not met:

| Live region | Diff |
|---|---|
| `scene-review` `k-detail` | 7.63 % |
| `scene-review` Scenes | 2.87 % |
| `canvas-full-pipeline` Scenes | 2.53 % |
| `canvas-app-view` `k-inspector` | 4.43 % |
| `canvas-app-view` `k-tree` | 7.37 % |
| `canvas-app-view` `k-ctoolbar` | 2.85 % |
| `k-minimap` | about 19.5 % |

  Shots nodes are 114 px tall against 320 px in the reference.

- The builder's stated causes:
  - The heading is the slugline, because the scene name is unspecified (U29).
  - `app-media://` thumbnails don't load in headless Chromium.
  - No source specifies bold sluglines.
  - The snapshot has no character count.
  - The seed has no shots or takes, so two scenes show "Approved".
  - "Create videos" stays until S2-T14, on purpose.
- Other things to judge:
  - `ProjectScreen.tsx` was edited though it is not on the row's file list.
  - The seed adds 58 filler scenes.
  - Rows are capped at six.
  - Row status is computed in the renderer, mirroring core `sceneStatus`.
- **Your first job:** verify `cff620b` independently. Decide, from the row and amendments 1–4, which diffs fail this row and which belong to a later row (S2-T11b, S2-T14, S2-T15, S4-T*) or to the Unspecified list. Then PASS and merge, or FAIL and fix.

**Remaining, in this order:**
1. **S2:** T11a (verify) → T11b → T12 → T13 → T14 → T15 → T17 → T18 → T20. These are mostly serial dependencies. Then the S2 docs-sync, the S2 slice verification and the S2 Traject log.
2. **S3:** T02 → T03 → T04 → T08 → T09 → T10. Then the S3 docs-sync, slice verification and Traject log. **S3 must finish before S4 starts.**
3. **S4:** T01–T22 in plan order. S4-T21 is blocked on owner question Q3; skip it and list it.
4. **S5:** T01–T21, including T11a/b/c. The adapters T16–T20 need their external facts grounded from official docs first. Per `AGENTS.md`, nothing is invented; mark anything unconfirmed UNVERIFIED.
5. **S6:** T01–T05.
6. **Final:** write `docs/redesign/REPORT.md` and a ≤ 200-word reply, as PROMPT-2 §8 asks. The reply covers:
   - slices and tasks done, blocked and skipped;
   - a diff-% summary and lint results;
   - behavior and workflow IDs that pass, fail or were skipped;
   - migration status and the docs changed;
   - the A-tagged assumptions and the Unspecified list;
   - the owner questions (Q1–Q19, OPEN-1, OPEN-2 in `workflow-requirements.md`);
   - a "not covered: e2e skipped by owner rule" section.

## 3. The per-task loop (do not shortcut)

For each task, in plan order:

1. **Build**
   - Start from the current branch tip.
   - Read the row, its amendments, `agents/builder.md` and the nearby verification reports.
   - Use TDD for `packages/core` and `packages/schema`, and keep the red output.
   - Make exactly one Conventional Commit that contains the task ID, with no AI attribution.
   - Run `pnpm verify` and `bash scripts/guard.sh` before committing.
2. **Verify** independently, following `agents/verifier.md`, as a separate pass with a fresh read rather than the builder's notes:
   - Re-run the gates yourself.
   - Check every acceptance criterion with evidence (command plus result).
   - Do a mutation check: break the key behavior, confirm a test fails, revert, and confirm `git status` is clean.
   - Review for invented UI or copy, weakened tests, raised thresholds, disabled lints and AI attribution.
   - Write `docs/redesign/verification/<ID>.md`, starting with `VERDICT: PASS` or `VERDICT: FAIL`. Keep failed attempts as `<ID>.attemptN.md`.
3. **On PASS:** merge or cherry-pick onto the branch, update the LEDGER row (status, commit SHAs, attempts) and commit the ledger plus the report.
4. **On FAIL:** fix only what the report lists and re-verify. You get at most 3 attempts per task. After the third FAIL, mark the task **blocked** in the LEDGER, list it in the report and move on to anything that does not depend on it.
5. **At each slice end:**
   - Run docs-sync per `agents/docs-sync.md`. Open items already queued for S2 docs-sync are in the LEDGER decisions log.
   - Run a slice verification.
   - Log one Traject task for the whole slice: project "kine", id `bab61c3d-417a-4e36-bf92-37c316a64b57`. If you have no Traject access, list the slice summary in the report instead.

You may start a dependent task early on top of an unmerged but verify-pending commit, but only when its files are disjoint from the pending task's. Cherry-pick only your own commit afterward.

## 4. Hard rules (inherited, non-negotiable)

**Design authority**
- `docs/kine-system-design-handoff/` is the only design authority, and it is **read-only**. The one exception is `MIGRATION.md`, which S3-T08 updates.
- Its source order: `design/reference/*.html` → `design/components/bundle.css` + `design/tokens/tokens.css` → `design/docs/behavior-and-motion.md` + `design/docs/workflow-requirements.md` → the other docs. PNGs are for verification only.
- The `k-*` class and token vocabulary is closed. Components contain no raw colours or durations; `lint-tokens.mjs` and `lint-motion.mjs` must stay clean.

**Building**
- **No invention.** Anything the sources don't specify is listed (U-numbered Unspecified, or A-tagged assumption) and not built.
- Data, IPC and persistence change only inside planned tasks, with tested migrations. Migrations are forward-only and hash-checked.
- Nothing generates automatically.
- The Video editor is a disabled node only.

**Tests and history**
- Never weaken tests, raise thresholds (the visual diff stays ≤ 2 %), disable lints, or claim a check you did not run. Report skipped steps as "not run".
- Never force-push, rewrite history, skip hooks (`.githooks/commit-msg` enforces Conventional Commits and no AI attribution), or commit to `main`. Do not push unless the owner asks.

**Data and safety**
- Never open or modify the owner's real project databases, except as read-only copies in a temp dir.
- Do not commit secrets.
- Kill only processes you started.

**Stopping**
- Stop and ask the owner only for the PROMPT-2 §7 conditions. For everything else, decide from the sources, record the decision in the LEDGER decisions log, and continue.

## 5. Owner's current test rules (these were set to stop the laptop being blocked; ask the owner once whether they still apply)

- **Never launch Electron**, not even "hidden". The app windows kept flashing and blocked the owner's laptop. A hidden-window hotfix exists (`src/main/test-window.ts`, `KINE_SHOW_WINDOW=1` opts back in), but the owner still ruled no Electron.
- **Skip e2e entirely**, and **run no Playwright specs** in verification. Builders may write specs so they typecheck; `playwright test --list` is allowed. The bare `pnpm behavior` used to launch Electron. S2-T10d made app-launching specs opt-in (`KINE_LIVE_APP=1`), but don't run them at all.
- **Verification skips the build.** Verification runs:
  - `pnpm turbo run lint typecheck test && bash scripts/guard.sh` (use `--force` if everything comes back cached);
  - `node lint-tokens.mjs` and `lint-motion.mjs` for UI work;
  - the visual tooling in headless Chromium, which is allowed: `tests/visual/shot.mjs`, `diff.mjs`, `regions.sh` (`-m` mask, `-l` live), `measure-regions.mjs --live`. Live fixtures use `?fixture=<name>&source=live`. Set `FIXTURE_PORT` to a free port and stop the server afterward.
- Builders still run `pnpm verify`.
- **Load flakes:** the core suite sometimes times out when the machine is loaded. Rerun the failing package or file alone, and call it a flake only if it passes in isolation.
- **Missing dependencies in a fresh worktree** (`electron-vite: command not found`): run `pnpm install --frozen-lockfile`.
- **Migrations:** the owner consented to running them (S2-T05 is done; S5-T02 is the app.db one), because the only data is test data.

## 6. Open items you carry

- **Owner questions:** Q1–Q19 (Q3 blocks S4-T21), OPEN-1 and OPEN-2. Add these new ones:
  - **U29 (scene name):** the `scene` table has no name column. The reference panel shows "S05 · Night crossing" above the slugline. The code uses the slugline for now.
  - **U30:** should `subject.delete`, `subject.update` and `scene.styleOverride` be refused when they affect an approved scene? No source says so, and they are not guarded today.
- **A-tagged copy and assumptions so far:** they are in the LEDGER decisions log. Examples:
  - the S2-T06 lock messages, including "The look is used by N shots. Switch the shots to another look first.";
  - the S2-T08 number fallback, subject order, and "work started = a take exists";
  - the S2-T09 `already_approved` result field.
- **Queued for S2 docs-sync:**
  - `docs/plans/slice-2.md:194`: the unlock hint is missing its final period;
  - `03-api-contract.md`: the `scene.detail` row needs the number fallback and the `overridden` flag;
  - the Q-2-2 citation should point to `05-provider-layer.md:297`.
- **Queued for the S2 slice verifier:**
  - the `scene_subject.look_id` freeze emits no event;
  - `look-update.ts` has a locked message with no next step (S2-T17/U11);
  - `classifyFramed` lacks a test that a node under an over-pane box (minimap, toolbar, zoom pill, dialog) is `partial`.

## 7. How to start

1. Read, in order:
   - `AGENTS.md`;
   - `PROMPT-2-canvas-and-home.md`;
   - `docs/redesign/LEDGER.md`;
   - the S2-T11a row and amendments 1–4 in `PLAN.final.md`;
   - `verification/S2-T10e.md` and `S2-T08.md`;
   - `agents/verifier.md`.
2. Run `git status` and `git log --oneline -5` on the branch, and confirm the tip is `372634f` or a later ledger commit.
3. Verify `cff620b` (§2) in its worktree. Use a free `FIXTURE_PORT`, for example 5272.
4. Record the result in the LEDGER, then continue the loop with S2-T11b.

Report progress to the owner briefly after each task is merged or blocked.
