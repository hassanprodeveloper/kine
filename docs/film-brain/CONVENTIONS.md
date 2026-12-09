# Film brain conventions (every task)

Derived from `docs/film-workflow/CONVENTIONS.md` and `docs/ui-kit/CONVENTIONS.md` (DL-65, DL-126). Same abbreviations as `FB/README.md`. Where this file is silent, those files apply (the kit rules apply to every UI row).

## Authority

- Order: `docs/spec/README.md` decision log (DL-134 to DL-137 for this plan) → `docs/spec/18-film-brain.md` and the other spec files → the task card → `H/` for existing surfaces → `docs/PRD.md`. A card that needs the spec changed stops and uses `kine-spec-change` (never edit code against the spec).
- Rules FB-R1 … FB-R6 in spec 18 §1 hold for every card. A reviewer checks them on every diff.

## Grounding (the point of this plan)

- Every claim about the Claude Code CLI, ACP or another CLI cites `RF/` or an official URL, or is marked **UNVERIFIED** with the spike row that closes it (spec 18 §8). A builder never fills an UNVERIFIED fact from memory; it stops with NEEDS_CONTEXT and the parent sends `kine-researcher`.
- Token and cost numbers in docs, UI text or tests come from a recorded run (a fixture or a pasted spike output), never from an estimate written by hand. Where a number is unknown, the code reads it from the backend or shows "not reported".
- Model IDs and effort levels live only in `C/llm/backends/<id>/models.ts` (and the capabilities derived from it).

## Architecture rules

- Vendor code (flags, CLI names, file layouts of `~/.claude`, usage field names) only in `C/llm/backends/<id>/` and `C/skills/sources/<id>/`. Steps, runner, journal, `S/`, renderer and spec-neutral docs say "the backend".
- `C/` imports neither `electron` nor `react`. The renderer reaches everything through commands, queries and events (03).
- **Workflow stays in Kine (FB-R1).** No step, prompt or standing rule may let the model choose the next step, call a command, or write a file. The step's `outputSchema` is the only thing accepted from the model; the runner validates it.
- **The journal is append-only and Kine-owned (FB-R2).** Code never reads the CLI's own session files (08 intro); it passes ids only.
- **Warm mode is gated (FB-R4).** Until FB0-T02 is recorded in `FB/DECISIONS.md`, `contextMode: 'session'` is registered but the film default is `replay`; a test asserts that no step takes the `session` path while the gate is open.
- **Skills access is read-only and prompt-free (spec 18 §6).** The scanner never writes, never follows symlinks, never reads outside a skill folder or the single `enabledPlugins` key, and treats a refusal as "not available". A test with an unreadable fixture proves it.
- Migrations: forward only, tested, FK check at the end (`migrations/project/` for film tables, `migrations/app/` for `skill_index`). No data is deleted: old films open with `brain_json = '{}'`.

## Tests and gates

- Core and schema logic test-first (superpowers `test-driven-development`). A "done" claim quotes the command and its output.
- Every new `film` step field (`session`) has a test over the whole step registry (each step declares or defaults it; the checks listed in spec 18 §4.3 are `fresh`).
- Demo mode (DL-108): the `demo` backend declares `contextMode: 'replay'`; `skills.triage` has a deterministic `.demo.ts`; no gate touches the network.
- Backend conformance (`C/llm/backends/__conformance__`) runs both context modes against `fake`.
- UI rows: kit controls only, 4 px spacing scale, behavior specs on role and name selectors, dark and light shots in `out/gate/<ID>/`.

## Commits and docs

- One Conventional Commit per task, no AI attribution (`.githooks/commit-msg`). Stage only your files. Push only when the human asks.
- A card that changes behavior updates the spec section it cites in the same commit when the card's "Docs" line says so; the slice close syncs the rest.
- Questions before code (`docs/process/question-protocol.md`). An idea outside the card goes to `docs/spec/PLAN.md` → Open items.
