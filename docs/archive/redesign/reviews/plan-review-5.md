# Plan review, cycle 5

Reviewer, 2026-11-28. I reviewed `docs/redesign/PLAN.md` (cycle 5) against `plan-review-4.md`, `H/design/docs/workflow-requirements.md`, `behavior-and-motion.md`, `REF/canvas-node-spec.html` and the code. Paths use the plan's abbreviations (`R/`, `C/`, `S/`, `H/`, `REF/`).

## What I checked

- **Cycle 4 M1 (the unknown card's glyph): fixed.**
  - The premise is corrected in S2-T15 (`PLAN.md:390`), Q18 (`:1070`), §3 (`:59`), A-17 (`:1102`) and §10 (`:1261`).
  - I checked the reference. `REF/canvas-node-spec.html` contains the refresh path `M20 11a8 8 0 1 0-2 6` exactly twice: once in `k-vcard--failed` and once in `k-vcard--unknown` (SH05). Its note is "Submit not confirmed. Check status." and its caption is "Submit result not confirmed. Check status before retrying to avoid a double charge." This is what the plan says.
  - The plan now rules on the glyph. It is the card's single entry point: a `k-iconbtn` with `aria-label="Resubmit"` that opens the DL-29 confirm. Only Confirm sends `resubmit`. Abandon moves into the confirm. The glyph is hidden while the confirm is open. No string or action is invented:
    - "Resubmit" is today's label (`R/cards/GenerationCard.tsx:465-467`).
    - "This may charge twice", Confirm and Cancel are today's confirm (`:473-484`).
    - Abandon is today's button (`:468-470`).
    - `!confirming` hides it today (`:463`).
  - The unit tests now cover the glyph: it never sends `attempt.retry`, `match` or `resubmit`, and nothing submits before Confirm.
  - I checked `shot-card.spec.ts:298-318` under the ruling:
    - `:300` still resolves to one control, the icon button's accessible name.
    - `:301` and the Abandon step at `:316` are named as changed.
    - `:304-310` (open, then Cancel) and the dblclick guard at `:313` still work, because the glyph comes back after Cancel.
- **Cycle 4 m1 (mask box and card height): fixed.** The closed card no longer has the extra Resubmit/Abandon row, so no mask is needed. §3 and A-17 drop the unknown-card mask. The opened confirm is not a reference state and is not diffed.
- **Spot checks that held:**
  - `R/canvas/design/VideoCard.tsx:145` sets `retry = state === 'failed' || state === 'unknown'`. `:166-168` renders `<Icon name="refresh" size={15} />`.
  - `GenerationCard.tsx:447-450`: the failed card's Retry is a `k-iconbtn` with `aria-label="Retry"` wrapping the same icon. `:356-362` holds the DL-29 comment, `resolve` and the confirm reset.
  - `C/tracker/recover.ts:4`: an unknown attempt is "resolved only by the user (3.12 adds auto-match)".
  - `S/commands/attempt.ts:19`: `action: z.enum(["match", "resubmit", "abandon"])`. `C/commands/attempt/confirm-unknown.ts:1-4` matches the plan's reading of `match`, `resubmit` and `abandon`.
  - `docs/spec/13-ui.md:89-101` is the badge table that S2-T15 updates; its unknown row reads "Needs check".
- **Coverage.** I took all 82 W/H/C/R/G/M IDs from `workflow-requirements.md` and `behavior-and-motion.md` and grepped each one in §9 (`PLAN.md:1104-1207`). None is missing.
- **Scope and safety.**
  - No unknown-card control submits without the Confirm press.
  - `match` stays engine-only.
  - The check-first part of H14 stays an owner question (Q18) with a stated default.
  - No Video editor work is added.
  - Order and parallel marks are unchanged from cycle 4: S2-T15 depends on S2-T13 and is marked parallel with nothing.

## Findings

### MINOR

**m1. S2-T15 Scope and Files: "CSS module reduced to the sheet rules" would drop the styles the kept shot-card confirm still uses.**
- **What the code does today.**
  - The confirm row is `styles['actions']` with a `caption ${styles['warn']}` span (`GenerationCard.tsx:474-475`).
  - The shared error caption uses `styles['error']` (`:485`).
  - `.warn` is used only by that confirm (`GenerationCard.module.css`).
- **Why this is a problem.** S2-T15 keeps the confirm on `shot_video` cards ("restyled `k-btn--sm` only"), but it also reduces the module to the sheet rules. A literal builder would delete `.warn`, and possibly `.actions`, while the shot confirm still renders them.
- **Fix.** Pick one and state it in S2-T15:
  - Keep `.actions`, `.warn` and `.error` in the module while the shot confirm uses them.
  - Or name the `k-*` classes the confirm moves to, for example `k-vcard__warn`, which `REF/canvas-node-spec.html` already uses for warning text.

## Summary

- 0 BLOCKER, 0 MAJOR, 1 MINOR.
- Both cycle 4 findings are fixed. I checked the fixes against the reference HTML, `VideoCard.tsx`, `GenerationCard.tsx` and `shot-card.spec.ts`.
- Coverage is complete (82/82).

VERDICT: APPROVED
