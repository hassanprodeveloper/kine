# 08 — LLM layer: pluggable backends + Claude Code CLI (V1)

All LLM work (idea, script, scene extraction, shot split, prompts, reviews) goes through a **pluggable backend layer**. V1 builds exactly one backend, **`claude-cli`**: the creator's own Claude subscription through their installed Claude Code CLI, so LLM work costs them their flat plan instead of per-token API billing (DL-21). Other backends (Anthropic API key, Codex CLI, OpenAI-compatible APIs, local models on the user's hardware) plug in later without touching steps, canvas, schema or engine.

## LLM backend layer

```mermaid
flowchart LR
  subgraph Engine["core/llm"]
    Steps["Step definitions<br/>(backend-agnostic)"] --> Runner["Step runner<br/>llm_run, retries, zod validation,<br/>node states, concurrency"]
    Runner --> IF{{LlmBackend interface}}
    Reg[Backend registry] --> IF
  end
  IF --> CC["claude-cli<br/>V1 · user's subscription"]
  IF -.-> AA["anthropic-api<br/>planned · API key"]
  IF -.-> CX["codex-cli<br/>planned"]
  IF -.-> OA["openai-compatible<br/>planned · OpenAI/Gemini/OpenRouter"]
  IF -.-> LO["local<br/>planned · Ollama / LM Studio / llama.cpp"]
```

### Responsibilities

| Layer | Owns | Never |
|---|---|---|
| Step definition (`core/llm/steps/*`) | input/output zod schemas, instructions, context builder (§9), requirements (`vision`, `files`), effort hint, post-validation | knows which backend runs it; contains CLI flags or vendor names |
| Step runner (`core/llm/runner.ts`) | `llm_run` rows, node state changes, invalid-output retry (once), zod validation, error → pause/interrupt mapping, concurrency, timeouts, run logs | spawns processes or calls vendor HTTP |
| Backend (`core/llm/backends/<id>/`) | detection, auth check, invocation (process or HTTP), stream parsing, mapping to `LlmResult`, vendor error → generic `llm_*` code, its settings schema | touches the DB, nodes or domain entities |

### Interface (spec, not code)

```ts
type LlmBackendId = 'claude-cli' | 'anthropic-api' | 'codex-cli' | 'openai-compatible' | 'local' | string

interface LlmBackend {
  id: LlmBackendId
  displayName: string                        // shown in UI; only vendor-specific copy allowed
  auth: 'cli-login' | 'api-key' | 'none'
  settingsSchema: ZodSchema                  // renders the backend's Settings form (like model manifests)
  capabilities(): Promise<LlmCapabilities>
  detect(): Promise<BackendStatus>           // installed / reachable, version
  checkAuth(): Promise<BackendStatus>        // signed_in | signed_out | limited | not_required
  test(): Promise<BackendStatus>             // minimal real call, only on user action
  run(req: LlmRequest, ctx: { signal: AbortSignal, onProgress(p: LlmProgress): void, onUsageLimits?(u: LlmUsageLimits): void }): Promise<LlmResult>   // DL-81
  continue?(session: string, message: string, ctx): Promise<LlmResult>   // only if capabilities.sessions
  paths?: { resume?: boolean; images?: boolean }   // implementation markers: run() honours LlmRequest.resume / delivers image attachments (18 §5); required by contextMode 'session' / vision
  mapError(err: unknown): KineError          // → generic llm_* codes, with `backend`
}

LlmCapabilities = {
  structuredOutput: 'native-schema' | 'json-mode' | 'prompt-only'
  vision: boolean                            // can look at images (draft review, sheets)
  fileAccess: 'tool-read' | 'inline-only'    // reads project files itself, or needs attachments inlined
  sessions: boolean, streaming: boolean
  contextMode: 'session' | 'replay'          // DL-135: one warm session per film, or the pack replayed per step (18 §4); built (FB2-T03)
  effortLevels?: string[], models: string[] | 'free-text', modelLabels?: Record<string,string>  // display name per model id (from the manifest)
  maxInputTokens?: number
  usage: 'tokens' | 'cost-estimate' | 'none'
}

LlmRequest = { stepId, runId, sessionId, resume? /* follow-up turn of the film session: continue session `resume` instead of starting `sessionId`; built, FB2-T03 */, system: string /* step instructions */, user: string,
               skills?: { name, body }[] /* ordered, resolved by core/skills (11 §5; enabled and existing only); the backend decides how the CLI gets them; the runner records name + sha256 of the body in llm_run.skills_json */,
               attachments: { relPath, mime, purpose }[], outputSchema: JSONSchema, effort?, model?, fromFilm? /* model and effort are the film brain's (18 §2); backend settings do not override them */,
               workingDir /* project root, read-only */, timeoutMs, maxTurns? }

LlmResult = { output: unknown /* validated by runner */, text?: string, session?: string,
              usage?: object, costEstimateUsd?: number,
              tokens?: { input, output, cacheRead, cacheWrite } /* non-negative integers; absent when the backend reports none (18 §4.6) */,
              cacheLifetimeMs?: number /* how long the backend keeps its prompt cache warm */, backendVersion: string, model?: string }
```

### Capability matching

| Capability | Runner behaviour |
|---|---|
| `structuredOutput` | `native-schema` → schema passed to backend; `json-mode` / `prompt-only` → runner appends the schema to the system text. **zod validation is always done by the runner.** |
| `vision = false` | Steps with `requires.vision` (`take.review`, image-aware `shot.writePrompts`, `preflight.check` with frames) are unavailable; UI shows "Not supported by <backend>"; code `llm_capability_missing`. |
| `fileAccess = 'inline-only'` | Backend inlines attachments (images base64, text) itself; steps always pass project-relative paths. |
| `sessions = false` | Invalid-output retry = fresh run with issues appended instead of `continue`. |
| `streaming = false` | No `llm.progress`; node shows indeterminate progress. |

### Selection, settings, credentials

| Item | Decision |
|---|---|
| Default backend | `app.db.settings.llm.default` = `claude-cli` (only registered backend in V1). `llm.setDefault` and `llm.updateSettings` are not built (PLAN Open item, A-V17-1). A film's backend comes from its brain (DL-134, DL-136, [18](18-film-brain.md) §2, §5); `llm.default` serves `studio`/`app` scope and new films. Per-film resolution built (FB3-T02a). |
| Per-step override | Field `llm.stepOverrides` reserved in schema; hidden in V1 UI. |
| Settings | Per backend namespace `llm.<id>.*`, form rendered from `settingsSchema`. claude-cli: path, model, effort, inheritUserConfig, configDir (§3–§4). No `inheritAuthEnv` (DL-28). |
| Credentials | API-key backends (future) store keys in the SecretVault as `credentials(provider='llm:<id>')`, same rules as media provider keys ([12](12-security.md)). claude-cli stores none. |
| Onboarding | Step 2 is "AI writing assistant": a card per registered backend. V1 shows one card, **Claude Code CLI — uses your Claude subscription (recommended)**. |
| Status event | `llm.status` carries `backend` ([03](03-api-contract.md)). |
| Errors | Generic codes `llm_not_installed`, `llm_signed_out`, `llm_limit`, `llm_credit`, `llm_invalid_output`, `llm_failed`, `llm_timeout`, `llm_incompatible`, `llm_capability_missing`, each with `backend` ([09](09-offline-errors.md#error-taxonomy)). |

### Demo backend (`demo`, DL-108)

Backend id `demo` is registered only when `app.mode = 'demo'`. It needs no CLI, no sign-in and no credentials, makes no network request, and returns deterministic output derived from the step input (same input, same output), validated against the step's output schema. It does not appear in the onboarding backend cards of live mode ([14](14-testing.md#demo-mode-dl-108)).

### Backend roadmap

| Backend | Auth | Purpose | Status |
|---|---|---|---|
| `claude-cli` | User's Claude subscription via their own CLI | Creators' budgets: flat plan, no per-token API bill | **V1 — the only backend built** |
| `anthropic-api` | API key (vault) | Optional for users who prefer API billing. **Out of V1** (DL-28): no API-key route in V1, not even through the CLI. | Designed, post-V1 |
| `codex-cli` | User's own Codex CLI login | Same subscription-through-CLI model, other vendor | Post-V1; flags UNVERIFIED |
| `openai-compatible` | API key + base URL | OpenAI, Gemini, OpenRouter, self-hosted gateways | Post-V1 |
| `local` | none | Models on the user's own hardware (Ollama, LM Studio, llama.cpp); private/offline | Post-V1; vision and structured output depend on the model |
| `acp` | the agent's own login | One generic backend for CLI agents that speak the Agent Client Protocol (Gemini CLI, Droid, OpenCode, Antigravity and similar), with a small launch spec per agent (DL-136) | Post-V1; transport and resume VERIFIED, no structured-output field so `prompt-only`, per-turn usage Draft ([18](18-film-brain.md) §5; decision: deferred, `docs/film-brain/DECISIONS.md` FB3-T04) |

### Rules that keep it pluggable (enforced)

| Rule | Enforcement |
|---|---|
| Only `core/llm/backends/<id>/` may spawn a vendor CLI or call a vendor LLM API | dependency-cruiser rule in CI |
| Steps, runner, schema, renderer contain no vendor flags or vendor names (except backend `displayName`/messages) | lint rule (restricted strings) + review |
| Every backend passes the same **backend conformance suite** (fake transport; success, invalid→valid, auth missing, limit, timeout, cancel, capability missing) | [14](14-testing.md) |
| Adding a backend = new folder + registry entry + settings schema + conformance fixtures; no change to steps, events, canvas or DB schema | review checklist |
| A declared capability without its implementation fails registration (`checkCapabilities`: sessions needs `continue`, contextMode `session` needs `paths.resume`, vision needs `paths.images`); runs at engine start | unit test + conformance case |
| Removing/disabling a backend leaves steps intact; nodes using an unavailable backend pause with `llm_not_installed` | unit test |

§7–§11 (steps, film context, context assembly, draft review, logging) are **backend-agnostic**. §1–§6 describe the `claude-cli` backend.

# Claude Code CLI backend (`claude-cli`, V1 default)

Kine runs the user's **own, unmodified** `claude` CLI exactly as they installed and signed it in (DL-01, DL-21). Kine has no Anthropic login, no API-key field in V1, never stores, reads or adds any token (it strips every inherited auth-overriding env var, §3, DL-28), never reads credential files, session files or keychain entries. Code: `core/src/llm/backends/claude-cli/`.

Capabilities declared: `structuredOutput: native-schema` (`--json-schema`), `vision: true` (Read tool on images: PNG, JPEG, GIF, WebP returned "as visual content", large images downscaled, files >128 MB refused, https://code.claude.com/docs/en/tools-reference, docs 2026-11-28; vision limits ≤8000×8000 px, ≤10 MB per image, https://platform.claude.com/docs/en/build-with-claude/vision, `docs/research/2026-11-28/Q-3-3.md`), `fileAccess: tool-read`, `sessions: true`, `streaming: true`, effort levels `low…max`, `usage: cost-estimate` (CLI's client-side `total_cost_usd`).

Sources (checked 2026-11-27, local CLI `2.1.330`):
CLI reference https://code.claude.com/docs/en/cli-reference.md · Headless https://code.claude.com/docs/en/headless.md · Permissions https://code.claude.com/docs/en/permissions.md · Auth https://code.claude.com/docs/en/authentication.md · Errors https://code.claude.com/docs/en/errors.md · Setup https://code.claude.com/docs/en/setup.md · Tools https://code.claude.com/docs/en/tools-reference.md

## 1. Detection (`llm.detect`)

GUI apps on macOS do not inherit the shell `PATH`, so a plain `spawn('claude')` fails for most users.

| Order | Source | macOS | Windows |
|---|---|---|---|
| 1 | User override (`llm.setPath`, `app.db.settings.cliPath`) | absolute path | absolute path |
| 2 | Login shell | `$SHELL -ilc 'command -v claude'` (timeout 5 s, stdout last line) | — |
| 3 | `where` | — | `where.exe claude` |
| 4 | Known locations | `~/.local/bin/claude`, `/opt/homebrew/bin/claude`, `/usr/local/bin/claude`, `$(npm prefix -g)/bin/claude` | `%USERPROFILE%\.local\bin\claude.exe`, `%APPDATA%\npm\claude.cmd` (detect + auth only; LLM steps need `claude.exe`, DL-39) |

Then `claude --version` → parse `^(\d+\.\d+\.\d+)`. Result cached in `app.db.settings` and emitted as `llm.status` (app stream).

| Version rule | Decision |
|---|---|
| Minimum | **2.1.330** (set 2026-11-27, `docs/spikes/S2.md`). Basis: the only version tested; S2.1 (detect, `--help`), S2.2 (`auth status`, signed-in and signed-out ping), S2.3 (the §4 flag set incl. `--json-schema` + stream-json, write denial, key stripping) and S2.4 (13 extraction runs) passed on it. S2.5 (image review) and S2.7 (`--resume`, `-p` with `CLAUDE_CONFIG_DIR`) were **NOT RUN** (owner skipped live runs, Q-S-17), so the minimum is provisional: a later run on 2.1.330 that fails there raises it or changes the spec. Anything older than 2.1.330 is **UNVERIFIED** (never run); documented notes only: `auth status` `configDirectory` 2.1.268+, `loginExpiresAt` 2.1.318+, `-p` defaults to Manual mode from 2.1.302, `--json-schema` invalid-schema handling 2.1.205. Below minimum → status `outdated`, LLM steps off, "Update Claude Code" hint. |
| Per-flag introduction versions | **UNVERIFIED** for `--safe-mode`, `--json-schema`, `--tools` (only "present in 2.1.330" is verified: 14 of the 15 §4 flags are listed in `claude --help` 2.1.330, the 15th `--max-turns` is accepted though unlisted; `docs/spikes/S2.md` S2.1/S2.3, fixtures `help-2.1.330.txt`, `missing-flags-2.1.330.json`). Known: `--restricted` 2.1.248+, `--permission-prompts` 2.1.259+, `auth status` `configDirectory` 2.1.268+, `loginExpiresAt` 2.1.318+, `--effort ultracode` 2.1.203+ (https://code.claude.com/docs/en/cli-reference.md, `docs/research/2026-11-27/Q-S-6.md`). |
| Capability probe | On each detect, run `claude --help` once and check the flag list contains every flag in §4; missing flag → `outdated`. **Measured 2026-11-27 (S2.1, S2.2, S2.3):** `--max-turns` is absent from `claude --help` 2.1.330 yet accepted (runs with `--max-turns 1` and `3` exit 0), `--append-system-prompt-file` appears only as the shorthand `--append-system-prompt[-file]`, `--disallowedTools` as `--disallowedTools, --disallowed-tools`. How the probe treats such flags is a proposal for the parent (`docs/spikes/S2.md` "Proposed spec deltas (parent)"), not decided here. |
| Probe rules (P10-e, parent ruling 2026-11-28) | Parse `claude --help` expanding `--x[-file]` shorthands (`--append-system-prompt[-file]` ⇒ both names) and comma aliases (`--disallowedTools, --disallowed-tools`); `--max-turns` is **excluded** from the help check (accepted on 2.1.330, absent from help); below the 2.1.330 minimum → `outdated` regardless. `--bare` (headless docs) is a watch item only: no heuristic; a failing Test ping surfaces the raw `result`/stderr text. |

## 2. Auth check (no credential reads)

```mermaid
flowchart TD
  A[llm.detect ok] --> B["claude auth status (JSON)"]
  B -->|exit 0| C[signed_in · record authMethod, loginExpiresAt]
  B -->|exit 1| D[signed_out]
  C --> E{"Test pressed?"}
  E -->|yes| F["claude -p 'Reply with OK' --output-format stream-json --verbose --tools '' --max-turns 1 (init.apiKeySource must be none, DL-28)"]
  F -->|result ok| G[green check]
  F -->|limit text| H[limited · resetAt]
  D --> I["llm.openLogin → user signs in via Anthropic's flow → Recheck"]
```

| Rule | Decision |
|---|---|
| What Kine runs | `claude auth status` — JSON by default, exit 0 signed in / 1 not, fields `authMethod` (`none`, `claude.ai`, `oauth_token`, `api_key`, `api_key_helper`, `third_party`), `loginExpiresAt` (2.1.318+). https://code.claude.com/docs/en/cli-reference.md |
| What Kine stores | `authMethod`, `loginExpiresAt` only. The CLI reads its own state; Kine reads stdout and exit code. Never opens `~/.claude/*`, `.credentials.json` or the keychain item. |
| Login expiry | `loginExpiresAt` < 10 days → Settings checklist warning. |
| Signed out | `llm.openLogin`: macOS writes a temp `.command` file containing `claude` and runs `open -a Terminal <file>`; Windows runs `cmd /c start cmd /k claude`. The user completes Anthropic's own `/login` flow. Then "Recheck". |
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
| Strip auth overrides (always, DL-28) | **Delete** (never blank: an empty value can still occupy its precedence slot) from the child env every variable the official docs list as selecting or replacing the CLI's credentials (`docs/research/2026-11-28/Q-1-78.md`, https://code.claude.com/docs/en/authentication.md, https://code.claude.com/docs/en/env-vars.md, checked 2026-11-28): ranked above the subscription login — `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`, `CLAUDE_CODE_USE_FOUNDRY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_PROFILE`, federation `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_ORGANIZATION_ID` and the WIF variables `ANTHROPIC_IDENTITY_TOKEN_FILE`, `ANTHROPIC_IDENTITY_TOKEN`, `ANTHROPIC_SERVICE_ACCOUNT_ID`, `ANTHROPIC_WORKSPACE_ID`; provider selection/credentials/endpoints — `CLAUDE_CODE_USE_MANTLE`, `CLAUDE_CODE_USE_ANTHROPIC_AWS`, `CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_CUSTOM_HEADERS`, `ANTHROPIC_BEDROCK_BASE_URL`, `ANTHROPIC_BEDROCK_MANTLE_BASE_URL`, `ANTHROPIC_VERTEX_BASE_URL`, `ANTHROPIC_VERTEX_PROJECT_ID`, `ANTHROPIC_FOUNDRY_BASE_URL`, `ANTHROPIC_FOUNDRY_RESOURCE`, `ANTHROPIC_FOUNDRY_API_KEY`, `ANTHROPIC_FOUNDRY_AUTH_TOKEN`, `ANTHROPIC_AWS_API_KEY`, `ANTHROPIC_AWS_BASE_URL`, `ANTHROPIC_AWS_WORKSPACE_ID`, `ANTHROPIC_GOOGLE_CLOUD_BASE_URL`, `ANTHROPIC_GOOGLE_CLOUD_PROJECT`, `ANTHROPIC_GOOGLE_CLOUD_WORKSPACE_ID`, `AWS_BEARER_TOKEN_BEDROCK`, `CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST`, `CLAUDE_CODE_SKIP_BEDROCK_AUTH`, `CLAUDE_CODE_SKIP_VERTEX_AUTH`, `CLAUDE_CODE_SKIP_FOUNDRY_AUTH`, `CLAUDE_CODE_SKIP_MANTLE_AUTH`, `CLAUDE_CODE_SKIP_ANTHROPIC_AWS_AUTH`, `CLAUDE_CODE_SKIP_ANTHROPIC_GOOGLE_CLOUD_AUTH`; client certs and helpers — `CLAUDE_CODE_CLIENT_CERT`, `CLAUDE_CODE_CLIENT_KEY`, `CLAUDE_CODE_CLIENT_KEY_PASSPHRASE`, `CLAUDE_CODE_API_KEY_HELPER_TTL_MS`, `CLAUDE_CODE_OAUTH_REFRESH_TOKEN`, `CLAUDE_CODE_OAUTH_SCOPES`, `CLAUDE_CODE_SIMPLE` (bare mode skips OAuth/keychain); `ANTHROPIC_CONFIG_DIR` (WIF reference only, UNVERIFIED for Claude Code). `CLAUDE_CONFIG_DIR` is not stripped (it selects a login, same method; Kine sets it only from `configDir`). Match names case-insensitively on Windows. Not strippable by env: the `apiKeyHelper` setting and an active `oidc_federation` profile — the Test ping's `init.apiKeySource ≠ none` check is the backstop (open item C-11). These rank above (or replace) the CLI's own signed-in login (https://code.claude.com/docs/en/authentication.md, `docs/research/2026-11-27/Q-S-6.md`); in `-p` an `ANTHROPIC_API_KEY` is always used when present, so a stray shell key would silently move the user to pay-as-you-go. Kine uses only the CLI's own login. |
| No opt-out (DL-28) | The former `claude.inheritAuthEnv` setting is removed in V1; the Anthropic API path is out of V1. |
| Self-check | The Test ping reads `system/init.apiKeySource`; any value other than `none` fails the ping with "Claude CLI is using an API key, not your subscription login" (field seen in S2.3 `strip-key.json`). |
| Same env everywhere | `auth status`, the Test ping and every step run with the **same** computed env, so the status shown matches what steps use. |
| Config dir | Default: the CLI's own default config dir (the user's existing login, no extra prompt — DL-01). Kine does **not** create per-account config dirs. Advanced setting `claude.configDir` (default empty) passes `CLAUDE_CONFIG_DIR` through for users who keep several Claude logins; Kine never reads that folder. `auth status` reports `configDirectory` (https://code.claude.com/docs/en/cli-reference.md); the env var is documented and the macOS Keychain entry is keyed to that directory (https://code.claude.com/docs/en/authentication.md, `docs/research/2026-11-27/Q-S-6.md`). VERIFIED 2026-11-27 (S2.2): `auth status` under an empty `CLAUDE_CONFIG_DIR` reports signed out with `configDirectory` = that dir (a different dir is a different login). Passthrough into a `-p` run: **UNVERIFIED, NOT RUN** (S2.7, Q-S-17). |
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
| `--session-id <uuid>` | Kine generates the session UUID before spawn (must be a valid UUID, not a ULID), stores it on `llm_run.session_id` → known even if the process dies | local help 2.1.330 · https://code.claude.com/docs/en/cli-reference.md (documented) |
| `--resume <session-id>` | Follow-up turn in the same session — used for the **invalid-output retry** (§5), so the retry sends just the validation errors instead of re-sending context, and for film session turns (18 §4) when warm mode is on: `LlmRequest.resume` (built, FB2-T03) continues that session with the turn's own `--json-schema`, `--model`, `--effort` and the same system file; an unknown id maps to `llm_failed`, `providerCode: 'session_missing'`, retryable | https://code.claude.com/docs/en/headless.md |
| `--json-schema` | Validated object in `structured_output` of the `result` message; `format` not enforced. With `--output-format stream-json` it works: `structured_output` arrives in the `result` event, VERIFIED 2026-11-27 on 2.1.330 (S2.3 read-schema, 1 run, `fixtures/read-schema-events.json`; S2.4, 13 runs). Schema dialect: draft-07 (DL-67). Not verified: invalid-output behaviour, `error_max_structured_output_retries`, schema + stream-json in a resumed turn. The `json` fallback (C-6) is not needed. | https://code.claude.com/docs/en/cli-reference.md |
| `--tools "Read,Glob,Grep"` / `--tools ""` | Restrict built-ins; Glob/Grep listed explicitly (not in macOS default set) | same |
| `--disallowedTools` | Belt and braces: removes write/exec/web/agent tools and all MCP tools even if a default changes | same |
| `--permission-mode dontAsk` | Anything that would prompt is denied; reads in working dirs still run. VERIFIED 2026-11-27 (S2.3 write-denied probe 2.1.330): an available `Write` call is denied (`permission_denials` entry, tool_result "…running in don't ask mode", no file created), so `--tools`, `dontAsk` and `--disallowedTools` are independent barriers. With the §4 argv no write/exec tool is in `init.tools` (`Glob, Grep, Read, StructuredOutput`). Since 2.1.302 `-p` defaults to Manual mode, so the flag is required. | https://code.claude.com/docs/en/permissions.md · https://code.claude.com/docs/en/headless.md |
| `--safe-mode` | Ignores the user's CLAUDE.md, skills, plugins, hooks, MCP servers, custom agents; auth/model/tools work normally | https://code.claude.com/docs/en/cli-reference.md |
| `--strict-mcp-config` (no `--mcp-config`) | No MCP servers load (also covers a CLI without `--safe-mode`; "none given → none" INFERRED) | same |
| `--max-turns` | Bound agent loop. Accepted by 2.1.330 although absent from `--help` (S2.1–S2.3, VERIFIED 2026-11-27) | same |
| `--append-system-prompt-file` | Step instructions appended to the default system prompt (plus, for a run with skills, the skill bodies, 11 §5) | same |
| `--add-dir <tmp>/run-<runId>` + `Skill` in `--tools` | **Not used in V1.** VERIFIED FAIL 2026-12-02 (S6-T23, CLI 2.1.333): skills in the folder's `.claude/skills/` do not load under `--safe-mode`. Runs with skills use the fallback of 11 §5 (skill bodies appended to `--append-system-prompt-file`). Without `--safe-mode` the route works and `Skill` must be in `--tools` (`docs/spikes/S6-skills.md`) | https://code.claude.com/docs/en/skills |
| `--model` | Film steps: the film brain (18 §2); other steps: the setting, else the step default (alias or full name) | local help |
| `--effort` | `low`\|`medium`\|`high`\|`xhigh`\|`max`; film steps: the film brain (18 §2); other steps: the setting, else the step default (§7). Documented, and the docs add `ultracode` (2.1.203+); available levels depend on the model. `low` (S2.3) and `high` (S2.4) accepted live on 2.1.330; `medium` and the others NOT RUN (S2.5 dry-run only) | local help 2.1.330 · https://code.claude.com/docs/en/cli-reference.md |

**User config (opt-in):** Settings → Claude CLI → Advanced "Use my Claude Code config (CLAUDE.md, skills, hooks, MCP servers)" (`claude.inheritUserConfig`, default **off**). When on, `--safe-mode` and `--strict-mcp-config` are dropped; `--tools`, `--disallowedTools` and `dontAsk` stay, so Kine runs remain read-only.

**Sessions:** sessions are persisted by the CLI under the user's config dir (no `--no-session-persistence`, so `--resume` works). They appear in `claude --resume` lists for the project folder. Kine never reads session files; it only passes IDs.

**Watch item:** the headless docs say `--bare` will become the default for `-p` in a future release; that would block subscription login. Proposed handling (detecting it in the probe or Test ping) is in `docs/spikes/S2.md` "Proposed spec deltas (parent)", not applied.

**Not used:** `--bare` (blocks subscription login), `--dangerously-skip-permissions`, `--add-dir` (cwd is the project; per-run skills do not load under `--safe-mode`, see above), `--continue`, `--permission-prompt-tool` / `--mcp-config` with Kine's own MCP tools (see below).

**Declined for V1 — Kine MCP server for approvals/tools:** routing approvals through a Kine MCP tool (`--permission-prompt-tool`) and exposing Kine tools via `--mcp-config` is not needed: every step is read-only and `dontAsk` denies everything else, so there is nothing to approve; context is assembled by the engine (§9). It adds a process and protocol surface for no V1 gain. Kept as open item C-7 (useful later for agentic steps such as "fetch the sheet you need").

**Read-only guarantee:** no `Write`, `Edit`, `Bash`, `WebFetch` tools are in the tool list; `dontAsk` denies any call that would need approval; cwd is the project root, so `Read` cannot reach outside it without a prompt (denied). Kine never relies on Claude writing files — outputs come back as JSON and the engine writes them.

## 5. Result parsing

Stream handling: read stdout line by line; each line is one JSON event. `init` → record model/tools; assistant/tool events → volatile `llm.progress` (phase only, no content to the renderer) and appended to `context/runs/<runId>/events.ndjson`; the final `type: "result"` event is parsed as below. Non-JSON lines → stderr log. The `result` event is not guaranteed to be last: a further `system/session_state_changed` followed it in the recorded run, so find it by `type` (VERIFIED 2026-11-27, S2.3, `fixtures/read-schema-events.json`, `fixtures/stream/schema-stream.ndjson`). The first event is `type:"system", subtype:"init"` (tools incl. `StructuredOutput`, `session_id`, `apiKeySource`: `none` under subscription login, `ANTHROPIC_API_KEY` when an unstripped key is present). Other event shapes: one recorded sample (2.1.330); the resume-retry fixture is NOT RUN.

| Field | Use | Status |
|---|---|---|
| `type` = `result` | sanity | VERIFIED |
| `subtype` | `success`, `error_during_execution`, `error_max_budget_usd`, `error_max_structured_output_retries`, `error_max_turns` (documented, https://code.claude.com/docs/en/headless.md). Not observed locally (no error subtype seen). Observed: a signed-out run has `subtype:"success"` with `is_error:true` (S2.2) | VERIFIED (docs) / success only observed |
| `is_error` | error flag (can be true with `success`: signed-out ping, 2026-11-27, S2.2) | VERIFIED |
| `result` | text; success arm only (signed-out run: `Not logged in · Please run /login`). `error_*` subtypes carry no `result`: read `errors: string[]` (documented, `docs/research/2026-11-27/Q-S-6.md`; not seen locally) | VERIFIED / `errors[]` docs only |
| `structured_output` | step payload; absent if invalid | VERIFIED |
| `session_id` | stored on `llm_run` | VERIFIED |
| `total_cost_usd` | stored as `cost_estimate_usd`, labelled "CLI estimate" (client-side, not billing) | VERIFIED |
| `usage`, `modelUsage` | stored in run folder | VERIFIED |
| `usage.input_tokens`, `usage.output_tokens`, `usage.cache_read_input_tokens`, `usage.cache_creation_input_tokens` | `LlmResult.tokens` `input`, `output`, `cacheRead`, `cacheWrite`; `tokens` only when all four are numbers (a missing field gives none, never a 0); stored on `llm_run` as reported (per run or cumulative on a resumed run is UNVERIFIED, UV-FB-3) | VERIFIED (2.1.330, `fixtures/schema-stream.ndjson`) |
| `usage.cache_creation.ephemeral_1h_input_tokens` / `ephemeral_5m_input_tokens` | `LlmResult.cacheLifetimeMs` = 3600000 when the 1h count is > 0, else 300000 when the 5m count is > 0, else absent | VERIFIED (1h seen in the fixture; 5m is the documented default, RF/ A2) |
| `type` = `rate_limit_event` | a line before the result: `rate_limit_info` → `LlmUsageLimits` through `ctx.onUsageLimits` (DL-81). `status`, `resetsAt`, `utilization` documented (SDK `SDKRateLimitEvent`); `rateLimitType`, `unifiedWindows.{five_hour,seven_day}` observed on 2.1.333 only | VERIFIED (docs + local spike) / UNVERIFIED (unifiedWindows) |
| `num_turns`, `duration_ms` | present on every success run seen (S2.2–S2.4); also `terminal_reason`, `stop_reason`, `permission_denials`. `num_turns` is 2 for a text step (one turn is the `StructuredOutput` call) and 3 for a one-`Read` step | VERIFIED 2026-11-27 |

Validation: zod schema (same source as `--json-schema`, via `z.toJSONSchema` with `target: "draft-7"`, root `$schema` dropped by the backend, DL-67). Missing or invalid → **retry once** as a follow-up turn: `--resume <session-id>` with a user message containing only the zod issues ("Your previous output failed validation: …; return the corrected object"). If resume fails (session missing), fall back to a fresh run with the issues appended. Second failure → node `failed`, code `llm_invalid_output`.

## 6. Errors and process management

| Signal | Detection | Action |
|---|---|---|
| Signed out | exit ≠ 0 / `result` contains `Not logged in` | `llm.status=signed_out`; pause all LLM nodes (`paused`, `llm_signed_out`); generation of written prompts continues |
| Login expired | `authentication_failed` / `OAuth session expired` | same as signed out |
| Usage limit | `You've hit your (session\|weekly\|Opus\|Sonnet) limit · resets <time>` | parse reset time → `llm.status=limited, resetAt`; LLM nodes `paused` until reset or Recheck |
| Credit balance | `Credit balance is too low` | `paused`, `llm_credit` (should not occur in V1: API-key auth is stripped, DL-28; kept as a mapping) |
| Rate limit 429 | CLI retries itself (`Retrying in Ns`) | none; final failure → `failed`, retryable |
| Network loss mid-run | process error + connectivity monitor offline | node `interrupted` ("Interrupted: connection lost"); **never auto-retried** (PRD) |
| Invalid flag | stderr before run | `llm_incompatible` → status `outdated` |
| Timeout | per-step timer | SIGTERM → `failed`, `llm_timeout`, retryable |

Detection keying (P10-g, parent ruling 2026-11-28): (1) find the `result` event by `type`, not position; (2) never key on `subtype` (signed-out has `subtype:"success"`); (3) text = `result` (success arm) or `errors[]` joined (`error_*` subtypes); (4) marker texts first (rows above); (5) otherwise `is_error:true` or exit ≠ 0 → `llm_failed` (retryable) with the text kept in `error_json`; (6) exit 143 or Kine's timer → `llm_timeout`.

Exit codes, measured 2026-11-27 on 2.1.330 (S2.2, S2.3; `fixtures/auth-status-signed-out.json`, `ping-signed-out.json`, `strip-key.json`): signed out → `claude -p` exits **1** with one JSON `result` on stdout (`is_error:true`, `subtype:"success"`, `result` `Not logged in · Please run /login`, `terminal_reason:"api_error"`, `total_cost_usd` 0, stderr empty); `claude auth status` exits 1 with `loggedIn:false`, `authMethod:"none"`; an invalid API key also exits 1 with `is_error:true` (`Invalid API key · Fix external API key`). Success exits 0. The markers `authentication_failed` / `OAuth session expired` (expired login), the usage-limit and credit texts, and exit codes for timeout and invalid flag are **UNVERIFIED, NOT OBSERVED** (an expired login is not simulable without touching credentials). Documented: SIGTERM → exit 143 (https://code.claude.com/docs/en/headless.md).

| Process rule | Decision |
|---|---|
| Concurrency | 2 concurrent `claude` processes (setting 1–4); FIFO per project, script order |
| Timeouts | text steps 180 s; `script.write` **900 s** (DL-27); extract **per chunk** and split 300 s; image review 240 s |
| Long scripts (DL-27) | `script.extract` pre-splits the script deterministically on scene headings (`INT.`/`EXT.`) into chunks of at most **25 scenes**; scripts up to ~30 scenes stay one call. Chunks run through the queue above in script order. Merge in code: scenes concatenated and renumbered by order; subjects de-duplicated by case-insensitive name, `firstSceneNumber` = minimum; `missing[]` **recomputed in code** from null fields, never taken from the model. Basis: S2.4 (~7 s per scene, 754 s p50 for 120 scenes). Cross-chunk merging: verified by unit tests, no live chunked run yet. **Sequences (V5, DL-121):** each chunk returns its own `sequences[]`; the merge keeps them in chunk order, joins a sequence whose first title and `actLabel` equal the previous chunk's last into one, and recomputes `sceneNumbers` from the renumbered scenes. A scene listed in no sequence joins the sequence of the scene before it (the first when none). |
| `script.write` length (DL-27) | One call, no target-length cap; the instruction asks for about one page per minute of target length. |
| Cancel / quit | SIGTERM, 5 s grace, SIGKILL; Windows `taskkill /pid <pid> /T /F` (tree) |
| Orphans | PIDs recorded on `llm_run`; on engine start, kill any recorded live PIDs, mark runs `interrupted` |

**Concurrency setting (V14-T09, PL-22).** App setting `llm.concurrency`, integer 1–4, default 2 (DL-27 unchanged at the default); the runner reads it on every grant, and Settings offers it as "Script steps at once". Higher values wait for a documented Claude CLI bound (Q-V14-7).

## 7. Steps (backend-agnostic)

`film.writeGuide` (DL-97, scope film): input brief + preset fragments + current guide → `{markdown}`; `postValidate` six headings, ≤ 800 words; no tools, max 3 turns, effort `medium`; failure keeps the template guide.

Step definitions declare `requires.files` / `requires.vision`; the **Tools** and **Effort** columns below are the `claude-cli` mapping (`--tools`, `--effort`). Other backends map the same requirements their own way.

**Context modes (DL-135, [18](18-film-brain.md) §4):** in `replay` mode (the default until the warm-mode gate, 18 §4.7) every step starts a **fresh session** (`--session-id`) and only the invalid-output retry resumes; in `session` mode `film`-scope text steps share the film's one warm session, while independent checks, `runChunks` and `studio`/`app` steps still start fresh. Either way the context is assembled, not dumped (§9). Effort defaults are starting points. Measured 2026-11-27 (S2.4, 13 runs, denominators 5/5, 5/5, 3/5 of the planned 15; runs 4–5 at 120 min NOT RUN): `script.extract` at `--tools ""`, max turns 3, effort `high` returned a valid object first try in 13/13 runs with no invented names, locations or attributes; `num_turns` 2; latency about 36 s / 212 s / 755 s for 5 / 30 / 120 scenes (about 7 s per scene); `missing[]` was inconsistent with the null fields in 1 of 13 runs; chunking and code-computed `missing[]` adopted by DL-27 (§6). Other steps: not measured.

| Step | Trigger | Tools | Max turns | Effort | Output (summary) |
|---|---|---|---|---|---|
| `idea.expand` | Idea node | none | 3 | medium | `{logline, synopsis, acts[{name, summary}]}` |
| `script.write` | Idea → Script (command `script.generate`, V14-T05; each run adds a `generated` script version) | none | 3 | high | `{title, markdown}` |
| `script.extract` | `script.approve` | none | 3 | high | `{sequences[], scenes[], subjects[]}` (below; sequences DL-106) |
| `scene.splitShots` | "Generate videos" (`scene.generateVideos`, Shots node created) | none | 3 | high | `{shots[{order, durationSec, prompt}]}` (S2-T13; the example below is the fuller target schema); the input carries `maxDurationSec` from the manifests (A-15) and a longer shot fails validation; when the scene has a bible the input also carries `constants` = `sceneConstantsBlock(bible)` and the context repeats it verbatim (V6-T11); the shot text goes into `spec_json` only, never `prompt_override` (A-V17-9) |
| `sheet.writePrompt` | `sheet.writePrompt` command (S4-T03, W12): Claude writes the sheet prompt of a new variant | none (images attached; vision) | 3 | medium | `{prompt}`; the input carries the subject's locked variants (auto-attached), picked references, skills and the per-type output wording (location asks 16:9 when the manifest has a `size` param) |
| `studio.refinePrompt` | Studio submit with Refine with Claude on (S5-T05, H8, 16 §7) | none | 3 | medium | `{prompt, negativePrompt?, charCount, notes?}`; 60 s timeout; the input carries the model capability card, options and reference kinds/roles; `postValidate` rejects a prompt over `promptMaxChars`; on timeout, invalid output, failure or an unavailable backend the raw prompt is sent and the card shows the note |
| `scene.edit` | `scene.editWithClaude` command (S4-T05, W18/R2): Claude edits one unapproved scene at the user's request | none | 3 | medium | `{reply, slugline?, summary?, locationSubjectId?, characters?}` (absent = keep; ids only from the input's subject and look list, checked by `postValidate`); the run is recorded on the scenes node; the command applies it and stores the replaced values for Undo |
| `shot.writePrompts` | per scene, batch; DL-131: optionally only the listed `shotIds` (the scene's other shots are sent read-only as `context`) | Read,Glob,Grep | 6 | high | `{shots[{shotId, spec: ShotSpec}]}` |
| `shot.fixIssues` | DL-131: Fix / Fix all in the shot inspector's Issues section, on press only | none | 3 | medium | `{spec: partial ShotSpec (only the changed fields), overrideProposal?: string, unresolved[{message, reason}]}`; `postValidate` rejects `durationSec`, `references`, an unknown dialogue speaker, a prompt over the manifest's `promptMaxChars`, and any field no issue names |
| ~~`prompt.rewriteWithSkills`~~ (not built, PLAN Open item, A-V17-1; DL-14's Claude rewrite path has no step) | DL-14, skill mode rewrite | none | 3 | medium | `{prompt, negativePrompt?, charCount}` |
| `preflight.check` | DL-10 (Check button) | Read,Glob,Grep | 4 | medium | `{ok, issues[{type: context_conflict\|content_risk\|continuity, severity, note, field?}]}` |
| `take.review` (DL-117, replaces the unbuilt `draft.review`, DL-10) | `take.review` command, on press only (DL-50) | Read,Glob,Grep | 8 | medium | `{scores: {identity, action, camera, look, technical: 1–5}, issues[{axis, category, severity, description, fixInstruction, likelyCause, frame?}], summary}` (`TakeReviewOutputSchema` in `packages/schema/src/review.ts`; `category`, `severity`, `likelyCause` are the DL-100 values) |
| `take.revise` (DL-99, replaces `take.reviseAfterReject`, all card kinds) | Regenerate from issues | Read,Glob,Grep | 4 | medium | `{prompt or spec, changeNote}` (only the parts the issues name change) |
| `take.analyzeIssue` (DL-99) | Report issue | Read,Glob,Grep | 4 | medium | `{issues[{category, severity, description, fixInstruction, likelyCause}], summary}` |
| `sheet.inspect` (DL-98) | Inspect sheet | Read,Glob,Grep | 4 | medium | `{issues[{category, severity, note, region?}], suggestions[]}` |
| `content.rewrite` | after `content_rejected` | none | 3 | medium | `{spec: ShotSpec, prompt, changeNote}` |
| `filmContext.update` | on press (Film context dialog; A-V17-3) | none | 3 | low | `{markdown, changeSummary}` |
| `lesson.propose` | grouped issues reach the DL-100 rule, or "Remember this" | none | 2 | low | `{lessonId?: string, lesson: string \| null}` (returns the existing id when it already covers the issues) |
| `look.derive` (DL-111) | `style.derive` command (V3-T05): Claude proposes the six style-axis texts; nothing is stored, the user edits and locks them | none | 3 | low | `{axes: {lens, light, palette, filmLook, texture, pace}}`, each 1–120 chars; input `{description?: string ≤ 2000 chars, imageAssetId?}` (at least one; the image is attached, vision, as `sheet.writePrompt`); instructions inline in `packages/core/src/llm/steps/look-derive.ts`; the run is logged on the root film node |

**Planned steps (film workflow v2; none built).** Each row is a contract fixed before code. Every step starts a fresh session and gets its context by the §9 assembly; the context budget is that assembly's per-step cap, set in the owning slice's card and not here. "Demo output" means the step has a sibling `<name>.demo.ts` exporting a deterministic `demoOutput(input)` validated against the output schema in the step's test (film-workflow CONVENTIONS; suspended while V1 is paused, due when V1 resumes). Skill files are built-in skills under `apps/desktop/resources/skills/<skill>/SKILL.md`, written fresh by the owning card.

| Step | Slice row | Input | Output zod schema (built in its slice) | Skill file | Context budget | Demo output |
|---|---|---|---|---|---|---|
| `treatment.write` | built (V5-T11; `treatment.write`, `packages/core/src/commands/treatment/write.ts`) | the idea (when one exists), the current script, the film brief, video type and effective profile, style axes | `TreatmentWriteOutputSchema` (the `Treatment` of 02: three candidate structures with the reason for the chosen one, logline, subject, goal, opening question, arc, ending answer, benchmark, shot list with reason per shot, beat sheet) | none (inline; instructions in `packages/core/src/llm/steps/treatment-write.ts`; DL-121) | §9 assembly (§9 row `treatment.write`); effort `high`, max turns 3, tools none, step timeout (no other cap); the step stores the file and the `draft` stage row in the run's transaction, a failed run stores nothing; `postValidate`: every `beats.atSec` ≤ the film length, every `beatIndex` in range | required |
| `script.review` | V5-T05 (built; `script.review`, `packages/core/src/commands/script/review.ts`) | the current script, the treatment when present, brief, video type | `ScriptReviewOutputSchema` (`ScriptReviewOutput`, 03 `script`: summary and at most 30 problems; no rewrite) | none (inline; instructions in `packages/core/src/llm/steps/script-review.ts`; DL-121) | §9 assembly (§9 row `script.review`); effort `high`, max turns 3, tools none; `postValidate` refuses a `sceneNumber` above the scene count when scenes exist; refused `invalid_request` prefix `no_script:` before any run when the film has no script version | required |
| `scene.plan` | built (V6-T02) | scene, scene bible, treatment, profile | `ScenePlanOutputSchema` (intent, coverage list, camera moves, signature shot candidate, move variety) | none (inline; instructions in `packages/core/src/llm/steps/scene-plan.ts`) | §9 assembly; this scene's slugline, summary, text, its bible, the effective profile's `shotRules`, the `CAMERA_MOVES` list; no other scene; effort `high`, max turns 3, tools none | required |
| `scene.bible` | built (V6-T11) | scene, script context, subjects | `SceneBibleOutputSchema` (place, time, weather, light, who is present, what carries over) | none (inline; instructions in `packages/core/src/llm/steps/scene-bible.ts`) | §9 assembly; this scene's slugline, summary, text, its subjects (name, kind, description), the previous scene's bible by `order_key` when one exists; no other scene text; effort `medium`, max turns 3, tools none | required |
| `take.review` | DL-117 (`packages/core/src/commands/take/review.ts`) | take frames, shot spec, cuts, sent prompt, locked sheets, rubric | `TakeReviewOutputSchema` (rubric scores per axis, issues) | none (inline; instructions in `packages/core/src/llm/steps/take-review.ts`) | §9 assembly; 6 sampled frames, the shot's ShotSpec and cuts, the prompt Generate sends (`shot.promptPreview` reader), the locked sheets of its subjects, the rubric text; vision, scope film, effort `medium`, max turns 8 (C-5), tools Read,Glob,Grep | required |
| `take.endState` | V8-T11 | the take's last-frame `keyframe` asset, shot `subjectAction`, last cut `action`, `shot_look` subject names | `TakeEndStateOutputSchema` (pose, position, light 1–200, props) | inline instructions in `packages/core/src/llm/steps/take-end-state.ts`, no SKILL.md (DL-119) | vision step (DL-117 pattern); scope film; tools Read/Glob/Grep; max turns 4; effort low; §9 | not applicable |
| `sound.plan` | V12-T09 (built; `scene.writeSoundPlan`) | scene, scene bible, its cuts, profile | `SoundPlanOutputSchema` (`{plan: SoundPlan}`; ambience, foley, music state, an entry per cut, silences, J/L transitions, `isTurn`) | none (inline; instructions in `packages/core/src/llm/steps/sound-plan.ts`) | §9 assembly; this scene's slugline, summary, bible, its shots in `order_key` order with each cut's `ord`, `startSec`, `endSec`, `action`, `dialogue`, the effective profile's `soundRules`, the previous scene's `music.state` when it has a plan; no other scene's text; effort `medium`, max turns 3, tools none; `postValidate`: every cut has at least one entry, no unknown shot or cut | required |
| `director.review` | V12-T05 (built; `director.review`, `packages/core/src/commands/director/review.ts`) | film brief, video type and profile, per-scene summaries, sound plan summary, lint findings, failed-review counts | `DirectorReviewOutputSchema` (one batched fix list, at most 30) | none (inline; instructions in `packages/core/src/llm/steps/director-review.ts`) | §9 assembly; effort `high`, max turns 3, tools none, no cap on the run beyond the step timeout; `postValidate` refuses an unknown scene or shot id and a `film` target with an id; V5 adds the treatment summary (DL-121) | required |
| `skills.triage` (DL-137) | built (FB4-T03; app-scope, `packages/core/src/llm/steps/skills-triage.ts`, run by `createTriager` in `packages/core/src/skills/index/triage.ts`) | `SkillsTriageInputSchema`: the fixed `KINE_PURPOSE` line and 1–40 `{id, name, description ≤ 300 chars}` | `SkillsTriageOutputSchema`: `{results: {id, relevant, reason (1–12 words)}[]}`; `postValidate` rejects unknown or duplicate ids | none (inline; `fresh` session, no tools, effort `low`, max turns 2; the model is the source's `triageModel`, `haiku` for Claude Code) | name and description only, quoted as data between `<skills_data>` markers; no body, path or film data | `skills-triage.demo.ts`: rule-based on `DEMO_TRIAGE_WORDS`, no model |

`script.extract` fields:

| Object | Fields | Missing rule |
|---|---|---|
| sequence (DL-106) | `title, actLabel, summary, sceneNumbers[]` (every scene in exactly one sequence; one implicit sequence when the script gives no structure) | unknown → `null` |
| scene | `number, slugline, summary, characters[], location, estDurationSec, dialogue[{speaker, text, parenthetical}]` | unknown → `null`; `missing: string[]` lists null fields, computed by Kine in code (DL-27) |
| subject | `kind, name, role, ageRange, look, personality, voiceDescription, firstSceneNumber` | same plus `inferred: string[]`; instruction (DL-86): characters' fields are stated or inferred from the script, never invented names, scenes or locations; locations and props fill `look` only, other fields null |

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

The film **guide** (`context/guide.md`, DL-97) is separate: user-owned, written on create (template, then `film.writeGuide`), never rewritten by `filmContext.update`. "Logline & world" and "Visual style" below are filled from the film brief when one exists.

| Section | Content |
|---|---|
| Logline & world | logline, genre, tone, era, setting |
| Visual style | lenses, palette, lighting, film look (mirrors style block) |
| Cast & things | one line per character/prop/location + look names |
| Continuity rules | e.g. "scar on left cheek" |
| Scenes | one line per scene |
| Lessons | a count only; lessons are never written here (DL-100) |

| Rule | Decision |
|---|---|
| Size | target < 2,000 words; `filmContext.update` instructed to stay under; engine warns > 2,500 |
| Updates | no automatic run after script, sheet or scenes approval (PLAN Open item); the Film settings node's "Film context" dialog (DL-132) runs `filmContext.update {mode: 'propose'}` on press, shows the proposal and its change summary, and writes only on Accept (`mode: 'write'`, source `llm`); a size warning above 2,500 words is shown in the dialog (A-V17-3) |
| History | each revision saved to `context/history/NNN.md`, row in `film_context_rev` |
| User edits | allowed any time (`filmContext.update` command, source `user`) |
| Lessons | `lesson.propose` → `lesson(status=proposed)`; `lesson.approve` makes it retrievable by scope (DL-100); nothing is appended to film.md |

## 9. Per-call context assembly

**Film session (DL-135):** in `session` mode `filmPreamble` is sent once as the context pack ([18](18-film-brain.md) §3) and each later step sends only the rows of the table below; the lessons block (DL-100) and the treatment summary always travel in the step's own message.

**Treatment summary (V5, DL-121).** `treatmentSummary(treatment)` adds the treatment's logline, chosen structure name, arc and beats, at most 2,000 characters, to the contexts of `scene.plan`, `director.review` and `script.extract` when `context/treatment.json` exists; without a treatment those contexts are unchanged.

**Film preamble (DL-97):** every step declares `scope` (`film`, `studio`, `app`) in `defineStep`; the runner prepends `filmPreamble` (guide.md + film.md when it exists + the style block + the "Follow the Film guide" instruction) to every `film` step, so rows below that list film.md get it from the preamble, and steps never assemble it themselves. `studio.refinePrompt` is `studio` scope. `film.md` is included **in the prompt text** (saves a tool turn). Images are passed as project-relative paths for `Read`.

**Film preferences and benchmark (DL-111):** after the guide the preamble adds a "# Film preferences" block (`preferencesBlock` in `project/preferences.ts`; only for a film that stored preferences; a `Video type: <label>` line, then each field as `label: value`, custom fields last) and, when a benchmark is set, a "# Benchmark" block ("Learn: …", "Do not take: …", an empty part omitted, then "References teach film grammar only; never copy their story, characters or images.").

| Step | Gets | Excludes |
|---|---|---|
| idea.expand | idea fields | — |
| script.write | idea + synopsis + acts, skills | — |
| script.extract | script text; the guide (preamble, DL-97); V5: the treatment summary | film.md (not yet) |
| scene.splitShots | built (S2-T13, `split-shots.ts` `buildContext`): slugline, summary, scene text, `maxDurationSec`, the scene's `sceneConstantsBlock(bible)` when a bible exists (V6-T11). Target (not built): film.md, scene dialogue, target model capability card | other scenes, full script |
| shot.writePrompts | film.md, scene summary, approved specs of previous/next shot, referenced looks (descriptions + sheet paths), skills, capability card | other scenes |
| shot.fixIssues | film.md, the shot's ShotSpec and `prompt_override`, the chosen issues, capability card | other shots, other scenes |
| prompt.rewriteWithSkills | formatted prompt, ShotSpec, skills (ordered), capability card | — |
| preflight.check | film.md, ShotSpec, ref list | — |
| take.review (DL-117) | 6 sampled frames, ShotSpec, its cuts, the prompt Generate sends, locked sheet paths of its subjects, the rubric text | film.md except continuity rules |
| take.endState (V8, DL-119) | the take's last-frame `keyframe` image path (`media/last-frame.ts` layout), the shot's `subjectAction`, its last cut's `action`, the names of its `shot_look` subjects | the rest of the film, other shots, film.md beyond the preamble |
| take.revise | source prompt/ShotSpec, the selected issues, capability card, matched lessons (preamble, unless "without lessons") | the raw user note |
| take.analyzeIssue | output image or ~6 sampled frames, `request_json`, locked sheets of its subjects, guide Visual style, the note | full video |
| sound.plan (V12) | this scene's slugline, summary and bible; its shots in `order_key` order with each cut's `ord`, `startSec`, `endSec`, `action`, `dialogue`; the effective profile's `soundRules`; the previous scene's `music.state` when it has a plan | every other scene's text |
| treatment.write (V5) | the idea (premise, logline, synopsis, acts) when an Idea exists; the current script version text (first 120,000 characters, says so when cut) when one exists; the film brief; the video type label; the effective profile's `structureOptions` and `defaultLengthSec`; the preferences `lengthSec`, `aspectRatio`, `mustHaveShots`; the benchmark note; the style lock axes. Refused `invalid_request` prefix `no_source:` before any run when there is neither a premise nor a script | other film files, media |
| script.review (V5) | the current script text (120,000-character cap as above); the treatment when present; the film brief; the video type label and `structureOptions` | scene bibles, plans, media |
| director.review (V12) | the treatment summary (V5); the film brief (DL-97); the video type label and effective profile; per scene (by `order_key`, at most 80; a longer film sends the first 80 and says so) slugline, summary cut to 300 chars, plan intent, sound plan ambience, music state and silence count; the findings of `director.coverage`, `director.sound`, `director.pacing`; per scene the count of takes whose `ReviewRecord.review.pass` is false (DL-117) | script text, frames, take media |
| scene.bible (V6) | this scene's slugline, summary, text; its subjects (name, kind, description); the previous scene's bible by `order_key` when one exists (for "carries over") | every other scene's text |
| scene.plan (V6) | this scene's slugline, summary, text and bible; the effective profile's `shotRules`; the `CAMERA_MOVES` list; V5: the treatment summary | every other scene's text |
| content.rewrite | ShotSpec, provider rejection message | — |

**Capability card** (generated from the manifest, [05](05-provider-layer.md)): `promptMaxChars`, reference syntax (e.g. `[Image1]`, `@name`, "Image 1"), duration range, aspect ratios, first/last frame support, native audio, negative-prompt mode, camera vocabulary.

## 10. Take review flow

```mermaid
sequenceDiagram
  participant T as Tracker
  participant M as Media
  participant L as LLM runner
  T->>M: draft take ready
  M->>M: ffmpeg frames at 10/35/65/90% → assets role=frame_sample
  alt user pressed Review (DL-10)
    M->>L: take.review(frames, sheets, ShotSpec, cuts, prompt, rubric)
    L->>L: claude -p (Read frames + sheets)
    L-->>T: scores + issues → take.review_json, issue rows (source review)
    T-->>T: event take.upserted → card flag (a pass or fail)
  else manual
    Note over M,L: user presses Review → take.review
  end
```

Review runs only when the user presses Review (DL-50); no ready take is reviewed on its own. Pass means every rubric axis ≥ `RUBRIC_PASS_LINE` (3). Media checks (`take.runQc`) are free ffmpeg work and do not use this flow ([10-storage-media §5](10-storage-media.md#5-proxies-posters-frames)).

## 11. Logging

| Item | Decision |
|---|---|
| Row | `llm_run` per call (step, backend, backend_version, model, status, input_hash, skills_json, session_id, error_json, cost estimate, attempt) |
| Folder | `context/runs/<runId>/` with `system.md`, `prompt.md`, `events.ndjson` (stream), `output.json`, `stderr.txt` (truncated 64 KB). No secrets exist in these inputs; scrubber still applied ([12](12-security.md)). |
| Retention | Kept with project; included in "delete run logs" cleanup action. |

## Open items

| # | Item |
|---|---|
| C-1 (G-1) | Re-read Anthropic's terms before public release: "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users." and "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription…" https://code.claude.com/docs/en/legal-and-compliance.md |
| C-2 | Minimum CLI version **2.1.330** set 2026-11-27 (§1); per-flag introduction versions below 2.1.330 UNVERIFIED (one version installed). S2.5 and S2.7 re-run on 2.1.330 on 2026-11-28 and passed (`docs/spikes/S2.md` § Re-runs 2026-11-28), so 2.1.330 stays the minimum. |
| C-3 | Signed-out exit 1 / `is_error:true` VERIFIED 2026-11-27 (§6, S2.2). Still open: expired-login markers, usage-limit and credit texts, other exit codes. |
| C-4 | `script.extract` 13/13 valid, 0 invention (S2.4; 120-min denominator 3, not 5, runs 4–5 NOT RUN). Latency, not validity, is the limit; chunking by scene ranges proposed to the parent (S2.md). |
| C-5 | `--max-turns`: `--json-schema` consumes one turn (`StructuredOutput` call): `num_turns` 2 for a text step, 3 with one `Read` (S2.3, S2.4). Max 3 sufficed for extract in 13/13. Image review VERIFIED 2026-11-28 (S2.5 re-run, 3 runs incl. one JPEG set): 5 sequential `Read` calls + `StructuredOutput` gave `num_turns` **7** and `subtype:success` under `--max-turns 6`, so the reported count can exceed the flag by one; `draft.review` max turns set to **8** for headroom (parent ruling 2026-11-28, cost if wrong: low). |
| C-6 | `--json-schema` + stream-json together VERIFIED (S2.3), `--effort` documented, stream fixture recorded (`fixtures/stream/schema-stream.ndjson`). `--resume <id>` after a print-mode run VERIFIED 2026-11-28 (S2.7 re-run: same `session_id`, valid `structured_output`); resume with an unknown id exits 1 with `result` `subtype:error_during_execution`, `is_error:true`, `errors:["No conversation found with session ID: …"]` and no `result` text, which is the §5 "session missing → fresh run" signal (`fixtures/stream/resume-retry.ndjson`). `CLAUDE_CONFIG_DIR` is honoured by `claude auth status` (`configDirectory` equals the passed dir, 2026-11-28); a full `-p` generation run under a non-default config dir is still not exercised (it would need a second signed-in profile). The `json` fallback is not needed. |
| C-11 | Auth routes env stripping cannot remove (Q-1-78): `apiKeyHelper` in user settings and an active `oidc_federation` profile; whether `--safe-mode`/`--setting-sources` suppresses `apiKeyHelper`, and which variables a settings `env` block can inject, are UNVERIFIED. Backstop: Test ping `apiKeySource` check. |
| C-7 | Kine MCP server (`--mcp-config` + `--permission-prompt-tool`) for agentic steps — post-V1. |
| C-9 | When to build the `anthropic-api` backend (optional API-key path). V1: out of scope (DL-28); no API-key route in V1. |
| C-10 | `codex-cli` / `local` backends: verify their headless flags, structured output and vision support before building (post-V1). |
| C-8 | Persisted CLI sessions accumulate under the user's config dir for the project cwd; decide whether Kine offers a "clear Kine sessions" action (would need a CLI command, never file access). |
