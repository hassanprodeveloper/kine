# V17 drift sweep

Checked the spec sentences for V17 (03 §2–§4, §6; 04 §1, §2, §6, §9; 08 §7–§8; 12 §3, §5; 13; 16 §8; PLAN; DL-122) against `packages/core/src`, `packages/schema/src` and `apps/desktop/src`. They match the code. Two fixes:

- `docs/spec/PLAN.md` PL-80: said `reopened` was not built. Now "Done (V17-T04)", with the derivation (`SCENE_ROW_STATUSES`, `sceneStatus`).
- `docs/spec/04-state-machines.md` §1 node `paused` row: the `node.ts:27` line citation is now the file plus the transition table.

No "(not built)" additions needed; the PLAN Open items for the DL-122 (a) entries already exist.
