# V12 drift sweep

Checked the V12 sentences in spec 02, 03, 08, 13 and PLAN.md Open items against `packages/core/src`, `packages/schema/src` and `apps/desktop/src`. All symbols, paths, codes and flags match; no line-number citations remain; the PLAN.md Open items already list the unbuilt parts.

Changes:
- `docs/spec/13-ui.md`: the Sound tab also shows `director.pacing` findings (`SoundTab` queries both).
- `docs/spec/03-api-contract.md` `director.sound`: `transition_invalid` also fires when a J/L cut names a shot that no longer exists (`soundLint`).
