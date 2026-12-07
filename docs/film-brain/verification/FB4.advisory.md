# FB4 advisory findings (DL-128: never fail the slice, never fix rows)

Rules from `docs/ui-kit/DESIGN-CHECKS.md`. Measured on the card shots `docs/film-brain/verification/FB4-T04-shots/*`, `FB4-T05-shots/*` (1440×900) and the slice gate `out/gate/FB4/`.

| # | Rule | Screen | Measured | Note |
|---|---|---|---|---|
| A1 | 5 One left edge | skills-from-claude (dark, light) | group heading "From Claude Code" text x≈328; disclosure chevrons "Not sorted yet (1)" / "2 hidden" x≈330–342, label text x≈348 | Disclosure labels start ~20 px right of the group heading; the chevron and heading do not share a column. |
| A2 | 10 Clear hierarchy | skills-from-claude | "Not sorted yet (1)" and "2 hidden" render larger/bolder (~17 px semibold) than the parent heading "From Claude Code" (~15 px) | Sub-sections out-weigh their group heading. |
| A3 | 11 Spacing | skills-from-claude light | heading→first row ≈ 25 px; disclosure header→first row ≈ 26 px; row→row 12 px | Off the 4 px scale by ~1 px at 1× (measured by eye from the PNG; confirm with the probe on a fixture screen). |
| A4 | 5 / 6 | skills-source-unavailable | note text x=328, matches heading; Refresh right edge 1391 = card right edge 1391 | ok, recorded for the record. |
| A5 | Architecture (FB-R5 / 08 "pluggable", non-blocking) | `packages/core/src/skills/index/skill-index.module.ts:25` | reads `settings.get('llm.claude-cli').configDir` and imports `createClaudeSkillSource` | Composition-root wiring, same pattern as `packages/core/src/llm/llm.module.ts:22-25`; a second source would want a source registry instead of a hard-wired list. |
| A6 | 08 renderer vendor strings (non-blocking) | `apps/desktop/src/renderer/skills/FromClaudeGroup.tsx:11,13,21` | copy hard-codes "Claude Code" | Copy is mandated by the card and 13; a later source could read `displayName` from `skill.sources` instead. |
| A7 | Live diff | skills-list-editor | live 3.84 % vs static 3.35 % (limit 3.45 %) | Live is recorded only (DL-65); the From Claude Code group below the fold adds no pixels at the reference height. |
