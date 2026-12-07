# FB4 slice verification (Skills import, DL-137)

Verifier: Opus, worktree `close-FB4`, HEAD `2479c2f8`. Every result below is from a command run in this session.

## Gates

| Check | Command | Result |
|---|---|---|
| Slice gate | `FIXTURE_PORT=5187 bash scripts/task-gate.sh FB4 --static skills-list-editor --live skills-list-editor` | `ok verify pnpm verify` · `ok static skills-list-editor: 3.35 % (limit 3.45 %)` · `ok regions 9 regions within their limits` · `rec live 3.84 %` · `probe 0 findings` · `PASS gate FB4` |
| Behavior (card IDs DL137, SK1–SK5) | `pnpm behavior tests/behavior/{DL137,SK1..SK5}-*.spec.ts` (apps/desktop, port 5191) | `17 passed (31.7s)` (3 DL137 files, SK1–SK5 unchanged) |
| FB4 core tests | `npx vitest run src/skills src/commands/skill src/app/migrate-0004.test.ts src/llm/steps/skills-triage.test.ts src/llm/app-step.test.ts` (packages/core) | `Tests 90 passed (90)` |
| Vendor grep (T01) | `grep -rnE "opus\|sonnet\|haiku\|claude-" packages/core/src/skills/sources/{types,walk}.ts` | no match (rc 1) |

## Acceptance lines

| Card | Verdict | Evidence |
|---|---|---|
| FB4-T01 | met | `claude-source.test.ts` 8 tests: 3 skills + skipped entries, forbidden strings absent (`:60`), read-only proof with fs spies on write/rename/mkdir/chmod/symlink/watch and read allow-list (`:66-86`), chmod 000 → denied (`:102`), missing, no settings.json, array installed_plugins + duplicate installPath, too_deep/too_large, config-dir precedence; `walk.test.ts` no descent. |
| FB4-T02 | met | `scanner.test.ts` TTL/refresh/coalescing with injected clock (`:35`); `index.test.ts` 5 tests (pending insert, sha re-pend keeps override, removal, 3×3, counts); `skill-index-commands.test.ts` events, refresh after edit, override persists across reopen, unknown id invalid_request, unreadable keeps rows; `migrate-0004.test.ts` green; 03 lines 77/122/157 carry the built contracts. |
| FB4-T03 | met | `skills-triage.test.ts` (5), `app-step.test.ts` (6), `triage.test.ts` (10: 40+5 batches, hostile description, override still hidden `:84`, no resend, one changed resent, failing batch, not_installed); triage-to-completion test in commands suite; 18 §6 line 141 states "without an `llm_run` row, outside the film runner". |
| FB4-T04 | met | `DL137-skills-from-claude` and `DL137-skills-source-unavailable` pass (one scan on open, grid contents, Not sorted yet, 2 hidden with reasons, Show/Hide/Refresh payloads, absent on Yours, note text, no rows); SK1–SK5 pass; `skills-list-editor` static within limit; dark/light shots in `verification/FB4-T04-shots/`; kit only (`FromClaudeGroup.tsx:7` imports Button, Disclosure, GridList from `ui/kit`); 13 row present. |
| FB4-T05 | met | `claude-import.test.ts` (name_taken writes nothing, three adds + one settings.updated + sources unchanged, Update available after source change `:117`, import_unsafe, not_found partial); `store.test.ts` delete drops / rename moves `imported` (`:65-67`, `:112-114`); `DL137-skills-add-to-kine` 2 tests pass; SK5 passes; 11 §3 `skills.imported` row (`11-skills.md:49`) and 03 line 122 `skill.addFromClaude`. |

## Drift (spec 18 §6, DL-134…137, 02, 03, 08, 11, 13)

None blocking. 18 §6, 03 (`skill.scan`, `skill.setRelevance`, `skill.addFromClaude`, `skill.sources`, `skill.index.updated`), 08 (`skills.triage` row, `08:327`), 11 §3/§4 (`skills.imported`, From Claude Code row `11:62`) and DL-137 (1)–(5) match the code read here; docs sync commit `2479c2f8` added the 08 and 13 rows. Vendor names in `skill-index.module.ts:25` and renderer copy are composition-root wiring and card-mandated copy (advisory A5, A6).

## Design (DL-128)

No Lens 1 accessibility failure: every control has a role and name (behavior specs select by role and name; disclosures are kit `Disclosure`). No overlay in this slice (rule 4 n/a). Seven advisory findings in `docs/film-brain/verification/FB4.advisory.md`.

## Live screenshots (owner)

| Shot | Percent vs reference |
|---|---|
| `out/gate/FB4/skills-list-editor.live.png` | 3.84 % (recorded, not gated) |

The From Claude Code fixtures (`skills-from-claude`, `skills-source-unavailable`) have no handoff reference or SCREEN-MAP size, so no live percent; their card shots are in `docs/film-brain/verification/FB4-T04-shots/` and `FB4-T05-shots/`.

## Fix list

None.

RESULT: PASS
