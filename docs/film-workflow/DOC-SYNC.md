# Doc sync, slice V0

## Files changed
- `docs/PRD.md` line 175: "irreversible confirmation" replaced by "confirmation; an approved scene can be reopened later (DL-107)".

## Already in sync (checked, no edit)
- Spec DL-103…DL-109 and 04 §6 reopen text agree. PRD links `workflow-requirements.md` (line 110) and the plan (line 3). AGENTS.md names the handoff folder, source order and gates.

## Left deliberately
- `docs/spec/README.md` DL-53 "cannot be undone": the row is not edited; DL-107 amends it by cross-reference.
- Handoff files (read-only): 13 contradicting lines are listed in `handoff-requests.md`.
- No `docs/redesign/A2-docs.md` conflict fix belongs to V0.

## Verification
`grep -rniE "cannot be undone|three images per|irreversible" docs/spec docs/PRD.md AGENTS.md` leaves only DL-53 and the DL-107 and 04 §6 notes that supersede it.

## Open owner questions
- Q-O1: apply the 13 handoff changes (V2-T04 / V2-T09).
