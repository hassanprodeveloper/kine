# S2-T06 verification, attempt 2: `look.lock` and unlock

- Commits: `f2bc36c` (attempt 1) + `045f940` (fix), base `0dbd408`. Worktree reset to `045f940`; `pnpm install --frozen-lockfile` ran clean.
- Prior FAIL: `docs/redesign/verification/S2-T06.md` on `feature/app-design-system-update` (fixes F1 `canUnlock` next step, F2 generate/upload message + `04` line, optional comment move).
- Row: `PLAN.final.md:306-315`. Rules applied: `design/docs/README.md:5,9` (say what happened, what it affects, what to do; failure gives the next step), G9 (`behavior-and-motion.md:84`), W14 (`workflow-requirements.md:27`), W19 + OPEN-2 (`:37,67`, approval cannot be undone, so no unapprove suggestion).
- Owner rules: no Playwright, no Electron, no build.

## Gates (run by me)

| Check | Command | Result |
|---|---|---|
| lint, typecheck, test, uncached | `pnpm turbo run lint typecheck test --force` | exit 0, `Tasks: 9 successful`, `Cached: 0 cached, 9 total`. schema 188/188; desktop 369/369 (40 files); core 1371 passed, 14 skipped (115 files, 1 skipped). Lint 0 errors, 1 warning that was already there (`apps/desktop/src/main/media-protocol.ts:78`, untouched). (A first run piped into `head` gave exit 1 from the pipe; the rerun to a log file is the one that counts.) |
| guards | `bash scripts/guard.sh` | `guards: PASS` |
| e2e `sheet-node.spec.ts` lock step | not run (owner rule) | not run |

## Fix list from the prior FAIL

| Fix | Evidence | Verdict |
|---|---|---|
| F1 `canUnlock` gives a working next step in every case | `domain/lock.ts:45-49`. Shots only: "The look is used by 2 shots. Switch the shots to another look first." Scenes only, or shots and scenes: "The look is used by 1 shot and 2 approved scenes. Approved scenes keep their look, so add a new variant to change the sheet." `lock.test.ts:33-38` asserts all three cases. | OK |
| F2 generate/upload name what uses the look and suggest a new variant | New `lockedSheetMessage` (`lock.ts:52-55`) used at `sheet/generate.ts:92` and `sheet/upload.ts:72`. In use: "The look is locked and used by 1 shot. Add a new variant to change the sheet." Unused: the old "Unlock or edit the look to create a new one". One shot-use test per command (`generate.test.ts:171`, `upload.test.ts:266`) asserts the exact string. | Code OK; coverage gap (F3) |
| `04-state-machines.md` "Immutable while used" line | `docs/spec/04-state-machines.md:179` now says the refusal names what uses the look and says to add a new variant, and that unlock is suggested only for an unused look. This matches `lockedSheetMessage`. | OK |
| Optional: move the misplaced comment | `look-lock.test.ts:213`, now directly above `approved_at = NULL`. | OK |

## Copy review (content rules, G9)

- Every in-use message names what happened (locked, used by N shots / approved scenes) and gives one next step. It never suggests unapproving (W19/OPEN-2 respected). Sentence case, no exclamation marks. G9's "names the provider" part does not apply (no provider is involved).
- **"Add a new variant" works.** `look.create` (`commands/subject/look-create.ts`) creates a new look that is not locked. The renderer reaches it through the "+ Look" chip and "New look name" input (`renderer/sheets/LookList.tsx:200,208,248`). A new look can be generated, uploaded and locked. W12 names this action "Add a variant".
- **Builder's choice when shots and scenes both block: new variant only.** This is correct. An approved scene's freeze cannot be undone (W19/OPEN-2). Switching the shots therefore never makes unlock succeed while an approved scene still holds the look. If the message also told the user to switch the shots, they could follow it and still be refused, which was exactly the problem in F1. A new variant is the only step that reaches the user's goal (a different sheet).
- Nits, not blocking: (a) one sentence calls the same thing a "look" and then a "variant". The design's term is "variant" (W10-W12), and the current UI chip says "Look". This goes away when the node redesign renames the chip. (b) The unused-locked-look string has no final period, and its "or edit … to create a new one" half does not hold (no derived look, U11). This text predates the fix and the prior fix list kept it on purpose. Unlock does work in that case.
- Outside the row: `look-update.ts:32` "The look is locked and used by N shots" has no next step. The row does not name `look.update`; this is noted for S2-T17/U11.

## Mutations (each restored from a backup; `git status` clean afterwards)

1. `domain/subjects.ts:159` `AND s.approved_at IS NOT NULL` changed to `AND 0` (scenes never counted): 2 fail (`subjects.test.ts` lookUse, `look-lock.test.ts` approved-scene unlock).
2. The same condition changed to `AND 1 = 1` (unapproved scenes counted): the same 2 fail.
3. `lock.ts` `canUnlock` next step ignores scenes (`use.scenes > 99`): 2 fail (`lock.test.ts` "names the reason and the next step", `look-lock.test.ts`).
4. **`lock.ts:53` `lockedSheetMessage` ignores scenes (`if (use.shots === 0) return 'Unlock…'`): survives, 101/101 pass.** No test covers a look used only by approved scenes for generate/upload. The helper test uses `{shots:1, scenes:2}`, and both command tests use a shot. If this regressed, the dead-end "Unlock …" step would come back in exactly the case the row names ("an approved scene uses it").

## Findings

- **F3 (blocking, test gap).** The approved-scene-only case of the generate/upload message has no test. Mutation 4 survives.

RESULT: FAIL

### Fix list
1. `packages/core/src/domain/lock.test.ts` `lockedSheetMessage`: add `expect(lockedSheetMessage({ shots: 0, scenes: 1 })).toBe('The look is locked and used by 1 approved scene. Add a new variant to change the sheet.')`. Better still, also add a scene-only case (approved `scene_subject.look_id`, no `shot_look`) to `generate.test.ts` or `upload.test.ts`. Mutation 4 must then fail.
2. Optional: add the final period to "Unlock or edit the look to create a new one" (or drop "or edit"), and change the `generate.test.ts`/`upload.test.ts` `toContain` assertions to match.
