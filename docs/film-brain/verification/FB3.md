# FB3 slice verification (Provider seam, DL-136)

Verifier: Opus, worktree `close-FB3`, HEAD `b389c1ab`. Every result below is from a command run in this session. Code commits: `679a4a7c` (T01), `10247a07` (T02a), `5750165b` (T02b), `acc222e7` (T03), `1de6fdb7` (T04), docs sync `d8dcc928`, drift sweep `b389c1ab`.

## Gates

| Check | Command | Result |
|---|---|---|
| Slice gate | `FIXTURE_PORT=5297 PLAN_DIR=docs/film-brain bash scripts/task-gate.sh FB3` | `ok verify pnpm verify` · `skip behavior` (slice note has no IDs line) · `PASS gate FB3`; verify.log: schema 350 passed, core 3602 passed / 31 skipped, desktop 1384 passed |
| Behavior (T02b IDs DL134, DL135, DL132) | `FIXTURE_PORT=5298 bash scripts/task-gate.sh FB3-T02b --no-verify` | `ok behavior 17 passed (4 files)` · `PASS` |
| FB3 core tests | `npx vitest run src/llm/registry.test.ts src/llm/llm.module.test.ts src/llm/backends/__conformance__ src/llm/backends/fake src/llm/runner-film-backend.test.ts src/llm/runner-switch.test.ts src/llm/brain src/queries/brain.test.ts src/commands/film/set-brain.test.ts src/llm/runner --reporter=verbose` | 196 passed, 1 failed: `pack.test.ts` timeout (pre-FB3 file); re-run alone `6 passed`, and green inside `pnpm verify` (advisory A6) |
| Renderer tests | `npx vitest run src/renderer/nodes/BrainDialog.test.tsx src/renderer/nodes/FilmSettingsNode.test.tsx` | `18 passed` |
| Pack-in-switch probe | scratch copy of `runner-switch.test.ts` with a guide written before the switch, asserting the `fake` request `user` starts with `# Film guide\n\nPACKPROBE guide text` | `Tests 3 passed (3)` |

## Acceptance lines

| Card | Verdict | Evidence |
|---|---|---|
| FB3-T01 | met | `registry.ts:16-25` `checkCapabilities` with the three exact messages, code `internal`; `verify()` `:47`; `llm.module.ts:33` awaits `registry.verify()`; `paths` markers on claude-cli and fake; registry.test 5 cases pass (three rejections, fake ×3 + claude-cli resolve, verify rejects); llm.module.test "the module registry passes verify()" passes; conformance "passes the registration check" and "replay: each run stands alone" pass for `fake`, `fake (contextMode session)`, `fake (no sessions…)` and `claude-cli`; 08 Interface `paths?` and the Rules row added. |
| FB3-T02a | met | `runner.ts:335` resolves `readBrain(...).backend` for `film` scope; `runner.module.ts:23` `registry.get(id ?? settings.get('llm.default'))`; `runner-film-backend.test.ts` 3 tests: film step on `second` (`llm_run.backend = 'second'`, model `m`, `fromFilm`), studio on default, unregistered → paused `llm_not_installed`, no `llm_run`, brain still `second`, session/turn counts unchanged, re-register → ok. 08 / 18 §5 "Built (FB3-T02a)". |
| FB3-T02b | met | schema `status` enum (`brain.ts:32`); `brain-options.ts` sets it, skips `not_installed`; `brain.test.ts` installed ×2 and outdated cases; `set-brain.test.ts:107` second backend `fake` accepted; `BrainDialog.tsx` `brainAvailable`, row suffix, `providerLabel` copy exact; renderer tests pass; DL134/DL135/DL132 specs 17 passed; seed `status: 'installed'`; shots dark/light in `verification/FB3-T02b-shots/`; 03:157 and 13:98 updated. |
| FB3-T03 | met | `transcript.ts` (heading, newest first, whole turns, UTF-8 byte budget, null → `journalSummary`, `switchedFrom`, `otherBackendSince`); `runner.ts:545-555` (journaled film turn, replay on a replay backend, one `brain.switch {from,to}`, `preamble + transcript + built.user`); `session.ts` `reasonFor` 'provider changed'; `transcript.test.ts` 5 pass; `runner-switch.test.ts` 3 pass (transcript + both outputs, byte cap, one switch, `context_mode 'replay'`, no second switch, session rows unchanged, switch-back rebuild "provider changed" naming `test.a: {"n":12}`, budget 0 omits, warm-off session backend gets nothing). Pack presence proven by the verifier probe (the repo test's film has an empty pack, advisory A3). FB2-T01 golden test green in `pnpm verify`. 18 §5 and §4.4 updated. |
| FB3-T04 | met | `1de6fdb7` touches only 18, 08, DECISIONS.md, OPEN.md; DECISIONS entry "FB3-T04: ACP defer" with one line each for transport, resume/load, config, usage_update, registry, structured output, per-turn usage, list/fork, each matching `docs/research/2026-12-07/film-brain.md` §B rows 122-132; 18 §5.1 checklist 12 items, every cited file exists (`claude-cli/models.ts`, `map-error.ts`, `__conformance__/{fake,claude-cli}.test.ts`, `queries/brain-options.ts`, `llm.module.ts`, `registry.ts`); no vendor flag or model ID in §5.1; Q-FB-4 "Decided"; DL-136 text unchanged (defer). |
| Slice row FB3-T02 headline | met | fake chosen as a second backend (set-brain test); removed → steps pause, nothing lost (T02a test). |

## Drift (spec 18 §5, DL-134…137, 03, 08, 13)

None. 18 §5 rows (Declared capabilities as reworded by `b389c1ab`, Per-film resolution, Unavailable backend, `replay` backends, Conformance, ACP, §5.1) and §4.4 match the code read above; 08 Interface/Rules/Selection/roadmap, 03:157 and 13:98 match. DL-136 (1)–(5) met; (3) "rebuild or switch" realised as switch per A-FB3-T03-2 (advisory A5). No vendor strings in `transcript.ts` or the runner change.

## Design (DL-128)

UI change is only the Provider labels and the Brain row suffix (kit `Select`/`SelectItem`). No Lens 1 accessibility failure: labels are text in the kit select, roles and names unchanged (DL134/DL135/DL132 specs select by role and name, 17 passed). No new overlay; the Brain dialog in `brain-dialog-light.png` has surface, radius, padding. Advisory findings in `docs/film-brain/verification/FB3.advisory.md` (A1–A7).

## Live screenshots (owner)

| Shot | Percent vs reference |
|---|---|
| `out/gate/FB3/*.live.png` | none: no FB3 card names a `--static`/`--live` screen, so the gate recorded no live shot |

Card shots for the owner: `docs/film-brain/verification/FB3-T02b-shots/brain-{row,dialog}-{dark,light}.png` (no reference, no percent).

## Fix list

None.

RESULT: PASS
