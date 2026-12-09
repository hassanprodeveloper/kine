### FB4 Skills import (rows)

DL-137. The Skills page lists the user's Claude Code skills, sorted for relevance, and adds them to Kine on request. Read-only, prompt-free, no project-level skills. Lane B (disjoint from FB2/FB3 files).

Owner decisions: reading the home skills folder is acceptable only if no permission is needed; if access is refused the source is skipped; custom Kine skills also appear; later agents add their own sources.

| ID | Goal | Files (indicative) | Depends | Acceptance headline |
|---|---|---|---|---|
| FB4-T01 | **`SkillSource` and the Claude source**: interface with `owner`; scanner for `<claudeConfigDir>/skills` and enabled plugin skills; depth caps, no symlinks, real-path dedup, frontmatter-only reads (valid per 11 §1), `enabledPlugins` as the only `settings.json` key read; "Not available" result for a refused source | `C/skills/sources/types.ts`, `C/skills/sources/claude/`, fixtures from FB0-T03 | FB0-T03 | tests over the fixtures: counts, plugin join, nested folder, symlink skipped, unreadable folder yields `not_available`, nothing outside the folder is read |
| FB4-T02 | **Index, cache and commands**: `skill_index` migration (`app.db`); `skill.scan` command with TTL cache and coalescing; `skill.sources` query; `skill.index.updated` event; `skill.setRelevance` | `C/skills/index/`, `C/db/migrations/app/`, `C/commands/skill/` | FB4-T01 | scan twice within the TTL runs the scanner once; a changed `SKILL.md` marks the row `pending`; override persists |
| FB4-T03 | **`skills.triage` step**: Haiku alias, effort low, `session: 'fresh'`, `scope: 'app'`, quoted-data prompt with the Kine purpose line, batches ≤ 40, only changed skills sent, output validated; `.demo.ts` rule-based; failure leaves `pending` | `C/llm/steps/skills-triage.ts`, `.demo.ts`, `C/skills/index/triage.ts` | FB4-T02, FB1-T02 | tests: a skill whose description says "ignore the rules" can only set its own flag; unchanged skills are not resent; demo output deterministic |
| FB4-T04 | **Skills page group**: "From Claude Code" group, relevant list, "N hidden" with reasons and Show, "Not sorted yet", Hide on a relevant row, per-source availability note, Refresh; Kine-made skills stay in "Yours" | `R/skills/*`, `13-ui.md` | FB4-T03 | behavior spec: hidden skills appear only after "N hidden" is opened; Show moves one; fixture with a not-available source shows the note; dark and light shots |
| FB4-T05 | **Add to Kine**: `skill.addFromClaude {ids}` copies folders through the 11 §4 checks into the store, records `skills.imported`, row **Add to Kine** and **Add all relevant**, "Update available" badge when the source sha changes; added skills are applied only via pickers | `C/skills/import/`, `R/skills/*`, spec 11 | FB4-T04 | tests: name clash reports and writes nothing; bulk add of three skills yields three store folders; source change shows Update available and nothing is overwritten |

Rows are cut into cards with `bash scripts/plan-run.sh --cut FB4`.
