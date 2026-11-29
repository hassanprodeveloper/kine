# Kine — agent rules

Kine is an open-source Electron desktop AI film studio (script → shots → export). These rules apply to every coding agent working in this repo.

## Sources of truth (in priority order)

0. **For UI, workflow and behavior:** `docs/kine-system-design-handoff/` (read-only), in this order: `design/reference/*.html` → `design/components/bundle.css` + `design/tokens/tokens.css` → `design/docs/behavior-and-motion.md` + `design/docs/workflow-requirements.md` → other handoff docs → PNGs (verification only). A DL that disagrees is amended through `kine-spec-change` (DL-49).
1. `docs/spec/README.md` **decision log** (DL-xx) — overrides everything below it.
2. `docs/spec/*.md` — the technical spec. Each file ends with its own Open items.
3. `docs/spec/PLAN.md` — the **task row** you are executing (goal, files, acceptance, test, commit).
4. `docs/PRD.md` — product intent; consult when the spec is silent. For the canvas workflow the PRD defers to `docs/kine-system-design-handoff/design/docs/workflow-requirements.md`.
5. The repo itself (`package.json` scripts, configs, code) — for anything the spec delegates to code.

When two sources disagree, the higher one wins and you report the conflict. Code never silently decides a question the spec answers.

The redesign runs from `docs/kine-system-design-handoff/PROMPT-2-canvas-and-home.md`, with its analysis, ledger and plan in `docs/redesign/` (`PLAN.final.md`).

## How work moves

- Work happens in **task rows** inside **slices**, in `PLAN.md` order: one slice at a time, except Group B (slices 4, 5, 6, 7, 8 concurrently, DL-23 — this project's exception to the global one-slice rule). The parent runs the phases with `kine-plan-all` (Foundation ∥ spikes → all plans in parallel → build), then `kine-build-slice` → `kine-verify-slice` per unit; planners run `kine-slice-plan`, builders run `kine-task`.
- A slice is finished only after the `kine-verify-slice` skill produces a passing verification report.

## Agent team

The main session is the **parent** (Opus). It plans, answers, relays and dispatches; builders write the code. Overview: `docs/process/README.md`.

| Step | Parent skill | Subagent (`.claude/agents/`) |
|---|---|---|
| Phases + plan every unit in parallel: PLAN rows → grounded `docs/plans/slice-<N>.md`, one batched round of human questions | `kine-plan-all` | `kine-planner` (Opus, runs `kine-slice-plan`), `kine-researcher` (Sonnet) for missing external facts |
| Build a unit: refresh plan, parallel waves, one temporary worktree per builder (deleted after its merge), per-task review | `kine-build-slice` | `kine-builder` (Sonnet), `kine-reviewer` (Sonnet) |
| Verify, merge, log | `kine-verify-slice` | `kine-verifier` (Opus) |

- **Questions flow up, answers flow down.** Builders ask in pre-flight, before code. The parent answers from the sources, rules on internal details, researches missing facts, and asks the human only product/architecture questions the sources cannot answer, batched. Every answer is recorded in the slice plan's `## Answers & rulings`, which every later dispatch receives. Protocol: `docs/process/question-protocol.md`.
- Always dispatch with an explicit `subagent_type` from the table; the agent definition fixes the model.
- Builders never spawn agents or browse the web; facts reach them only through the brief and the plan.
- **Web research is Sonnet's job.** Only `kine-researcher` (Sonnet 5.5) fetches or searches the web, via `kine-external-facts`; the Opus parent, planners and verifier dispatch it instead of researching themselves.
- **Parallel by design.** Each slice runs in waves from `PLAN.md`: builders work in parallel in their own worktrees on disjoint owned files; the parent integrates one task at a time and keeps the slice branch green (`docs/process/parallel-work.md`).

## Superpowers in Kine

The `superpowers` plugin is enabled for this project. Use its skills with these Kine bindings:

| Superpowers skill | In Kine |
|---|---|
| `subagent-driven-development` | The execution engine inside `kine-build-slice`, with that skill's overrides |
| `test-driven-development` | Required for `packages/core` and `packages/schema` logic |
| `verification-before-completion` | Required before any "done" claim; evidence = command + output |
| `systematic-debugging` | On any red you cannot explain |
| `finishing-a-development-branch` | Only after `kine-verify-slice` PASS; merge locally, push only on the human's request |
| `brainstorming` | Only for new ideas outside the spec; its outcome enters through `kine-spec-change` |
| `writing-plans` | Replaced by `kine-plan-all` + `kine-slice-plan` (same `### Task <id>` heading format) |
| `using-git-worktrees` | The slice branch `slice/<NN>-<name>` is the workspace; a worktree is optional |
| `dispatching-parallel-agents` | Parallel builders within a wave (own worktree, disjoint owned files) per `docs/process/parallel-work.md`; parallel research and reviews |
- Every task ends in one Conventional Commit, with the build green (`pnpm verify` once it exists; until then the commands in the task row) and `bash scripts/guard.sh` passing. UI tasks also pass `shot.mjs` + `diff.mjs` ≤ 2 %, `lint-tokens.mjs`, `lint-motion.mjs` (all in `docs/kine-system-design-handoff/scripts/`), one behavior test per ID. Commits carry no AI attribution; `.githooks/commit-msg` enforces both (`git config core.hooksPath .githooks`).
- Ideas outside the current task row go to `PLAN.md` → Open items (the **parking lot**), then you continue the task as written.

## Grounding (no invented facts)

- Every external fact — provider endpoint, model ID, parameter, limit, error code, CLI flag, Electron/Node API — comes from the spec (with its source URL) or from an official doc `kine-researcher` fetched in this session. Use the `kine-external-facts` skill whenever you touch provider adapters, model manifests, LLM backends, or platform APIs.
- Model IDs, limits and params live only in manifests (`packages/core/src/providers/*/models/`). UI and engine read them from there.
- Anything not confirmed stays marked **UNVERIFIED** in the spec and gets a contract test or spike task before code depends on it.
- Statements about this codebase cite `path:line` you actually read. Results cite the command you ran and its outcome; a step you skipped is reported as "not run".

## Changing the plan

When the spec is wrong, incomplete, or blocks the task, use the `kine-spec-change` skill: propose, get the user's decision, update spec + decision log, then code. The **drift** test: could a reviewer reading only the spec predict what you built? If not, the spec changes first.

## Fixed architecture (from the spec; changing any needs `kine-spec-change`)

- `packages/schema` (zod contracts) · `packages/core` (headless engine, no `electron`/`react` imports) · `apps/desktop` (Electron shell + React renderer).
- Engine runs in an Electron utilityProcess; renderer talks to it only through commands/queries/events over the typed bridge; media only via `app-media://<id>`.
- LLM work goes through the pluggable `LlmBackend` layer; vendor-specific code lives only in `packages/core/src/llm/backends/<id>/`. V1 backend: `claude-cli` (the user's own subscription via their CLI).
- Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events.
- Node-first rule: create and persist the node/card before starting its work.
