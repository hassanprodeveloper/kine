# V4 drift sweep
Checked spec 02, 03, 05, 06, 13 sentences naming DL-115 / V4 against code (schema design-card, core assets/ownership, domain/style, commands/sheet, project/set-draft-default, domain/draft, subject commands).
Changes:
- 03 `subject.update`: invalidation helper is `invalidateForSubject` (all looks of the subject), not `invalidateForLook`.
- 02 Reference ownership: result includes `name`; added null cases, `lookReferenceSlots`, and that it is not wired into `card.generate`/formatter (already an Open item, Q-V7-9).
No path:line citations in V4 sentences; no '(not built)' needed. guard.sh PASS.
