VERDICT: CHANGES REQUIRED

# Review: Build amendment 6 (`ae2055c` on `b61ddb0`): S6 setup, Providers and Skills; S5-T09b; S7 renumber

Independent reviewer (Opus), 2026-11-30. Saved by the orchestrator from the reviewer's final message (condensed; finding text kept).

Holds: all spot-checked `path:line` citations accurate; every O, PV, SK ID has a row (SK1 as a fake-claude core test); variant B excluded; no SQL migration needed; key handling matches the vault path; S6→S7 renumber complete in the plan (LEDGER:13 still says S1–S6); `REF/ds/kine` prose at `:150`, `:1738` correct.

## MAJOR
- M1: The plan decides items the handoff marks "Unspecified, do not invent" (`providers-skills-spec.html`: skill format, import file format, order when several skills apply; behavior-and-motion §5b/§6; reviewer.md check 7). C-3 "partly settled", S6-T07 storage format, S6-T17, Q23 "settled", A-20 (also contradicts spec 11 §5 list order), SK1 testing invented order. Fix: Q23 and storage format back to owner questions (fold into Q20) with spec-11 defaults; A-20 → owner question; S6-T09 acceptance "order follows owner's answer".
- M2: S5-T09b gate cannot pass: `stub-client.ts:20-24` doesn't answer `storage.freeSpace` (not in Files); Home live fixture arrives only with S5-T11a which depends on S5-T09b; running `count` mask has no basis (scalar query the stub can answer; rule 6 seeds counts unmasked; no named re-gate row); a ≤ 2 % `k-statusbar` region can't detect the items (live bar was 1.87 % with no items, `verification/S2-T10.md:25,49`). Fix: add stub-client/seed files, seed both queries, drop the mask (or name the re-gate row); gate home-a-history in S5-T11c; add a DOM-text assertion on `.k-statusbar` right items.
- M3: Left status-bar items "Kling: no key" / "Kling: paused" drawn everywhere, but `liveStatusItems` (`live-status.ts:14-17`) shows only keyed providers by bare name. Fix: build both states from `provider.list` with unit tests (S5-T09b / S6-T13) or add a U row.
- M4: Under rule 1 no provider besides BytePlus can ever appear: key tests in `C/providers/key-test.ts` (S6-T04) register BytePlus only; S5-T17–T20 own only `C/providers/<id>/*` and don't require a sourced key-test endpoint. Fix: each S5 adapter exports a key test (endpoint in its fact file); S6-T04 discovers by glob or a new S6 registration row; contract test that a provider without a sourced key test is not listed.
- M5: Undrawn setup states built with no U row: unwritable-folder row/copy (O2), disabled reasons beyond "Sign in to continue", Ready summary sentences for other combinations, A4 `k-progress` bar (needs total size; data change unlisted; `k-progress` missing from class list `:1163`). Fix: U rows with safe defaults; total size in S6-T08 Data/IPC if wanted.
- M6: O3 "Skip for now is always available" vs only A1 drawing it: add a U row (default "Welcome only, as drawn"), unit test, list in A-25.
- M7: "May run early" claims not file-disjoint: S6-T01 edits `tests/visual/README.md` (S2-T10f, S4-T22, S5-T09b); S6-T04 docs edit `03-api-contract.md` (S2-T11b, S2-T12, S4-T02, S4-T05, S4-T09, S4-T11, S5-T03) and `05-provider-layer.md` (S5-T16); S6-T07 `03-api-contract.md`; S6-T10/T12 `13-ui.md` (~20 open rows); S6-T02 `09-offline-errors.md` (S4-T19, S5-T09); S6-T03 listed both early and not early (`:1182`). Fix: move early rows' spec-doc edits to a later doc row or "docs merged after <row>"; drop README from S6-T01 or order after S2-T10f; remove S6-T03 from early list.
- M8: S6-T05 silently decides spec 09 conflict: `:44` lists `permission_denied` as a pause trigger, `:84` maps it to `failed`; PV4 names only out-of-credits / invalid key. Fix: follow PV4 + `:84` (fail attempt; pause only on quota/auth), record as C-7, or ask the owner.

## MINOR
1. U40 masks not applied in S5-T11c / S5-T15 acceptances (or drop per M2).
2. `modelSummary` one format vs setup-a3 "Seedance video, Seedream image" and providers-list "Seedance 2.5, Seedream 4.0"; manifest name is "Seedream 5.5" (`seedream-5-5.ts:10`). State per screen or U row.
3. "Rewrite with Claude" mapped to `studio.refinePrompt`; spec 11 §5 defines `prompt.rewriteWithSkills`. A-tag or owner.
4. `testAndSave` doesn't cover `forbidden`, `rate_limited`, `unreachable` (`byteplus/client.ts:16`). State save/copy.
5. `auth_invalid` at submit pauses (PV4) but A-19 maps stored `invalid` to Rejected without Resume; define the row state.
6. setup-spec "Steps not clickable ahead; completed steps can be reopened" missing from S6-T10.
7. §8: setup-spec "Copy for keys and storage mechanism needs product confirmation" → owner note.
8. S6-T01 "release build holds no S6 fixture chunk (guard.sh)" uncheckable; use an import-graph test via the `FixtureRoot` lazy branch.
9. No row creates static `R/fixtures/s6/setup-spec.tsx` / `providers-skills-spec.tsx`; add to S6-T10 / S6-T13.
10. S6-T02 DL rows for C-2/C-3 should be "open, default X"; `09-offline-errors.md:66` edited by both S6-T02 and S6-T14 — keep one.
11. S6-T06 acceptance covers the sheet-panel model list but Files only `R/home/studio/logic.ts`; filter in core or list the file.
12. Skip via `closeProject()` reverted on re-snapshot (`app-snapshot.ts:25`); move `R/store/index.ts` and the session flag into S6-T10.
13. Rule 5: say how `S6LiveFixture` opens the wizard at a given step.
14. S6-T04 barrel merge order: add S5-T09b's `S/queries/index.ts` line.

## Conflicts
Settled by source order: C-1, C-4, C-5, C-6. Need the owner: C-2 (Q24; see M4), C-3 (storage format, import format, skill order — M1), plus unlisted M8.
