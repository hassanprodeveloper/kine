# FB4 drift sweep
Checked 18 §6, 02 (`skill_index`), 03 (`skill.*`, `skill.index.updated`), 08, 11, 12, 13 against `packages/core/src/skills`, `llm/steps/skills-triage*.ts`, `packages/schema/src/{commands,queries,events}/skill.ts`, `FromClaudeGroup.tsx`.
Changes:
- 08: added the built `skills.triage` row (input, output, session, triage model, demo output) to the steps table; code cited that table but it had no row.
- 13: From Claude Code row now states Add all relevant, per-row Add to Kine, "Added" and "Update available" badges, refusal messages.
Verified unchanged: scan depths 5/10, 60 s TTL, batch 40, 300-char cap, payloads and error codes in 03.
No path:line citations found in these sentences. No "(not built)" items.
