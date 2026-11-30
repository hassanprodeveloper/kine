VERDICT: CHANGES REQUIRED

# Re-review: Build amendment 6, revision `f8db767`

Independent reviewer (Opus), 2026-11-30. Saved by the orchestrator from the reviewer's final message (condensed).

All 8 majors and 14 minors of the first review resolved (M1 owner questions Q20/Q23/Q28/Q29 with spec-11 defaults, A-20 withdrawn; M2 stub/seed in S5-T09b Files, no mask; M3 provider labels from `provider.list`, U41; M4 per-provider `key-test.ts` by glob, key-test lines in S5-T16..T20; M5 U42–U45, `totalBytes` in S6-T08, `k-progress`; M6 U46; M7 re-grepped disjoint: S6-T01, T02, T04, T08 early; S6-T10..T12 after S2-T11b; M8 C-7). Conflicts: C-1, C-4, C-5, C-6 settled by source order; C-2, C-3, C-7 to the owner with defaults.

## New MAJOR
- N1: The status-bar "DOM-text check" (S5-T09b `:1051-1052`, S5-T11c `:1087`, S5-T15 `:1131`, `:1331`, `:1342`, `:1353`, `:1386`, S6-T19 `:1391-1397`) has no tool, no owning file and, if a Playwright spec, no runner under the owner rules. Fix: a headless-Chromium script in S5-T09b Files (e.g. `apps/desktop/tests/visual/statusbar-text.mjs` + test), expected strings measured from the reference DOM, later rows add their screens in stated file order, runs under owner rules.
- N2: U42 (`:1571`) invents copy "Kine cannot write to this folder."; no source has it. Fix: owner question Q31; until answered build the check and Fail state (word, icon, `k-setup--bad`, Change folder) with Continue disabled and copy pending, or drawn words only with an A-tag.

## New MINOR
1. S5-T09b seeds must carry `totalBytes` and `writable` if S6-T08 lands first (`:1046`).
2. S6-T04 "temp provider folder" contract test can't work with build-time `import.meta.glob`; inject a glob map as `buildCommandRegistry` tests do (`:1233`).
3. S6-T10 beside S5-T10: add `R/store/types.ts`/`index.ts` to S5-T10 or state merge order; S5 exit needs S6-T04 merged since S5-T09b depends on it.
