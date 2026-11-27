# Slice S — Spikes (S1 BytePlus ∥ S2 Claude CLI ∥ S3 ffmpeg & media protocol)

<!-- Created by kine-slice-plan from docs/spec/PLAN.md. Executed by kine-build-slice
     with superpowers:subagent-driven-development. Task headings must stay
     "### Task <id>" so superpowers' task-brief script can extract them. -->

Spec: `docs/spec/README.md` (decision log) + files cited per task. PLAN rows: `docs/spec/PLAN.md` § Spikes (S1, S2, S3), lines 74–112.
Branch: `slice/S-spikes` · Base: `295cc4aed940689a83bb2ea161afac4783039965` (`main` HEAD at planning) · Max parallel: 3 (one builder per track)
Task branches / worktrees: `task/S/<id>` at `.worktrees/S-<id>` (e.g. `task/S/S1.1` at `.worktrees/S-S1.1`).

## Goal

Prove or refute, with recorded evidence, every UNVERIFIED external fact that slice 1 (and slice 2's identity path) depends on, before production code relies on it (`docs/spec/PLAN.md` § Spikes: "timeboxed; output = `docs/spikes/<id>.md` with findings + recorded fixtures; throwaway code under `spikes/`, never imported by app"). Three independent tracks:

- **S1 — BytePlus ModelArk** (PLAN S1.1–S1.7): Seedance 2.5 task lifecycle, draft → final, lost-submit reconciliation via list, seed honouring on 2.x, asset-library identity registration with AK/SK, the G-4 uploaded-sheet path, Seedream sync generation.
- **S2 — Claude Code CLI** (PLAN S2.1–S2.5, S2.7, S2.6): detection from a GUI-like env, auth status and failure outputs, the §4 flag combination, scene-extraction reliability on 5/30/120-min scripts, image review via Read, stream-json + schema + resume + `CLAUDE_CONFIG_DIR`, then the minimum CLI version.
- **S3 — ffmpeg & media protocol** (PLAN S3.1–S3.5): LGPL ffmpeg builds, ProRes → H.264 proxy with HW encoders, ProRes/HEVC export encodes, `app-media://` range playback in Electron 45, signing/notarizing with bundled ffmpeg.

Phase 0 scope (DL-26, human 2026-11-27): S1 scripts are written and dry-run, every paid run NOT RUN (no BytePlus key) and re-run later per PLAN PL-4; S3.5 is a local ad-hoc hardened-runtime signing check (notarization + clean-mac launch move to task 1.35); S2.4 uses a deterministic script generator with ground truth; Windows halves and CI runs are NOT RUN but committed.

Done = every PLAN row has a committed script and a findings section in its track's doc, each acceptance line is PASS / FAIL / NOT RUN with evidence (NOT RUN items carry the exact command to run later), settled facts are written into the owning spec file with evidence + date, and decision-level results are handed to the parent as proposed deltas.

## Global constraints

Copied verbatim with their source.

- DL-01: "Kine runs the user's **existing, unmodified** `claude` CLI as installed and signed in on their machine. Kine has no login, no API key field for Anthropic, never injects auth env vars, never reads credentials. By default it strips inherited `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` and ignores the user's CLAUDE.md, skills, hooks and MCP servers (both opt-in). Invocation: stream-json in/out, Kine-generated session IDs, `--resume` only for the invalid-output retry ([08](08-llm-backends.md))." (`docs/spec/README.md`)
- DL-04: "Draft mode only where the model has a native draft (Seedance 2.5 today). Final is produced from the **detail overlay** ("Finalize") and references the draft task." (README.md)
- DL-05: "V1 supports **AI-generated characters only**. A locked look is registered in the BytePlus **private asset library** (needs ModelArk Advanced Creation Rights + Access Key/Secret Key); Seedance requests reference `asset://<id>`, never the sheet image/URL. Without asset-library access, the user picks another provider for shots with characters." (README.md)
- DL-06: "Real-person verification is **out of V1**." (README.md) → no spike prompt or image may depict or resemble a real person.
- DL-08: "The app follows each provider's documented limits (RPM, concurrency, refs, durations)…" (README.md)
- DL-17: "Show provider-reported usage units (tokens, images, seconds) and cost only when returned. Never estimate." (README.md) → spikes record `usage` raw, never compute prices.
- DL-26: "Spikes run with the resources available on 2026-11-27: **S1** scripts are written and dry-run but every paid run is NOT RUN (no BytePlus key); S1.1–S1.4 + S1.7 must run before slice 1 tasks 1.14/1.16 (PLAN PL-4). **S3.5** is a local ad-hoc hardened-runtime signing check; notarization and the clean-mac launch move to task 1.35. **S2.4** sample scripts come from a deterministic generator with ground truth, committed under `spikes/cli/fixtures/`. Windows halves and CI runs are NOT RUN (no Windows machine, no git remote) but their scripts/commands are committed." (README.md)
- PLAN PL-4: "S1 ran without a BytePlus key in Phase 0 (DL-26): scripts exist, runs NOT RUN. Before slice 1 tasks 1.14 and 1.16 start, the human sets `KINE_SPIKE_BYTEPLUS_API_KEY` and S1.1–S1.4 + S1.7 are re-run (follow-up commits on a short `slice/S-…` re-run branch using `docs/plans/slice-S.md`), within the Phase 0 spend caps (≤10 Seedance tasks, ≤10 Seedream images)." (`docs/spec/PLAN.md` Open items)
- DL-21: "LLM work runs through a **pluggable backend layer** … V1 builds one backend, `claude-cli`: the creator's own Claude **subscription** via their CLI…" (README.md)
- README Verification legend: "**UNVERIFIED** = not confirmed on an official page; must be proven in a spike or contract test before code relies on it."
- AGENTS.md Grounding: "Every external fact — provider endpoint, model ID, parameter, limit, error code, CLI flag, Electron/Node API — comes from the spec (with its source URL) or from an official doc you fetched in this session." Builders do not fetch docs; local `<tool> --help` / `man <tool>` output quoted with the tool version is an allowed source (`.claude/skills/kine-external-facts/SKILL.md` "Local CLI/tool facts: run `<tool> --help` yourself and quote it with the version").
- AGENTS.md: "Provider keys live in the OS-protected vault in the main process; never in the renderer, logs, project files or events." For spikes: keys come only from env and never appear in output, files, fixtures or commits.
- PLAN.md § Spikes: "throwaway code under `spikes/`, never imported by app" and "Spikes that need real provider keys read them from env vars the human sets; agents never print them."
- 12-security §6 (`claude` child): "`--tools "Read,Glob,Grep"` or `""`, `--disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*"`, `--permission-mode dontAsk`, `--safe-mode --strict-mcp-config` …, cwd = project root, prompt via stdin (stream-json), `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` stripped, no secrets in prompt". (`ffmpeg`): "`spawn(bin, argsArray)`" (no `shell: true`, 12 §1 "spawn with arg arrays, never `shell: true`").
- 14-testing §Fixtures (line 44), applied to every committed spike fixture: "Keys, `Authorization`, signatures, result URLs → `<URL>`, base64 payloads → `<B64:sha256>`, task IDs stable-hashed; recorder fails if any known secret pattern survives".

### Human constraints (binding, from the parent's dispatch, 2026-11-27)

- **Secrets.** BytePlus keys only from env: `KINE_SPIKE_BYTEPLUS_API_KEY` (S1, required), `KINE_SPIKE_BYTEPLUS_ACCESS_KEY` + `KINE_SPIKE_BYTEPLUS_SECRET_KEY` (S1.5 only, optional). Never printed, logged or committed. Fixtures redacted: keys, signed URLs, base64 → placeholders. None is set in Phase 0 → S1 live runs are NOT RUN (Q-S-1, DL-26).
- **Spend caps (S1).** ≤10 Seedance tasks total (prefer 480p, shortest duration), ≤10 Seedream images total. Per-task budgets in "S1 spend budget" below. More → human.
- **S1.5** without AK/SK → NOT RUN. S1.6 then records fallback analysis only.
- **S2** runs the user's installed `claude` (2.1.330 at `/Users/hassan/.local/bin/claude`) exactly per 08: never read `~/.claude` credential/session files (no `cat`, `ls`, `find` or `Read` under `~/.claude`), strip `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` from the child env, read-only tool set. Builders may run `claude --help` locally and quote it as evidence.
- **Windows halves** (S2.1, S3.2, S3.3) are NOT RUN locally (no Windows machine); their scripts and exact commands are written so CI can run them later.
- **No git remote**: `.github/workflows/ffmpeg.yml` is written, not executed. `actionlint` is not installed (do not install it).
- **Machine**: macOS 26.7.1 on Intel x86_64 (i7-9750H). Locally only the mac **x64** ffmpeg build and VideoToolbox on Intel can be exercised; arm64 → NOT RUN locally (CI only). `ffmpeg` is not installed. Node v24.21.0 (runs `.ts` directly via type stripping; verified by the planner: `node t.ts` printed `ok 1 v24.21.0`), pnpm 12.11.2. Xcode Command Line Tools present (`xcode-select -p` → `/Library/Developer/CommandLineTools`), `clang`, `make`, `swift`, `codesign`, `hdiutil`, `qlmanage`, `sips` present; `nasm`, `yasm`, `pkg-config`, `brew`, `gpg` absent; MacPorts `port` at `/opt/local/bin/port` (do not use; the parent will not install system tools, Q-S-9). ≈316 GiB free disk.

### Shared exact values

| Value | Source |
|---|---|
| BytePlus data plane base `https://ark.ap-southeast.bytepluses.com/api/v3`, auth `Authorization: Bearer <API key>`, free test call `GET /models` | `docs/spec/05-provider-layer.md:20` · https://docs.byteplus.com/en/docs/modelark/base-url-and-authentication · https://docs.byteplus.com/en/docs/modelark/models-api |
| BytePlus control plane (asset library only) `https://ark.ap-southeast-1.byteplusapi.com/?Action=<X>&Version=2024-01-01`, AK/SK HMAC-SHA256 signing, cheap test `ListAssetGroups` (UNVERIFIED) | `05-provider-layer.md:21` · https://docs.byteplus.com/en/docs/modelark/create-asset-api |
| Request/response shapes, params, defaults and deltas vs spec 05/06 (content items `{type:'text',text}`, `{type:'image_url',image_url:{url},role}` with roles `first_frame`/`last_frame`/`reference_image`, `{type:'draft_task',draft_task:{id}}`; `seed` integer [-1, 2147483647] documented for Seedance 1.0 only; `return_last_frame` API default **false** (send `true` explicitly); `watermark` default false; DELETE: queued → `cancelled`, running → no-op, succeeded/failed/cancelled/expired → record deleted; draft IDs created ≥ 2026-10-28 10:00 UTC+8 valid 14 d, earlier 7 d, other task IDs 7 d; finalize must not resend prompt, refs, `duration`, `ratio`, `seed`, `generate_audio`, `omni_reference_task_type` and the docs give no specific error code; status values `queued, running, succeeded, failed, cancelled, expired`; GET/list item fields incl. `created_at`, `resolution`, `ratio`, `duration`, `draft`, `draft_task_id`, `seed`, `usage{completion_tokens,total_tokens}`, `error{code,message}`; list params `page_num` [1,500], `page_size` [1,500] default 20, `filter.status`, `filter.task_ids` (repeated), `filter.model`; GET 20 QPS / list 1 QPS **not on the task pages** (UNVERIFIED)) | `docs/research/2026-11-27/Q-S-4.md` §1–§3 · https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md · https://docs.byteplus.com/docs/en/modelark/get-video-generation-task-api.md · https://docs.byteplus.com/docs/en/modelark/list-video-generation-tasks-api.md · https://docs.byteplus.com/docs/en/modelark/cancel-or-delete-video-generation-tasks-api.md · https://docs.byteplus.com/docs/en/modelark/seedance-2-5.md |
| Seedream body: `model`, `prompt`, `image` (string or string array; URL or `data:image/<format>;base64,…`; ≤10 refs on 5.5), `size` (tier **or** `WxH`), `response_format` `url` (default) \| `b64_json`, `watermark` (API default **true**), `output_format` png/jpeg (5.5 default png), `background` `auto`/`transparent`/`opaque` (5.5 default auto); no `seed`; response `data[]` (`url`\|`b64_json`, `size`, per-image `error`), `usage{generated_images, input_images, output_tokens, total_tokens}` | `docs/research/2026-11-27/Q-S-4.md` §4 · https://docs.byteplus.com/docs/en/modelark/image-generation-api.md |
| Seedance endpoints: submit `POST /contents/generations/tasks`; status `GET /contents/generations/tasks/{id}` (20 QPS); list `GET /contents/generations/tasks?filter.task_ids=…&filter.model=…&page_size≤500` (**1 QPS**, no time filter, no client ref); cancel `DELETE …/{id}` (queued only); result `content.video_url` (24 h, 2.5: ≤100 downloads), `content.last_frame_url` | `05-provider-layer.md:39` · https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/list-video-generation-tasks-api · https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api |
| Seedream endpoint `POST /images/generations` (sync); result `data[].url` (24 h) or `b64_json` | `05-provider-layer.md:40` · https://docs.byteplus.com/en/docs/modelark/image-generation-api |
| Seedance 2.5 model id `dreamina-seedance-2-5-260628`; durations 4–30 or auto; resolutions 480p, 720p, 1080p, 4k; ratios 21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive; draft native 480p → 1080p/4k, 14 d | `06-model-manifests.md:20`, `:131` |
| Seedance params: `resolution`, `ratio`, `duration` (int or `-1` auto), `generate_audio` (bool), `return_last_frame` (true), `watermark` (false), `output_format` (mp4/mov, 2.5 only), `draft` (bool, 2.5 only), `execution_expires_after` (int 3600–259200) | `06-model-manifests.md:98–109` |
| Finalize body `{model, content:[{type:'draft_task', draft_task:{id}}], resolution}` with `1080p`/`4k`; must omit prompt, refs, seed, duration, ratio, `generate_audio`; draft submitted with `draft:true, resolution:'480p'` | `05-provider-layer.md:371` · https://docs.byteplus.com/en/docs/modelark/seedance-2-5 |
| Seedance image ref: `image_url`, role `reference_image`; identity URL `asset://<id>`; image refs data URI, URL or `asset://`; image <30 MB, body ≤64 MB | `05-provider-layer.md:293`, `:303` |
| Seedream 5.5 model id `dola-seedream-5-5-261028`; sizes 1K, 1.5K, 2K, custom 921,600–8,294,400 px, ratio 1/16–16; refs ≤10; no seed; 500 IPM | `06-model-manifests.md:13`, `:76` |
| Seedream params: `size`, `output_format` (png, jpeg), `watermark` (default **false**; API default true), `response_format` (`url` in the product; S1.7 tests b64), `background` (enum UNVERIFIED) | `06-model-manifests.md:67–74` |
| Asset actions `CreateAssetGroup{Name, GroupType:'AIGC', ProjectName}`, `CreateAsset{GroupId, URL, AssetType, Name}` (async), `GetAsset{Id}` → `Active/Processing/Failed` (100 QPS); `ProjectName` default `default` UNVERIFIED; `CreateAsset.URL` must be public | `05-provider-layer.md:335–338` · https://docs.byteplus.com/en/docs/modelark/create-asset-group-api · https://docs.byteplus.com/en/docs/modelark/create-asset-api · https://docs.byteplus.com/en/docs/modelark/get-asset-api |
| AK/SK signing (official generic page): CanonicalRequest = `Method\nCanonicalURI\nCanonicalQueryString\nCanonicalHeaders\nSignedHeaders\nhex(SHA256(payload))` (URI `/` when no path; query URL-encoded, ASCII-sorted `k=v` joined by `&`; headers lowercased `name:trimmed\n`, sorted; SignedHeaders lowercased `;`-joined, include `host` and `x-date`); StringToSign = `HMAC-SHA256\n<X-Date>\n<CredentialScope>\nhex(SHA256(CanonicalRequest))`; `X-Date` = UTC `YYYYMMDD'T'HHMMSS'Z'`; CredentialScope `{YYYYMMDD}/{region}/{service}/request`; kDate=HMAC(SK, YYYYMMDD) → kRegion → kService → kSigning=HMAC(kService,'request'); `Authorization: HMAC-SHA256 Credential={AK}/{CredentialScope}, SignedHeaders={…}, Signature={hex}`; other BytePlus examples sign `content-type;host;x-content-sha256;x-date` | `docs/research/2026-11-27/Q-S-5.md` §2 · https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature |
| Asset API request details, all **UNVERIFIED** (non-official source `byteplus-sa/ark-mcp`, or search summaries): method POST, host `ark.ap-southeast-1.byteplusapi.com`, path `/`, query `?Action=<X>&Version=2024-01-01`, JSON body, region `ap-southeast-1`, service `ark`; `CreateAssetGroup{Name, Description, GroupType:'AIGC', ProjectName}`, `CreateAsset{GroupId, URL, AssetType:'Image', Name, ProjectName}` → `Result.Id`, `GetAsset{Id, ProjectName}` → `Result.Status` ∈ `Active/Processing/Failed`, `ListAssetGroups{Filter:{GroupType:'AIGC'}, MaxResults, ProjectName}` (omitting `Filter` → `MissingParameter.Filter`); same `ProjectName` on create and get; image limits ratio 0.4–2.5, 300–6000 px, <30 MB; rights-missing error code unknown | `docs/research/2026-11-27/Q-S-5.md` §1, §3–§5 · https://raw.githubusercontent.com/byteplus-sa/ark-mcp/main/specs/SPEC_MODELARK_ASSET_LIBRARY_CONTRACT.md · https://github.com/byteplus-sa/ark-mcp/blob/main/docs/assets.md · https://docs.byteplus.com/en/docs/modelark/create-asset-api |
| BytePlus error codes → ErrorCode table | `05-provider-layer.md:79–91` · https://docs.byteplus.com/en/docs/modelark/error-codes |
| `claude` detection order, version regex `^(\d+\.\d+\.\d+)`, capability probe via `claude --help` | `08-llm-backends.md:119–136` |
| `claude auth status` (JSON default, exit 0/1, `authMethod`, `loginExpiresAt`); Test ping `claude -p 'Reply with OK' --output-format json --tools '' --max-turns 1` | `08-llm-backends.md:142–155` · https://code.claude.com/docs/en/cli-reference.md |
| Invocation flag set (§4) | `08-llm-backends.md:182–214` (quoted in Task S2.3) |
| Result fields `type`, `subtype`, `is_error`, `result`, `structured_output`, `session_id`, `total_cost_usd`, `usage`, `modelUsage`, `num_turns`, `duration_ms` | `08-llm-backends.md:230–240` |
| CLI docs facts: `--input-format` is print-mode; stdin shape documented only as the SDK `SDKUserMessage` `{type:'user', message:{role:'user', content:<string or [{type:'text',text}]>}, parent_tool_use_id:null}` (CLI stdin acceptance INFERRED); `system/init` is the init event (not `init`); a `result` may be followed by other events (find it by `type`); error-arm results (`error_max_turns`, `error_during_execution`, `error_max_budget_usd`, `error_max_structured_output_retries`) carry `errors: string[]` and no `result`/`structured_output`; `num_turns`, `duration_ms` documented; `--json-schema` documented with `--output-format json` (stream-json combination UNVERIFIED); `--session-id` must be a valid UUID; `--effort` also accepts `ultracode` (2.1.203+), levels depend on model; `auth status` JSON default, exit 0/1, `configDirectory` 2.1.268+, `loginExpiresAt` 2.1.318+; `CLAUDE_CONFIG_DIR` documented, and the macOS Keychain entry is keyed to that directory; `-p` starts in Manual mode from 2.1.302 when no mode is set; `--bare` "will become the default for `-p` in a future release" and never reads OAuth/keychain | `docs/research/2026-11-27/Q-S-6.md` §1–§6 · https://code.claude.com/docs/en/headless.md · https://code.claude.com/docs/en/cli-reference.md · https://code.claude.com/docs/en/agent-sdk/typescript · https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode · https://code.claude.com/docs/en/agent-sdk/structured-outputs · https://code.claude.com/docs/en/authentication · https://code.claude.com/docs/en/env-vars |
| Step timeouts: text 180 s; extract/split 300 s; image review 240 s | `08-llm-backends.md:262` |
| Proxy: long edge 1280 px (960 if source ≤720p), source fps, ~3 Mbps, AAC 128 kbps stereo, `-movflags +faststart`, MP4, `h264_videotoolbox` / `h264_mf`; fallback VP9 WebM `libvpx-vp9` (availability UNVERIFIED) | `10-storage-media.md:83–84` |
| Export: H.265 `hevc_videotoolbox`/`hevc_mf` with `-tag:v hvc1`; ProRes 422 `prores_ks -profile:v 2`, 422 HQ `-profile:v 3`, PCM s16le 48 kHz | `10-storage-media.md:104–109` |
| ffmpeg spawn args `-nostdin -hide_banner -loglevel error -progress pipe:1` | `10-storage-media.md:90` |
| LGPL build rules: no `--enable-gpl`, no `--enable-nonfree`, `--enable-shared`, `--enable-videotoolbox`; Windows BtbN `lgpl-shared` pinned by tag + SHA-256; CI fails if `-buildconf` shows gpl/nonfree | `15-build-release.md:52–55` · `10-storage-media.md:124–129` · https://ffmpeg.org/legal.html · https://github.com/BtbN/FFmpeg-Builds |
| ffmpeg build inputs: FFmpeg **9.1** `https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz` (`.asc` published, no SHA-256 → the script computes SHA-256 on first download and the builder pins it in the script and S3.md); libvpx **v1.17.0** `https://github.com/webmproject/libvpx/archive/refs/tags/v1.17.0.tar.gz` (BSD-3; FFmpeg needs `vpx >= 1.4.0` via pkg-config; archive not guaranteed byte-stable → pin computed SHA-256); LGPL check: no `--enable-gpl`, no `--enable-nonfree`, confirm with `ffmpeg -L` and `ffmpeg -buildconf` ("Show the build configuration, one option per line"); `--disable-x86asm` = "build without hand-optimized assembly"; CI: `macos-15` (arm64) and `macos-15-intel` (x64) native builds, Homebrew preinstalled, `brew install nasm pkgconf`; actions `actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6`; Windows BtbN asset `ffmpeg-n9.0-latest-win64-lgpl-shared-9.0.zip` from release `latest` (floating; autobuild tags kept 14 days) verified against that release's `checksums.sha256` captured at run time | `docs/research/2026-11-27/Q-S-9.md` §1–§6 · https://ffmpeg.org/download.html · https://ffmpeg.org/legal.html · https://ffmpeg.org/ffmpeg.html · https://github.com/webmproject/libvpx/tags · https://github.com/BtbN/FFmpeg-Builds · https://github.com/actions/runner-images · `docs/spec/15-build-release.md` §6 Runners/Actions rows |
| Electron **45.x** (Node 24.22) | `docs/spec/01-architecture.md:107` · https://releases.electronjs.org/ |
| `app-media://` registration `protocol.registerSchemesAsPrivileged([{scheme:'app-media', privileges:{standard:true, secure:true, stream:true, supportFetchAPI:true}}])` before `ready`, no `bypassCSP`; Range → `206` + `Content-Range`, `Accept-Ranges: bytes`, `Content-Length` via `fs.createReadStream({start,end})`; `416` when unsatisfiable; `protocol.handle` has no built-in range support | `03-api-contract.md:153–155` · https://www.electronjs.org/docs/latest/api/protocol · https://github.com/electron/electron/issues/38749 |
| macOS signing: Developer ID Application (`CSC_LINK`, `CSC_KEY_PASSWORD`), hardened runtime, entitlements keep `com.apple.security.cs.allow-jit`, notarize with `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`; bundled ffmpeg binaries and dylibs signed | `15-build-release.md:33` · https://www.electron.build/docs/notarization |

### Consumed contracts

Unit S consumes nothing from unbuilt units. It must **not** depend on the monorepo being built by unit F (1.01–1.05) at the same time:

- No `pnpm verify`, `turbo`, `tsc`, eslint or workspace packages exist on the base. Spike code runs with plain `node <file>.ts` (Node 24 type stripping) and tests with `node --test <explicit files>` (a directory argument does not work: planner ran `node --test tt/` → "test failed"; explicit file → pass).
- No imports from `packages/`, `apps/`, `@kine/*`. Nothing in `packages/` or `apps/` may import from `spikes/` (PLAN § Spikes).
- Unit F's lint/typecheck/test globs exclude `spikes/**` and `tooling/ffmpeg/**` (parent ruling 2026-11-27). S never edits root configs (hot files).

### Spike conventions (every task)

- **Run:** `node spikes/<dir>/<file>.ts [flags]`. Only erasable TypeScript (no `enum`, `namespace`, parameter properties); relative imports carry the `.ts` extension. No npm deps except where a task lists **Needs deps**.
- **Persistent output dir:** worktrees are deleted after each merge, so downloads, builds and temp project dirs go to `KINE_SPIKE_OUT` (absolute path), default `<main checkout root>/.spike-out/<track>/` where the root comes from `dirname "$(git rev-parse --path-format=absolute --git-common-dir)"`. `.spike-out/` is already git-ignored on `main`. Tracks: `byteplus`, `cli`, `media`, `ffmpeg`, `protocol`, `package`.
- **NOT RUN, cleanly:** a script missing a required env var, binary or OS prints one line `NOT RUN: <reason>` and exits **0** (scripts are evidence generators; NOT RUN is a recorded outcome, not a failure). Every script has `--dry-run`, which builds and prints the (redacted) request/command it would send and exits 0 without network or spend. Unexpected errors exit 1.
- **Redaction** (one `redact()` per track, unit-tested with `node --test`): env secret values → `<SECRET>`; `Authorization`, `X-*-Signature`-style headers → `<REDACTED>`; any `http(s)://` URL in a response → `<URL>`; base64 / data URIs ≥ 64 chars → `<B64:sha256:<first 12 hex>>`; provider task/asset IDs → `<ID:sha256:<first 12 hex>>` (stable); for S2: e-mail addresses, account/org IDs and names in `auth status` → `<REDACTED:<field>>`, `$HOME` → `<HOME>`. A `check-fixtures` step fails if any env secret value, `Bearer `, `data:` URI, `https://` URL or e-mail pattern survives in committed fixtures.
- **Findings doc shape** (`docs/spikes/S<n>.md`, one section per task, in run order): `## <id> — <goal>` → **Result** (PASS / FAIL / PARTIAL / NOT RUN + one-line reason) · **Ran** (exact commands, date, tool versions) · **Evidence** (fixture paths, measured numbers) · **Facts** (each: statement, status VERIFIED / REFUTED / STILL UNVERIFIED, evidence, date) · **Proposed spec deltas** (split into *Fact updates* and *Decisions for the parent*) · **To run later** (exact command + prerequisites for every NOT RUN part).
- **Gates per task (until `pnpm verify` exists):** the task's `node --test …` command, the task's `--dry-run` command, the track's fixture check, and `bash scripts/guard.sh` (branch `task/S/<id>` resolves this plan for G8).

### S1 spend budget (cap: 10 Seedance tasks, 10 Seedream images)

In Phase 0 nothing is spent (DL-26: no key, every live run NOT RUN). The budget below is enforced by the code now and binds the PL-4 re-run.


Every submit is first appended to the persistent ledger `$KINE_SPIKE_OUT/byteplus/spend-ledger.json` (`{taskId: 'S1.x', kind: 'seedance'|'seedream', purpose, params, submittedAt, providerId?}`; provider IDs stay local, never committed raw). `spikes/byteplus/lib.ts` refuses a submit when the task's allocation or the track cap would be exceeded. Rejected requests that create no task/image do not count; the script records them as `rejected` entries. Reserve is released only by the parent (it is inside the human's cap, so no human round is needed) by setting `KINE_SPIKE_RESERVE=<n>` in the resumed brief.

| Task | Seedance tasks (all `dreamina-seedance-2-5-260628`, `duration: 4`, `ratio: '16:9'`, `generate_audio: false`, `watermark: false`, `return_last_frame: true`, `execution_expires_after: 3600`) | Seedream images (`dola-seedream-5-5-261028`, `watermark: false`) |
|---|---|---|
| S1.1 | 2 — (A) 480p standard, run to `succeeded`; (B) 480p, `DELETE` immediately while queued | 0 |
| S1.2 | 2 — draft 480p; final 1080p from it (the seed-resend probe is sent first and becomes the final if the API accepts it) | 0 |
| S1.3 | 1 — 480p "lost submit" (ID sealed, reconciled via list) | 0 |
| S1.4 | 2 — 480p, identical params and same `seed` | 0 |
| S1.7 | 0 | 4 — 1K/url/png; 2K/b64_json; custom 1280x720 (921,600 px, the documented minimum); 10 refs. Plus an 11-refs probe expected to be rejected (0) |
| S1.5 | 1 — 480p with `asset://<id>` reference (only with AK/SK) | 1 — fresh character sheet whose URL is registered (only with AK/SK) |
| S1.6 | 1 — trusted-output probe (Q-S-2: yes, at re-run time) | 0 (reuses an S1.7 output) |
| Reserve | 1 | 5 |
| **Total** | **10** | **10** |

Prompts: neutral, non-human subjects for every task except S1.5/S1.6, which use an obviously stylized AI character (e.g. "3D cartoon fox character turnaround sheet, front, side, back") so no output resembles a real person (DL-06, 05 §8 "Content rule").

### S2 plan-usage budget (the user's Claude subscription)

`claude -p` runs per task (auth status, `--help` and `--version` are free and unbounded): S2.1 0 · S2.2 ≤2 (signed-out runs do not reach the model) · S2.3 ≤6 · S2.4 15 measured + ≤3 harness re-runs · S2.5 ≤3 · S2.7 ≤5 · S2.6 0. Total ≤34. Approved (Q-S-8). A usage-limit message ends the task's runs: record it as a fixture (it is itself evidence for 08 §6) and report DONE_WITH_CONCERNS.

## Waves

Tracks are independent: every file is owned by exactly one track (S1: `spikes/byteplus/**`, `docs/spikes/S1.md`, `docs/spec/05|06|07-*.md`; S2: `spikes/cli/**`, `docs/spikes/S2.md`, `docs/spec/08|09-*.md`; S3: `tooling/ffmpeg/**`, `.github/workflows/ffmpeg.yml`, `spikes/media|protocol|package/**`, `docs/spikes/S3.md`, `docs/spec/03|10|15-*.md`). Inside a track, tasks are sequential (each depends on the previous one). Wave k = the k-th task of each track. Because Owns are disjoint across tracks for **every** task pair, the parent may start a track's next task as soon as that track's previous task is merged, without waiting for the other tracks to finish the wave (integration stays one merge at a time).

| Wave | Tasks | Wave-prep (parent) | Notes |
|---|---|---|---|
| 1 | S1.1, S2.1, S3.1 | none (`.spike-out/` already in `.gitignore` and `core.hooksPath` already `.githooks` on `main`; no BytePlus key in Phase 0, DL-26) | No DB schema. S3.1 owns the new single-owner file `.github/workflows/ffmpeg.yml` (Q-S-r3) |
| 2 | S1.2, S2.2, S3.2 | — | |
| 3 | S1.3, S2.3, S3.3 | — | |
| 4 | S1.4, S2.4, S3.4 | `spikes/protocol/package.json` (private, `"type": "module"`, devDependency `electron` pinned to the latest 45.x, exact) + `spikes/protocol/pnpm-lock.yaml` via `pnpm install --ignore-workspace` in `spikes/protocol/`; commit `chore(deps): add electron 45 for slice S wave 4` | Before S3.4 only |
| 5 | S1.7, S2.5, S3.5a | — (S3.5a needs no deps, Q-S-10) | S1 runs S1.7 before S1.5/S1.6 (Q-S-r1) |
| 6 | S1.5, S2.7, S3.5b | — | S3.5b = S3 spec close-out |
| 7 | S1.6, S2.6 | — | S1/S2 spec close-out; then parent applies PLAN.md PL-1..PL-3 and decision deltas |

Ownership check per wave (no file in two tasks of a wave): verified by construction above. Hot files (`.gitignore`, `package.json`/lockfiles) are parent-owned in wave-prep. No task owns `docs/spec/PLAN.md` or `docs/spec/README.md`.

## Answers & rulings

- Q-S-r1 [B] (Track S1 order) Run S1 as S1.1 → S1.2 → S1.3 → S1.4 → **S1.7 → S1.5 → S1.6**. S1.5 needs a Seedream output URL < 24 h old and S1.6 needs an unedited Seedream output; generating them in S1.7 first avoids a second Seedream client. → Applies to: S1.5, S1.6, S1.7. Cost if wrong: none; PLAN row content unchanged, only order inside the track.
- Q-S-r2 [B] (Spec edit ownership) **Fact updates** (UNVERIFIED → VERIFIED/REFUTED with evidence + date, measured numbers, field names, error shapes, flag availability, `seed.supported`, latency seeds, minimum CLI version which 08 §1 delegates to S2, open-item status lines) are made by each track's **close-out task** in that track's spec files only: S1.6 → `05`, `06`, `07`; S2.6 → `08`, `09` (incl. E-1); S3.5b → `03`, `10`, `15`. Format: replace "UNVERIFIED" with "VERIFIED <date> (spike S<n>, `docs/spikes/S<n>.md#<anchor>`)" or "REFUTED …: <actual>"; keep the original source URL. **Decisions** are never edited by builders: they go to the doc's "Decisions for the parent" list and the parent applies them through `kine-spec-change`. Decisions here = G-4 / P-1 identity strategy (05 §8 options a/b/c), anything that changes UX, adds/removes a PLAN task (PL-1, PL-2 chunking, PL-3 fallback task), drops or adds a §4 invocation flag beyond the fallback 08 already pre-decides (C-6: "If stream-json + schema fails, fall back to `--output-format json`"), any DL change, the legal reading S-3, and global open items in README (G-4). `docs/spec/PLAN.md` and `docs/spec/README.md` are edited only by the parent (PL-1..PL-3 and G-4 at slice close in `kine-verify-slice`, from the proposed deltas). E-2 (09, BytePlus `QuotaExceeded` strings) is reported by S1 as a proposed fact delta; the parent applies it (09 is owned by S2.6). → Applies to: all. Cost if wrong: low; a misclassified fact is caught by the reviewer and moved to the parent list.
- Q-S-r3 [B] `.github/workflows/ffmpeg.yml` is owned by S3.1 (and later edited by S3.2/S3.3 in the same track). The hot-file rule protects *shared* workflow files; this file is new, named in the PLAN row, and no other task in S or F touches it (F owns `ci.yml`). Trigger: `workflow_dispatch` (+ `schedule` nightly is 15 §6's "ffmpeg mac build cache refresh" — include it). → Applies to: S3.1–S3.3. Cost if wrong: one rename.
- Q-S-r4 [B] Spike code runs with Node 24 type stripping and `node --test`, no `spikes/package.json` for S1/S2/S3.1–S3.3 (no deps needed: `fetch`, `node:crypto`, `node:child_process`, `node:test`). Only S3.4 (Electron) and optionally S3.5 have a per-folder `package.json`, created by the parent in wave-prep and installed with `--ignore-workspace` so it never joins F's workspace. → Applies to: all. Cost if wrong: adding `tsx` later is one wave-prep commit.
- Q-S-r5 [B] Persistent outputs live in `KINE_SPIKE_OUT` (see Spike conventions), never inside a worktree, so later tasks of a track (different worktrees) can reuse downloads, the spend ledger, the ffmpeg build and generated media. Each track's code dir also gets its own `.gitignore` only if it writes scratch files beside the code (prefer not to). → Applies to: all. Cost if wrong: re-generation spend.
- Q-S-r6 [B] Spike runner scripts are not `packages/core` / `packages/schema` logic, so strict TDD does not apply; but each track's pure helpers (redaction, request building, reconcile matcher, range parser, flag builder, version parser) get `node --test` unit tests written first. → Applies to: all. Cost if wrong: none.
- Q-S-r7 [B] (S1 seed probe, S1.2) Send the finalize request **with** `seed` (and otherwise valid) first. Docs: "Do not provide these parameters again. An error occurs even if their values match" with no specific code (`docs/research/2026-11-27/Q-S-4.md` §2); record whatever code/message comes back. If accepted, that task is the final (record "seed resend accepted, contradicts docs") and no second final is sent. → Applies to: S1.2. Cost if wrong: none within the 2-task budget.
- Q-S-r8 [B] (S1.4 comparison method; ffmpeg is not available to S1) Compare the two same-seed outputs by (1) SHA-256 of the MP4s, (2) SHA-256 of the two `last_frame_url` images, (3) mean absolute per-channel pixel difference of the two last frames after `sips -s format bmp` (macOS built-in) → Node decodes the BMP. Verdict: `seed.supported = true` only if (2) is identical or (3) ≤ 2/255; `false` if the API rejects `seed` or (3) > 2/255. Seed value `42` (an integer well inside any 32-bit range). Record raw numbers either way. → Applies to: S1.4. Cost if wrong: the manifest keeps `seed.supported=false` (the safe default from 06 §3.1), so a wrong "false" only hides a feature.
- Q-S-r9 [B] (S1.3 "works on 10 tasks") S1.3 runs the lost-submit experiment and evaluates the 07 heuristic on every spike task created so far; S1.6 re-runs `reconcile.ts --evaluate-all` (list calls only, 1 QPS, no new spend) over all spike tasks (up to 10) and that table is the acceptance evidence. Heuristic exactly as 07 "Unknown submits" (BytePlus row): `GET …/tasks?filter.model=<model>&page_size=100`, `created_at ∈ [submit_started_at − 5 s, submit_started_at + 120 s]`, equal `resolution`, `ratio`, `duration`, `draft`; exactly one unclaimed candidate → match; 0 → ask; >1 → ask. → Applies to: S1.3, S1.6. Cost if wrong: none.
- Q-S-r10 [B] (S2 GUI env, S2.1) A GUI-launched app is simulated by spawning the detector under `env -i HOME="$HOME" USER="$USER" LOGNAME="$LOGNAME" SHELL="$SHELL" TMPDIR="$TMPDIR" PATH=/usr/bin:/bin:/usr/sbin:/sbin` (launchd's minimal PATH). A real Electron GUI launch is covered by slice 1 (1.11/1.13 e2e). → Applies to: S2.1. Cost if wrong: a GUI-only env difference surfaces in slice 1 e2e.
- Q-S-r11 [B] (S2 child env; revised per Q-S-6) Child env = `process.env` minus **exactly** `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` (DL-01, 08 §3, human brief), plus `KINE_RUN_ID`. Nothing else is removed or added. Because the builder runs inside a Claude Code session, record the **names** (never values) of inherited `CLAUDECODE` / `CLAUDE_CODE_*` / other auth-ranking vars listed in Q-S-6 as a caveat in S2.md; if a run behaves unexpectedly and those vars are the suspected cause, stop with NEEDS_CONTEXT rather than stripping more. → Applies to: S2.1–S2.7. Cost if wrong: low; recorded for slice 1.
- Q-S-r12 [B] (S2 signed-out capture, S2.2) Simulate signed-out with `CLAUDE_CONFIG_DIR=<empty dir under $KINE_SPIKE_OUT/cli/signed-out>`; the docs say the macOS Keychain entry is keyed to that directory, so a different dir reads a different (empty) entry (`docs/research/2026-11-27/Q-S-6.md` §5, https://code.claude.com/docs/en/authentication). Never sign the user out, never touch `~/.claude` or the keychain. If `auth status` still reports signed in under the empty dir, record that as a finding and mark the signed-out half NOT RUN with the manual procedure. → Applies to: S2.2, S2.7. Cost if wrong: none.
- Q-S-r13 [B] (S2 working dir) Every `claude` run uses a fresh temp project dir under `$KINE_SPIKE_OUT/cli/projects/<runId>/` as cwd (stands in for the project root), never the repo. → Applies to: S2.3–S2.7. Cost if wrong: none.
- Q-S-r14 [B] (S2 step schemas) `script.extract` JSON schema is built from 08 §7's field table: scene `number, slugline, summary, characters[], location, estDurationSec, dialogue[{speaker, text, parenthetical}]`, subject `kind, name, role, ageRange, look, personality, voiceDescription, firstSceneNumber`, unknown → `null`, `missing: string[]`; `kind` ∈ `character|prop|location` (README Glossary "Subject: A character, prop or location"); `additionalProperties: false` everywhere. `draft.review` schema from 08 §7: `{verdict: pass|warn|fail, issues[{type: face|outfit|action|camera|lighting|other, severity: low|med|high, note, frame?}]}`. Max turns / effort from 08 §7 (`script.extract` 3 / high; `draft.review` 6 / medium). → Applies to: S2.3–S2.5, S2.7. Cost if wrong: slice 1 re-derives schemas with zod anyway.
- Q-S-r15 [B] (S2.5 images) Frames and sheet are synthetic PNGs written by a pure-Node PNG encoder (`node:zlib`) into the temp project dir at run time: a flat "character sheet" (three figures, red jacket) and 4 frames, one of which deliberately changes the jacket colour so a sensible review should flag `outfit`. Not committed (regenerated deterministically). → Applies to: S2.5. Cost if wrong: none; acceptance is that Claude reads the files and returns the schema.
- Q-S-r16 [B] (S3 media sources) Test media is synthetic, made with the S3.1 build: 1-min 1920x1080 24 fps ProRes 422 HQ MOV from `testsrc2` + `sine` (PCM s16le 48 kHz) for S3.2/S3.3; a ≥2 GiB H.264 MP4 (`+faststart`) for S3.4 made with `h264_videotoolbox` at high bitrate (or by stream-copy concatenation of a high-bitrate clip). ffmpeg path: `KINE_SPIKE_FFMPEG` / `KINE_SPIKE_FFPROBE`, default `$KINE_SPIKE_OUT/ffmpeg/darwin-x64/bin/ffmpeg|ffprobe`. → Applies to: S3.2–S3.5. Cost if wrong: none.
- Q-S-r17 [B] (S3 playability and thresholds) "Plays in QuickTime" is checked automatically with a small Swift script (`AVURLAsset(url:).isPlayable` and track codec) plus `qlmanage -t` thumbnail generation; the builder may additionally view the thumbnail. DaVinci Resolve is not installed → that half NOT RUN. S3.4 "seeks instantly" = p95 of `seeking`→`seeked` over 20 random seeks ≤ 500 ms, every seek served by a `206` with correct `Content-Range` (raw numbers recorded). VP9 fallback args when not given by the spec: `-c:v libvpx-vp9 -b:v 3M -deadline realtime -cpu-used 8 -row-mt 1`, Opus/Vorbis audio per what the build has (record which). → Applies to: S3.2–S3.4. Cost if wrong: thresholds are only reporting aids; raw numbers are kept.
- Q-S-r18 [B] (S3.5 split) PLAN S3.5 is split: **S3.5a** = the notarization spike (PLAN's row, PLAN's commit line); **S3.5b** = S3 close-out (spec fact updates in `03`, `10`, `15`), commit `docs(spike): record ffmpeg and protocol findings`. S1 and S2 already end in a docs row (S1.6, S2.6). → Applies to: S3.5a, S3.5b. Cost if wrong: one extra commit.
- Q-S-r19 [B] (Windows halves) Windows parts are written as runnable scripts with a `--platform win32` path (`where.exe claude`, `%USERPROFILE%\.local\bin\claude.exe`, `%APPDATA%\npm\claude.cmd`; `h264_mf`, `hevc_mf`). S3.2/S3.3 also add a `workflow_dispatch` job `media-spike-windows` to `ffmpeg.yml` that downloads the pinned BtbN build and runs `proxy.ts` / `export.ts`, so CI can run them once a remote exists. S2.1's Windows half is documentation + script only (no CI job: CI runners have no signed-in `claude`). All NOT RUN locally. → Applies to: S2.1, S3.1–S3.3. Cost if wrong: none.
- Q-S-r20 [B] (S2.3 strip test) Prove stripping with a dummy, obviously fake value: run once with `ANTHROPIC_API_KEY=kine-spike-dummy-not-a-key` present in the spike's own env and stripping **on** → expect subscription auth success (`authMethod` unchanged, run succeeds); once with stripping **off** → expect an auth failure caused by the dummy key (costs no plan usage). Never use a real key. → Applies to: S2.3. Cost if wrong: none.

Answers from the parent (2026-11-27; no question remains OPEN):

- Q-S-1 [D] (asked by Tasks S1.1–S1.7) BytePlus key not set; run S1 now or wait?
  → **Run S1 as NOT RUN now.** S1 tasks still write the full scripts (request builders from the researched shapes, budget ledger, redaction, `--dry-run` printing the exact request bodies with placeholders); every live run prints `NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset` and exits 0. Each S1 task's acceptance = script committed, redacted dry-run output recorded in `docs/spikes/S1.md`, `node --test` unit tests of the request builders / reconciliation heuristic / redaction, and the exact re-run command. S1.6 records the identity-path analysis from docs only. S1.1–S1.4 + S1.7 are re-run with a key before slice 1 tasks 1.14/1.16 (PL-4). S1.6 spec fact updates = docs-sourced facts only, labelled "docs 2026-11-27, not exercised". Source: human 2026-11-27, DL-26, PLAN PL-4. Applies to: S1.1–S1.7.
- Q-S-2 [A] (asked by Task S1.6) Spend 1 Seedance task on the trusted-output probe?
  → Yes in principle, within the human's cap (≤10 Seedance); moot in Phase 0 (no key). The 1-task budget line stays for the PL-4 re-run. Source: human brief cap; DL-26. Applies to: S1.6.
- Q-S-3 [A] (asked by Tasks S1.3, S1.6) Queued-task cap load test (06 M-2 / 07 T-1, 15 submits)?
  → (a) Leave M-2/T-1 UNVERIFIED; record any `QuotaExceeded` seen. Source: human brief "at most 10 Seedance tasks… anything more → ask me first". Applies to: S1.3, S1.6.
- Q-S-4 [C] (asked by Tasks S1.1, S1.2, S1.4, S1.6, S1.7) Request-body shapes.
  → Use `docs/research/2026-11-27/Q-S-4.md` (official `.md` pages listed there, e.g. https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md, https://docs.byteplus.com/docs/en/modelark/image-generation-api.md); shapes copied into Shared exact values. Its listed deltas vs spec 05/06/07 (`response_format` allows `b64_json`; `return_last_frame` default false → send explicitly; DELETE also deletes finished records; draft validity 7 vs 14 days; `omni_reference_task_type` in the resend list; `seed` documented for 1.0 only; QPS figures not on the task pages; `background` enum documented; prompt-length recommendations) are **fact updates owned by S1.6** (05/06/07), labelled "docs 2026-11-27, not exercised". Source: research note + URLs inside. Applies to: S1.1–S1.7.
- Q-S-5 [C] (asked by Task S1.5) Asset API request details and signing.
  → `docs/research/2026-11-27/Q-S-5.md`. The signing procedure is from the official page https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature. Action names, fields, host, path, method, JSON body, region `ap-southeast-1` and service `ark` come only from the non-official `byteplus-sa/ark-mcp` repo and search summaries → stay **UNVERIFIED** in code comments, S1.md and 05. `ListAssetGroups` needs `Filter:{GroupType:'AIGC'}`. S1.5 is NOT RUN anyway (AK/SK absent, human brief). S1.5 writes the signer + request builders and unit-tests the signature chain against a fixed vector the builder constructs (fixed AK/SK/date/body; expected values computed independently in the test with `node:crypto` step by step), labelled UNVERIFIED (self-consistency, not an official vector). Applies to: S1.5.
- Q-S-6 [C] (asked by Tasks S2.2–S2.7) stdin message shape and related CLI facts.
  → `docs/research/2026-11-27/Q-S-6.md` (https://code.claude.com/docs/en/headless.md, https://code.claude.com/docs/en/cli-reference.md, https://code.claude.com/docs/en/agent-sdk/typescript, https://code.claude.com/docs/en/authentication, https://code.claude.com/docs/en/env-vars). The documented (SDK) line is `{"type":"user","message":{"role":"user","content":[{"type":"text","text":"…"}]},"parent_tool_use_id":null}`; raw CLI stdin is not documented → **S2.3 probes** (that shape first; then without `parent_tool_use_id`; then string `content`) and records the line that works. `--json-schema` + stream-json stays UNVERIFIED → **S2.7 proves it**. `auth status` JSON + exit 0/1 and `CLAUDE_CONFIG_DIR` are documented (S2.7's config-dir item becomes a confirmation). The extra env vars that outrank subscription auth (`CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_PROFILE`/federation vars, `CLAUDE_CODE_USE_BEDROCK`/`_VERTEX`/`_FOUNDRY`, …): the spike still strips **exactly** `ANTHROPIC_API_KEY` + `ANTHROPIC_AUTH_TOKEN` (DL-01, human brief); S2.6 records the rest as a proposed spec change (decision → parent via `kine-spec-change`), not applied. S2.md records the watch item "`--bare` may become the default for `-p`". Builders may run `claude --help`; no reading of `~/.claude`. Applies to: S2.1–S2.7.
- Q-S-7 [D] (asked by Task S2.4) Sample scripts.
  → Deterministic generator + ground truth, committed under `spikes/cli/fixtures/`. Source: human 2026-11-27, DL-26. Applies to: S2.4.
- Q-S-8 [A] (asked by Tasks S2.2–S2.7) Plan-usage budget.
  → Approved up to 34 `claude -p` runs; PLAN S2.4 acceptance requires 5 runs × 3 scripts; a usage-limit hit stops runs and is recorded as evidence. Source: PLAN.md S2.4 row; parent 2026-11-27. Applies to: S2.2–S2.7.
- Q-S-9 [C] (asked by Task S3.1) ffmpeg build inputs.
  → `docs/research/2026-11-27/Q-S-9.md` (https://ffmpeg.org/download.html, https://ffmpeg.org/legal.html, https://github.com/webmproject/libvpx/tags, https://github.com/BtbN/FFmpeg-Builds, https://github.com/actions/runner-images) and `docs/spec/15-build-release.md` §6 Runners/Actions rows: FFmpeg 9.1 (script computes SHA-256 on first download; builder pins it in the script and S3.md); libvpx v1.17.0; LGPL = no `--enable-gpl`/`--enable-nonfree`, verified with `ffmpeg -L` and `-buildconf`; CI `macos-15` (arm64) and `macos-15-intel` (x64) native builds with `brew install nasm pkgconf`; `actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6`; BtbN pinned by asset name `ffmpeg-n9.0-latest-win64-lgpl-shared-9.0.zip` + SHA-256 from that release's `checksums.sha256` captured at run time; floating-tag risk recorded as a 15 §5 open item (S3.5b). Locally: no Homebrew, nasm, pkg-config or gpg (parent will not install system tools) → local x64 build uses `--disable-x86asm`; if libvpx detection needs pkg-config and fails, build locally without libvpx and record it; arm64 = NOT RUN locally (CI only). S3.md notes that software-encoder timings without asm are pessimistic; VideoToolbox HW timings are unaffected. Applies to: S3.1–S3.5b.
- Q-S-10 [D] (asked by Task S3.5a) Notarization scope.
  → Local check only: ad-hoc sign ffmpeg + dylibs with hardened runtime, `codesign --verify`, run ffmpeg from inside the bundle; notarization + clean-mac launch NOT RUN, procedure written, moved to task 1.35. Source: human 2026-11-27, DL-26, PLAN S3.5 row. Applies to: S3.5a, S3.5b.
- Q-S-11 [A] (for the verifier) PASS criteria with NOT RUN parts.
  → (a): NOT RUN is accepted when it has a stated reason, a committed script, the exact command to run it later and an open item; S1 live evidence is gated by PL-4. Source: human brief; DL-26; PLAN PL-4. Applies to: all.
- Q-S-12 [A] Wave-1 prep and cross-unit globs.
  → `.spike-out/` is already in `.gitignore` on `main` and `core.hooksPath` is already `.githooks`: removed from wave-1 prep. Unit F's globs exclude `spikes/**` and `tooling/ffmpeg/**`. `PLAN.md` and `README.md` stay parent-owned. Source: parent 2026-11-27. Applies to: all.

- Q-S-13 [B] (raised by review of Task S2.1) Task S2.1 step text said `childEnv()` strips "four classes" of vars, contradicting Q-S-r11/Q-S-6.
  → Fixed the step text: strip exactly `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` (DL-01). Source: Q-S-6. Applies to: all S2 tasks. Cost if wrong: none (text now matches the binding ruling).
- Q-S-14 [A] (finding of Task S2.1) `--max-turns` (08 §4) is absent from `claude --help` 2.1.330, so the 08 §1 capability probe would mark 2.1.330 `outdated`.
  → S2.3 must run the §4 flag set with `--max-turns` and record whether it is accepted as a hidden flag; S2.6 proposes the spec delta (probe handling of unlisted flags) for the parent's kine-spec-change. Source: docs/spikes/S2.md, fixture `missing-flags-2.1.330.json`. Applies to: S2.3, S2.6.

- Q-S-15 [B] (raised by reviews of Tasks S1.5/S1.7) The refs-source evidence helpers (`refsSource`/`refsEvidence` in `lib.ts`, S1.5) are not wired into `seedream.ts`'s refs-probe manifest, and `seedream.ts` is not in S1.6's Owns.
  → Task S1.6 additionally owns `spikes/byteplus/seedream.ts` (S1 track is sequential, no clash) and wires `refsLimit.source`/`strength` there; it also makes `assets.ts register` reuse a saved `groupId` instead of creating a new group on every rerun. Source: parent ruling 2026-11-27. Applies to: S1.6. Cost if wrong: none (spike code).

- Q-S-16 [D] (owner, during Task S2.4) Run the 120-minute script set?
  → No. The owner asked to skip the 120-minute script (2026-11-27). Remaining 120-min runs are NOT RUN ("skipped by owner"); completed ones are kept as evidence; the ≥95 % metric is computed over completed runs with per-script denominators; the PL-2 chunking decision is provisional if no 120-min run completed. Source: human 2026-11-27. Applies to: S2.4, S2.6.

- Q-S-17 [D] (owner, during Task S2.4) Which live Claude CLI runs remain in Phase 0?
  → None. The owner asked to skip all remaining live `claude -p` runs (2026-11-27; supersedes Q-S-16's scope). S2.4 keeps only runs already completed; S2.5 and S2.7 write their scripts, unit tests and `--dry-run` output (exact argv, stdin line, expected events) but every live run is NOT RUN ("skipped by owner, Q-S-17") with the exact command to run later; S2.6 sets the minimum CLI version from evidence already gathered (S2.1–S2.3 on 2.1.330) plus documented version notes, and lists the unexercised S2.5/S2.7 facts (image Read review, stream-json+`--json-schema` in a resumed turn, `--resume` retry, `CLAUDE_CONFIG_DIR` passthrough) as UNVERIFIED with a re-run task. Source: human 2026-11-27. Applies to: S2.4, S2.5, S2.7, S2.6.

## Tasks

### Task S1.1 — Seedance 2.5 create/get/list/delete round trip with a real key

- **Implements:** `docs/spec/PLAN.md:80` "Seedance 2.5 create/get/list/delete round trip with a real key … Task reaches `succeeded`; video downloaded; statuses & `usage` recorded"; `docs/spec/05-provider-layer.md:39` (endpoints row, quoted in Shared exact values); `05-provider-layer.md:152` "`ProviderStatus = { state: 'queued'|'running'|'succeeded'|'failed'|'cancelled'|'expired'; raw: string; …}`".
- **Exact values:** base URL, auth, `GET /models`, submit/get/list/delete endpoints, `content.video_url`, `content.last_frame_url`, model `dreamina-seedance-2-5-260628`, params from the S1 budget table (all from Shared exact values with sources). Content item shapes: Q-S-4 (starting values given there). Poll: `GET …/tasks/{id}` every 10 s (well under 20 QPS), give up after 30 min. Download `video_url` exactly once (2.5: ≤100 downloads). Budget: 2 Seedance tasks.
- **Interfaces:** `spikes/byteplus/lib.ts` exports `env()` (reads the three `KINE_SPIKE_BYTEPLUS_*`, never logs them), pure builders `buildSeedanceCreate(opts)`, `buildFinalize(draftId, resolution)`, `buildListQuery(filter)`, `buildSeedreamBody(opts)` (unit-tested, used by `--dry-run`), `outDir()`, `ledger` (allocate/record), `request(method, path, body?)` (Bearer auth, returns status + parsed body + selected headers), `redact(value)`, `saveFixture(name, data)` (redacts then asserts clean), `download(url, dest)` (stream to `.part`, sha256, rename). `seedance.ts` subcommands: `models`, `roundtrip`, `delete-probe`, `--dry-run`.
- **Depends on:** none.
- **Owns:** `spikes/byteplus/lib.ts`, `spikes/byteplus/lib.test.ts`, `spikes/byteplus/seedance.ts`, `spikes/byteplus/check-fixtures.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md` (create).
- **Needs deps:** none.
- **Files:** Owns + reads `docs/spec/05-provider-layer.md`, `06-model-manifests.md` §3.1, `07-generation-tracker.md` §2, §9, `14-testing.md:42–47`.
- **Steps:**
  - Tests first (`lib.test.ts`): `redact` covers every rule in Spike conventions; ledger refuses over-allocation and persists before submit; `check-fixtures` flags a planted secret.
  - `seedance.ts models`: `GET /models` (free) → record whether `dreamina-seedance-2-5-260628` and `dola-seedream-5-5-261028` are listed/enabled (redacted fixture `fixtures/models.json`).
  - `roundtrip`: ledger → submit task A → record create response → poll until terminal, recording every distinct raw `status` with elapsed seconds → on `succeeded` download `video_url` and `last_frame_url` to `$KINE_SPIKE_OUT/byteplus/S1.1/` → record `usage` → `GET` list with `filter.task_ids=<A>` and with `filter.model` (fixture of the list item shape).
  - `delete-probe`: ledger → submit task B → `DELETE` immediately → record response, then `GET` B → record final state (docs: queued → `cancelled`, running → no-op). Never `DELETE` task A: docs say DELETE on a finished task deletes the record, and S1.3/S1.6 need it in the list.
  - Write `## S1.1` in `docs/spikes/S1.md` (Result, Ran, Evidence, Facts: status vocabulary vs 05:152, `usage` keys, list item fields, delete semantics, observed queued→succeeded latency for 480p/4 s; Proposed spec deltas; To run later) + an "S1 spend ledger" table (counts only).
- **Acceptance (Phase 0, DL-26 / Q-S-1):** `seedance.ts` + `lib.ts` committed; every live subcommand prints `NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset` and exits 0; the redacted `--dry-run` output of `models`, `roundtrip`, `delete-probe` is pasted into `## S1.1` of S1.md; `node --test` covers the request builders (create body incl. explicit `return_last_frame: true`, list query with repeated `filter.task_ids`), redaction, ledger caps; S1.md lists the exact re-run command and the docs-only facts (status set, DELETE semantics, `usage` keys). **PL-4 re-run acceptance:** task A reaches `succeeded`; MP4 downloaded (size > 0, sha256 recorded); raw statuses and `usage` in redacted fixtures; list item shape and DELETE outcome recorded; ≤2 Seedance tasks.
- **Test:** `node --test spikes/byteplus/lib.test.ts` → all pass · `node spikes/byteplus/seedance.ts roundtrip --dry-run` → exits 0, prints body without secrets · `node spikes/byteplus/check-fixtures.ts` → `clean` · `bash scripts/guard.sh` → `guards: PASS`. Manual (key present): `node spikes/byteplus/seedance.ts models && node spikes/byteplus/seedance.ts roundtrip && node spikes/byteplus/seedance.ts delete-probe`.
- **Review:** full (provider adapter behaviour, keys).
- **Commit:** `chore(spike): exercise seedance task lifecycle`
- **Known questions:** Q-S-1, Q-S-4; rulings Q-S-r4, r5, r6.

### Task S1.2 — Draft → final flow

- **Implements:** `PLAN.md:81` "Draft 480p → final 1080p via `draft_task`; resending seed errors as documented; `draft_task_id` + expiry fields captured"; `05-provider-layer.md:371` (finalize body, omitted fields); `06-model-manifests.md:119` SE-3.
- **Exact values:** draft `draft: true, resolution: '480p'`, duration 4; final `{model, content:[{type:'draft_task', draft_task:{id}}], resolution:'1080p'}`; draft ID validity 14 days (`06-model-manifests.md:131`); expected seed-resend error class `InvalidParameter.*` (`05-provider-layer.md:90`). Budget: 2 Seedance tasks.
- **Interfaces:** `seedance.ts draft-final` subcommand.
- **Depends on:** S1.1.
- **Owns:** `spikes/byteplus/seedance.ts`, `spikes/byteplus/lib.ts`, `spikes/byteplus/lib.test.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md`.
- **Needs deps:** none.
- **Files:** Owns + reads 05 §10, 06 §3.1.
- **Steps:**
  - Ledger → submit draft (480p, `draft:true`) → poll to `succeeded` → download → record every field mentioning draft / expiry / `draft_task_id`.
  - Seed-resend probe first (Q-S-r7): finalize body + `seed: 42` → record response.
  - If rejected: ledger → valid finalize (1080p) → poll → download → record `usage` and resolution of the output (from the response; file inspection is S3's tool, not needed here).
  - Add `## S1.2` to S1.md (facts: draft fields, expiry field names/values, seed-resend behaviour vs docs, 1080p final latency, usage of draft vs final).
- **Acceptance (Phase 0):** `draft-final` subcommand committed; dry-run of draft body, seed-resend probe body and finalize body (no prompt/refs/`duration`/`ratio`/`seed`/`generate_audio`/`omni_reference_task_type`) recorded in S1.md; `node --test` asserts the finalize builder omits every resend-list field; live run NOT RUN with re-run command; S1.md records the docs-only draft validity facts (14 d for IDs ≥ 2026-10-28 10:00 UTC+8, else 7 d). **PL-4 re-run:** draft `succeeded` at 480p; final `succeeded` at 1080p via `draft_task`; seed-resend outcome with exact code/message; `draft_task_id` + expiry fields named; ≤2 Seedance tasks.
- **Test:** `node --test spikes/byteplus/lib.test.ts` · `node spikes/byteplus/seedance.ts draft-final --dry-run` · `node spikes/byteplus/check-fixtures.ts` · `bash scripts/guard.sh`. Manual: `node spikes/byteplus/seedance.ts draft-final`.
- **Review:** full.
- **Commit:** `chore(spike): verify seedance draft to final flow`
- **Known questions:** Q-S-1, Q-S-4; Q-S-r7.

### Task S1.3 — Reconcile lost submit via list

- **Implements:** `PLAN.md:82` "Document list item fields; decide match heuristic (created_at window + params) works on 10 tasks"; `07-generation-tracker.md:145` (BytePlus reconcile row, quoted in Q-S-r9); 07 T-5 "Whether BytePlus list items expose enough params (`resolution`, `ratio`, `duration`, `draft`) for reconcile matching — verify in S1."
- **Exact values:** list endpoint and its **1 QPS** limit (`05-provider-layer.md:39`); window `[submit_started_at − 5 s, submit_started_at + 120 s]`; match fields `resolution`, `ratio`, `duration`, `draft`; `page_size=100` (07) within the documented `≤500` (05). Budget: 1 Seedance task.
- **Interfaces:** `spikes/byteplus/reconcile.ts` with a pure `matchCandidates(listItems, {submitStartedAt, params}, claimedIds)` → `{outcome: 'match'|'none'|'ambiguous', candidates}`; subcommands `lost-submit`, `evaluate-all`, `--dry-run`.
- **Depends on:** S1.2.
- **Owns:** `spikes/byteplus/reconcile.ts`, `spikes/byteplus/reconcile.test.ts`, `spikes/byteplus/lib.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md`.
- **Needs deps:** none.
- **Files:** Owns + reads 07 §8, "Unknown submits".
- **Steps:**
  - Test first: `matchCandidates` (window edges, param mismatch, claimed exclusion, 0/1/>1 outcomes) on synthetic items shaped like the S1.1 list fixture.
  - `lost-submit`: record `submit_started_at` → ledger → submit → write the returned ID only to `$KINE_SPIKE_OUT/byteplus/S1.3/sealed-id.txt` (never read by the matcher) → list (throttle ≥1 s between list calls) → run matcher with all other ledger IDs as claimed → compare to the sealed ID.
  - `evaluate-all`: for each ledger task, treat it as lost with the others claimed and unclaimed → outcome table.
  - `## S1.3` in S1.md: list item field inventory (which of `resolution`, `ratio`, `duration`, `draft`, `created_at` exist and their formats/units), outcome table, recommended heuristic tweaks (as *Decisions for the parent* if they change 07).
- **Acceptance (Phase 0):** `reconcile.ts` committed; `matchCandidates` unit tests green (window edges, param mismatch, claimed exclusion, 0/1/>1 outcomes, 7-day validity of plain task IDs noted); list item field inventory recorded from docs (labelled "docs 2026-11-27, not exercised": `resolution`, `ratio`, `duration`, `draft`, `created_at` are documented on list items, answering T-5 on paper); dry-run of the list query in S1.md; live run NOT RUN with re-run command. **PL-4 re-run:** lost-submit matched or failure mode documented; evaluation table; final ≤10-task table by S1.6 (Q-S-r9); ≤1 Seedance task.
- **Test:** `node --test spikes/byteplus/lib.test.ts spikes/byteplus/reconcile.test.ts` · `node spikes/byteplus/reconcile.ts lost-submit --dry-run` · `node spikes/byteplus/check-fixtures.ts` · `bash scripts/guard.sh`. Manual: `node spikes/byteplus/reconcile.ts lost-submit && node spikes/byteplus/reconcile.ts evaluate-all`.
- **Review:** full.
- **Commit:** `chore(spike): test seedance list reconciliation`
- **Known questions:** Q-S-1, Q-S-3; Q-S-r9.

### Task S1.4 — Seed on 2.x honoured?

- **Implements:** `PLAN.md:83` "Two runs same seed compared (frame hash) → set manifest `seed.supported`"; 05 P-5 "Whether BytePlus honours `seed` on Seedance 2.x (docs list Seedance 1.0 only)"; `06-model-manifests.md:111` "`seed` (P-5; `seed.supported=false` until S1 proves 2.x honours it)".
- **Exact values:** `seed: 42` both runs (Q-S-r8), identical prompt and params (480p, 4 s, 16:9, `generate_audio:false`). Comparison method and threshold: Q-S-r8. `sips` (macOS built-in; quote `sips --help` in Ran). Budget: 2 Seedance tasks.
- **Interfaces:** `seedance.ts seed-check`; pure `bmpMeanAbsDiff(a, b)` in `spikes/byteplus/compare.ts`.
- **Depends on:** S1.3.
- **Owns:** `spikes/byteplus/seedance.ts`, `spikes/byteplus/compare.ts`, `spikes/byteplus/compare.test.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md`.
- **Needs deps:** none.
- **Steps:**
  - Test first: `bmpMeanAbsDiff` on two tiny hand-built BMP buffers (0 and known diff).
  - Ledger → submit both runs back-to-back (seconds apart; this pair is also the "ambiguous" case for S1.6's reconcile evaluation) → poll → download MP4s + last frames.
  - Compute the three comparisons; if the create call rejects `seed`, record the error and stop (verdict false).
  - `## S1.4`: verdict for `seed.supported` with numbers; proposed fact delta for 06 / 05 P-5 / M-1.
- **Acceptance (Phase 0):** `seed-check` + `compare.ts` committed; `bmpMeanAbsDiff` tests green; dry-run body with `seed: 42` (documented range [-1, 2147483647], support documented for Seedance 1.0 only) in S1.md; live run NOT RUN; `seed.supported` stays `false` (06 default). **PL-4 re-run:** verdict with the three numbers or the rejection; ≤2 Seedance tasks.
- **Test:** `node --test spikes/byteplus/compare.test.ts spikes/byteplus/lib.test.ts` · `node spikes/byteplus/seedance.ts seed-check --dry-run` · `node spikes/byteplus/check-fixtures.ts` · `bash scripts/guard.sh`. Manual: `node spikes/byteplus/seedance.ts seed-check`.
- **Review:** full.
- **Commit:** `chore(spike): check seed support on seedance 2.x`
- **Known questions:** Q-S-1, Q-S-4; Q-S-r8.

### Task S1.7 — Seedream sync generation (runs before S1.5, Q-S-r1)

- **Implements:** `PLAN.md:86` "Sizes, `watermark:false`, b64 vs url, refs ≤10, `usage` fields confirmed"; `06-model-manifests.md:63–76` (Seedream params, SD-1 refs ≤10, no seed, 500 IPM); `07-generation-tracker.md:163` "Seedream uses `response_format=url` only if b64 not supported (decide in adapter); its URL is valid 24 h".
- **Exact values:** endpoint `POST /images/generations`; model `dola-seedream-5-5-261028`; sizes `1K`, `2K`, custom `1280x720` (921,600 px = documented minimum, `06:13`); `watermark: false`; `output_format: 'png'`; `response_format` `url` and `b64_json` (Q-S-4); refs field (Q-S-4) with 10 refs (the 1K output's URL repeated, or its data URI); 11-refs probe expected `InvalidParameter.*`. Client timeout 180 s for sync image calls (`05-provider-layer.md:30`). Budget: 4 Seedream images.
- **Interfaces:** `spikes/byteplus/seedream.ts` subcommands `matrix`, `--dry-run`; outputs to `$KINE_SPIKE_OUT/byteplus/S1.7/` with a `manifest.json` (local) listing file, size, size param, response_format, created time and the (local-only) URL expiry, for S1.5/S1.6.
- **Depends on:** S1.4.
- **Owns:** `spikes/byteplus/seedream.ts`, `spikes/byteplus/lib.ts`, `spikes/byteplus/lib.test.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md`.
- **Needs deps:** none.
- **Steps:**
  - Prompt: a stylized, non-human subject for the size runs; make the 1K run a cartoon-fox turnaround sheet so S1.6 can reuse it as an "unedited Seedream output" character.
  - Run 1K/url, 2K/b64, custom 1280x720, 10-refs; then the 11-refs probe; record per call: latency, `usage`, returned dimensions (from PNG header), url vs b64 presence.
  - Inspect each image for a watermark (the builder may open the PNG with Read and describe it) → record.
  - `## S1.7`: facts for sizes, watermark, b64 support, refs limit behaviour, `usage` keys, observed latency (latency seed for 06 §4 "Sync image").
- **Acceptance (Phase 0):** `seedream.ts` committed; dry-run bodies for the 4 calls + the 11-refs probe in S1.md; builder tests (tier vs `WxH` exclusive, `image` string/array, `response_format`, `watermark:false` always sent because the API default is true); docs-only facts recorded (b64 allowed, `usage` keys, `background` enum); live run NOT RUN. **PL-4 re-run:** each property confirmed or refuted with a redacted fixture; ≤4 images.
- **Test:** `node --test spikes/byteplus/lib.test.ts` · `node spikes/byteplus/seedream.ts matrix --dry-run` · `node spikes/byteplus/check-fixtures.ts` · `bash scripts/guard.sh`. Manual: `node spikes/byteplus/seedream.ts matrix`.
- **Review:** full.
- **Commit:** `chore(spike): exercise seedream generation`
- **Known questions:** Q-S-1, Q-S-4; Q-S-r1.

### Task S1.5 — Asset library with AK/SK

- **Implements:** `PLAN.md:84` "Signed `CreateAssetGroup`/`CreateAsset` (from Seedream output URL)/`GetAsset`→`Active`; `asset://` accepted by Seedance; error shape without Advanced Creation Rights recorded"; `05-provider-layer.md:312–342` (§8, quoted in Shared exact values); 05 P-8 "BytePlus asset `ProjectName` default and cheap AK/SK test call".
- **Exact values:** signing procedure and the UNVERIFIED asset request details from Shared exact values (Q-S-5): POST `https://ark.ap-southeast-1.byteplusapi.com/?Action=<X>&Version=2024-01-01`, JSON body, region `ap-southeast-1`, service `ark`, signed headers `content-type;host;x-content-sha256;x-date`; `CreateAssetGroup{Name, GroupType:'AIGC', ProjectName:'default'}`, `CreateAsset{GroupId, URL, AssetType:'Image', Name, ProjectName}`, `GetAsset{Id, ProjectName}`, `ListAssetGroups{Filter:{GroupType:'AIGC'}, ProjectName}`; `GetAsset` poll every 5 s, ≤10 min; every UNVERIFIED value carries a code comment `// UNVERIFIED (ark-mcp, Q-S-5)`; Seedance ref `{type:'image_url', image_url:{url:'asset://<id>'}, role:'reference_image'}` (Q-S-4). Budget: 1 Seedream image (+1 retry), 1 Seedance task.
- **Interfaces:** `spikes/byteplus/assets.ts` with pure `sign(request, {ak, sk, date, region, service})` returning canonical request, string-to-sign, signature and headers; `assets.test.ts` checks it against a fixed vector the builder constructs (fixed fake AK/SK, date, body; expected intermediates computed step by step in the test with `node:crypto`), labelled UNVERIFIED (self-consistency, no official vector); subcommands `test-access`, `register`, `use`, `--dry-run`.
- **Depends on:** S1.7.
- **Owns:** `spikes/byteplus/assets.ts`, `spikes/byteplus/assets.test.ts`, `spikes/byteplus/lib.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md`.
- **Needs deps:** none (`node:crypto` HMAC-SHA256).
- **Steps:**
  - Without `KINE_SPIKE_BYTEPLUS_ACCESS_KEY`/`_SECRET_KEY`: write and unit-test the script, print `NOT RUN: AK/SK not set`, record NOT RUN in S1.md, commit.
  - With AK/SK: `test-access` (`ListAssetGroups`) → record result/error shape (P-8 cheap test). If it fails for missing Advanced Creation Rights, record the exact error shape and stop (that is the required "error shape" evidence).
  - `register`: fresh Seedream sheet (ledger) → `CreateAssetGroup` → `CreateAsset` with the fresh URL (< 24 h) → poll `GetAsset` to `Active`/`Failed` → record timings and `ProjectName` behaviour.
  - `use`: ledger → Seedance 480p/4 s with the `asset://` ref → record acceptance/rejection and output.
  - `## S1.5`: facts (signing works, `ProjectName` default, Active latency, `asset://` accepted, error shapes); P-7 (headshot crop vs sheet) recorded as not testable without a public URL for the crop.
- **Acceptance (Phase 0, AK/SK absent):** signer + request builders + subcommands committed; signature-chain test green; redacted dry-run (signature and `Authorization` shown as `<REDACTED>`) in S1.md; every non-official value listed as UNVERIFIED; live run NOT RUN with re-run command (needs AK/SK and Advanced Creation Rights; not part of PL-4's required set). **Re-run with AK/SK:** each PLAN acceptance item recorded (Active or failure shape; `asset://` accepted or rejected with code); budget respected.
- **Test:** `node --test spikes/byteplus/assets.test.ts spikes/byteplus/lib.test.ts` · `node spikes/byteplus/assets.ts register --dry-run` (signature/headers redacted) · `node spikes/byteplus/check-fixtures.ts` · `bash scripts/guard.sh`. Manual: `node spikes/byteplus/assets.ts test-access && node spikes/byteplus/assets.ts register && node spikes/byteplus/assets.ts use`.
- **Review:** full (request signing, secret handling).
- **Commit:** `chore(spike): register ai character in asset library`
- **Known questions:** Q-S-1, Q-S-4, Q-S-5.

### Task S1.6 — Uploaded-sheet path (G-4) + S1 close-out

- **Implements:** `PLAN.md:85` "Decide: (a) trusted-output route (unedited Seedream output, base64) accepted? (b) needs public URL? Result written into [05] open items"; `05-provider-layer.md:336` (strategy options a/b/c, quoted); README G-4; Q-S-r2 close-out for 05/06/07; Q-S-r9 final reconcile table.
- **Exact values:** trusted-output route per `05-provider-layer.md:336` "(c) rely on the 'trusted output' route, where Seedance accepts unedited outputs of the same account's Seedance 2.x/Seedream 5.0 within 30 days" (https://docs.byteplus.com/en/docs/modelark/seedance-portrait-asset-guide); probe = Seedance 480p/4 s with the S1.7 cartoon-fox PNG as a base64 data URI image ref, role `reference_image` (Q-S-2: yes; 1 Seedance task at the PL-4 re-run, NOT RUN in Phase 0). Error to watch: 400 `Input*SensitiveContentDetected.PrivacyInformation` → `real_person_detected` (`05-provider-layer.md:88`).
- **Interfaces:** `assets.ts trusted-output` subcommand; `reconcile.ts evaluate-all` (existing).
- **Depends on:** S1.5.
- **Owns:** `spikes/byteplus/assets.ts`, `spikes/byteplus/fixtures/**`, `docs/spikes/S1.md`, `docs/spec/05-provider-layer.md`, `docs/spec/06-model-manifests.md`, `docs/spec/07-generation-tracker.md`. Also `spikes/byteplus/seedream.ts` (Q-S-15).
- **Needs deps:** none.
- **Steps:**
  - Write the `trusted-output` subcommand (dry-run body recorded); live probe NOT RUN in Phase 0 (budget line kept for the PL-4 re-run, Q-S-2). `reconcile.ts evaluate-all` is NOT RUN (no tasks exist); re-run command recorded.
  - Write `## S1.6` identity-path analysis **from docs only** (Q-S-1): options (a)/(b)/(c) of 05 §8 against `docs/research/2026-11-27/Q-S-4.md` and `Q-S-5.md` (Seedance image `url` accepts URL, base64 data URI or `asset://`; `CreateAsset` needs an accessible/public URL, base64 not stated; Seedream URLs public HTTPS for 24 h; rights tiers and the Entry-tier conflict between sources), with a recommendation under *Decisions for the parent* (the G-4/P-1 strategy is a parent decision, Q-S-r2).
  - Close-out (fact updates only, Q-S-r2), every one labelled "docs 2026-11-27, not exercised" with the research note + URL: the Q-S-4 deltas (05: DELETE semantics, resend list incl. `omni_reference_task_type`, QPS figures not on task pages, P-5 seed documented for 1.0 only; 06: `return_last_frame` API default false, Seedream `response_format` allows `b64_json`, `background` enum (M-8 partial), prompt-length recommendations (M-1 partial), draft validity 14 d / 7 d; 07: T-5 list fields documented, draft/task ID validity for reconcile) and the Q-S-5 facts (05 §1/§8: POST, `ListAssetGroups` requires `Filter`, same `ProjectName` on create/get, image limits; non-official items stay UNVERIFIED with source named). Exercised items (P-2, P-7, P-8, M-2/T-1, T-4, M-9, `seed.supported`) stay UNVERIFIED with "S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `<command>`".
  - Add to S1.md: "Proposed PLAN.md / README deltas" (PL-1 re-plan note for slice 2 tasks 2.10–2.12; G-4) and "Proposed 09 delta" (E-2) for the parent.
- **Acceptance (Phase 0):** docs-only G-4 analysis with a recommendation for the parent; docs-sourced fact updates in 05/06/07 labelled "docs 2026-11-27, not exercised"; every exercised item annotated NOT RUN with its re-run command; no decision text changed by the builder. **PL-4 re-run:** final reconcile table (≤10 tasks), probe result, facts upgraded to VERIFIED.
- **Test:** `node --test spikes/byteplus/*.test.ts` · `node spikes/byteplus/assets.ts trusted-output --dry-run` · `node spikes/byteplus/check-fixtures.ts` · `bash scripts/guard.sh` · `git diff --stat main...HEAD -- docs/spec` shows only 05/06/07 changed by S1 tasks.
- **Review:** light (docs), but the reviewer checks every spec edit against a fixture or S1.md line.
- **Commit:** `docs(spike): record identity registration findings`
- **Known questions:** Q-S-1, Q-S-2, Q-S-3; Q-S-r2, r9.

### Task S2.1 — Find `claude` from a GUI-launched Electron app (mac + win)

- **Implements:** `PLAN.md:92` "Resolves via login shell & known paths on both OS, ≤5 s"; `08-llm-backends.md:121–136` (§1 detection table, version regex, capability probe).
- **Exact values:** order: override → `$SHELL -ilc 'command -v claude'` (timeout 5 s, stdout last line) → Windows `where.exe claude` → known paths mac `~/.local/bin/claude`, `/opt/homebrew/bin/claude`, `/usr/local/bin/claude`, `$(npm prefix -g)/bin/claude`; Windows `%USERPROFILE%\.local\bin\claude.exe`, `%APPDATA%\npm\claude.cmd`; `claude --version` → `^(\d+\.\d+\.\d+)`; probe `claude --help` for every §4 flag (`--input-format`, `--output-format`, `--verbose`, `--session-id`, `--resume`, `--json-schema`, `--tools`, `--disallowedTools`, `--permission-mode`, `--safe-mode`, `--strict-mcp-config`, `--max-turns`, `--append-system-prompt-file`, `--model`, `--effort`). All `08-llm-backends.md:123–136`, `:182–214`.
- **Interfaces:** `spikes/cli/lib.ts` (`childEnv()` per Q-S-r11, `redact()`, `outDir()`, `spawnCapture(bin, args, {env, cwd, stdin, timeoutMs})` with `shell:false`); `spikes/cli/detect.ts` (`--gui-env`, `--platform`, `--dry-run`) printing `{path, source, version, missingFlags, elapsedMs}`.
- **Depends on:** none.
- **Owns:** `spikes/cli/lib.ts`, `spikes/cli/lib.test.ts`, `spikes/cli/detect.ts`, `spikes/cli/check-fixtures.ts`, `spikes/cli/fixtures/**`, `docs/spikes/S2.md` (create; PLAN first lists it under S2.2, but S2.1 creates it so its findings have a home).
- **Needs deps:** none.
- **Steps:**
  - Tests first: version regex; `--help` flag-set parser on a captured help text; `childEnv()` strips exactly `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` (Q-S-r11, Q-S-6); `redact()` home/e-mail rules.
  - Run normally and under the simulated GUI env (Q-S-r10, via `env -i … node spikes/cli/detect.ts`), 5 times each → timing per source; record which step resolved it and whether the login shell printed noise before the path.
  - Save `claude --help` output (redacted) as `fixtures/help-2.1.330.txt` and the missing-flag result.
  - Windows path: code + `## S2.1 → To run later` command (`node spikes\cli\detect.ts` on Windows with Node 24); NOT RUN locally (Q-S-r19).
- **Acceptance:** macOS: resolves `/Users/hassan/.local/bin/claude` (shown as `<HOME>/.local/bin/claude`) under the GUI-like env in ≤5 s, source and timing recorded; every §4 flag present in 2.1.330's help or listed as missing; Windows NOT RUN with command.
- **Test:** `node --test spikes/cli/lib.test.ts` · `node spikes/cli/detect.ts --dry-run` · `env -i HOME="$HOME" USER="$USER" LOGNAME="$LOGNAME" SHELL="$SHELL" TMPDIR="$TMPDIR" PATH=/usr/bin:/bin:/usr/sbin:/sbin "$(command -v node)" spikes/cli/detect.ts --gui-env` → prints a path and `elapsedMs ≤ 5000` · `node spikes/cli/check-fixtures.ts` · `bash scripts/guard.sh`.
- **Review:** full (LLM backend detection, env handling).
- **Commit:** `chore(spike): resolve claude cli path from gui app`
- **Known questions:** Q-S-r10, r11, r19.

### Task S2.2 — Auth status & failure outputs

- **Implements:** `PLAN.md:93` "`claude auth status` JSON/exit codes for signed-in/out captured; `-p` output when signed out captured (fixtures)"; `08-llm-backends.md:142–159` (§2), `:246–257` (§6 signals), 09 E-1.
- **Exact values:** `claude auth status` (JSON default; exit 0 / 1; fields `authMethod` ∈ `none, claude.ai, oauth_token, api_key, api_key_helper, third_party`, `loginExpiresAt` 2.1.318+, `configDirectory`), Test ping `claude -p 'Reply with OK' --output-format json --tools '' --max-turns 1`; signed-out markers `Not logged in`, `authentication_failed`, `OAuth session expired` (all 08). Budget: ≤2 `-p` runs.
- **Interfaces:** `spikes/cli/auth.ts` subcommands `status`, `ping`, `signed-out`, `--dry-run`.
- **Depends on:** S2.1.
- **Owns:** `spikes/cli/auth.ts`, `spikes/cli/lib.ts`, `spikes/cli/lib.test.ts`, `spikes/cli/fixtures/**`, `docs/spikes/S2.md`.
- **Needs deps:** none.
- **Steps:**
  - `status` signed in (child env per Q-S-r11): stdout JSON (redacted: e-mail, org, account IDs), exit code, field list → `fixtures/auth-status-signed-in.json`.
  - `ping` once signed in → `fixtures/ping-signed-in.json` (`type`, `subtype`, `is_error`, `result`, `total_cost_usd`, `usage` keys).
  - `signed-out` (Q-S-r12): `auth status` and the ping under an empty `CLAUDE_CONFIG_DIR` → stdout, stderr, exit codes → fixtures; if still signed in → finding + NOT RUN for that half.
  - `## S2.2`: exit codes and markers table (signed in / out), what `-p` prints signed out, `is_error`/`subtype` values (feeds 08 §6, C-3, 09 E-1).
- **Acceptance:** signed-in `auth status` and ping fixtures with exit codes; signed-out fixtures or a recorded NOT RUN with reason; no read of `~/.claude` anywhere in code or commands (reviewer greps).
- **Test:** `node --test spikes/cli/lib.test.ts` · `node spikes/cli/auth.ts status --dry-run` · `node spikes/cli/auth.ts status` · `node spikes/cli/check-fixtures.ts` · `bash scripts/guard.sh` · `grep -rn "\.claude" spikes/cli --include=*.ts` → no path reads (only the binary name/flags).
- **Review:** full (auth, credentials rule DL-01).
- **Commit:** `chore(spike): capture cli auth and error outputs`
- **Known questions:** Q-S-8; Q-S-r11, r12.

### Task S2.3 — Flag combo works

- **Implements:** `PLAN.md:94` "Flag set from [08 §4] (stream-json in/out, `--session-id`, `--json-schema`, `--tools`, `--disallowedTools`, `dontAsk`, `--safe-mode --strict-mcp-config`, `--effort`, `--append-system-prompt-file`) returns `structured_output`; write attempt denied; stripped `ANTHROPIC_API_KEY` keeps subscription auth"; `08-llm-backends.md:182–224`; 12 §6.
- **Exact values:** the §4 block verbatim: `claude -p --input-format stream-json --output-format stream-json --verbose --session-id <uuid v4> --json-schema '<schema JSON>' --tools "Read,Glob,Grep" --disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*" --permission-mode dontAsk --safe-mode --strict-mcp-config --max-turns <n> --append-system-prompt-file <tmp>/system.md [--effort <level>]`; `--effort` ∈ `low|medium|high|xhigh|max`; session ID = `crypto.randomUUID()` (UUID v4, not ULID, 08:203); stdin message shape: **Q-S-6**. Budget: ≤6 runs.
- **Interfaces:** `spikes/cli/run.ts` with pure `buildArgs(opts)` (unit-tested: exact order and values above) and `runClaude(opts)` → `{events[], result, exitCode, stderr, elapsedMs}`; scenarios `read-schema`, `write-denied`, `strip-key`, `--dry-run`.
- **Depends on:** S2.2.
- **Owns:** `spikes/cli/run.ts`, `spikes/cli/run.test.ts`, `spikes/cli/lib.ts`, `spikes/cli/fixtures/**`, `docs/spikes/S2.md`.
- **Needs deps:** none.
- **Steps:**
  - Test first: `buildArgs` snapshot equals the §4 list; stdin line builder for each probe shape.
  - Stdin probe (Q-S-6): try `{"type":"user","message":{"role":"user","content":[{"type":"text","text":"…"}]},"parent_tool_use_id":null}` first; if rejected, the same without `parent_tool_use_id`; then with string `content`. Record the first line that works (fixture) and the errors of the others; later scenarios use the working shape.
  - `read-schema`: temp project dir (Q-S-r13) with `notes.txt`; schema `{type:'object', required:['firstLine'], additionalProperties:false, properties:{firstLine:{type:'string'}}}`; effort `low`; max turns 3 → expect `structured_output.firstLine` equals the file's first line.
  - `write-denied`: ask Claude to create `out.txt` via any tool → expect no file, a denial visible in events/result.
  - `strip-key` (Q-S-r20): with dummy key + stripping on → success with subscription; stripping off → auth failure; record both (redacted).
  - Record any flag that errors as `llm_incompatible`-type stderr; if stream-json + `--json-schema` fails, record it and re-run with `--output-format json` (08 C-6 fallback).
  - `## S2.3`.
- **Acceptance:** working stdin line recorded; `structured_output` present and valid in the read scenario; write attempt denied with no file created; strip test shows subscription auth with the dummy key stripped; event/result fixtures saved; ≤6 runs.
- **Test:** `node --test spikes/cli/run.test.ts spikes/cli/lib.test.ts` · `node spikes/cli/run.ts read-schema --dry-run` · `node spikes/cli/run.ts read-schema && node spikes/cli/run.ts write-denied && node spikes/cli/run.ts strip-key` · `node spikes/cli/check-fixtures.ts` · `bash scripts/guard.sh`.
- **Review:** full (LLM backend, sandboxing).
- **Commit:** `chore(spike): validate headless flag combination`
- **Known questions:** Q-S-6, Q-S-8; Q-S-r11, r13, r20.

### Task S2.4 — Scene extraction reliability

- **Implements:** `PLAN.md:95` "5 runs × 3 scripts (5 min, 30 min, 120 min): ≥95 % schema-valid first try; no invented fields; latency recorded; chunking decision for long scripts"; `08-llm-backends.md:276`, `:287–292` (`script.extract` fields), `:352` (context: script text only), 08 C-4, PLAN PL-2.
- **Exact values:** schema per Q-S-r14; tools `""` (`--tools ""`, text step); max turns 3; effort `high`; timeout 300 s (08:262) — runs exceeding it are recorded as timeouts but allowed to finish up to 1800 s so latency is still measured; instruction includes "never invent; null if not in script" (08:292). Budget: 15 + ≤3 runs.
- **Interfaces:** `spikes/cli/extract.ts` (`--script <5|30|120>`, `--runs 5`, `--dry-run`) using `run.ts`'s `runClaude`; validator `validateExtract(output, schema)` + `inventedCheck(output, groundTruth)`.
- **Depends on:** S2.3.
- **Owns:** `spikes/cli/extract.ts`, `spikes/cli/extract.test.ts`, `spikes/cli/fixtures/scripts/**` (per Q-S-7), `spikes/cli/fixtures/extract/**`, `spikes/cli/lib.ts`, `docs/spikes/S2.md`.
- **Needs deps:** none.
- **Steps:**
  - Fixture scripts per Q-S-7 answer (recommended: `fixtures/scripts/gen-script.ts` + generated `script-005min.md`, `script-030min.md`, `script-120min.md` + `*.truth.json`).
  - Tests first: validator rejects extra properties / wrong types; invented check flags a name absent from ground truth/script text.
  - 5 runs × 3 scripts, sequential (08 §6 concurrency 2 is the product default; sequential keeps latency clean): per run schema-valid first try (y/n), invented items, `missing[]` counts, `elapsedMs`, `total_cost_usd`, `usage`, output size; store per-run summaries (not full outputs of the 120-min runs if > 1 MB; keep one full sample).
  - Decide chunking with numbers (validity, latency vs 300 s, output truncation) → *Decision for the parent* (PL-2 / task 1.22a).
- **Acceptance:** 15-run table; valid-first-try rate per script and overall vs ≥95 %; invented-field count; latency p50/max per script; chunking recommendation with evidence; ≤18 runs.
- **Test:** `node --test spikes/cli/extract.test.ts spikes/cli/lib.test.ts` · `node spikes/cli/extract.ts --script 5 --dry-run` · `node spikes/cli/extract.ts --script 5 --runs 5 && node spikes/cli/extract.ts --script 30 --runs 5 && node spikes/cli/extract.ts --script 120 --runs 5` · `node spikes/cli/check-fixtures.ts` · `bash scripts/guard.sh`.
- **Review:** full (LLM backend).
- **Commit:** `chore(spike): measure scene extraction reliability`
- **Known questions:** Q-S-7, Q-S-8; Q-S-r14.

### Task S2.5 — Image review via Read

- **Implements:** `PLAN.md:96` "Claude reads 4 frames + sheet from cwd; returns review schema"; `08-llm-backends.md:281` (`draft.review` row), `:357` (context: ShotSpec, frame paths, locked sheet paths), `:363–380` (§10), `:346` "Images are passed as project-relative paths for `Read`".
- **Exact values:** tools `Read,Glob,Grep`; max turns 6; effort `medium`; timeout 240 s (08:262); schema per Q-S-r14; frames at project-relative `scenes/S001_test/SH01/keyframes/frames/f10.png … f90.png` and sheet `sheets/characters/fox/default/sheet_v01.png` (path patterns from `10-storage-media.md:18–22`, `:57–59`). Budget: ≤3 runs.
- **Interfaces:** `spikes/cli/review.ts` (`--dry-run`), `spikes/cli/png.ts` (pure PNG encoder, unit-tested).
- **Depends on:** S2.4.
- **Owns:** `spikes/cli/review.ts`, `spikes/cli/png.ts`, `spikes/cli/png.test.ts`, `spikes/cli/fixtures/review/**`, `docs/spikes/S2.md`.
- **Needs deps:** none.
- **Steps:**
  - Test first: PNG encoder output has valid signature/IHDR/CRC and decodes with `sips -g pixelWidth`.
  - Generate images (Q-S-r15) in the temp project dir; ShotSpec-like text in the prompt; run review; check the events show `Read` calls on all 5 files and the output validates; record verdict and whether the off-colour frame was flagged.
  - `## S2.5` with timing, turns used vs max 6 (C-5), cost estimate.
- **Acceptance:** schema-valid `structured_output`; stream events prove all 4 frames + sheet were read via `Read` from the cwd; ≤3 runs.
- **Test:** `node --test spikes/cli/png.test.ts` · `node spikes/cli/review.ts --dry-run` · `node spikes/cli/review.ts` · `node spikes/cli/check-fixtures.ts` · `bash scripts/guard.sh`.
- **Review:** full.
- **Commit:** `chore(spike): test draft frame review`
- **Known questions:** Q-S-6, Q-S-8; Q-S-r13, r14, r15.

### Task S2.7 — Stream, resume, config dir

- **Implements:** `PLAN.md:97` "stream-json + `--json-schema` together OK (else fall back to `json`); `--resume <id>` retry turn works after a print run; `CLAUDE_CONFIG_DIR` passthrough works; stream event fixtures recorded"; 08 C-6; `08-llm-backends.md:177` (config dir), `:228` (stream handling; "Event shapes other than `result` are UNVERIFIED in detail → fixtures from S2.7"), `:242` (retry via resume); `14-testing.md:56` (fake `claude` replays S2.7 fixtures).
- **Exact values:** `--resume <session-id>` (08:204); retry message "Your previous output failed validation: …; return the corrected object" (08:242); `CLAUDE_CONFIG_DIR` env passthrough, verified via `auth status`'s `configDirectory` field (08:177) — never by reading the folder. Budget: ≤5 runs.
- **Interfaces:** `spikes/cli/stream.ts` scenarios `schema-stream`, `resume-retry`, `config-dir`, `--dry-run`; fixtures under `spikes/cli/fixtures/stream/<scenario>.ndjson` usable by `tooling/fake-claude` later.
- **Depends on:** S2.5.
- **Owns:** `spikes/cli/stream.ts`, `spikes/cli/stream.test.ts`, `spikes/cli/fixtures/stream/**`, `spikes/cli/lib.ts`, `docs/spikes/S2.md`.
- **Needs deps:** none.
- **Steps:**
  - Test first: NDJSON line splitter (partial lines, non-JSON lines to stderr bucket) and event-type inventory.
  - `schema-stream`: stream-json in/out + `--json-schema` → full event inventory (`type`/`subtype` of each line, `init` fields, final `result`) → fixture.
  - `resume-retry`: run 1 normally with `--session-id <uuid>`; then `--resume <same uuid>` with the 08:242 retry message and a stricter schema → confirm the same `session_id` continues and returns valid output (forcing a real validation failure is unreliable, so the retry turn is exercised directly); also `--resume` of an unknown UUID → record the error (fallback path in 08 §5).
  - `config-dir`: `auth status` with `CLAUDE_CONFIG_DIR=<temp dir>` → `configDirectory` equals it (no run cost); confirms the documented behaviour (Q-S-6) on 2.1.330.
  - Handle results by `type` (a `result` may be followed by other events; init is `type:'system', subtype:'init'`; error-arm results carry `errors[]`, Q-S-6); record any `StructuredOutput` tool events seen with `--tools` restrictions.
  - Also capture: `num_turns`, `duration_ms` presence (08:240), `subtype` values seen.
- **Acceptance:** each of the four PLAN items PASS/FAIL with fixtures; if stream-json + schema fails, the `json` fallback result recorded (pre-decided by C-6); ≤5 runs.
- **Test:** `node --test spikes/cli/stream.test.ts spikes/cli/lib.test.ts` · `node spikes/cli/stream.ts schema-stream --dry-run` · `node spikes/cli/stream.ts schema-stream && node spikes/cli/stream.ts resume-retry && node spikes/cli/stream.ts config-dir` · `node spikes/cli/check-fixtures.ts` · `bash scripts/guard.sh`.
- **Review:** full.
- **Commit:** `chore(spike): verify stream-json sessions and resume`
- **Known questions:** Q-S-6, Q-S-8; Q-S-r12, r13.

### Task S2.6 — Set minimum CLI version + S2 close-out

- **Implements:** `PLAN.md:98` "Min version stated in [08]"; `08-llm-backends.md:134` "Minimum | First version that passes spike S2 end-to-end (baseline: 2.1.330, tested locally)"; 08 C-2, C-3, C-4, C-5, C-6; 09 E-1; Q-S-r2.
- **Exact values:** tested version from S2.1 (`claude --version` → 2.1.330 expected); per-flag introduction versions remain UNVERIFIED unless `claude --help`/docs evidence exists (only one version is installed, so only "present in 2.1.330" can be verified).
- **Interfaces:** none (docs).
- **Depends on:** S2.7.
- **Owns:** `docs/spikes/S2.md`, `docs/spec/08-llm-backends.md`, `docs/spec/09-offline-errors.md`.
- **Needs deps:** none.
- **Steps:**
  - Summarize S2 results table (S2.1–S2.7) at the top of S2.md.
  - 08 fact updates: §1 Minimum = 2.1.330 if S2.1–S2.5 and S2.7 passed end-to-end on it (else state the blocker and leave it to the parent); per-flag "present in 2.1.330 (`--help`, S2.1)"; §4 `--json-schema` + stream-json status; `--effort` verified in local help; §5 field statuses (`num_turns`, `duration_ms`, `error_max_turns` if seen); §6 exit codes/markers from S2.2; §3 `CLAUDE_CONFIG_DIR` passthrough; C-2..C-6 status lines; stdin message shape (if Q-S-6 was settled by the probe).
  - 09 E-1 status from S2.2 fixtures.
  - Fact updates from `docs/research/2026-11-27/Q-S-6.md` ("Differences" 1–12, with URLs): `CLAUDE_CONFIG_DIR` documented + Keychain keyed to it; `configDirectory` 2.1.268+; `--effort` documented incl. `ultracode`; `--session-id` documented; §5 `num_turns`/`duration_ms`/`error_max_turns` verified, error arm uses `errors[]`; §5 "find `result` by type" and `system/init` naming; `-p` Manual-mode default from 2.1.302.
  - *Decisions for the parent* (not applied): stripping additional auth-ranking env vars (`CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_PROFILE`/federation vars, `CLAUDE_CODE_USE_BEDROCK`/`_VERTEX`/`_FOUNDRY`) per Q-S-6 → `kine-spec-change`; chunking (PL-2); timeout changes (08:262 "tunable after S2"); max-turns tuning; any flag removal.
  - Watch item in S2.md (and proposed 08 open item): "`--bare` will become the default for `-p` in a future release" (headless.md) would block subscription login; the capability probe must detect it.
- **Acceptance:** 08 §1 states the minimum version with evidence and date; every S2-owned UNVERIFIED line in 08/09 updated or annotated NOT RUN; decisions listed for the parent, not applied.
- **Test:** `bash scripts/guard.sh` · `git diff --stat main...HEAD -- docs/spec` shows only 08/09 changed by S2 tasks · `grep -n "S2" docs/spec/08-llm-backends.md` shows evidence links.
- **Review:** light.
- **Commit:** `docs(spike): set minimum claude cli version`
- **Known questions:** Q-S-6; Q-S-r2, r11.

### Task S3.1 — LGPL ffmpeg builds

- **Implements:** `PLAN.md:104` "mac arm64 + x64 LGPL (no gpl/nonfree) with videotoolbox, prores_ks, libvpx?; win BtbN `lgpl-shared`; `ffmpeg -buildconf` attached"; `15-build-release.md:48–55` (§5), `:66` (nightly "ffmpeg mac build cache refresh"), `:72` (cache keyed by version+flags); `10-storage-media.md:120–132` (§8, `resources/ffmpeg/<platform>-<arch>/` layout, `LICENSE.ffmpeg.txt`, source link, configure line).
- **Exact values:** configure must include `--enable-shared --enable-videotoolbox` and must not include `--enable-gpl`/`--enable-nonfree` (15 §5); encoders to confirm: `prores_ks`, `h264_videotoolbox`, `hevc_videotoolbox`, `aac`, optional `libvpx-vp9` (10 §5); `ffmpeg -L` license line should say LGPL; CI check fails on gpl/nonfree in `-buildconf` (15:55). Build inputs per Q-S-9 / Shared exact values: FFmpeg 9.1 tarball (SHA-256 computed on first download, then pinned in `build-mac.sh` and S3.md), libvpx v1.17.0 tarball (same pinning), CI jobs on `macos-15` (arm64) and `macos-15-intel` (x64) with `brew install nasm pkgconf`, `actions/checkout@v7`, `actions/setup-node@v7`, `pnpm/action-setup@v6` (only if a job needs pnpm), Windows asset `ffmpeg-n9.0-latest-win64-lgpl-shared-9.0.zip` from BtbN release `latest`, verified against that release's `checksums.sha256` fetched at run time.
- **Interfaces:** `tooling/ffmpeg/build-mac.sh <arm64|x86_64> [--no-asm]` → installs to `${KINE_FFMPEG_PREFIX:-$KINE_SPIKE_OUT/ffmpeg/darwin-<x64|arm64>}` (`bin/ffmpeg`, `bin/ffprobe`, `lib/*.dylib` with `@loader_path/../lib` rpath so the folder is relocatable), writes `buildconf.txt`, `encoders.txt`, `LICENSE.ffmpeg.txt`, `SOURCE.txt` (tarball URL + checksum + configure line); `tooling/ffmpeg/check-lgpl.sh <ffmpeg>` (fails on gpl/nonfree, lists required encoders); `.github/workflows/ffmpeg.yml` jobs `mac-arm64` (`macos-15`), `mac-x64` (`macos-15-intel`), `win-x64` (`windows-latest`; BtbN download + SHA-256 verify against `checksums.sha256` + `-buildconf`), each uploading `-buildconf` and the build as artifacts.
- **Depends on:** none (Q-S-9 answered).
- **Owns:** `tooling/ffmpeg/build-mac.sh`, `tooling/ffmpeg/check-lgpl.sh`, `tooling/ffmpeg/README.md`, `.github/workflows/ffmpeg.yml`, `docs/spikes/S3.md` (create).
- **Needs deps:** none (downloads source tarballs at run time into `$KINE_SPIKE_OUT/ffmpeg/src/`, verified against the pinned checksum).
- **Steps:**
  - Write `build-mac.sh` (`set -euo pipefail`, pinned versions, SHA-256 verify after the first-download pin, libvpx built first with `--disable-examples --disable-tools --disable-docs --enable-vp9`, no GPL flags, `--disable-x86asm` when `--no-asm` or nasm absent, `--no-vpx` switch); `check-lgpl.sh`. No gpg locally → `.asc` not verified locally; record it.
  - Local run: `bash tooling/ffmpeg/build-mac.sh x86_64 --no-asm` → if libvpx detection fails without pkg-config, re-run with `--no-vpx` and record it (Q-S-9) → `check-lgpl.sh` → record build time, `-buildconf`, `-L`, encoder list, `otool -L bin/ffmpeg` (all relative), size. Note in S3.md: software-encoder timings without asm are pessimistic; VideoToolbox timings are unaffected.
  - Write `ffmpeg.yml` (`workflow_dispatch` + nightly `schedule`); it is not executed (no remote) and not linted (no `actionlint`): record "workflow not validated: no remote, no actionlint" in S3.md rather than inventing a check.
  - `## S3.1`: local x64 PASS/FAIL, arm64 + Windows NOT RUN (CI only), libvpx availability answer (10 S-1 partial).
- **Acceptance:** FFmpeg 9.1 and libvpx v1.17.0 SHA-256 pinned in the script and S3.md; local x64 build is LGPL (`check-lgpl.sh` passes: no gpl/nonfree, `-L` LGPL), has `prores_ks`, `h264_videotoolbox`, `hevc_videotoolbox`, `aac` (+ `libvpx-vp9` if built; else recorded why not); `buildconf.txt` saved under `$KINE_SPIKE_OUT` and quoted in S3.md; workflow written with the three jobs; arm64/Windows NOT RUN with "to run later" (trigger the workflow).
- **Test:** `bash -n tooling/ffmpeg/build-mac.sh && bash -n tooling/ffmpeg/check-lgpl.sh` · `bash tooling/ffmpeg/build-mac.sh x86_64 --no-asm` (long; run once) · `bash tooling/ffmpeg/check-lgpl.sh "$KINE_SPIKE_OUT/ffmpeg/darwin-x64/bin/ffmpeg"` → exit 0 · `bash scripts/guard.sh`.
- **Review:** light.
- **Commit:** `build(ffmpeg): add lgpl build workflow`
- **Known questions:** Q-S-9; Q-S-r3, r19.

### Task S3.2 — ProRes MOV → H.264 proxy (HW)

- **Implements:** `PLAN.md:105` "1 min ProRes 422 HQ → proxy on mac (videotoolbox) & win (mf); timing recorded; fallback encoder decided"; `10-storage-media.md:83–84`, `:90`, `:99` ("ProRes decode is native in libavcodec"); 10 S-1; PLAN PL-3.
- **Exact values:** proxy settings and encoders from Shared exact values (`10:83`); fallback `libvpx-vp9` args per Q-S-r17; spawn flags `-nostdin -hide_banner -loglevel error -progress pipe:1`; source per Q-S-r16.
- **Interfaces:** `spikes/media/lib.ts` (`ffmpegPath()`, `run(args)` with `shell:false`, progress parse, timing), `spikes/media/proxy.ts` (`make-source`, `proxy --encoder <h264_videotoolbox|h264_mf|libvpx-vp9>`, `--dry-run`); pure `proxyArgs(probe, encoder)` (long-edge rule 1280/960).
- **Depends on:** S3.1.
- **Owns:** `spikes/media/lib.ts`, `spikes/media/proxy.ts`, `spikes/media/proxy.test.ts`, `.github/workflows/ffmpeg.yml` (adds `media-spike-windows` job, Q-S-r19), `docs/spikes/S3.md`.
- **Needs deps:** none.
- **Steps:**
  - Test first: `proxyArgs` for 1080p (→1280 long edge), 720p source (→960), portrait source.
  - `make-source` → 1-min ProRes 422 HQ (probe confirms `prores` profile HQ, 1920x1080, 24 fps, PCM 48 kHz).
  - `proxy` with `h264_videotoolbox` (Intel VideoToolbox) ×3 → wall time, speed ×realtime, output probe (codec, dims, bitrate, faststart via `moov` before `mdat`); same with `libvpx-vp9` if the local build has it (else NOT RUN locally, CI only) → decide fallback (speed + availability; note no-asm timings are pessimistic).
  - Windows `h264_mf` path + CI job; NOT RUN locally.
  - `## S3.2` with decision (fallback encoder) as a fact if within 10 §5's stated fallback, otherwise as a parent decision; PL-3 input.
- **Acceptance:** mac proxy produced with `h264_videotoolbox`, timing recorded; fallback measured and decided; Windows NOT RUN with command + CI job.
- **Test:** `node --test spikes/media/proxy.test.ts` · `node spikes/media/proxy.ts proxy --encoder h264_videotoolbox --dry-run` · `node spikes/media/proxy.ts make-source && node spikes/media/proxy.ts proxy --encoder h264_videotoolbox && node spikes/media/proxy.ts proxy --encoder libvpx-vp9` · `bash scripts/guard.sh`.
- **Review:** light.
- **Commit:** `chore(spike): transcode prores to proxy`
- **Known questions:** Q-S-r16, r17, r19.

### Task S3.3 — Export encodes

- **Implements:** `PLAN.md:106` "prores_ks 422/HQ MOV plays in QuickTime/Resolve; H.265 HW mp4 plays"; `10-storage-media.md:104–109` (§7 export table).
- **Exact values:** `prores_ks -profile:v 2` and `-profile:v 3`, PCM s16le 48 kHz, `.mov`; `hevc_videotoolbox` (mac) / `hevc_mf` (win) with `-tag:v hvc1`, `.mp4`, AAC (bitrate per 10:106 "AAC 320k" for H.264 export; H.265 "same"); input = S3.2's ProRes source.
- **Interfaces:** `spikes/media/export.ts` (`--format <prores422|prores422hq|hevc>`, `--dry-run`), `spikes/media/playable.swift` (prints `isPlayable`, video codec FourCC, duration).
- **Depends on:** S3.2.
- **Owns:** `spikes/media/export.ts`, `spikes/media/export.test.ts`, `spikes/media/playable.swift`, `spikes/media/lib.ts`, `.github/workflows/ffmpeg.yml`, `docs/spikes/S3.md`.
- **Needs deps:** none.
- **Steps:**
  - Test first: `exportArgs(format, platform)` exact arg arrays.
  - Encode the three formats; `ffprobe` each (profile names `Standard`/`HQ`, `hvc1` tag); `swift spikes/media/playable.swift <file>` → `isPlayable=true`; `qlmanage -t -s 512 -o <dir> <file>` → thumbnail exists (Q-S-r17).
  - Resolve: NOT RUN (not installed). Windows `hevc_mf`: CI job step + NOT RUN.
- **Acceptance:** ProRes 422 and 422 HQ MOVs and HEVC MP4 each `isPlayable=true` in AVFoundation and thumbnail via Quick Look; encode times recorded; Resolve + Windows NOT RUN with commands.
- **Test:** `node --test spikes/media/export.test.ts` · `node spikes/media/export.ts --format hevc --dry-run` · `for f in prores422 prores422hq hevc; do node spikes/media/export.ts --format $f; done` · `swift spikes/media/playable.swift "$KINE_SPIKE_OUT/media/export/<file>"` · `bash scripts/guard.sh`.
- **Review:** light.
- **Commit:** `chore(spike): verify prores and hevc export`
- **Known questions:** Q-S-r17, r19.

### Task S3.4 — `app-media://` range playback

- **Implements:** `PLAN.md:107` "`<video>` seeks instantly on a 2 GB file via 206 responses in Electron 45"; `03-api-contract.md:149–157` (§7, quoted in Shared exact values); `12-security.md` §7 "`app-media://` | asset ID lookup only; resolved path must be inside project root (`path.relative` not starting with `..`, no symlink escape via `fs.realpath`)"; `14-testing.md:76` (handler cases: full GET, `Range: bytes=0-`, mid-range, suffix range, 416, 404, 403).
- **Exact values:** Electron 45.x (`01-architecture.md:107`); privileges `{standard:true, secure:true, stream:true, supportFetchAPI:true}`, no `bypassCSP`; `206` + `Content-Range`, `Accept-Ranges: bytes`, `Content-Length`, `fs.createReadStream({start,end})`, `416`; URL form `app-media://p/<projectId>/<assetId>` (03:151) with a fixed spike asset map; `Cache-Control: private, max-age=31536000, immutable` (03:156); window `contextIsolation: true`, `sandbox: true` (12). Threshold per Q-S-r17.
- **Interfaces:** `spikes/protocol/main.mjs` (Electron main: scheme registration, `protocol.handle`, request log), `spikes/protocol/range.mjs` (pure `parseRange(header, size)` → `{status, start, end}`), `spikes/protocol/range.test.mjs`, `spikes/protocol/index.html` + `renderer.js` (seek benchmark, results via `console` captured by main or a preload `postMessage`), `spikes/protocol/make-video.ts` (≥2 GiB H.264 via S3.1 ffmpeg into `$KINE_SPIKE_OUT/protocol/`).
- **Depends on:** S3.3; wave-prep 4 (`spikes/protocol/package.json` + lockfile with `electron` 45.x).
- **Owns:** `spikes/protocol/main.mjs`, `spikes/protocol/range.mjs`, `spikes/protocol/range.test.mjs`, `spikes/protocol/preload.cjs`, `spikes/protocol/index.html`, `spikes/protocol/renderer.js`, `spikes/protocol/make-video.ts`, `docs/spikes/S3.md`. (`package.json`/lockfile are parent-owned.)
- **Needs deps:** `electron` 45.x (latest patch, exact) in `spikes/protocol/package.json`, installed with `pnpm install --ignore-workspace` — wave-prep 4.
- **Steps:**
  - Test first: `parseRange` for full, `bytes=0-`, mid, suffix `bytes=-500`, unsatisfiable → 416, malformed → full 200.
  - `make-video.ts` → ≥2 GiB MP4 (`+faststart`), probe recorded.
  - Electron app: register scheme before `ready`, handler with path containment check, log every request (range header, status, bytes); renderer loads the video, waits `loadedmetadata`, performs 20 random seeks timing `seeking`→`seeked`, plus `fetch` checks of 416/404 cases; app quits and prints JSON results. Run with `KINE_USER_DATA`-style isolated profile (`--user-data-dir` under `$KINE_SPIKE_OUT/protocol/profile`).
  - `## S3.4`: seek p50/p95/max, request log summary (all 206 with correct `Content-Range`), memory note, Electron version used.
- **Acceptance:** under Electron 45.x, every seek served by `206` with correct `Content-Range`; p95 seek ≤ 500 ms on the 2 GiB file (raw numbers recorded); 416 and path-escape 403 cases behave as 03 §7 / 12 §7.
- **Test:** `node --test spikes/protocol/range.test.mjs` · `node spikes/protocol/make-video.ts` · `cd spikes/protocol && pnpm exec electron . --bench` → prints results JSON and exits 0 · `bash scripts/guard.sh`.
- **Review:** full (protocol, path containment).
- **Commit:** `chore(spike): stream media over custom protocol`
- **Known questions:** Q-S-r16, r17.

### Task S3.5a — Sign/notarize with bundled ffmpeg

- **Implements:** `PLAN.md:108` "Notarized dmg with ffmpeg dylibs launches on clean mac"; `15-build-release.md:33` (macOS signing row), `:12` (extraResources `ffmpeg/<platform-arch>/{ffmpeg,ffprobe,libs}`); 10 S-3 (legal reading stays open — not a spike outcome).
- **Exact values:** Developer ID + hardened runtime + entitlements keeping `com.apple.security.cs.allow-jit`; env `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` (15:33, :73); ad-hoc signing flags from local `man codesign` (`--force`, `--options runtime`, `--sign -`, `--verify --strict`), quoted with the macOS version. Scope per Q-S-10 / DL-26: local ad-hoc check only; notarization + clean-mac launch move to task 1.35.
- **Interfaces:** `spikes/package/README.md` (procedure for the full run), `spikes/package/entitlements.mac.plist`, `spikes/package/sign-local.sh` (copies the S3.1 x64 build into `$KINE_SPIKE_OUT/package/Kine Spike.app/Contents/Resources/ffmpeg/darwin-x64/`, ad-hoc signs dylibs then binaries with hardened runtime, verifies, spawns `ffmpeg -version` from the bundle path, reports library-validation outcome).
- **Depends on:** S3.4.
- **Owns:** `spikes/package/README.md`, `spikes/package/entitlements.mac.plist`, `spikes/package/sign-local.sh`, `docs/spikes/S3.md`.
- **Needs deps:** none.
- **Steps:**
  - Write the scaffold + `sign-local.sh`; run it; record `codesign -dv --verbose=4` (redact identity names if any), verification result, whether hardened runtime + ad-hoc dylibs load (library validation finding).
  - Notarization, Developer ID signing, dmg on a clean Mac: NOT RUN with the exact procedure in README, handed to task 1.35 (DL-26).
- **Acceptance (PLAN S3.5 Phase 0 scope, DL-26):** local ad-hoc signed bundle verifies (`codesign --verify --strict`) and `ffmpeg -version` runs from inside it under hardened runtime, or the failure is recorded; notarization + clean-mac launch NOT RUN with the written procedure, pointing to task 1.35.
- **Test:** `bash -n spikes/package/sign-local.sh` · `bash spikes/package/sign-local.sh` → exit 0 with a verification line · `plutil -lint spikes/package/entitlements.mac.plist` · `bash scripts/guard.sh`.
- **Review:** light.
- **Commit:** `chore(spike): notarize app with bundled ffmpeg`
- **Known questions:** Q-S-10.

### Task S3.5b — S3 close-out: record ffmpeg and protocol findings in the spec

- **Implements:** Q-S-r2, Q-S-r18; 10 S-1, S-3; 15 §5 UNVERIFIED rows; 03 §7.
- **Exact values:** only values evidenced in `docs/spikes/S3.md`.
- **Interfaces:** none (docs).
- **Depends on:** S3.5a.
- **Owns:** `docs/spikes/S3.md`, `docs/spec/03-api-contract.md`, `docs/spec/10-storage-media.md`, `docs/spec/15-build-release.md`.
- **Needs deps:** none.
- **Steps:**
  - S3 summary table at the top of S3.md.
  - Fact updates: 10 §5 libvpx availability (S-1 partial: build side; Windows HW encoder presence NOT RUN), 10 §8 build facts (version, configure line location); 15 §5 pinned FFmpeg 9.1 / libvpx v1.17.0 with SHA-256, BtbN asset pinning and a new open item for the floating `latest` tag / 14-day autobuild retention risk (Q-S-9), "no well-known LGPL arm64 binary" stays UNVERIFIED (not a spike question), notarization moved to 1.35 (DL-26); 03 §7 range behaviour confirmed on Electron 45.x with numbers. S-3 legal reading stays open (not decidable by a spike).
  - *Decisions for the parent*: PL-3 (Windows fallback task), any proxy-setting change.
- **Acceptance:** each S3-owned UNVERIFIED item updated with evidence + date or annotated NOT RUN with the command; no decision text changed.
- **Test:** `bash scripts/guard.sh` · `git diff --stat main...HEAD -- docs/spec` shows only 03/10/15 changed by S3 tasks.
- **Review:** light.
- **Commit:** `docs(spike): record ffmpeg and protocol findings`
- **Known questions:** Q-S-r2, r18.
