# Film workflow ledger

Plan: [`README.md`](README.md) · BRANCH = `feature/film-workflow-v2` · base `c83e79b`

## Phases

| Phase | Status | Output |
|---|---|---|
| Analysis (Toonflow teardown, Kine gap audit) | done | planning session artifacts; summary in `DECISIONS.md` |
| Plan | done | this directory |
| V0 Spec, decisions, tooling | todo | `verification/V0.md` |
| V1 Fake engine and demo mode | **paused** (owner, 2026-12-03) | `verification/V1.md` |
| V2 Operations contract, stage ledger, reopen | todo | `verification/V2.md` |
| V3 Preferences and style lock | todo (cards cut 2026-12-03, 12 cards; T10 added, row T07 split into T07/T11/T12) | `verification/V3.md` |
| V4 Asset design cards, variants, edit by prompt, draft first | todo (cards cut 2026-12-04, 11 cards; T09 spec first, row T08 split into T08/T10/T11) | `verification/V4.md` |
| V5 Story structure | todo (cards cut 2026-12-04, 15 cards; T09 spec first, row T01 split into T01/T10, T02 into T02/T11, T07 into T07/T13/T14, T12 profile values, T15 treatment in director contexts; demo outputs deferred to V1 backfill) | `verification/V5.md` |
| V10 Evaluation harness | todo (cards cut 2026-12-04, 6 cards; T05 spec first, T06 prompt switches added; demo-engine CI run deferred to V1 backfill) | `verification/V10.md` |
| V11 Close-out | todo (cards cut 2026-12-04, 5 cards; T05 spec first, walkthrough on the fake LLM backend with imported clips while V1 is paused, Q-V11-1) | `verification/V11.md` |
| V8 Packing and continuity state | todo (cards cut 2026-12-04, 12 cards; T08 spec first, row T01 split into T01/T09/T10, T03 into T03/T11, T12 overlay UI added; `take.endState` demo deferred to V1 backfill) | `verification/V8.md` |
| V12 Sound, rhythm and director review | todo (cards cut 2026-12-04, 13 cards; T08 spec first, T10 profile values, row T01 split into T01/T09, T06 into T06/T11, T07 into T07/T12/T13; demo outputs deferred to V1 backfill; only T05 waits for V9) | `verification/V12.md` |
| V9 Review rubric, media QC, contact sheets, retry ladder, lessons | todo (cards cut 2026-12-04, 12 cards; T10 spec first, row T09 split into T09/T11/T12, T08 before T05, `take.review` demo deferred to V1 backfill) | `verification/V9.md` |
| V15 Release hardening | todo (cards cut 2026-12-04, 12 cards; row T05 split into T05/T07–T11, T04 split into T04/T12; T06 owner-run procedure) | `verification/V15.md` |
| V16 Export and import | todo (cards cut 2026-12-04, 10 cards; rows T01, T04, T05 split into T01/T07/T08, T04/T09, T05/T10) | `verification/V16.md` |
| V14 Carried-forward production features | todo (cards cut 2026-12-03, 17 cards; row T13 split into T13–T17) | `verification/V14.md` |
| V13 Carried-forward foundations | todo (cards cut 2026-12-03, 15 cards) | `verification/V13.md` |
| V7 Segment spec, formatter, prompt lint | todo (cards cut 2026-12-04, 13 cards; T11 spec first, T13 split from T02, T14 and T12 split from T03/T06, T09 deferred to V1 backfill) | `verification/V7.md` |
| V6 Scene bible and director plan | todo (cards cut 2026-12-03, 10 cards; T09 spec first, T11 split from T01, T10 split from T05, T07 deferred to V1 backfill) | `verification/V6.md` |
| V17 Final audit fixes | todo (rows planned 2026-12-04 from the HANDOFF §6 audit, 21 rows; T01 spec first; cut with `--cut V17`) | `verification/V17.md` |
| V18 Provider adapters: every listed model can generate | todo (cards cut 2026-12-05, 7 cards; lanes A T01→T02→T04→T05→T07, B T03→T06 after T01) | `verification/V18.md` |

## Tasks

| ID | Status | Builder | Verifier | Commit | Attempts |
|---|---|---|---|---|---|
| V0-T01 | done | kine-builder | kine-reviewer | f884b1c | 1 |
| V0-T02 | done | kine-builder | kine-reviewer | 0460ef2 | 1 |
| V0-T03 | done | kine-builder | kine-reviewer | 20ecf49 | 1 |
| V0-T04 | done | kine-builder | kine-reviewer | 855f8bd | 1 |
| V0-T05 | done | kine-builder | kine-reviewer | ce84fd9 | 1 |
| V0-T06 | done | kine-builder | kine-reviewer | 48ece19 | 1 |
| V0-T07 | done | kine-builder | kine-reviewer | f3c7c28 | 1 |
| V0-T08 | done | kine-builder | kine-reviewer | 7fe355d | 1 |
| V0-T09 | done (planning session, see DECISIONS) | parent | dry-run diff | | 1 |
| V0-T10 | done | kine-builder | kine-reviewer | 80b6952 | 1 |
| V0-T11 | done | kine-builder | kine-reviewer | 392f5c8 | 1 |
| V1-T01 | todo | | | | |
| V1-T02 | todo | | | | |
| V1-T03 | todo | | | | |
| V1-T04 | todo | | | | |
| V1-T05 | todo | | | | |
| V1-T06 | todo | | | | |
| V1-T07 | todo | | | | |
| V1-T08 | todo | | | | |
| V1-T09 | todo | | | | |
| V1-T10 | todo | | | | |
| V2-T01 | done | kine-builder | kine-reviewer | 53dd2fe | 1 |
| V2-T02 | done | kine-builder | kine-reviewer | f224418 | 1 |
| V2-T03 | done | kine-builder | kine-reviewer | d41273e | 1 |
| V2-T04 | done | kine-builder | kine-reviewer | 5704295 | 1 |
| V2-T05 | done | kine-builder | kine-reviewer | 1a6bfcc9 | 1 |
| V2-T06 | done | kine-builder | kine-reviewer | f5672481 | 1 |
| V2-T07 | done | kine-builder | kine-reviewer | a71328fd | 2 |
| V2-T08 | done | kine-builder | kine-reviewer | befe524f | 2 |
| V2-T09 | done | kine-builder | kine-reviewer | 57154e56 | 1 |
| V2-T10 | done | kine-builder | kine-reviewer | fa733d3d | 1 |
| V2-T11 | done | kine-builder | kine-reviewer | a345065b | 1 |
| V2-T12 | done | kine-builder | kine-reviewer | 475e0fb9 | 1 |
| V2-T13 | done | kine-builder | kine-reviewer | bb2254a2 | 1 |
| V2-T14 | done | kine-builder | kine-reviewer | 708041b9 | 1 |
| V2-T15 | done | kine-builder | kine-reviewer | 12cfce11 | 1 |
| V2-T16 | done | kine-builder | kine-reviewer | cc900454 | 1 |
| V2-T17 | done | kine-builder | kine-reviewer | d1d0db2e | 1 |
| V2-T18 | done | kine-builder | kine-reviewer | 722614e0 | 1 |
| V2-T19 | done | kine-builder | kine-reviewer | 4a34dcff | 1 |
| V3-T10 | done | kine-builder | kine-reviewer | 33668c59 | 1 |
| V3-T02 | done | kine-builder | kine-reviewer | 632b6544 | 1 |
| V3-T01 | done | kine-builder | kine-reviewer | 3a723856 | 1 |
| V3-T08 | done | kine-builder | kine-reviewer | 95613477 | 1 |
| V3-T09 | done | kine-builder | kine-reviewer | 5f4bd6da | 1 |
| V3-T06 | done | kine-builder | kine-reviewer | da347057 | 1 |
| V3-T03 | done | kine-builder | kine-reviewer | ba289e95 | 1 |
| V3-T04 | done | kine-builder | kine-reviewer | c4642257 | 1 |
| V3-T05 | done | kine-builder | kine-reviewer | 93bf46f7 | 1 |
| V3-T07 | done | kine-builder | kine-reviewer | 546fba85 | 2 |
| V3-T11 | done | kine-builder | kine-reviewer | 8e54dc86 | 2 |
| V3-T12 | done | kine-builder | kine-reviewer | 8fb3e90d | 1 |
| V13-T01 | done | kine-builder | kine-reviewer | 9393e2c3 | 1 |
| V13-T02 | done | kine-builder | kine-reviewer | fd6ccf1d | 1 |
| V13-T03 | done | kine-builder | kine-reviewer | 26db2ad | 1 |
| V13-T04 | done | kine-builder | kine-reviewer | ec09b77f | 1 |
| V13-T05 | done | kine-builder | kine-reviewer | f2bff15 | 1 |
| V13-T06 | done | kine-builder | kine-reviewer | 1442fb13 | 1 |
| V13-T07 | done | kine-builder | kine-reviewer | dfdda61f | 2 |
| V13-T08 | done | kine-builder | kine-reviewer | e27b5906 | 1 |
| V13-T09 | done | kine-builder | kine-reviewer | ce270b92 | 1 |
| V13-T10 | done | kine-builder | kine-reviewer | f25a6d8 | 1 |
| V13-T11 | done | kine-builder | kine-reviewer | b3f2ea2 | 2 |
| V13-T12 | done | kine-builder | kine-reviewer | 48b7460 | 1 |
| V13-T13 | done | kine-builder | kine-reviewer | c858f369 | 1 |
| V13-T14 | done | kine-builder | kine-reviewer | 9b112f5 | 2 |
| V13-T15 | done | kine-builder | kine-reviewer | 8bcca1a | 1 |
| V13-T16 | done | kine-builder | kine-reviewer | bb5577ae | 1 |
| V14-T01 | done | kine-builder | kine-reviewer | 79719418 | 1 |
| V14-T02 | done | kine-builder | kine-reviewer | c5219f7d | 1 |
| V14-T03 | done | kine-builder | kine-reviewer | 8e6d343c | 2 |
| V14-T04 | done | kine-builder | kine-reviewer | 3dcb4e9c | 1 |
| V14-T05 | done | kine-builder | kine-reviewer | d8f4a3d4 | 2 |
| V14-T06 | done | kine-builder | kine-reviewer | 0b0410b6 | 2 |
| V14-T07 | done | kine-builder | kine-reviewer | e6e32ffa | 1 |
| V14-T08 | done | kine-builder | kine-reviewer | aa6977ab | 1 |
| V14-T09 | done | kine-builder | kine-reviewer | f6969819 | 1 |
| V14-T10 | done | kine-builder | kine-reviewer | 3feb98e9 | 1 |
| V14-T11 | done | kine-builder | kine-reviewer | f2b25a9d | 1 |
| V14-T12 | done | kine-builder | kine-reviewer | afc5c372 | 2 |
| V14-T13 | done | kine-builder | kine-reviewer | a3ece412 | 1 |
| V14-T14 | done | kine-builder | kine-reviewer | 27c49eb6 | 2 |
| V14-T15 | done | kine-builder | kine-reviewer | e0670ffc | 1 |
| V14-T16 | done | kine-builder | kine-reviewer | 2b9fbf97 | 2 |
| V14-T17 | done | kine-builder | kine-reviewer | ad370ba6 | 1 |
| V14-T18 | done | kine-builder | kine-reviewer | 3aa5fb06 | 1 |
| V14-T19 | done | kine-builder | kine-reviewer | fd5229f0 | 1 |
| V6-T09 | done | kine-builder | kine-reviewer | f58b52de | 1 |
| V6-T01 | done | kine-builder | kine-reviewer | e07a1988 | 1 |
| V6-T11 | done | kine-builder | kine-reviewer | a44d39d4 | 1 |
| V6-T03 | done | kine-builder | kine-reviewer | ba56cacd | 1 |
| V6-T02 | done | kine-builder | kine-reviewer | a71395b8 | 1 |
| V6-T04 | done | kine-builder | kine-reviewer | 5a4d0831 | 1 |
| V6-T06 | done | kine-builder | kine-reviewer | e13faa30 | 1 |
| V6-T05 | done | kine-builder | kine-reviewer | ffbe5cdf | 2 |
| V6-T10 | done | kine-builder | kine-reviewer | 6fc084a8 | 1 |
| V6-T08 | done | kine-builder | kine-reviewer | c89bef6b | 1 |
| V7-T11 | done | kine-builder | kine-reviewer | 5d7812a0 | 1 |
| V7-T01 | done | kine-builder | kine-reviewer | 6e7b3b16 | 1 |
| V7-T02 | done | kine-builder | kine-reviewer | cc1614e2 | 1 |
| V7-T13 | done | kine-builder | kine-reviewer | e8c3d043 | 1 |
| V7-T03 | done | kine-builder | kine-reviewer | 2bf311a6 | 1 |
| V7-T08 | done | kine-builder | kine-reviewer | 3b5c9097 | 1 |
| V7-T04 | done | kine-builder | kine-reviewer | 0d8d7202 | 1 |
| V7-T05 | done | kine-builder | kine-reviewer | 812696c7 | 1 |
| V7-T14 | done | kine-builder | kine-reviewer | c024ea56 | 1 |
| V7-T12 | done | kine-builder | kine-reviewer | a2bab33f | 2 |
| V7-T07 | done | kine-builder | kine-reviewer | e4a12956 | 1 |
| V7-T06 | done | kine-builder | kine-reviewer | 6b7590d7 | 1 |
| V7-T10 | done | kine-builder | kine-reviewer | 4f0cca0e | 1 |
| V16-T01 | done | kine-builder | kine-reviewer | 5bb8955 | 1 |
| V16-T02 | done | kine-builder | kine-reviewer | bfea72fa | 1 |
| V16-T07 | done | kine-builder | kine-reviewer | 3b13d429 | 1 |
| V16-T08 | done | kine-builder | kine-reviewer | 08f0398e | 1 |
| V16-T04 | done | kine-builder | kine-reviewer | 1760db98 | 1 |
| V16-T09 | done | kine-builder | kine-reviewer | 4ff34b85 | 1 |
| V16-T03 | done | kine-builder | kine-reviewer | 7be45a1c | 1 |
| V16-T05 | done | kine-builder | kine-reviewer | 659f2f2f | 1 |
| V16-T10 | done | kine-builder | kine-reviewer | b87a35bf | 2 |
| V16-T06 | done | kine-builder | kine-reviewer | 3c8e4e8b | 2 |
| V16-T11 | done | kine-builder | kine-reviewer | 6adccd01 | 1 |
| V16-T12 | done | kine-builder | kine-reviewer | 9536d536 | 1 |
| V15-T01 | done | kine-builder | kine-reviewer | 57cb473d | 1 |
| V15-T04 | done | kine-builder | kine-reviewer | df401f9d | 2 |
| V15-T06 | done | kine-builder | kine-reviewer | 58779b8b | 1 |
| V15-T08 | done | kine-builder | kine-reviewer | 9d0ae95e | 2 |
| V15-T10 | done | kine-builder | kine-reviewer | cad89bb6 | 1 |
| V15-T12 | done | kine-builder | kine-reviewer | 64f12687 | 1 |
| V15-T11 | done | kine-builder | kine-reviewer | 55a96ac3 | 2 |
| V15-T02 | done | kine-builder | kine-reviewer | c7e66f21 | 1 |
| V15-T05 | done | kine-builder | kine-reviewer | f353b998 | 1 |
| V15-T07 | done | kine-builder | kine-reviewer | 13c1411d | 1 |
| V15-T09 | done | kine-builder | kine-reviewer | 732a5c51 | 1 |
| V15-T03 | done | kine-builder | kine-reviewer | 548a84d3 | 1 |
| V4-T09 | done | kine-builder | kine-reviewer | 7047a7dc | 1 |
| V4-T01 | done | kine-builder | kine-reviewer | c3d9acf7 | 1 |
| V4-T03 | done | kine-builder | kine-reviewer | 6e7ac55c | 1 |
| V4-T02 | done | kine-builder | kine-reviewer | 28639c95 | 1 |
| V4-T05 | done | kine-builder | kine-reviewer | e971aa8f | 1 |
| V4-T06 | done | kine-builder | kine-reviewer | 00cd8c00 | 1 |
| V4-T04 | done | kine-builder | kine-reviewer | f67543f5 | 2 |
| V4-T08 | done | kine-builder | kine-reviewer | 7bae1b05 | 1 |
| V4-T10 | done | kine-builder | kine-reviewer | 2b2040e3 | 2 |
| V4-T11 | done | kine-builder | kine-reviewer | bb115e6f | 1 |
| V4-T07 | done | kine-builder | kine-reviewer | 0dfd9c0e | 1 |
| V9-T10 | done | kine-builder | kine-reviewer | 2484c41a | 2 |
| V9-T01 | done | kine-builder | kine-reviewer | 487a646f | 1 |
| V9-T02 | done | kine-builder | kine-reviewer | 30428d11 | 1 |
| V9-T08 | done | kine-builder | kine-reviewer | cbd602a5 | 1 |
| V9-T03 | done | kine-builder | kine-reviewer | fe2eb141 | 1 |
| V9-T07 | done | kine-builder | kine-reviewer | 9b5938fe | 1 |
| V9-T04 | done | kine-builder | kine-reviewer | 1ae493ea | 1 |
| V9-T05 | done | kine-builder | kine-reviewer | b4e958a3 | 1 |
| V9-T06 | done | kine-builder | kine-reviewer | 3723165c | 1 |
| V9-T09 | done | kine-builder | kine-reviewer | eb41ce93 | 1 |
| V9-T11 | done | kine-builder | kine-reviewer | e8ceb86d | 1 |
| V9-T12 | done | kine-builder | kine-reviewer | cec12bd7 | 1 |
| V9-T13 | done | kine-builder | kine-reviewer | 8e7cb5ac | 1 |
| V12-T08 | done | kine-builder | kine-reviewer | 318c4c90 | 1 |
| V12-T10 | done | kine-builder | kine-reviewer | 30517f2d | 1 |
| V12-T01 | done | kine-builder | kine-reviewer | 7ef46733 | 1 |
| V12-T02 | done | kine-builder | kine-reviewer | e547ad20 | 1 |
| V12-T03 | done | kine-builder | kine-reviewer | 5b339123 | 1 |
| V12-T09 | done | kine-builder | kine-reviewer | 3f6bf163 | 1 |
| V12-T04 | done | kine-builder | kine-reviewer | 903963c8 | 1 |
| V12-T06 | done | kine-builder | kine-reviewer | 1fc26041 | 1 |
| V12-T07 | done | kine-builder | kine-reviewer | f559183a | 1 |
| V12-T05 | done | kine-builder | kine-reviewer | 734b9eb3 | 1 |
| V12-T11 | done | kine-builder | kine-reviewer | c79cde98 | 2 |
| V12-T12 | done | kine-builder | kine-reviewer | c32d0ad1 | 2 |
| V12-T13 | done | kine-builder | kine-reviewer | 8934bcd5 | 1 |
| V8-T08 | done | kine-builder | kine-reviewer | 2b30460e | 1 |
| V8-T01 | done | kine-builder | kine-reviewer | 579ab70e | 1 |
| V8-T03 | done | kine-builder | kine-reviewer | ef5f9573 | 1 |
| V8-T05 | done | kine-builder | kine-reviewer | 54ac3c6d | 1 |
| V8-T09 | done | kine-builder | kine-reviewer | c665df3d | 1 |
| V8-T11 | done | kine-builder | kine-reviewer | f2d9e1c8 | 1 |
| V8-T04 | done | kine-builder | kine-reviewer | 0acecdc5 | 1 |
| V8-T10 | done | kine-builder | kine-reviewer | 6adec6f1 | 1 |
| V8-T06 | done | kine-builder | kine-reviewer | da9d4491 | 1 |
| V8-T02 | done | kine-builder | kine-reviewer | d681c3d7 | 1 |
| V8-T12 | done | kine-builder | kine-reviewer | 0fe8a1c8 | 1 |
| V8-T07 | done | kine-builder | kine-reviewer | 169cfa5f | 1 |
| V8-T13 | done | kine-builder | kine-reviewer | 79b4ec16 | 1 |
| V5-T09 | done | kine-builder | kine-reviewer | 6b3e6843 | 1 |
| V5-T01 | done | kine-builder | kine-reviewer | 7aaf42ed | 1 |
| V5-T10 | done | kine-builder | kine-reviewer | f0455002 | 1 |
| V5-T12 | done | kine-builder | kine-reviewer | 5fdd6362 | 1 |
| V5-T02 | done | kine-builder | kine-reviewer | 46d02902 | 1 |
| V5-T11 | done | kine-builder | kine-reviewer | 5d4717f4 | 1 |
| V5-T07 | done | kine-builder | kine-reviewer | c4d07288 | 1 |
| V5-T03 | done | kine-builder | kine-reviewer | 4528614e | 1 |
| V5-T04 | done | kine-builder | kine-reviewer | 9d0a2cc2 | 2 |
| V5-T05 | done | kine-builder | kine-reviewer | 63858e56 | 1 |
| V5-T06 | done | kine-builder | kine-reviewer | 4865bd52 | 1 |
| V5-T14 | done | kine-builder | kine-reviewer | 39aacfa7 | 1 |
| V5-T15 | done | kine-builder | kine-reviewer | e311d4ec | 1 |
| V5-T13 | done | kine-builder | kine-reviewer | 54b53bfb | 1 |
| V5-T08 | done | kine-builder | kine-reviewer | 38d74577 | 2 |
| V11-T05 | done | kine-builder | kine-reviewer | 9ada0202 | 1 |
| V11-T01 | done | kine-builder | kine-reviewer | 11b753bf | 1 |
| V11-T03 | done | kine-builder | kine-reviewer | e8de2f0c | 1 |
| V11-T02 | done | kine-builder | kine-reviewer | 8b7404bc | 1 |
| V11-T04 | done | kine-builder | kine-reviewer | 1850128c | 1 |
| V11-T06 | done | kine-builder | kine-reviewer | fcbff830 | 1 |
| V11-T07 | done | kine-builder | kine-reviewer | 413521de | 2 |
| V11-T08 | done | kine-builder | kine-reviewer | 4e10350c | 1 |
| V11-T09 | done | kine-builder | kine-reviewer | c36b81cb | 3 |
| V11-T10 | done | kine-builder | kine-reviewer | d8a0f99e | 2 |
| V10-T05 | done | kine-builder | kine-reviewer | 93a46499 | 1 |
| V10-T06 | done | kine-builder | kine-reviewer | 09b37b00 | 1 |
| V10-T01 | done | kine-builder | kine-reviewer | 4f8bd8c2 | 1 |
| V10-T02 | done | kine-builder | kine-reviewer | 14b13e15 | 1 |
| V10-T03 | done | kine-builder | kine-reviewer | 08ca37b9 | 1 |
| V10-T04 | done | kine-builder | kine-reviewer | 19c52658 | 1 |
| V17-T01 | done | kine-builder | kine-reviewer | 74ba6aa4 | 1 |
| V17-T02 | done | kine-builder | kine-reviewer | 3d7f8a37 | 1 |
| V17-T03 | done | kine-builder | kine-reviewer | 64721db0 | 1 |
| V17-T04 | done | kine-builder | kine-reviewer | 98640b38 | 1 |
| V17-T05 | done | kine-builder | kine-reviewer | f0bc6253 | 1 |
| V17-T06 | done | kine-builder | kine-reviewer | 35184e9b | 1 |
| V17-T07 | done | kine-builder | kine-reviewer | 4607b0f7 | 1 |
| V17-T08 | done | kine-builder | kine-reviewer | 6c175a59 | 1 |
| V17-T09 | done | kine-builder | kine-reviewer | 2c471810 | 1 |
| V17-T10 | done | kine-builder | kine-reviewer | a9c23b29 | 1 |
| V17-T11 | done | kine-builder | kine-reviewer | bdab4620 | 1 |
| V17-T12 | done | kine-builder | kine-reviewer | 24be756a | 1 |
| V17-T13 | done | kine-builder | kine-reviewer | 08902cf5 | 1 |
| V17-T14 | done | kine-builder | kine-reviewer | eab3033f | 1 |
| V17-T15 | done | kine-builder | kine-reviewer | 5d4fbc53 | 1 |
| V17-T16 | done | kine-builder | kine-reviewer | 28e66225 | 2 |
| V17-T17 | done | kine-builder | kine-reviewer | b1b06498 | 3 |
| V17-T18 | done | kine-builder | kine-reviewer | d22add58 | 1 |
| V17-T19 | done | kine-builder | kine-reviewer | 1204fa04 | 1 |
| V17-T20 | done | kine-builder | kine-reviewer | 5a375c9f | 2 |
| V17-T21 | done | kine-builder | kine-reviewer | 94e03d2f | 1 |
| V18-T01 | done | kine-builder | kine-reviewer | 86a43e2b | 1 |
| V18-T02 | done | kine-builder | kine-reviewer | c6ee1ad3 | 1 |
| V18-T03 | done | kine-builder | kine-reviewer | a56d6c82 | 1 |
| V18-T04 | done | kine-builder | kine-reviewer | 0dddb3d9 | 2 |
| V18-T05 | done | kine-builder | kine-reviewer | 0a44aed8 | 2 |
| V18-T06 | done | kine-builder | kine-reviewer | 95acb8b2 | 1 |
| V18-T07 | done | kine-builder | kine-reviewer | f77d4d79 | 1 |

## Token use per slice (owner fills from `out/run/usage.tsv` at slice close)

| Slice | Input tokens | Output tokens | Rows | Notes |
|---|---|---|---|---|
| V0 | | | | |
