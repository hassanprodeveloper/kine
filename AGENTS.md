# Kine — agent rules

Kine is an open-source Electron desktop AI film studio (script → shots → export).

## How work is done here (default workflow, DL-66)

Every plan in this repo runs the same way, whatever its name. A **plan directory** holds `README.md` (index, slices, order), `CONVENTIONS.md` (rules for every task), `RUNBOOK.md`, `LEDGER.md` (row status), `DECISIONS.md` (append-only rulings), `OPEN.md` (questions with defaults, `A-xx` assumptions) and `tasks/` (slice notes `<slice>.md`, one card per task `<ID>.md`). `scripts/plan-run.sh` runs it: a script orchestrates, headless agents build and review one card each, `scripts/task-gate.sh` decides, the Opus verifier closes each slice. The active plan and its branch are in `docs/process/active-plan`.

- **Active plan (this branch):** `docs/film-brain/` (per-film provider, persistent context, skills import, DL-134 to DL-137, branch `feature/film-brain`). Its README lists the slices, run order and parallel lanes.
- **Parallel plan:** `docs/ui-kit/` (React Aria component system, DL-126, branch `feature/ui-redesign-using-react-aria`).
- **Finished plans:** `docs/film-workflow/` (Layer 1 workflow v2, V0–V17).
- **Finished/paused plans:** `docs/redesign/` (redesign S1–S23; `scripts/redesign-run.sh` pins it).
- **A new plan** copies that layout, gets a line in `docs/process/active-plan`, and is cut into cards with `bash scripts/plan-run.sh --cut <slice>` before its rows run.
- **A builder's task is one card**, `<plan>/tasks/<ID>.md`, with the shared rules in `<plan>/CONVENTIONS.md`. Read the card, the conventions and the files the card cites; plan history stays out of tasks (DL-65).
- **An interactive session** only rules on questions and stuck rows, or supervises the runner; it never builds rows itself. Runbook: `docs/film-workflow/RUNBOOK.md`.

## Sources of truth (higher wins; report a conflict)

0. **Components:** the React Aria kit in `apps/desktop/src/renderer/ui/kit/`, themed with handoff tokens (DL-126). **UI, workflow, behavior otherwise:** `docs/kine-system-design-handoff/` (read-only): `design/reference/*.html` → `design/components/bundle.css` + `design/tokens/tokens.css` → `design/docs/behavior-and-motion.md` + `workflow-requirements.md` → other handoff docs → PNGs (checking only) (DL-49).
1. `docs/spec/README.md` decision log (DL-xx).
2. `docs/spec/*.md`, the technical spec.
3. The task: a card of the active plan (`<plan>/tasks/<ID>.md`), or a row in `docs/spec/PLAN.md` / `docs/plans/slice-<N>.md` for the original Kine slices.
4. `docs/PRD.md`, product intent where the spec is silent.
5. The repo (`package.json` scripts, configs, code) for anything the spec leaves to code.

Code follows the spec. When the spec is wrong, incomplete or blocks the task, use `kine-spec-change` before coding. The drift test: a reviewer reading only the spec could predict what you built.

## Agent team

For every plan the orchestrator is `scripts/plan-run.sh`; an interactive session only rules on questions and stuck rows, kept short and fresh (project default model: Sonnet). Builders write the code. Dispatch with an explicit `subagent_type`; the definition in `.claude/agents/` fixes model, tools and skill:

| Agent | Model | Job |
|---|---|---|
| `kine-builder` | Sonnet | one task, one commit (skill `kine-task`, which sets the context budget) |
| `kine-reviewer` | Sonnet | diff review against the card; writes the verification file; never rebuilds |
| `kine-verifier` | Opus | once per slice: every gate, every acceptance line, drift |
| `kine-researcher` | Sonnet | the only web access, for external facts (`kine-external-facts`) |
| `kine-planner` | Opus | Kine slice plans only (`kine-slice-plan`) |

Builders ask questions before code and never spawn agents (`docs/process/question-protocol.md`). Parallel builders each get their own worktree and disjoint files. Pass agents file paths and take back short reports; details live in files. Kine (non-redesign) slices follow `docs/process/README.md`.

## Every task

- One Conventional Commit per task (`.githooks/commit-msg` checks the subject and blocks AI attribution; run `git config core.hooksPath .githooks` once). Stage only your files.
- Gate: `bash scripts/task-gate.sh <ID> [--static <screen>] [--live <screen>]`, green before the commit (it runs `pnpm verify`, which includes `scripts/guard.sh`, the design lints, the card's behavior specs and the static screen diffs; live-seeded diffs are recorded only).
- `packages/core` and `packages/schema` logic is test-first (superpowers `test-driven-development`). A "done" claim quotes the command and its output.
- An idea outside the task goes to `docs/spec/PLAN.md` → Open items; the task continues as written. Push only when the human asks.

## Grounding

- Every external fact (provider endpoint, model ID, parameter, limit, error code, CLI flag, Electron/Node API) comes from the spec with its source URL, or from an official doc `kine-researcher` fetched (`kine-external-facts`). Unconfirmed stays **UNVERIFIED** with a contract test or spike before code depends on it.
- Model IDs, limits and params live only in manifests (`packages/core/src/providers/*/models/`).
- Claims about the code cite `path:line` you read; results cite the command you ran; a skipped step is reported "not run".

## Fixed architecture (changes go through `kine-spec-change`)

- `packages/schema` (zod contracts) · `packages/core` (headless engine, imports neither `electron` nor `react`) · `apps/desktop` (Electron shell + React renderer).
- The engine runs in an Electron utilityProcess; the renderer reaches it only through commands, queries and events on the typed bridge; media only via `app-media://<id>`.
- LLM work goes through the pluggable `LlmBackend`; vendor code lives only in `packages/core/src/llm/backends/<id>/`. V1 backend: `claude-cli` (the user's own subscription).
- Provider keys stay in the OS-protected vault in the main process, out of the renderer, logs, project files and events.
- Node-first: create and persist the node or card before starting its work.

## Public repo rules (the repo is open source)

- Never commit secrets, provider keys, tokens, certificates, `.env` files or real user data; the vault is the only place keys live. CI runs gitleaks, CodeQL and dependency review on every PR.
- Nothing private in docs, commits or fixtures: no personal paths, emails, internal URLs or unreleased customer names.
- Dependencies must be permissively licensed (MIT/Apache/BSD/ISC); no GPL/AGPL in production (`tooling/licenses`).
- Pin every GitHub Action to a version tag; workflows default to `permissions: contents: read`.
- Security findings go through private vulnerability reporting (`SECURITY.md`), never a public issue or PR.
- Outside contributions land by pull request only: CODEOWNERS review, green CI, no direct pushes to `main`.
