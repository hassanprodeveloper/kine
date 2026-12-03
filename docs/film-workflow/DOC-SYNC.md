# Doc sync, slice V2

## Files changed
- None in this pass. V2 doc edits already landed with the cards: `docs/spec/02-domain-model.md`, `03-api-contract.md` (meta, risk classes, project.stages/next, scene.reopen, approve reversibility), `04-state-machines.md` (reopen, line 234), `PLAN.md` (V2-T16…T19). PRD line 175 was fixed in V0.

## Already in sync (checked, no edit)
- PRD line 110 and AGENTS.md line 17 link `workflow-requirements.md` and the source order; no tables copied.
- 03 §risk table marks `scene.approve` reversible (DL-107) and `attempt.confirmUnknown`/`script.approve`/`take.approve` irreversible; the scene status `reopened` is documented as not built.

## Left deliberately
- DL-53 "cannot be undone" (spec/README.md:85): amended by DL-107 by cross-reference.
- Handoff files are read-only: 10 contradicting lines remain in `handoff-requests.md` (rows 1-10 and later), owned by the human.

## Verification
`grep -rniE "cannot be undone|three images per|irreversible|automatic(ally)? generat" docs/spec docs/PRD.md AGENTS.md` leaves only DL-53, the DL-107 and 04 §6 supersession notes, and the genuine irreversible rows in 03. Code not re-run in this pass.

## Open owner questions
- Q-O1: apply the handoff changes in `handoff-requests.md` (rows tagged V2-T04 / V2-T09).

## V3 (V3-T12)
- spec 08 lists `look.derive` in the built steps table; 13 names the New film Video type, Preferences and Style dialogs; each V3 command and query in 03 exists under `packages/core/src/commands/` or `queries/`.

## V3 close: DL renumbering
- `docs/spec/README.md` has no row with a task-named id; the V3 row (T10) is already DL-111. Nothing renumbered; no references changed in docs/, packages/ or apps/.
- Left: `DL-V3-T10` in `CONVENTIONS.md:11` is a naming example, not a reference. `A-xx` ids unchanged.
- Check: `grep -rnE 'DL-(V[0-9]+|T[0-9]+)' docs packages apps` matches only that example.
