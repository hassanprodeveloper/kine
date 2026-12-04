# V8 drift sweep

Checked the V8 spec sentences (02 Packing and `end_state_json`, 03 `scene.packPreview`/`scene.pack`/`take.setEndState`/`take.writeEndState`/`project.setCarryContinuity`, 04 chain invalidation and last-frame rules, 05 continuity step 0b, 08 `take.endState`, 13 pack/end-state UI) against code.

Changes:
- 04 "Chain invalidation": signature is `{chain, continuity}`; `invalidateForChain` does not read `carryContinuity`, callers do (`carryContinuityOn`); hooks list `chain` per caller.
- 08 `take.endState` row: owner task V8-T03 → V8-T11 (the step ships in T11).
- 03 `scene.packPreview`: states what `changed` means.

No path:line citations existed in V8 sentences. Nothing promised but missing; no new Open items (existing PLAN lines 487–489 stay accurate).
