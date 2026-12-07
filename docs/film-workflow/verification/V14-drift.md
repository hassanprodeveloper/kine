# V14 drift sweep

Scope: spec files named by V14-T01..T19 cards. Checked every V14 sentence in docs/spec/*.md against `packages/schema/src/commands`, `packages/core/src` and `apps/desktop/src` (command/query/event names exist, payloads for history, look, take, shot, spend, storage, media).

Changes:
- `03-api-contract.md` §3 `subject` row: added `look.setCrops {lookId, crops: {front, back, headshot}}` → `{lookId}` (built in V14-T03, was missing).
- `03-api-contract.md` §3 `history` row: `undo`/`redo` now state payload `{projectId}` and result `{applied, canUndo, canRedo}` (V14-T13).
- `02-domain-model.md` `look.panel_crops_json`: states the box shape (`PanelCropsSchema`) and `look.setCrops`.

Not changed: no V14 sentence cites path:line (the remaining ones, 02 `autopilot_json`, 04 `paused`, PLAN PL-32/PL-35, are outside V14). No promised-but-unbuilt behaviour found, so no new Open items.
