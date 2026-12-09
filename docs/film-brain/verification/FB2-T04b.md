# FB2-T04b review

Gate: `out/gate/FB2-T04b/summary.txt` is `PASS gate` (verify ok; no behavior spec for this card). No renderer or window code in the diff, so the desktop-UX pass, shots and probe do not apply. No probe.txt or shots exist.

- Schema: `packages/schema/src/commands/brain.ts:4-5` has a strict empty payload and a `none|reset` result. It is exported at `commands/index.ts:23`. ✅
- Command: `packages/core/src/commands/brain/reset.ts:12-29` uses the project stream and the `film_busy:` check (same query as `film/set-brain.ts`). With no live session it returns `none` and emits nothing. Otherwise it resets the session and emits `brain.updated {state:'reset', estTokens:0, turns:0}` in the same transaction. Meta matches the card (`:32`). ✅
- `resetSession` (`llm/brain/session.ts:228-238`) marks the live row `reset` and appends a `brain.reset` turn with content `{}`. ✅
- `brain.state` (`queries/brain-state.ts:19-55`):
  - Session is live, else the latest `reset` row with numbers 0, else none. ✅
  - `rebuildReason` comes from the `brain.stale` turn while stale, otherwise from the `brain.rebuild` turn, and is dropped when `first step`. ✅
  - Totals use `COALESCE(SUM())`. ✅
  - `lastHitRatio` is taken from the newest run that reported tokens, with a null guard on a zero denominator. ✅
- Tests: `reset.test.ts` and `brain-state.test.ts` were added and cover the acceptance cases. The card names `brain.test.ts`, but the file is `brain-state.test.ts`. This is minor and is the existing test file for the query. The walkthrough test also covers `brain.reset` (`walkthrough.test.ts:450`).
- Docs: 03 line 122 and line 157 are updated in the same commit. The manifest and WALKTHROUGH.md are updated because the coverage test needs them. ✅
- Grounding: no new external values. Boundaries: core imports no electron or react.
- Behavior specs: no user-visible copy or shared component changed, so none are affected.

Advisory: the reset-state `lastTurnAt` returns the row's value rather than null. The card is silent on this, so it is acceptable.

RESULT: PASS
