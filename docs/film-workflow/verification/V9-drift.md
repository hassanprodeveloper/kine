# V9 drift sweep

Spec checked against `packages/core/src`, `packages/schema/src`, `apps/desktop/src` for every V9 card (T01–T13). No `path:line` citations found in V9 sentences; no DL row touched; no code edited.

Changes:
- `03-api-contract.md` `take.ladder`: result shape is `{findings[{source,key,label,issueId,severity}], recommended, rungs[{rung,tried,action}]}` (`recommended` was wrongly inside each rung); empty case stated. Catalog entry gains `source`.
- `03` `take.runQc`: added refusals (`not_reviewable:`, ffmpeg not found); code cite now `commands/take/run-qc.ts` + `evaluateQc`.
- `03` `scene.runFixRound`: added `round_open:` and `empty_batch:` refusals; code cite `commands/scene/run-fix-round.ts`.
- `10-storage-media.md`: "UNVERIFIED" ffmpeg-filter sentence replaced; `checks.ffmpeg.test.ts` pins it.

Not built: none found. `bash scripts/guard.sh`: PASS.
