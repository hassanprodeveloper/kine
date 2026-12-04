# Film workflow conventions (every task)

Derived from `docs/redesign/CONVENTIONS.md` (DL-65). Same abbreviations as the plan README. Where this file is silent, the redesign conventions apply.

## Authority and design rules

- **Director rules are profile-driven, never hard-coded.** Any rule that reflects a style of film (structure, sound, camera variety, pacing thresholds) reads the project's video-type profile (V3-T08). Rules that hold for every video (rights, legibility, black frames, loudness) are universal.

- Order: `docs/spec/README.md` decision log (including V0's DL rows) → `docs/spec/*.md` → the task card → `H/` for existing surfaces → `docs/PRD.md`. `H/` is read-only.
- New UI (a panel, tab, strip or badge the handoff does not draw): build it from the nearest reference pattern with `k-*` classes and tokens only, add a row `A-<TaskID>-<n>` (e.g. `A-V3-T08-1`; n counts from 1 within the task) to `FW/OPEN.md` §3 naming the task, and say so in the report. No new styling system, no hard-coded colors, sizes, radii or fonts, no `!important` (the design lints run in `pnpm verify`).
- New decision-log rows a card asks for are added as `DL-<TaskID>` (e.g. `DL-V3-T10`; suffix `-2` for a second one) and keep that id until the slice close, when the docs sync gives them the next sequential DL numbers and updates every reference. Existing `A-xx` and `DL-xx` numbers never change.
- Copy strings: reuse the reference wording where a pattern exists; new strings are short, plain and listed in the report.
- Data-model, IPC and persistence changes only as the card's "Data/IPC" line says, with a tested forward migration (`migrations/project/` or `migrations/app/`, FK check at the end).
- Stop and report instead of guessing only when the change would delete or rewrite user data, alter a decision-log row not named by the card, or rewrite git history.

## No-credits rule (new)

- No gate, spec or script in this plan may call a real provider or read a real key. Real-provider evidence is a recorded contract fixture or the V10 evaluation, run by the owner.
- A test that needs a provider uses the existing HTTP fakes (`tooling/fake-provider`, `tooling/fake-claude`), a recorded fixture or, once V1 exists, the demo adapters; never the network.
- Once V1 exists, a test that starts the demo engine asserts the network guard saw zero outbound provider requests.

## Demo output rule (suspended while V1 is paused)

Owner paused the fake engine on 2026-12-03. Until V1 resumes, cards do not add `.demo.ts` files or demo walkthrough entries; a backfill card does that when V1 is built. The rule below applies from then on.

- Every new LLM step `C/llm/steps/<name>.ts` has a sibling `C/llm/steps/<name>.demo.ts` exporting `demoOutput(input): Output`. It is deterministic (same input, same output), derived from the input (not a constant), and validated against the step's zod output schema in the step's test.
- (When V1 exists) every new provider-touching command works against the fake adapters without a code change, and its card's acceptance says how.
- A card that adds a stage or operation adds the matching entry to the demo walkthrough (V11-T02).

## Gates

Run `bash scripts/task-gate.sh <ID> [--static <screen>]... [--live <screen>]...` before committing (after V0-T09 it reads this plan's card). Checks:

| Check | Gate? |
|---|---|
| `pnpm verify` (lint with design lints, typecheck, unit tests, build, `scripts/guard.sh`) | gate |
| Behavior spec per ID on the card (`apps/desktop/tests/behavior/<ID>-*.spec.ts`, headless, fixtures server) | gate |
| Static fixture screen vs `REF/png` | only for a screen that already has a reference; **new surfaces have none and are not pixel-gated** |
| Live-seeded screen | recorded only; the owner signs off the live look once per slice |

New behavior IDs in this plan use the namespace `DM` (demo), `ST` (stages), `SL` (style), `AS` (assets), `SQ` (sequences), `SB` (scene bible), `SG` (segments), `CT` (continuity), `RV` (review). A card's `IDs:` line lists them; the spec file is named `<ID>-<slug>.spec.ts`.
A UI card also lists the desktop-UX rows it touches (`DUX<n>`, `docs/spec/17-desktop-ux.md`), after any handoff G/M ID the row maps to; the gate then runs a `DUX<n>-*.spec.ts` when one exists.

## Tests

- Never delete, skip or loosen a test or raise a threshold unless the card names the test and replaces it in the same commit.
- `packages/core` and `packages/schema` logic is test-first.
- No Electron launch and no e2e specs (owner rule, unchanged). Headless replacements: renderer unit test with a stubbed bridge, core command or query test, fixture spec on `&source=live`. What nothing headless can check is reported "not covered (owner rule: e2e skipped)".
- A new or changed live seed lists `R/fixtures/live/seed.ts` and extends `seed.test.ts` in the same commit.

## Where new code is registered

- By glob: commands `C/commands/<ns>/<name>.ts`, LLM steps `C/llm/steps/<name>.ts` (+ `.demo.ts`), node-work starters `C/node-work/<type>.ts`, model manifests `C/providers/<provider>/models/<id>.ts`.
- Queries at the top level `C/queries/<name>.ts` exporting `query`.
- One `export *` line per new schema file in its barrel (`S/commands/index.ts`, `S/queries/index.ts`, `S/events/index.ts`, `S/index.ts`).
- Operation metadata (V2-T01 on): every command file exports `meta` (risk class, approval, reversibility, spend); a test fails when one is missing.

## Files, parallel work, commits

- Touch only the card's Files; say why if another file was needed.
- Cards marked parallel have disjoint files. Schema and migration tasks never run in parallel. Tasks that edit `docs/spec/README.md` (the DL table) never run in parallel.
- One commit per task: `<type>(<scope>): <task-id> <title>`, body listing the IDs satisfied. Never `git commit -am`, never rewrite history, never skip hooks, no AI attribution. Run `git config core.hooksPath .githooks` once.
- Docs the card lists are updated in the same commit.
- Builders write only inside their row worktree (`.worktrees/<ID>`); never into the main checkout by absolute path.
- Two lanes share this machine. Never run `pkill`, `killall` or `kill` by name or pattern (for example `pkill -f task-gate`): it kills the other lane's gate. Stop only a PID you started yourself. Write gate and test logs inside your worktree (for example `out/gate-<ID>.log`), never to a shared path such as `/tmp/g.log`.
- Push only when the owner asks.

## Grounding

- Provider, model and platform facts come from `docs/spec/05`, `06` (with their source URLs) or a `kine-researcher` file fetched **before** dispatch. Anything unconfirmed stays UNVERIFIED with a contract test. Fake manifests state `demo: true` and copy capability shapes from a real manifest; they never carry a real model id.
- **Reference repos are idea sources, never text sources.** Toonflow-app: `package.json` says MIT, `LICENSE` unread. Lemo-Opuscar: Markdown docs are CC BY-NC 4.0 (non-commercial), so none of its wording is copied. Built-in skills, lint word lists and prompts are written fresh.
- Spec text cites code as `path` + symbol name (function, schema, constant), never `path:line`; line numbers go stale as later rows land (DECISIONS 2026-12-03).
- Claims about model behaviour taken from the reference app are **hypotheses**. They ship behind a switch, default as the card says, and V10 measures them.
