# Plan review, cycle 4

Reviewer, 2026-11-28. I reviewed `docs/redesign/PLAN.md` (cycle 4) against `plan-review-3.md`, `LEDGER.md`, `H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `REF/canvas-node-spec.html` and the code. Paths use the plan's abbreviations (`R/`, `C/`, `S/`, `H/`, `REF/`).

## What I checked

- **Cycle 3 findings, against the §10 answers and the task text.**
  - M2 (S2-T15 and `shot-card.spec.ts`): fixed. S2-T15 lists the spec and runs it with `thin-path`, `overlay` and `sheet-node`. It keeps the test ids, and the S2-T13 ∥ S2-T15 mark is gone (S2-T15 now depends on S2-T13). The kept ids match the code: `generation-card`, `data-card-id`, `data-state` (`R/cards/GenerationCard.tsx:376-378`), `confirm-resubmit` (`:474`). The unknown flow at `shot-card.spec.ts:298-318` asserts what the M1 ruling keeps.
  - m1: fixed (`.ndjson` fixtures, with the reason).
  - m2: fixed. §7 now matches the code: `interrupt-stale-nodes.ts:9-16` turns `preparing` into `interrupted`, and `retry.ts:28-29` refuses a type with no starter.
  - m3: fixed. The relaunch check reads `project.db` with `better-sqlite3`, as `recovery.spec.ts:20, :128` does. `shot.prompt_override` and `duration_sec` are the columns `shot.create` writes (`C/commands/shot/create.ts:2, :92`).
  - m4: fixed. S2-T15 is limited to `shot_video` (the `isSheet` branch is at `GenerationCard.tsx:309`). S2-T17 now lists `sheet-node.spec.ts`; its field and look assertions are at `:105-132`, as the plan says.
  - M1 (the Unknown card's Retry): partly fixed. The safety side holds: there is no submit without Confirm, and unit tests cover it. But the ruling rests on a wrong reading of the reference (M1 below).
- **Coverage.** I took all 82 W/H/C/R/G/M IDs from `workflow-requirements.md` and `behavior-and-motion.md` and grepped each one in §9. None is missing.
- **Spot checks that held:**
  - `C/tracker/recover.ts:4`: an unknown attempt is "resolved only by the user (3.12 adds auto-match)".
  - `R/cards/GenerationCard.tsx`: the DL-29 comment is at `:356`, the Resubmit/Abandon row and the inline confirm are at `:463-480`, and failed Retry is a `k-iconbtn` with `aria-label="Retry"` (`:447-450`).
  - `S/entities.ts:76` has `defaultVideoModel`. `S/settings.ts:19` has `videoModel`.
  - `overlay.spec.ts:118` addresses `generation-card`.
  - `thin-path.spec.ts:246-249` has the single-card locators and the `Not generated` badge.
- **Scope.** No task builds the Video editor beyond the disabled node. No task submits without a press. Q18 keeps today's behavior.

## Findings

### MAJOR

**M1. S2-T15, §3 mask rule, §8.1 Q18, §10: the reference draws a retry glyph on the unknown card, and the plan says it draws "no action".**
- **What the reference draws.** `REF/canvas-node-spec.html` draws the unknown card (`k-vcard--unknown`, SH05) with the same right-hand glyph as the failed card. It is the refresh glyph (`M20 11a8 8 0 1 0-2 6`, `M20 5v6h-6`). It appears exactly twice in the file: on the failed card and on the unknown card.
- **What the code already does.** The existing design component that S2-T15 mounts, `R/canvas/design/VideoCard.tsx:145, :166-168`, sets `retry = state === 'failed' || state === 'unknown'` and renders `<Icon name="refresh">` for both states. On the live failed card, that same glyph is the Retry button (`GenerationCard.tsx:447-450`).
- **Why this is wrong in the plan.** The design does put one retry affordance on the unknown card: the one H14 describes ("Retry first checks status"). The ruling's premise ("it draws **no** action button on that card"; Q18 "draws no action on the unknown card") is therefore false.
- **What the builder is left to decide.** Once `GenerationCard` renders `VideoCard` for an unknown card, the builder has three open questions:
  - Does the refresh glyph render? `VideoCard` renders it today.
  - Is the glyph a button? If it is, what does it call? "No button labelled Retry is added" does not cover an icon button.
  - Can it sit next to the kept Resubmit/Abandon row? That would give two competing actions.
- **The mask does not cover it.** The §3 mask rule allows a mask only for "the unknown video card's action row (today's Resubmit and Abandon)". The glyph's box is outside that row, so it gets no ruling there either.
- **Fix.**
  - Correct the premise in S2-T15, Q18 and §10.
  - Rule on the glyph on the unknown card. One option keeps the design and the safety rule together: render the drawn refresh glyph as the unknown card's single entry point, as a `k-iconbtn` with an `aria-label` taken from an existing string, which opens today's DL-29 inline confirm. A second option: render the glyph as decoration only, and keep the Resubmit/Abandon row masked. Either way, state it.
  - Extend the unit tests: the glyph control on an unknown card never sends `attempt.retry`, and never sends `resubmit` before Confirm.
  - Check that `shot-card.spec.ts:298-318` still holds under the chosen ruling. For example, `getByRole('button', { name: 'Resubmit' })` must still resolve to exactly one control.

### MINOR

**m1. S2-T15 and §3: the masked "action row" has no stated source box, and an extra row changes the card's height.**
- S1-T04 measures boxes only from the reference HTML. The reference has no Resubmit/Abandon row, so there is no reference box to mask.
- The live unknown card with that row is taller than the drawn card. Its caption ("Unknown" / "Submit result not confirmed…") and possibly its row neighbours move, and a mask over one box does not undo that shift.
- Fix:
  - State where the mask box comes from. For example, the live box of the actions element, measured on the live-seeded page and recorded in the verification file.
  - State how the height difference is handled. For example, the "video card states" region is cut per card, or the row sits inside the card box and the caption shift is accepted inside the same mask.
  - Or take the single-control option in M1, which removes the extra row.

## Summary

- 0 BLOCKER.
- 1 MAJOR: M1. The unknown-card ruling says the reference draws no action, but the reference and `VideoCard.tsx` both draw the retry glyph on that card. The plan does not rule on the glyph.
- 1 MINOR.
- Every other cycle 3 finding is fixed and checked against the code. Coverage is complete (82/82).

VERDICT: CHANGES REQUIRED
