# Redesign conventions (every task)

Replaces PLAN.final §3 since 2026-12-01 (DL-65). Abbreviations used in the cards: `H/` = `docs/kine-system-design-handoff/`, `REF/` = `H/design/reference/`, `C/` = `packages/core/src/`, `S/` = `packages/schema/src/`, `R/` = `apps/desktop/src/renderer/`. The full old §3 (live-region measurement rules) is in `docs/archive/redesign/PLAN.final.full-2026-12-01.md`; it is history, not a gate.

## Authority and design rules

- Order: `REF/*.html` → `H/design/components/bundle.css` + `H/design/tokens/tokens.css` → `H/design/docs/behavior-and-motion.md` + `workflow-requirements.md` → other handoff docs → PNGs (checking only, never read values from them). `H/` is read-only.
- `k-*` classes and tokens only, copied from the named reference HTML. No other styling system, no hard-coded colors, sizes, radii, shadows or fonts, no `!important`, no inline overrides of `k-*` classes.
- Icons: `lucide-react`, `strokeWidth={1.75}`, through `R/shell/icons.tsx` with `SCREEN-MAP.md` keys. A glyph listed under Q16 in `UNSPECIFIED.md` is not rendered (no substitute).
- Copy strings exactly as in the reference. Motion is CSS only, within `behavior-and-motion.md` M1–M8.
- **Not drawn = nearest pattern (DL-65).** If the design does not show something the task needs, build it from the nearest reference pattern, add a row `A-<next>` to `UNSPECIFIED.md` §8.2 naming the task, and put it in your report. Do not stop for it. Stop and report only if it would change the data model, IPC or persistence beyond the card, delete or rewrite user data, or rewrite git history.
- Data-model, IPC and persistence changes only as the card's "Data/IPC" line says, with a tested migration.

## Gates

Run `bash scripts/task-gate.sh <ID> [--static <screen>...] [--live <screen>...]` before committing. It prints one line per check and keeps full logs in `out/gate/<ID>/`. Read a log only for a check that failed, and only its failing part.

| Check | Gate? |
|---|---|
| `pnpm verify`: lint (with `design:lint` = `lint-tokens.mjs` + `lint-motion.mjs`), typecheck, unit tests, build, `scripts/guard.sh` | gate |
| Behavior spec per ID the card names (`apps/desktop/tests/behavior/<ID>-*.spec.ts`, headless Chromium, fixtures server on `FIXTURE_PORT`, default 5180; set a free `FIXTURE_PORT` when gates run in parallel) | gate |
| Static fixture screen `?fixture=<screen>` vs `REF/png/<screen>.png`, and every region in `apps/desktop/tests/visual/regions/<screen>.txt` | gate: ≤ 2 %, or the row in `apps/desktop/tests/visual/baseline.tsv` when higher (it may not get worse). A task that improves a screen runs `--record` and commits the lowered rows |
| Live-seeded screen `?fixture=<screen>&source=live` | **recorded only** (DL-65). The percent and the screenshot go into the report; the owner signs off the live look once per slice. No masks, crops or framing rules are needed, and none are added |

Screen sizes (SCREEN-MAP): canvas-app-view 1440×900, canvas-full-pipeline 3528×1560, canvas-node-spec 1480×2680, scene-review / scene-approve-confirm / scene-approved 1440×1640, home-a-history 1440×1480, home-a-empty 1440×900, home-spec 1480×2300. Every other screen: its row in `H/design/SCREEN-MAP.md`.

Where a card's acceptance names a live-seeded percent, a mask, a crop, `--live` region classes or a framing check, read it as "record the number" (DL-65). Everything else in the acceptance still applies.

## Tests

- Never delete, skip or loosen a test or raise a threshold, unless the card names the test and the same commit replaces it with a test of the new behavior.
- One behavior spec file per ID: `apps/desktop/tests/behavior/<ID>-<slug>.spec.ts`. When the ID already has a file, a fixture spec goes in a new file `<ID>-<slug>.fixture.spec.ts`.
- **e2e is skipped (owner rule).** Nobody launches Electron: no `apps/desktop/e2e`, no spec importing `./live-app` or `_electron`. Where a card asks for e2e, write the headless replacement in the same commit (renderer unit test with a stubbed bridge, core command or query test, main-process unit test, or a fixture spec on `&source=live`). An assertion nothing headless can check is reported "not covered (owner rule: e2e skipped)". Existing e2e specs are edited only when your change would otherwise break `pnpm verify`.
- A new or changed live seed lists `R/fixtures/live/seed.ts` in its Files and extends `seed.test.ts` in the same commit.
- `packages/core` and `packages/schema` logic is test-first.

## Where new code is registered

- Found by glob (no list to edit): commands `C/commands/<ns>/<name>.ts`, LLM steps `C/llm/steps/<name>.ts`, node-work starters `C/node-work/<type>.ts` exporting `starter`.
- Queries only at the top level: `C/queries/<name>.ts` exporting `query`; helpers may sit in a folder of the same name.
- One `export *` line per new schema file in its barrel: `S/commands/index.ts`, `S/queries/index.ts`, `S/events/index.ts`, and `S/index.ts` for each new `S/llm/<name>.ts`.

## Files, parallel work, commits

- Touch only the card's Files. If the build needs another file, change it and say why in the report.
- Cards marked parallel have disjoint files. Schema and migration tasks never run in parallel. "Depends on X (verification only)" means the task may be built before X merges, but is judged after.
- One commit per task: `<type>(<scope>): <task-id> <title>` (for example `feat(core): S2-T09 approve one scene`), body listing the IDs satisfied. Never `git commit -am`, never rewrite history, never skip hooks, no AI attribution.
- Docs the card lists are updated in the same commit.
