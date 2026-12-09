# FB0 slice verification (Facts and spikes)

Verifier: Opus, worktree `close-FB0`, HEAD `5d135b8f`. Every result below comes from a command run in this session. Code and docs commits: `b614d7ea` (T01), `cd72087c` (T02), `ba7c3986` (T03). Docs sync: `d51c101a`. Drift sweep: `5d135b8f`. Owner-run note: `311f3458`.

## Gates

| Check | Command | Result |
|---|---|---|
| Slice gate | `FIXTURE_PORT=5311 PLAN_DIR=docs/film-brain bash scripts/task-gate.sh FB0` | `ok verify pnpm verify` · `skip behavior` (no IDs) · `PASS gate FB0`, exit 0. verify.log: schema 50 files passed, core 417 passed / 8 skipped, desktop 174 passed, `guards: PASS` |
| FB0 spike tests | `npx vitest run test/spikes/film-brain-warm.test.ts test/spikes/film-brain-skills.test.ts --reporter=verbose` (packages/core) | `Tests 6 passed (6)` |
| T02 dry run | `bash scripts/spikes/film-brain-warm.sh $SCRATCH/x --dry-run` | exit 0. 15 command lines: 15 with `--json-schema`, 15 with `--append-system-prompt-file`, 8 with `--resume` (b and c, turns 02–05), 1 with `--model sonnet`, 0 with `--add-dir` or `.claude`. The base args match `args.ts:5` `DISALLOWED_TOOLS` plus `--tools '' --permission-mode dontAsk --safe-mode --strict-mcp-config --model opus --effort medium` |
| T02 in-repo refusal | same script with `out-dir` = `$PWD/out/xx` | exit 1 |

## Acceptance lines

| Card | Verdict | Evidence |
|---|---|---|
| FB0-T01 | met | `## D. Spec 18 §8 index` at `RF/:175`. `grep -c "^| UV-FB-[1-9] "` = 9, each row with an `https://` URL and a VERIFIED/UNVERIFIED status (`:181-189`). Pointer `Source URLs per id: \`RF/\` §D.` at `18-film-brain.md:181`. `b614d7ea` touches only those 2 files, and its body says no §8 cell changed. Gate green. The UV-FB-4 wording nuance is advisory A1. |
| FB0-T02 | met | (1)/(2) from the dry-run rows above. (3) The stub test asserts 15 calls, `--resume` with the turn-01 id for b and c, schema `title` = step on every call, 15 table rows, `UV-FB-1: PASS`, `Cache lifetime seen: 1h`, cost differences `02 0.0500 … 05 0.0500`, and `--record` files with no home and no session id (`film-brain-warm.test.ts:69-109`). (4) Turn files are checked against the imported `*_STEP_ID` constants, with no `$schema` and 5 distinct schemas (`:28-40`). (5) The spike doc has the command, the paste instructions and an empty `## Results`. The fixtures README exists. (6) Gate green. |
| FB0-T03 | met | (1) The test asserts depth-1 = 2, nested 1 at depth 2, folder without SKILL.md 1, invalid 1 (`broken-frontmatter`), enabledPlugins 1/1, plugin skills 1, symlinks 1, `skills/locked EACCES|EPERM`, no `DO-NOT-READ`, no temp or home path (`film-brain-skills.test.ts:51-70`). (2) A before/after snapshot (hash + mode) of the config dir and `outside/` is unchanged, and `outside-secret-skill` is absent (`:66-73`). (3) The cleanup test passes (`:80-86`). (4) The spike doc has the command, the read and never-read lists, the paste instructions, the stays-off rule and an empty Results section. (5) `grep -rn -i claude …/__fixtures__/layout` finds nothing. (6) Gate green. The script writes only to its own `mktemp` dir (`film-brain-skills.sh:16`). |
| Slice rows' owner-run headlines | met per A-FB0-T02-1 | `DECISIONS.md:17,29` record that the owner has not run T02 or T03: warm mode stays off and UV-FB-1 and UV-FB-5 stay UNVERIFIED. |

## Drift (spec 18 §4.6, §4.7, §6, §8; DL-134…137)

None blocking. §4.7 reads "warm mode off … FB0-T02 is not recorded", which matches `warm-gate.ts:6` `WARM_MODE_ON = false` and `:9` `BRAIN_TOKEN_CAP = null`. The §6 Access rule matches the T03 script (read-only, `find -P`, refusals listed). §8 points to `RF/` §D. The §8 UV-FB-4 cell says "no list command" is VERIFIED while `RF/` A4 has it UNVERIFIED. This changes no behaviour (advisory A1).

## Design (DL-128)

No UI change in FB0, so no Lens 1 check applies and there is no overlay. Advisory: `docs/film-brain/verification/FB0.advisory.md` (A1–A4).

## Live screenshots (owner)

| Shot | Percent vs reference |
|---|---|
| `out/gate/FB0/*.live.png` | none: no FB0 card names a `--static` or `--live` screen, so the gate recorded no live shot |

## Fix list

None.

RESULT: PASS
