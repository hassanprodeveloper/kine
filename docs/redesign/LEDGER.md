# Redesign ledger

Orchestrator: canvas rework, docs sync, remaining canvas features, home generation (`docs/kine-system-design-handoff/PROMPT-2-canvas-and-home.md`).
HOME_VARIANT = A · BRANCH = `feature/app-design-system-update`

## Phases

| Phase | Status | Output |
|---|---|---|
| Preflight | done | handoff drop committed `9cee78e` |
| A Analysis | done | `docs/redesign/ANALYSIS.md` |
| B Plan loop | done (approved in cycle 5) | `docs/redesign/PLAN.final.md` |
| C Implementation S1–S7 | S1 PASS; S2 PASS (owner sign-off pending); S3 PASS; next S4 (lean workflow, DL-65) | `verification/S2.md`, `verification/S3.md` |
| Report | pending | `docs/redesign/REPORT.md` |

## Baseline

| Check | Result |
|---|---|
| Build | PASS (turbo build) |
| Tests | PASS: schema 187, desktop 336, core 1320 (+13 skipped); behavior 54/54 (M1 chip `test.fail`); Electron e2e not run by A1 (52 pass / 8 env-skips at `67cbd09` in the previous run) |
| Lints | PASS: 1 existing warning (`apps/desktop/src/main/media-protocol.ts:78`); token and motion lints clean; guards PASS |
| Data migration needed | YES: project `0002` (rebuild `node`, scene/card links), app.db for Home in S5. One real project on disk (schema v2, locked script, no scenes) |
| Doc conflicts | 158 (121 project docs, 6 inside the read-only handoff, 31 home plan) |
| Unspecified items | 27 canvas features (U1–U27), 9 owner questions (Q1–Q9, includes OPEN-1/OPEN-2) |

## Tasks

| ID | Status | Builder | Verifier | Commit | Attempts |
|---|---|---|---|---|---|
| S1-T01 | done | B1 | V2 PASS | 8f8a8ac | 1 |
| S2-T01 | done | B1 | V1 PASS | 13c143c | 1 |
| S2-T02 | done | B1 | V1 PASS | 3c0c9b9 | 1 |
| S2-T03 | done | B1 | V1 PASS | 49144ba | 1 |
| S2-T03 fix | done | B2 | V2 PASS | 7c47381 | 2 |
| S2-T04a | done | B1 | V1 PASS | e1e5d20 | 1 |
| S2-T04b | done | B1 | V1 PASS | c80234e | 1 |
| S2-T04c | done | B2 | V2 PASS | 0271f3d | 2 |
| S2-T04d | done | B1 | V1 PASS | ad590e8 | 1 |
| S2-T04e | done | B2 | V3 PASS | bf82999 | 2 |
| S2-T05a | done | B1 | V1 PASS | 2c50fc0 | 1 |
| S2-T05 | done | B2 | V2 PASS | 3ac5d26 ba81cf5 | 2 |
| S2-T10e | done | B1 | V1 PASS | 27a5d80 | 1 |
| S2-T06 | done | B3 | V3 PASS | 98f0091, 0f859a2, a8a8137 | 3 |
| S2-T07 | done | B2 | V2 PASS | 33d598e, 7a229b8 | 2 |
| S2-T08 | done | B1 | V1 PASS | 2ff2f35 | 1 |
| S2-T09 | done | B2 | V2 PASS | ac34305, f4fecfe | 2 |
| S2-T10f | done | B1 | V1 PASS | 4d58a9b | 1 |
| S6-T01 | done | B3 | V3 PASS | 5d8ce4e 518c895 0691b3d | 3 |
| S6-T02 | done | B3 | V3 PASS | 97c8924 2059f02 358f19d  | 3 |
| S6-T03 | done | B1 | V1 PASS | 67844d9 | 1 |
| S6-T04 | done | B3 | V3 PASS | c1d402d e86bf7e 4888a61 | 3 |
| S6-T10 | done | B3 | R PASS (kine-reviewer, attempt 3) | e73b152 ea5c244 2e61606 c5d50ad | 3 |
| S6-T08 | done | B1 | V1 PASS | f9f5176 | 1 |
| S2-T11a | done | B5 | V2 PASS | 3c55df4 92bbc38 bcfbd27 b369b7f 1760c3a | 2 |
| S2-T11b | done | B1 | V1 PASS | 912e7f2 | 1 |
| S2-T12 | done | B1 | V1 PASS | f5d5ed3 | 1 |
| S2-T13 | done | B1 | V1 PASS | 16fa099 | 1 |
| S2-T14 | done | B1 | R PASS (kine-reviewer) | bf15192 17b7177 2f5c5c8 | 2 |
| S2-T15 | done | B1 | R PASS (kine-reviewer) | 1823595 cd24d47 | 1 |
| S2-T18 | done | B1 | R PASS (kine-reviewer) | e175258 | 1 |
| S2-T17 | done | B1 | R PASS (kine-reviewer) | 6fa2236 4b7fd6a | 2 |
| S2-T20 | done (no commit: nothing left to remove) | B1 | R PASS (kine-reviewer) | — | 1 |
| S2-T10c | done | B1 | V1 PASS | 1b0cbd7 | 1 |
| S2-T10d | done | B1 | V1 PASS | 8a11994 | 1 |
| S2-T10 | done | B1 | V2 PASS | 6133dd6 | 1 |
| S2-T10b | done | B1 | V1 PASS | 20fbf27 | 1 |
| S2-T16 | done (attempt 3; live node region pending S2-T10c) | B3 | V4 PASS | 7d802ae, ec26435, e9f926b | 3 |
| S2-T19 | done | B4 | V4 PASS | 5a5bcaf, 8092b9c, d229da9 | 3 judged |
| S3-T02 | done | B1 | R PASS (kine-reviewer) | 22ff12a 8c54915 | 2 |
| S3-T03 | done | B1 | R PASS (kine-reviewer) | 45b9cba | 1 |
| S3-T04 | done | B1 | R PASS (kine-reviewer) | 5532158 202a978 | 2 |
| S3-T08 | done | B1 | R PASS (kine-reviewer) | 5818117 | 1 |
| S3-T09 | done | B1 | R PASS (kine-reviewer) | 813d07b | 1 |
| S3-T10 | done | B1 | R PASS (kine-reviewer) | 085bf20 9481c97 | 2 |
| S3-T01 | done | B1 | V1 PASS | 60d302e | 1 |
| S3-T05 | done | B1 | V1 PASS | 7850948 | 1 |
| S3-T06 | done | B1 | V1 PASS | 76f44c7 | 1 |
| S3-T07 | done | B1 | V1 PASS | 6fd8c7b | 1 |
| S1-T03 | done | B1 | V1 PASS | 47d8f74 | 1 |
| S1-T04 | done | B1 | V1 PASS | 533ec39 | 1 |
| S1-T02 | done | B2 | V1 PASS | 3881161 | 2 |

## Decisions

In [`DECISIONS.md`](DECISIONS.md) (append-only). Process: [`RUNBOOK.md`](RUNBOOK.md) (DL-65).

## Token use per slice

From `python3 -I scripts/token-report.py --since <slice start>`; baseline in `docs/process/workflow-review-2026-12.md` §1 (about 15–20 M input tokens per row before DL-65).

| Slice | Rows | Input tokens | Per row | Notes |
|---|---|---|---|---|
| S2 rest + S6-T10 + S3 (DL-65) | ~12 | 108.9 M (orchestrator 61.1 M, builders 33.0 M, verifiers 11.4 M, reviewers 2.9 M) | ~9 M (~4 M without the orchestrator) | Opus orchestrator resumed at 437–604 k context; led to DL-66 |
| S4 (DL-66 driver) | 21 (T21 skipped, Q3) | 56.9 M (rows 53.9 M, close 3.0 M; T01+T02 7.8 M predate `usage.tsv`) | ~2.6 M | Sonnet builders and reviewers plus a short supervisor session; 5 rows took 2 attempts, S4-T22 took 3; 19.63 API-USD equivalent from `usage.tsv` (without T01, T02) |
| S5 (DL-66 driver) | 24 (T01–T21 incl. T09b, T11a–c; T16–T20 split per provider) | 45.9 M (rows 44.5 M, close 1.5 M) | ~1.9 M | 4 rows took 2 attempts (T07, T09, T09b, T21), S5-T11b took 3; 20.20 API-USD equivalent from `usage.tsv`. Research outside `usage.tsv`: 6 kine-researcher dispatches ~0.24 M plus a spec-writing agent ~0.14 M (subagent-reported). S5-T18 waited on three lint/guard fixes to out-of-driver commits |
| S6 (DL-66 driver), this session | 11 (T05, T06, T11–T14, T18–T22; T07, T09, T15–T17 wait on `kine-spec-change` for owner answers Q20–Q29) | 32.0 M (rows 29.0 M, close 2.9 M over 3 runs; T01–T04, T08, T10 predate `usage.tsv` and are not counted) | ~2.6 M | S6-T06 blocked after 3 reviews (baseline ruling A-63), then `--finish`; T14 6.3 M (NEEDS_CONTEXT, A-64); the first close FAIL merged as PASS (driver bug, fixed `b14550b`); close-fix rows T21, T22; 13.72 API-USD equivalent from `usage.tsv`; no researcher dispatched |
| S6 Skills (DL-68), 2026-12-02 | 12 (T07, T09, T15–T17, T23–T29) | 19.5 M (60 driver calls: rows ≈ 16.7 M, close 2.8 M (verify 2.5, docs sync 0.3); 9.79 API-USD equivalent). Researcher (Claude Code skill facts, interactive dispatch): 0.05 M, not in `usage.tsv` | ~1.4 M | 10 rows passed on the first attempt; T15 and T24 needed a second review (commit-body reason; per-step tests). Spike T23: `--add-dir` skills do not load under `--safe-mode`, so the append fallback is in force. Close PASS first run; its fast-forward was blocked by the owner's `a92dc68` (graphify), rebased |
| S7 (DL-66 driver) + S4-T21, S6-T30, 2026-12-02 | 7 (S7-T01–T05, S4-T21, S6-T30) | 11.9 M (S7 rows 9.3 M: T01 2.1 M / 3 attempts, T02 5.0 M / 2, T03 0.3 M, T04 0.7 M, T05 1.2 M; S4-T21 1.9 M; S6-T30 0.4 M; S7 close docs sync 0.2 M; 4.13 API-USD equivalent for S7). The S7 verifier wrote RESULT: PASS but never exited and was killed at the 1 h limit, so its usage is not in `usage.tsv`; the close was committed and merged by hand | ~1.7 M | S7-T05 needed two owner-side rulings (A-77, A-78) |
| S8 Elements, Element panel, canvas chrome, Tidy up (DL-70–75), 2026-12-02 | 11 (T01–T10, close fix T11) | 23.1 M (rows 19.4 M: T01 1.1, T02 0.5, T03 2.1, T04 2.8, T05 3.4, T06 3.8, T07 0.4, T08 0.8, T09 2.5, T10 1.0, T11 1.0; closes 3.7 M over 2 runs; 10.72 API-USD equivalent). T09 lost ~2 h to the Mac sleeping during the native rebuild; rows now run under `caffeinate -ims` | ~1.8 M | First close FAIL (node.place on open, 2 stale specs) → S8-T11 → second close PASS |
| S9 Owner feedback (DL-76–80), 2026-12-02 | 6 (T01–T06) | 6.7 M (rows 4.7 M, close 2.0 M; 4.05 API-USD equivalent) | ~0.8 M | One close, PASS (240 behavior tests); T01 needed 2 attempts |
| S10 Claude usage + collapsible panels (DL-81, DL-82), 2026-12-02 | 4 (T01–T03, close fix T04) | 9.6 M (rows 6.2 M, closes 3.5 M; 5.06 API-USD equivalent) | ~1.6 M | First close FAIL (S6 live fixture lacked the usage reading) → S10-T04 → PASS (243 behavior specs) |
| S11 Running generations menu (DL-83), 2026-12-02 | 2 (T01–T02) | 3.5 M (rows 2.5 M, close 1.0 M; 2.12 API-USD equivalent) | ~1.2 M | One close, PASS (244 behavior specs); optional: studio video glyph, keyframe attempts, shot-row navigation test |
| S12 Character sheets tab, generate flow, details, ports, tooltips (DL-84–87), 2026-12-02 | 8 (T01–T07, close fix T08) | 17.3 M (rows 11.7 M, closes 5.6 M; 8.71 API-USD equivalent) | ~2 M | First close FAIL (look description not sent to the prompt; stale W13 title) → S12-T08 → PASS (253 behavior specs) |
| S13 Panel scroll, scene thumbnails, chrome trims (DL-88–90), 2026-12-02 | 4 (T01–T03, close fix T04) | 16.9 M (rows 13.2 M, closes 3.7 M; 7.83 API-USD equivalent) | ~3 M | Close 1 FAIL (shared lookUsed no longer locked-only) → S13-T04; close 2 FAIL (contract drift, fixed in the spec); close 3 PASS (260 behavior specs). T03 took 3 attempts (8.0 M) over dropped region rows |
| S14 Bug fixes: video model, progress, Scenes footer, Tidy up (DL-91–94), 2026-12-02 | 9 (T01–T08, close fix T09) | 14.0 M (rows 11.7 M: T01 0.2, T02 1.5, T03 0.9, T04 3.5, T05 2.0, T06 0.9, T07 1.3, T08 1.1, T09 0.3; closes 2.2 M over 2 runs; 6.93 API-USD equivalent) | ~1.3 M | All rows passed on the first attempt. Close 1 FAIL (M3 spec rejected the DL-94 `k-progress-slide` keyframe) → S14-T09 (its first builder run was cut by a network outage and resumed with `--answer`) → close 2 PASS (268 behavior specs) |
| S15 Fixed data location, no Storage step (DL-95), 2026-12-02 | 7 (T01–T06, close fix T07) | 7.0 M (rows 5.7 M: T01 0.4, T02 1.1, T03 0.5, T04 0.8, T05 0.7, T06 1.3, T07 1.1; closes 1.2 M over 2 runs; 4.38 API-USD equivalent) | ~1 M | All rows passed on the first attempt. Close 1 FAIL (the Ready storage row lacked the films path that DL-95 (5) asks for) → S15-T07 (`storage.freeSpace` returns `path`) → close 2 PASS (269 of 270 behavior specs; the one failure is the flaky S14 `DL92-tidy-focus`) |
| S23 Settings page: defaults, storage, setup (DL-102), 2026-12-02 | 4 (T01–T02, T03 PL-53 resolved default chip, close fix T04) + S14-T10 flake fix | 6.6 M (rows 4.4 M: T01 1.7, T02 1.7 / 2 attempts, T03 0.6, T04 0.4; closes 1.4 M over 2 runs; 3.50 API-USD equivalent; plus S14-T10 0.9 M) | ~1.1 M | S14-T10 fixed a real Tidy up race (target computed from unmeasured nodes). Close 1 FAIL (T03 read the film default from `settings_json`; the renderer project has the parsed `settings`) → S23-T04 → close 2 PASS (275/275 behavior specs). Verifier query on `InspectorLive.tsx:73`, which reads the shot `settings_json`: checked, not a bug (`ShotRowSchema` carries `settings_json`, `S/entities.ts:187-194`) |
| S16 Projects are Films in the product (DL-96), 2026-12-02 | 4 (T01–T04) | 4.8 M (rows 3.3 M: T01 0.9, T02 0.4, T03 1.3 / 2 attempts, T04 0.8 / 2 attempts; close 1.4 M; 3.00 API-USD equivalent) | ~1.2 M | One close, PASS. T03 missed one engine message and T04 seven PRD lines on their first review. Follow-ups PL-58–PL-60 |
| S17 New film dialog and film brief (DL-97 (1)–(3)), 2026-12-02/03 | 5 (T01–T05) | 10.0 M (rows 8.2 M: T01 3.6 (NEEDS_CONTEXT ruling plus a review against a stale card copy), T02 2.0, T03 0.6, T04 1.3, T05 0.7; close 1.9 M; 5.00 API-USD equivalent) | ~1.6 M | One close, PASS (279 behavior specs). The ruling moved the `ProjectRowSchema` brief to T02. Follow-ups PL-61–PL-63 |
| S18 Film guide sent with every film step (DL-97 (4)–(5)), 2026-12-03 | 7 (T01–T07) | 9.2 M (rows 7.7 M: T01 1.2, T02 0.3, T03 1.5, T04 1.0, T05 1.4, T06 1.4, T07 1.0; close 1.5 M; 4.86 API-USD equivalent) | ~1.1 M | All rows passed on the first attempt; one close, PASS (282 behavior specs; the guide preamble measured 298 words). Follow-ups PL-64–PL-67 |
| S19 Editable, versioned character sheets (DL-98), 2026-12-03 | 9 (T01–T07, close fixes T08, T09) | 21.9 M (rows 13.6 M: T01 0.4, T02 0.3, T03 1.6, T04 3.5 / 2 attempts, T05 0.8, T06 1.4, T07 3.6, T08 1.5 / 2, T09 0.5; closes 8.3 M over 2 runs; 9.64 API-USD equivalent) | ~1.5 M rows, closes heavy | Close 1 FAIL (companion versions missing from the snapshot; `look.lock` accepted a companion take) → T08, T09 → close 2 PASS (285 behavior specs). The close found that no generation sends reference images: PL-68, an owner decision. Follow-ups PL-69–PL-71 |
| S20 Report an issue → targeted revise → compare, accept, restore (DL-99), 2026-12-03 | 11 (T01–T09, close fixes T10, T11) | 27.4 M (rows 23.6 M: T01 0.5, T02 1.6, T03 0.5, T04 1.9, T05 2.3, T06 0.6, T07 10.2 / 2 attempts (report-issue UI across many card surfaces), T08 1.5, T09 0.8, T10 1.2, T11 2.4; closes 3.8 M over 2 runs; 11.48 API-USD equivalent) | ~2.1 M (≈1.3 M without T07) | Close 1 FAIL (issue edits dropped; no studio entry) → T10 (`take.revise {issueEdits}`), T11 → close 2 PASS (288+ behavior specs). The close found that Home sends studio commands on the app stream: PL-73. Follow-ups PL-74, PL-75 |
| S21 Scoped lessons retrieved selectively (DL-100), 2026-12-03 | 8 (T01–T08) | 19.9 M (rows 17.9 M: T01 0.7, T02 1.4, T03 1.6, T04 0.5, T05 1.1, T06 1.2, T07 7.5 (lessons UI across many surfaces plus a NEEDS_CONTEXT round for `take.detail.lessonsUsed`), T08 3.9 / 2 attempts; close 2.0 M over 1 run; 8.25 API-USD equivalent) | ~2.2 M (≈1.5 M without T07) | Close 1 PASS (291 behavior specs, 65 core and 7 schema tests). Follow-ups PL-76 (`lesson.upserted` not emitted), PL-77 (snapshot `lessons`), PL-78 (owner: lessons for first generations) |
| S4-T01 | done | kine-builder | kine-reviewer | 91d51de | 1 |
| S4-T02 | done | kine-builder | kine-reviewer | 4c24479 | 2 |
| S4-T03 | done | kine-builder | kine-reviewer | e5f63e9 | 1 |
| S4-T04 | done | kine-builder | kine-reviewer | 78484e6 | 1 |
| S4-T05 | done | kine-builder | kine-reviewer | e589c90 | 1 |
| S4-T06 | done | kine-builder | kine-reviewer | 2eb50d8 | 1 |
| S4-T07 | done | kine-builder | kine-reviewer | bdc50d3 | 1 |
| S4-T08 | done | kine-builder | kine-reviewer | 8a6f712 | 1 |
| S4-T09 | done | kine-builder | kine-reviewer | 4b6180b | 1 |
| S4-T10 | done | kine-builder | kine-reviewer | 1696fa0 | 2 |
| S4-T11 | done | kine-builder | kine-reviewer | e718708 | 1 |
| S4-T12 | done | kine-builder | kine-reviewer | 9b61199 | 1 |
| S4-T13 | done | kine-builder | kine-reviewer | 1b409a7 | 1 |
| S4-T14 | done | kine-builder | kine-reviewer | 66f060b | 1 |
| S4-T15 | done | kine-builder | kine-reviewer | f0fe82d | 1 |
| S4-T16 | done | kine-builder | kine-reviewer | ae0c2a1 | 2 |
| S4-T17 | done | kine-builder | kine-reviewer | c9d754e | 1 |
| S4-T18 | done | kine-builder | kine-reviewer | 5506a72 | 2 |
| S4-T19 | done | kine-builder | kine-reviewer | 8fb4ce4 | 2 |
| S4-T20 | done | kine-builder | kine-reviewer | baca199 | 1 |
| S4-T22 | done | kine-builder | kine-reviewer | 7f778f8 | 3 |
| S5-T01 | done | kine-builder | kine-reviewer | 8ce15b1 | 1 |
| S5-T02 | done | kine-builder | kine-reviewer | e69cd19 | 1 |
| S5-T03 | done | kine-builder | kine-reviewer | abf59d3 | 1 |
| S5-T04 | done | kine-builder | kine-reviewer | 78e725f | 1 |
| S5-T05 | done | kine-builder | kine-reviewer | ff2c365 | 1 |
| S5-T06 | done | kine-builder | kine-reviewer | 3dc3cdb | 1 |
| S5-T07 | done | kine-builder | kine-reviewer | e4a21a1 | 2 |
| S5-T08 | done | kine-builder | kine-reviewer | 1b0cffc | 1 |
| S5-T09 | done | kine-builder | kine-reviewer | 16c78cf | 2 |
| S5-T09b | done | kine-builder | kine-reviewer | 3d51ac6 | 2 |
| S5-T10 | done | kine-builder | kine-reviewer | 8ad03ec | 1 |
| S5-T11a | done | kine-builder | kine-reviewer | 1a54b4b | 1 |
| S5-T11b | done | kine-builder | kine-reviewer | 4fa15d5 | 3 |
| S5-T11c | done | kine-builder | kine-reviewer | 7bd79ce | 1 |
| S5-T12 | done | kine-builder | kine-reviewer | a1669f0 | 1 |
| S5-T13 | done | kine-builder | kine-reviewer | 71900f6 | 1 |
| S5-T14 | done | kine-builder | kine-reviewer | 6450d0a | 1 |
| S5-T15 | done | kine-builder | kine-reviewer | eeeb930 | 1 |
| S5-T16 | done | kine-builder | kine-reviewer | f9f2a93 | 1 |
| S5-T17 | done | kine-builder | kine-reviewer | 1c6557b | 1 |
| S5-T18 | done | kine-builder | kine-reviewer | 6cf986e | 1 |
| S5-T19 | done | kine-builder | kine-reviewer | c4d8f6d | 1 |
| S5-T20 | done | kine-builder | kine-reviewer | 60c29cf | 1 |
| S5-T21 | done | kine-builder | kine-reviewer | f714a0b | 2 |
| S6-T05 | done | kine-builder | kine-reviewer | 7632de8 | 1 |
| S6-T06 | done | kine-builder | kine-reviewer | 461b3b1 | 2 |
| S6-T11 | done | kine-builder | kine-reviewer | c27ea67 | 1 |
| S6-T12 | done | kine-builder | kine-reviewer | ebb310e | 1 |
| S6-T13 | done | kine-builder | kine-reviewer | 770997a | 1 |
| S6-T14 | done | kine-builder | kine-reviewer | b123463 | 1 |
| S6-T18 | done | kine-builder | kine-reviewer | eefa93c | 1 |
| S6-T19 | done | kine-builder | kine-reviewer | 9380f37 | 1 |
| S6-T20 | done | kine-builder | kine-reviewer | ecde653 | 1 |
| S6-T21 | done | kine-builder | kine-reviewer | db5ceac | 1 |
| S6-T22 | done | kine-builder | kine-reviewer | 6781ea9 | 1 |
| S6-T07 | done | kine-builder | kine-reviewer | ae86d80 | 1 |
| S6-T23 | done | kine-builder | kine-reviewer | 13eaa35 | 1 |
| S6-T09 | done | kine-builder | kine-reviewer | 924ed78 | 1 |
| S6-T24 | done | kine-builder | kine-reviewer | c741cf0 | 2 |
| S6-T15 | done | kine-builder | kine-reviewer | 2417631 | 2 |
| S6-T16 | done | kine-builder | kine-reviewer | 3874f91 | 1 |
| S6-T17 | done | kine-builder | kine-reviewer | ac80db5 | 1 |
| S6-T25 | done | kine-builder | kine-reviewer | 44f00f3 | 1 |
| S6-T26 | done | kine-builder | kine-reviewer | fb77d5d | 1 |
| S6-T27 | done | kine-builder | kine-reviewer | 2d91ecb | 1 |
| S6-T28 | done | kine-builder | kine-reviewer | 6a55a99 | 1 |
| S6-T29 | done | kine-builder | kine-reviewer | 475cf5d | 1 |
| S4-T21 | done | kine-builder | kine-reviewer | c1bc9b1 | 1 |
| S6-T30 | done | kine-builder | kine-reviewer | 96bb652 | 1 |
| S7-T01 | done | kine-builder | kine-reviewer | 1caacf7 | 3 |
| S7-T02 | done | kine-builder | kine-reviewer | f65b0a4 | 2 |
| S7-T03 | done | kine-builder | kine-reviewer | 9f912cb | 1 |
| S7-T04 | done | kine-builder | kine-reviewer | bc55e39 | 1 |
| S7-T05 | done | kine-builder | kine-reviewer | f3ebfbd | 1 |
| S8-T01 | done | kine-builder | kine-reviewer | 039690c | 1 |
| S8-T02 | done | kine-builder | kine-reviewer | 296f585 | 1 |
| S8-T03 | done | kine-builder | kine-reviewer | ad90b87 | 1 |
| S8-T04 | done | kine-builder | kine-reviewer | 133b85e | 1 |
| S8-T05 | done | kine-builder | kine-reviewer | eca212b | 1 |
| S8-T06 | done | kine-builder | kine-reviewer | d4e665f | 1 |
| S8-T07 | done | kine-builder | kine-reviewer | c0c3afe | 1 |
| S8-T08 | done | kine-builder | kine-reviewer | 0d0d679 | 1 |
| S8-T09 | done | kine-builder | kine-reviewer | ff10d52 | 1 |
| S8-T10 | done | kine-builder | kine-reviewer | 595d281 | 1 |
| S8-T11 | done | kine-builder | kine-reviewer | bcaad68 | 2 |
| S9-T01 | done | kine-builder | kine-reviewer | 50f2955 | 2 |
| S9-T02 | done | kine-builder | kine-reviewer | 0c6cf79 | 1 |
| S9-T03 | done | kine-builder | kine-reviewer | 7196a75 | 1 |
| S9-T04 | done | kine-builder | kine-reviewer | 77419c8 | 1 |
| S9-T05 | done | kine-builder | kine-reviewer | c90c8f3 | 1 |
| S9-T06 | done | kine-builder | kine-reviewer | 96b548b | 1 |
| S10-T01 | done | kine-builder | kine-reviewer | 046587a | 1 |
| S10-T02 | done | kine-builder | kine-reviewer | bb93812 | 1 |
| S10-T03 | done | kine-builder | kine-reviewer | 4d21b74 | 1 |
| S10-T04 | done | kine-builder | kine-reviewer | 39038be | 1 |
| S11-T01 | done | kine-builder | kine-reviewer | 726fe34 | 1 |
| S11-T02 | done | kine-builder | kine-reviewer | f6649fa | 1 |
| S12-T01 | done | kine-builder | kine-reviewer | c757a5b | 1 |
| S12-T02 | done | kine-builder | kine-reviewer | e05f3a1 | 1 |
| S12-T03 | done | kine-builder | kine-reviewer | 576da3c | 1 |
| S12-T04 | done | kine-builder | kine-reviewer | beba8b3 | 1 |
| S12-T05 | done | kine-builder | kine-reviewer | 9befbb1 | 2 |
| S12-T06 | done | kine-builder | kine-reviewer | a89e892 | 1 |
| S12-T07 | done | kine-builder | kine-reviewer | 31e30b0 | 1 |
| S12-T08 | done | kine-builder | kine-reviewer | 10cdd6e | 1 |
| S13-T01 | done | kine-builder | kine-reviewer | 4d352f9 | 2 |
| S13-T02 | done | kine-builder | kine-reviewer | 54de2a3 | 1 |
| S13-T03 | done | kine-builder | kine-reviewer | 2aa77c1 | 3 |
| S13-T04 | done | kine-builder | kine-reviewer | dd323d0 | 1 |
| S14-T01 | done | kine-builder | kine-reviewer | 761f5e3 | 1 |
| S14-T02 | done | kine-builder | kine-reviewer | 5c68102 | 1 |
| S14-T03 | done | kine-builder | kine-reviewer | d75a9df | 1 |
| S14-T04 | done | kine-builder | kine-reviewer | bfea38d | 1 |
| S14-T05 | done | kine-builder | kine-reviewer | a8b9b44 | 1 |
| S14-T06 | done | kine-builder | kine-reviewer | a067185 | 1 |
| S14-T07 | done | kine-builder | kine-reviewer | 758a88b | 1 |
| S14-T08 | done | kine-builder | kine-reviewer | 5adeffd | 1 |
| S14-T09 | done | kine-builder | kine-reviewer | 075d722 | 1 |
| S14-T10 | done | kine-builder | kine-reviewer | 01e93e4 | 1 |
| S15-T01 | done | kine-builder | kine-reviewer | 2e80cf8 | 1 |
| S15-T02 | done | kine-builder | kine-reviewer | 910478a | 1 |
| S15-T03 | done | kine-builder | kine-reviewer | a22b46b | 1 |
| S15-T04 | done | kine-builder | kine-reviewer | 4635693 | 1 |
| S15-T05 | done | kine-builder | kine-reviewer | dd9b04c | 1 |
| S15-T06 | done | kine-builder | kine-reviewer | f46d997 | 1 |
| S15-T07 | done | kine-builder | kine-reviewer | 405c9a6 | 1 |
| S16-T01 | done | kine-builder | kine-reviewer | d1ce5ef | 1 |
| S16-T02 | done | kine-builder | kine-reviewer | f4448a1 | 1 |
| S16-T03 | done | kine-builder | kine-reviewer | 7577b2b | 2 |
| S16-T04 | done | kine-builder | kine-reviewer | 4431439 | 2 |
| S17-T01 | done | kine-builder | kine-reviewer | c65e363 | 1 |
| S17-T02 | done | kine-builder | kine-reviewer | 1027614 | 1 |
| S17-T03 | done | kine-builder | kine-reviewer | 312ebed | 1 |
| S17-T04 | done | kine-builder | kine-reviewer | f8bf8d7 | 1 |
| S17-T05 | done | kine-builder | kine-reviewer | 8fbe64f | 1 |
| S18-T01 | done | kine-builder | kine-reviewer | 071a385 | 1 |
| S18-T02 | done | kine-builder | kine-reviewer | 80d7ff0 | 1 |
| S18-T03 | done | kine-builder | kine-reviewer | 0ffacff | 1 |
| S18-T04 | done | kine-builder | kine-reviewer | 5b57b3c | 1 |
| S18-T05 | done | kine-builder | kine-reviewer | 4163efe | 1 |
| S18-T06 | done | kine-builder | kine-reviewer | 57be4da | 1 |
| S18-T07 | done | kine-builder | kine-reviewer | 1fc91d0 | 1 |
| S23-T01 | done | kine-builder | kine-reviewer | 8d1eb2e | 1 |
| S23-T02 | done | kine-builder | kine-reviewer | df33377 | 2 |
| S23-T03 | done | kine-builder | kine-reviewer | 4bc332c | 1 |
| S23-T04 | done | kine-builder | kine-reviewer | 5ea1f7b | 1 |
| S19-T01 | done | kine-builder | kine-reviewer | c2368a6 | 1 |
| S19-T02 | done | kine-builder | kine-reviewer | 6e5d9a2 | 1 |
| S19-T03 | done | kine-builder | kine-reviewer | 9935fba | 1 |
| S19-T04 | done | kine-builder | kine-reviewer | 37b112f | 2 |
| S19-T05 | done | kine-builder | kine-reviewer | 9049988 | 1 |
| S19-T06 | done | kine-builder | kine-reviewer | b4f98e7 | 1 |
| S19-T07 | done | kine-builder | kine-reviewer | 2c751a1 | 1 |
| S19-T08 | done | kine-builder | kine-reviewer | 802d99a | 2 |
| S19-T09 | done | kine-builder | kine-reviewer | 89d04c7 | 1 |
| S20-T01 | done | kine-builder | kine-reviewer | 2fe90d2 | 1 |
| S20-T02 | done | kine-builder | kine-reviewer | 747c564 | 1 |
| S20-T03 | done | kine-builder | kine-reviewer | 4cff5ca | 1 |
| S20-T04 | done | kine-builder | kine-reviewer | e70f721 | 1 |
| S20-T05 | done | kine-builder | kine-reviewer | b0491fe | 1 |
| S20-T06 | done | kine-builder | kine-reviewer | f60e688 | 1 |
| S20-T07 | done | kine-builder | kine-reviewer | 27526b4 | 2 |
| S20-T08 | done | kine-builder | kine-reviewer | eeac3a6 | 1 |
| S20-T09 | done | kine-builder | kine-reviewer | 01e2ab6 | 1 |
| S20-T10 | done | kine-builder | kine-reviewer | 1101d2c | 1 |
| S20-T11 | done | kine-builder | kine-reviewer | 7db2870 | 1 |
| S21-T01 | done | kine-builder | kine-reviewer | 8794e1b | 1 |
| S21-T02 | done | kine-builder | kine-reviewer | 5868e20 | 1 |
| S21-T03 | done | kine-builder | kine-reviewer | b631301 | 1 |
| S21-T04 | done | kine-builder | kine-reviewer | ed3a806 | 1 |
| S21-T05 | done | kine-builder | kine-reviewer | e637c87 | 1 |
| S21-T06 | done | kine-builder | kine-reviewer | d06057c | 1 |
| S21-T07 | done | kine-builder | kine-reviewer | 8d7db39 | 1 |
| S21-T08 | done | kine-builder | kine-reviewer | 851f148 | 2 |
| S22-T01 | done (absorbed V16-T04) | | | | |
| S22-T02 | done (absorbed V16-T04) | | | | |
| S22-T03 | done (absorbed V16-T09) | | | | |
| S22-T04 | done (absorbed V16-T03) | | | | |
| S22-T05 | done (absorbed V16-T05) | | | | |
