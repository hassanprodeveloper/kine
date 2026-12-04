# DOC-SYNC (slice V4)

- Renumbered decision-log row `DL-V9-T10` to `DL-117` (next free after DL-116) in `docs/spec/README.md`.
- References updated in spec 02, 03, 08, 10 and the cards/verification files of V9-T10, V9-T12, V12-T05, V12-T08.
- `A-<TaskID>-<n>` ids unchanged. No other statements changed; no open owner questions.

# DOC-SYNC (slice V9)

- `DL-117` was already the sequential number (renamed from `DL-V9-T10` earlier); no `DL-V9-*` id is left in `docs/` outside this history note and card text.
- Spec 13 gained "Take overlay: review" and "Scene panel: fix round"; PLAN Open items gained four V9 entries; `FW/tasks/V1.md` backfill list gained `take.review`.
- Every V9 symbol named in spec 02/03/08/10 was grepped in the code; all exist. `A-<TaskID>-<n>` ids unchanged.

# DOC-SYNC (slice V9, renumber pass)

- Renumbered decision-log rows `DL-V12-T08` to `DL-118` and `DL-V8-T08` to `DL-119` in `docs/spec/README.md` (order of appearance); every reference in docs/, packages/ and apps/ replaced.
- Left: `A-<TaskID>-<n>` ids; `DL-V5-T09` and `DL-V3-T10` (references only, no row in the log). No open owner questions.

# DOC-SYNC (slice V12)

- `DL-118` (renamed from `DL-V12-T08` in the V9 renumber pass) is already the next sequential number; no `DL-V12-*` id is left in `docs/spec/`. No renumber needed.
- Spec 13 gained "Scene panel: Sound tab, Credits and Director review"; PLAN Open items gained six V12 entries; `FW/tasks/V1.md` backfill list gained `sound-plan.demo.ts` and `director-review.demo.ts`; `FW/tasks/V5.md` notes the treatment input to `director.review`.
- `readTimeline` and `readCreditsLedger` match the names V16-T06 and V11 cite (no edit). Every V12 symbol in spec 02/03/08/13 was grepped in the code; all exist. `A-<TaskID>-<n>` ids unchanged.

# DOC-SYNC (slice V8, renumber pass)

- Renumbered decision-log row `DL-V10-T05` to `DL-120` in `docs/spec/README.md` (next free after DL-119); every reference in docs/ (spec 02, 03, 05, 14, V10 cards, V10-T05 verification) replaced. No `DL-V10-T05` left in docs/, packages/ or apps/.
- Left: `A-<TaskID>-<n>` ids; `DL-V5-T09`, `DL-V8-T08` (V8 was renumbered to DL-119 earlier; remaining text is card/verification history) and `DL-V3-T10` (no row in the log). No open owner questions.
# DOC-SYNC (slice V10)

- Renumbered decision-log row `DL-V10-T05` to `DL-120` (next free after DL-119) in `docs/spec/README.md`; references updated in spec 02, 03, 05, 14 and the V10-T05 verification file. No `DL-V10-*` id is left in `docs/` outside card text and this note.
- Spec 02/03/05/14 V10 symbols (`PromptSwitchesSchema`, `promptSwitchesOf`, `ProjectSetPromptSwitchesPayloadSchema`, `prepareRun`, `collectRun`, `checkBudget`, `EVAL_SETTINGS`, `readReviewRecord`, `formatShotPrompt`, `sceneConstantsBlock`, `PRICE_FACTS`) grepped in the code; all exist, no edit needed. 14 §11 links `docs/eval/README.md`.
- PLAN Open items gained four V10 entries; `FW/tasks/V1.md` backfill list gained the harness `ci` run. `A-<TaskID>-<n>` ids unchanged.

# DOC-SYNC (slice V10, renumber pass)

- Renumbered decision-log row `DL-V5-T09` to `DL-121` (next free after DL-120) in `docs/spec/README.md`; every reference in docs/, packages/ and apps/ replaced (earlier DOC-SYNC notes keep the old id as history).
# DOC-SYNC (slice V16, renumber pass)

- Renumbered decision-log row `DL-V5-T09` to `DL-121` (next free after DL-120) in `docs/spec/README.md`; every reference in docs/, packages/ and apps/ replaced (earlier notes above keep the old id as history).
- Left: `A-<TaskID>-<n>` ids; `DL-V3-T10` (no row in the log). No open owner questions.

# DOC-SYNC (slice V5)

- `DL-121` (renamed from `DL-V5-T09` in earlier passes) is already the sequential number; no `DL-V5-*` id is left outside history. `A-V5-T01-1`, `A-V5-T07-1/2`, `A-V5-T13-1`, `A-V5-T14-1` keep their `A-<TaskID>-<n>` ids (conventions: never renumbered). Comment in `sequences.test.ts` updated to `DL-121`.
- Spec 02/03/04/08/13 V5 symbols (`implicit_sequence`, `recomputeSequenceStatus`, `renumberSequences`, `TreatmentSchema`, `storyLint`, `differ`, `hookWithinSec`, `structureOptions`, `treatmentSummary`, `lastReview`) grepped in the code; all exist, no edit needed.
- PLAN Open items: treatment input to `director.review` marked done; two V5 entries added (differ example input UI, whole-sequence reorder). `FW/tasks/V1.md` backfill list gained the V5 demo outputs. No open owner questions.

# DOC-SYNC (slice V11)

- No `DL-V<n>-T<nn>` row id is left in `docs/spec/README.md` (grep `DL-V[0-9]+-T[0-9]+` finds none); V11 adds no decision-log row, so no renumber.
- Spec 03 (`credits.writeManifest`), 10 §7 (`buildDeliverableManifest` in `export/credits.ts`) and 14 (`WALKTHROUGH`, `EXCLUDED`, `createFakeBackend`, `discoverCommands`, `STAGE_ORDER`) grepped in the code; all exist, no edit needed.
- `FW/handoff-requests.md` gained a Status column: all 13 rows `waits for owner (Q-O1)`; the handoff text carries none of the proposed wording (grep for "reopen" in `design/docs` finds only onboarding O1).
- PLAN Open items gained two V11 entries (demo-engine walkthrough, Write manifest control). `FW/tasks/V1.md` backfill entries mark the walkthrough as walked by V11-T01 with imports. `FW/README.md` §4 Cards column and §5 walkthrough note updated; repo README Develop line names the walkthrough test. `A-<TaskID>-<n>` ids unchanged.

## V17 renumber

- `docs/spec/README.md` row `DL-V17-T01` became `DL-122` (next free after DL-121; only task-named row left). Every reference replaced in `docs/` (spec 03, PLAN, DECISIONS, V17 notes/card, verification). `A-V17-n` ids unchanged. Grep `DL-V17` finds none.
