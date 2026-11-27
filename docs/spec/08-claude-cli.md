# 08 — Claude Code CLI runner

Kine runs the user's **own, unmodified** `claude` CLI exactly as they installed and signed it in (DL-01). Kine has no Anthropic login, no API-key field, never adds auth env vars (it strips inherited `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` by default, §3), never reads credential files, session files or keychain entries. Code: `core/src/llm/`.

Sources (checked 2026-11-27, local CLI `2.1.330`):
CLI reference https://code.claude.com/docs/en/cli-reference.md · Headless https://code.claude.com/docs/en/headless.md · Permissions https://code.claude.com/docs/en/permissions.md · Auth https://code.claude.com/docs/en/authentication.md · Errors https://code.claude.com/docs/en/errors.md · Setup https://code.claude.com/docs/en/setup.md · Tools https://code.claude.com/docs/en/tools-reference.md

## 1. Detection (`cli.detect`)

GUI apps on macOS do not inherit the shell `PATH`, so a plain `spawn('claude')` fails for most users.

| Order | Source | macOS | Windows |
|---|---|---|---|
| 1 | User override (`cli.setPath`, `app.db.settings.cliPath`) | absolute path | absolute path |
| 2 | Login shell | `$SHELL -ilc 'command -v claude'` (timeout 5 s, stdout last line) | — |
| 3 | `where` | — | `where.exe claude` |
| 4 | Known locations | `~/.local/bin/claude`, `/opt/homebrew/bin/claude`, `/usr/local/bin/claude`, `$(npm prefix -g)/bin/claude` | `%USERPROFILE%\.local\bin\claude.exe`, `%APPDATA%\npm\claude.cmd` |

Then `claude --version` → parse `^(\d+\.\d+\.\d+)`. Result cached in `app.db.settings` and emitted as `cli.status` (app stream).

| Version rule | Decision |
|---|---|
| Minimum | First version that passes spike S2 end-to-end (baseline: 2.1.330, tested locally). Below minimum → status `outdated`, LLM steps off, "Update Claude Code" hint. |
| Per-flag introduction versions | **UNVERIFIED** for `--safe-mode`, `--json-schema`, `--tools`. Known: `--restricted` 2.1.248+, `--permission-prompts` 2.1.259+, `auth status` `loginExpiresAt` 2.1.318+ (https://code.claude.com/docs/en/cli-reference.md). |
| Capability probe | On each detect, run `claude --help` once and check the flag list contains every flag in §4; missing flag → `outdated`. |

## 2. Auth check (no credential reads)

```mermaid
flowchart TD
  A[cli.detect ok] --> B["claude auth status (JSON)"]
  B -->|exit 0| C[signed_in · record authMethod, loginExpiresAt]
  B -->|exit 1| D[signed_out]
  C --> E{"Test pressed?"}
  E -->|yes| F["claude -p 'Reply with OK' --output-format json --tools '' --max-turns 1"]
  F -->|result ok| G[green check]
  F -->|limit text| H[limited · resetAt]
  D --> I["cli.openLoginTerminal → user signs in via Anthropic's flow → Recheck"]
```

| Rule | Decision |
|---|---|
| What Kine runs | `claude auth status` — JSON by default, exit 0 signed in / 1 not, fields `authMethod` (`none`, `claude.ai`, `oauth_token`, `api_key`, `api_key_helper`, `third_party`), `loginExpiresAt` (2.1.318+). https://code.claude.com/docs/en/cli-reference.md |
| What Kine stores | `authMethod`, `loginExpiresAt` only. The CLI reads its own state; Kine reads stdout and exit code. Never opens `~/.claude/*`, `.credentials.json` or the keychain item. |
| Login expiry | `loginExpiresAt` < 10 days → Settings checklist warning. |
| Signed out | `cli.openLoginTerminal`: macOS writes a temp `.command` file containing `claude` and runs `open -a Terminal <file>`; Windows runs `cmd /c start cmd /k claude`. The user completes Anthropic's own `/login` flow. Then "Recheck". |
| Not installed | Show OS command with Copy + Recheck (table below). |
| Ping cost | The Test ping uses a few tokens of the user's plan; it runs only on explicit Test, never on a timer. |

Install commands (https://code.claude.com/docs/en/setup.md):

| OS | Command |
|---|---|
| macOS | `curl -fsSL https://claude.ai/install.sh \| bash` (alt: `brew install --cask claude-code`) |
| Windows PowerShell | `irm https://claude.ai/install.ps1 \| iex` (alt: `winget install Anthropic.ClaudeCode`) |
| Any (Node 22+) | `npm install -g @anthropic-ai/claude-code@latest` |

## 3. Environment

| Rule | Decision |
|---|---|
| Base env | The user's environment (resolved login-shell env on macOS), minus the stripped variables below. Kine never **adds** `ANTHROPIC_*` / `CLAUDE_CODE_*` auth variables. |
| Strip API-key auth (default) | Remove `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` from the child env. Both rank above subscription login, and in `-p` an `ANTHROPIC_API_KEY` is always used when present (https://code.claude.com/docs/en/authentication.md), so a stray shell key would silently move the user to pay-as-you-go. Kine does not use API keys (Q1 answer). |
| Opt-out | Settings → Claude CLI → Advanced: "Use Anthropic credentials from my shell environment" (`claude.inheritAuthEnv`, default off). For users whose only auth is an env key. |
| Same env everywhere | `auth status`, the Test ping and every step run with the **same** computed env, so the status shown matches what steps use. |
| Config dir | Default: the CLI's own default config dir (the user's existing login, no extra prompt — DL-01). Kine does **not** create per-account config dirs. Advanced setting `claude.configDir` (default empty) passes `CLAUDE_CONFIG_DIR` through for users who keep several Claude logins; Kine never reads that folder. `auth status` reports `configDirectory` (https://code.claude.com/docs/en/cli-reference.md); the env var itself is UNVERIFIED in the docs read → spike S2.7. |
| Kine-only vars | `KINE_RUN_ID` (log correlation) only. |

## 4. Invocation

```
claude -p
  --input-format stream-json --output-format stream-json --verbose
  --session-id <uuid v4>              # new run;  or: --resume <session-id> (follow-up turn)
  --json-schema '<step schema JSON>'
  --tools "Read,Glob,Grep"            # image/file steps; --tools "" for text-only steps
  --disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*"
  --permission-mode dontAsk
  --safe-mode --strict-mcp-config     # dropped when claude.inheritUserConfig = on
  --max-turns <n>
  --append-system-prompt-file <tmp>/system.md
  [--model <setting>] [--effort <per-step default | setting>]
cwd = <project root>; one user message written to stdin as stream-json, then stdin closed
env = §3
```

| Flag | Purpose | Source |
|---|---|---|
| `-p` / `--print` | Non-interactive run | https://code.claude.com/docs/en/headless.md |
| `--input-format stream-json` | Prompt sent as a JSON user message on stdin (print mode only) | https://code.claude.com/docs/en/cli-reference.md · local help 2.1.330 |
| `--output-format stream-json` + `--verbose` | NDJSON events on stdout: init (session, model, tools), assistant/tool events, final `result` message (same fields as `json` mode). Gives live progress (`llm.progress`, volatile), early auth/limit detection, and partial logs if the run is killed. `--verbose` is used with stream-json in the docs examples. | https://code.claude.com/docs/en/headless.md |
| `--session-id <uuid>` | Kine generates the session UUID before spawn (must be a valid UUID, not a ULID), stores it on `llm_run.session_id` → known even if the process dies | local help 2.1.330 |
| `--resume <session-id>` | Follow-up turn in the same session — used only for the **invalid-output retry** (§5), so the retry sends just the validation errors instead of re-sending context | https://code.claude.com/docs/en/headless.md |
| `--json-schema` | Validated object in `structured_output` of the `result` message; `format` not enforced. Combination with stream-json: UNVERIFIED → S2.7 | https://code.claude.com/docs/en/cli-reference.md |
| `--tools "Read,Glob,Grep"` / `--tools ""` | Restrict built-ins; Glob/Grep listed explicitly (not in macOS default set) | same |
| `--disallowedTools` | Belt and braces: removes write/exec/web/agent tools and all MCP tools even if a default changes | same |
| `--permission-mode dontAsk` | Anything that would prompt is denied; reads in working dirs still run | https://code.claude.com/docs/en/permissions.md |
| `--safe-mode` | Ignores the user's CLAUDE.md, skills, plugins, hooks, MCP servers, custom agents; auth/model/tools work normally | https://code.claude.com/docs/en/cli-reference.md |
| `--strict-mcp-config` (no `--mcp-config`) | No MCP servers load (also covers a CLI without `--safe-mode`; "none given → none" INFERRED) | same |
| `--max-turns` | Bound agent loop | same |
| `--append-system-prompt-file` | Step instructions + selected skills appended to the default system prompt | same |
| `--model` | Optional user setting (alias or full name) | local help |
| `--effort` | `low`\|`medium`\|`high`\|`xhigh`\|`max`; per-step default (§7), user override in Settings | local help 2.1.330 (docs page not checked → UNVERIFIED) |

**User config (opt-in):** Settings → Claude CLI → Advanced "Use my Claude Code config (CLAUDE.md, skills, hooks, MCP servers)" (`claude.inheritUserConfig`, default **off**). When on, `--safe-mode` and `--strict-mcp-config` are dropped; `--tools`, `--disallowedTools` and `dontAsk` stay, so Kine runs remain read-only.

**Sessions:** sessions are persisted by the CLI under the user's config dir (no `--no-session-persistence`, so `--resume` works). They appear in `claude --resume` lists for the project folder. Kine never reads session files; it only passes IDs.

**Not used:** `--bare` (blocks subscription login), `--dangerously-skip-permissions`, `--add-dir` (cwd is the project), `--continue`, `--permission-prompt-tool` / `--mcp-config` with Kine's own MCP tools (see below).

**Declined for V1 — Kine MCP server for approvals/tools:** routing approvals through a Kine MCP tool (`--permission-prompt-tool`) and exposing Kine tools via `--mcp-config` is not needed: every step is read-only and `dontAsk` denies everything else, so there is nothing to approve; context is assembled by the engine (§9). It adds a process and protocol surface for no V1 gain. Kept as open item C-7 (useful later for agentic steps such as "fetch the sheet you need").

**Read-only guarantee:** no `Write`, `Edit`, `Bash`, `WebFetch` tools are in the tool list; `dontAsk` denies any call that would need approval; cwd is the project root, so `Read` cannot reach outside it without a prompt (denied). Kine never relies on Claude writing files — outputs come back as JSON and the engine writes them.

## 5. Result parsing

Stream handling: read stdout line by line; each line is one JSON event. `init` → record model/tools; assistant/tool events → volatile `llm.progress` (phase only, no content to the renderer) and appended to `context/runs/<runId>/events.ndjson`; the final `type: "result"` event is parsed as below. Non-JSON lines → stderr log. Event shapes other than `result` are UNVERIFIED in detail → fixtures from S2.7.

| Field | Use | Status |
|---|---|---|
| `type` = `result` | sanity | VERIFIED |
| `subtype` | `success`, `error_during_execution`, `error_max_budget_usd`, `error_max_structured_output_retries`; `error_max_turns` | VERIFIED / last UNVERIFIED |
| `is_error` | error flag (can be true with `success`) | VERIFIED |
| `result` | text (error message source) | VERIFIED |
| `structured_output` | step payload; absent if invalid | VERIFIED |
| `session_id` | stored on `llm_run` | VERIFIED |
| `total_cost_usd` | stored as `cost_estimate_usd`, labelled "CLI estimate" (client-side, not billing) | VERIFIED |
| `usage`, `modelUsage` | stored in run folder | VERIFIED |
| `num_turns`, `duration_ms` | optional if present | UNVERIFIED |

Validation: zod schema (same source as `--json-schema`, via `z.toJSONSchema`). Missing or invalid → **retry once** as a follow-up turn: `--resume <session-id>` with a user message containing only the zod issues ("Your previous output failed validation: …; return the corrected object"). If resume fails (session missing), fall back to a fresh run with the issues appended. Second failure → node `failed`, code `cli_invalid_output`.

## 6. Errors and process management

| Signal | Detection | Action |
|---|---|---|
| Signed out | exit ≠ 0 / `result` contains `Not logged in` | `cli.status=signed_out`; pause all LLM nodes (`paused`, `cli_signed_out`); generation of written prompts continues |
| Login expired | `authentication_failed` / `OAuth session expired` | same as signed out |
| Usage limit | `You've hit your (session\|weekly\|Opus\|Sonnet) limit · resets <time>` | parse reset time → `cli.status=limited, resetAt`; LLM nodes `paused` until reset or Recheck |
| Credit balance | `Credit balance is too low` | `paused`, `cli_credit` (API-key users) |
| Rate limit 429 | CLI retries itself (`Retrying in Ns`) | none; final failure → `failed`, retryable |
| Network loss mid-run | process error + connectivity monitor offline | node `interrupted` ("Interrupted: connection lost"); **never auto-retried** (PRD) |
| Invalid flag | stderr before run | `cli_incompatible` → status `outdated` |
| Timeout | per-step timer | SIGTERM → `failed`, `cli_timeout`, retryable |

Exact exit codes for these cases are UNVERIFIED (docs: "non-zero"); detection relies on result/stderr text, tested by fixtures in spike S2.

| Process rule | Decision |
|---|---|
| Concurrency | 2 concurrent `claude` processes (setting 1–4); FIFO per project, script order |
| Timeouts | text steps 180 s; extract/split 300 s; image review 240 s (tunable after S2) |
| Cancel / quit | SIGTERM, 5 s grace, SIGKILL; Windows `taskkill /pid <pid> /T /F` (tree) |
| Orphans | PIDs recorded on `llm_run`; on engine start, kill any recorded live PIDs, mark runs `interrupted` |

## 7. Steps

Every step starts a **fresh session** (`--session-id`); only the invalid-output retry resumes. This keeps the "assembled, not dumped" context rule (§9). Effort defaults are starting points, tuned in S2.

| Step | Trigger | Tools | Max turns | Effort | Output (summary) |
|---|---|---|---|---|---|
| `idea.expand` | Idea node | none | 3 | medium | `{logline, synopsis, acts[{name, summary}]}` |
| `script.write` | Idea → Script | none | 3 | high | `{title, markdown}` |
| `script.extract` | `script.approve` | none | 3 | high | `{scenes[], subjects[]}` (below) |
| `scene.splitShots` | Create videos / autopilot | none | 3 | high | full schema below |
| `shot.writePrompts` | per scene, batch | Read,Glob,Grep | 6 | high | `{shots[{shotId, spec: ShotSpec}]}` |
| `prompt.rewriteWithSkills` | DL-14, skill mode rewrite | none | 3 | medium | `{prompt, negativePrompt?, charCount}` |
| `preflight.check` | DL-10 (autopilot / Check) | Read,Glob,Grep | 4 | medium | `{ok, issues[{type: context_conflict\|content_risk\|continuity, severity, note, field?}]}` |
| `draft.review` | DL-10 | Read,Glob,Grep | 6 | medium | `{verdict: pass\|warn\|fail, issues[{type: face\|outfit\|action\|camera\|lighting\|other, severity: low\|med\|high, note, frame?}]}` |
| `take.reviseAfterReject` | Revise & reroll | Read,Glob,Grep | 4 | medium | `{spec: ShotSpec, changeNote}` |
| `content.rewrite` | after `content_rejected` | none | 3 | medium | `{spec: ShotSpec, prompt, changeNote}` |
| `filmContext.update` | after script / sheets / scenes approval | none | 3 | low | `{markdown, changeSummary}` |
| `lesson.propose` | after reject with reason | none | 2 | low | `{lesson: string \| null}` |

`script.extract` fields:

| Object | Fields | Missing rule |
|---|---|---|
| scene | `number, slugline, summary, characters[], location, estDurationSec, dialogue[{speaker, text, parenthetical}]` | unknown → `null`; `missing: string[]` lists null fields |
| subject | `kind, name, role, ageRange, look, personality, voiceDescription, firstSceneNumber` | same; instruction: "never invent; null if not in script" |

Example — `scene.splitShots` (`--json-schema`):

```json
{
  "type": "object",
  "required": ["shots"],
  "additionalProperties": false,
  "properties": {
    "shots": {
      "type": "array", "minItems": 1,
      "items": {
        "type": "object", "additionalProperties": false,
        "required": ["order", "summary", "durationSec", "characters", "dialogueLineIds", "chainPrev"],
        "properties": {
          "order":           { "type": "integer", "minimum": 1 },
          "summary":         { "type": "string", "maxLength": 400 },
          "durationSec":     { "type": "number", "minimum": 1, "maximum": 30 },
          "characters":      { "type": "array", "items": { "type": "string" } },
          "lookHints":       { "type": "object", "additionalProperties": { "type": "string" } },
          "dialogueLineIds": { "type": "array", "items": { "type": "string" } },
          "chainPrev":       { "type": "boolean" },
          "notes":           { "type": ["string", "null"] }
        }
      }
    }
  }
}
```

`maximum` is replaced per call with the target model's `duration.max`; the instruction sets the recommended length to `min(15, model.max)` (README C10). Engine re-checks durations against the manifest after parsing.

## 8. Film context (`context/film.md`)

| Section | Content |
|---|---|
| Logline & world | logline, genre, tone, era, setting |
| Visual style | lenses, palette, lighting, film look (mirrors style block) |
| Cast & things | one line per character/prop/location + look names |
| Continuity rules | e.g. "scar on left cheek" |
| Scenes | one line per scene |
| Lessons | approved lessons only |

| Rule | Decision |
|---|---|
| Size | target < 2,000 words; `filmContext.update` instructed to stay under; engine warns > 2,500 |
| Updates | after script approval, sheet lock, scenes approval → `filmContext.update`; diff shown, applied on user accept (auto-accept in autopilot) |
| History | each revision saved to `context/history/NNN.md`, row in `film_context_rev` |
| User edits | allowed any time (`filmContext.update` command, source `user`) |
| Lessons | `lesson.propose` → `lesson(status=proposed)`; appended only on `lesson.approve` |

## 9. Per-call context assembly

`film.md` is included **in the prompt text** (saves a tool turn). Images are passed as project-relative paths for `Read`.

| Step | Gets | Excludes |
|---|---|---|
| idea.expand | idea fields | — |
| script.write | idea + synopsis + acts, skills | — |
| script.extract | script text | film.md (not yet) |
| scene.splitShots | film.md, scene (slugline, summary, dialogue), target model capability card | other scenes, full script |
| shot.writePrompts | film.md, scene summary, approved specs of previous/next shot, referenced looks (descriptions + sheet paths), skills, capability card | other scenes |
| prompt.rewriteWithSkills | formatted prompt, ShotSpec, skills (ordered), capability card | — |
| preflight.check | film.md, ShotSpec, ref list | — |
| draft.review | ShotSpec, frame paths, locked sheet paths per character | film.md except continuity rules |
| take.reviseAfterReject | ShotSpec, reject reason + note, review issues, capability card | — |
| content.rewrite | ShotSpec, provider rejection message | — |

**Capability card** (generated from the manifest, [05](05-provider-layer.md)): `promptMaxChars`, reference syntax (e.g. `[Image1]`, `@name`, "Image 1"), duration range, aspect ratios, first/last frame support, native audio, negative-prompt mode, camera vocabulary.

## 10. Draft review flow

```mermaid
sequenceDiagram
  participant T as Tracker
  participant M as Media
  participant L as LLM runner
  T->>M: draft take ready
  M->>M: ffmpeg frames at 10/35/65/90% → assets role=frame_sample
  alt autopilot or autoDraftReview on (DL-10)
    M->>L: draft.review(frames, sheets, ShotSpec)
    L->>L: claude -p (Read frames + sheets)
    L-->>T: verdict → take.review_json
    T-->>T: event take.upserted → card flag (warn/fail)
  else manual
    Note over M,L: user presses "Review draft" → take.review
  end
```

## 11. Logging

| Item | Decision |
|---|---|
| Row | `llm_run` per call (step, status, input_hash, skills_json, cli_version, session_id, error_json, cost estimate, attempt) |
| Folder | `context/runs/<runId>/` with `system.md`, `prompt.md`, `events.ndjson` (stream), `output.json`, `stderr.txt` (truncated 64 KB). No secrets exist in these inputs; scrubber still applied ([12](12-security.md)). |
| Retention | Kept with project; included in "delete run logs" cleanup action. |

## Open items

| # | Item |
|---|---|
| C-1 (G-1) | Re-read Anthropic's terms before public release: "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users." and "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription…" https://code.claude.com/docs/en/legal-and-compliance.md |
| C-2 | Minimum CLI version and per-flag availability (`--safe-mode`, `--json-schema`) — spike S2. |
| C-3 | Exit codes / `is_error` for signed-out and limit cases in `-p` — spike S2 fixtures. |
| C-4 | Structured output reliability for `script.extract` on long scripts (2-hour); may need chunking by scene ranges — spike S2. |
| C-5 | `--max-turns` values need tuning: `--json-schema` may consume a turn. |
| C-6 | S2.7: confirm `--json-schema` + `--input-format/--output-format stream-json` together, `--resume` after a print-mode run, `--effort` in docs, `CLAUDE_CONFIG_DIR` passthrough, and record stream event fixtures. If stream-json + schema fails, fall back to `--output-format json` (no live progress). |
| C-7 | Kine MCP server (`--mcp-config` + `--permission-prompt-tool`) for agentic steps — post-V1. |
| C-8 | Persisted CLI sessions accumulate under the user's config dir for the project cwd; decide whether Kine offers a "clear Kine sessions" action (would need a CLI command, never file access). |
