# V7 drift sweep

Checked cards V7-T01..T14 (DL-104, 105, 109, 112, 113) against core, schema and desktop code. Spec lines were already path + symbol; no line-number citations remained.

Changes:
- 03 `shot.setCuts`: stage move to `needs_review` happens when the stage record is draft/awaiting_confirmation/confirmed (was "has results"); `cuts` needs at least one item; code citation names symbol `command`.
- 03 `shot.update`: `prompt` with `clearOverride` is refused `invalid_request`.
- 03 `shot.cuts`: unknown shot is `invalid_request`; symbol `query` named. `shot.promptPreview` symbol named.
- 05 §5 `ShotCut`: real bounds (ord >= 1, startSec >= 0, action 1-2000, dialogue <= 2000, strict, endSec > startSec) and where `ShotCutSchema` / `cutsTilingProblem` live.
- 05 §6a: lint severities per code.

Not built: none found, so no PLAN.md Open items added.
