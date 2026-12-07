# FB3-T02b report
Understanding: `brain.options` providers carry `status`; BrainDialog labels outdated/unavailable providers; the Brain row adds " · Not available: film steps are paused".
Gate: `bash scripts/task-gate.sh FB3-T02b` → ok verify; ok behavior 17 passed (4 files); PASS gate. No --static/--live screens named, so no probe.txt.
Design contract: no layout change (kit Select items only). Built, regression check against unchanged installed backend: dialog 400x670 at x=520 in both themes, page height 900 (1440x900).
Shots: docs/film-brain/verification/FB3-T02b-shots/brain-{row,dialog}-{dark,light}.png
A-FB3-T02b-1/-2 are in the card (not_installed stays unlisted; copy as given).
Not covered: the unavailable-backend state is unit-tested only, not shot.
