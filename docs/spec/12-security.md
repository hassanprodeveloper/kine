# 12 — Security

Baseline: Electron security checklist https://www.electronjs.org/docs/latest/tutorial/security

## 1. Threat model

| Asset | Threat | Mitigation |
|---|---|---|
| Provider keys, BytePlus AK/SK | Leak via renderer, logs, crash dumps, project files | safeStorage ciphertext in `app.db` only; decrypt in main; engine memory only; redaction (§5) |
| Claude account | Kine reading/reusing credentials | Kine only runs the CLI; never opens credential files/keychain ([08](08-llm-backends.md)) |
| Project files | Path traversal via `app-media://`, imports, zips | IDs only; resolved paths must be inside project root; zip-slip checks |
| Renderer | XSS from script text / provider error messages / skill Markdown | strict CSP, sandbox, Markdown rendered with HTML disabled, no `dangerouslySetInnerHTML` |
| User machine | Claude writing/executing | CLI tools limited to Read/Glob/Grep, `--disallowedTools` for write/exec/web/MCP, `dontAsk`, `--safe-mode` |
| User's Claude account | Silent switch to pay-as-you-go via a stray shell `ANTHROPIC_API_KEY` | Every auth-overriding variable is stripped from the child env, always (DL-28, [08 §3](08-llm-backends.md#3-environment)) |
| User machine | Shell injection via ffmpeg/CLI args | `spawn` with arg arrays, never `shell: true` |
| Update channel | Malicious update | signed builds, electron-updater verifies signatures ([15](15-build-release.md)) |
| Privacy | Data sent somewhere unexpected | no telemetry, crash uploads off; honest disclosure (§8) |

## 2. Keys

| Rule | Decision | Source |
|---|---|---|
| API | **Async** `safeStorage.encryptStringAsync` / `decryptStringAsync` / `isAsyncEncryptionAvailable` (sync API is deprecated and removed in Electron 46) | https://www.electronjs.org/docs/latest/api/safe-storage |
| Storage | Ciphertext `BLOB` in `app.db.credentials` (provider, kind); safeStorage stores nothing itself | same |
| LLM backends | `claude-cli` (V1) stores no credentials. Future API-key backends store keys as `credentials(provider='llm:<id>')` under the same rules ([08](08-llm-backends.md#llm-backend-layer)) | — |
| Kinds | `api_key` per provider (BytePlus, Kling, MiniMax, OpenAI, Google, and Freesound for the editor's sound library); BytePlus `access_key` + `secret_key` (asset library, DL-05) | — |
| macOS | key protected by Keychain; signed app avoids re-prompts after updates | same |
| Windows | DPAPI: protected from other users, **not from other apps running as the same user** — stated in onboarding and README | same |
| Unavailable | `isAsyncEncryptionAvailable()` false → refuse to save keys (no plaintext fallback) | — |
| Flow | engine → host RPC `secrets.get(provider, kind)` → main decrypts → value over `parentPort` → engine in-memory cache per session; cleared on `provider.removeKey` | — |
| Freesound (E5-T05a, A-E5-9) | The editor's only network destination (`freesound.org`, https only), called from **main**, never from the renderer. The engine passes the stored ciphertext (`ciphertextB64`) in host RPC `freesound.search` / `freesound.download`; main decrypts with the vault and sends `Authorization: Token <key>` only to host `freesound.org` (a preview on another host is fetched without it). Every result is licence-checked in main (CC0 and CC-BY only; NonCommercial, Sampling+ and unknown are dropped) whatever the request filter did. Thrown messages, warn logs, results and events never hold the key or the ciphertext; error messages are fixed strings. Previews stream to disk with a 100 MB cap. | https://freesound.org/docs/api/authentication.html |
| Renderer | never receives a key; sees `last4`, `status`, `tested_at` only | — |
| Re-encrypt | `decryptStringAsync` returns `shouldReEncrypt` → re-encrypt and store | same |
| Never written to | project folders, sidecars, events, logs, crash reports, `context/runs/` | — |

### Demo mode (DL-108)

In `app.mode = 'demo'` the engine never calls `secrets.get` and never opens the vault; the `demo` provider and backend need no credentials, and no key is created for them. A network guard asserts zero outbound provider requests ([14](14-testing.md#demo-mode-dl-108)). Demo data lives in `<userData>/demo/`, apart from live projects and keys.

## 3. Renderer isolation

| Setting | Value |
|---|---|
| `contextIsolation` | true |
| `sandbox` | true |
| `nodeIntegration` / `nodeIntegrationInWorker` | false |
| `webSecurity` | true |
| `allowRunningInsecureContent` | false |
| Remote content | none; renderer loads only bundled files from the custom **`app://`** scheme (DL-25): `protocol.registerSchemesAsPrivileged` (before `ready`, once; `standard`, `secure`, `supportFetchAPI`) + `protocol.handle('app', …)` serving files from the app bundle with path-escape rejection; the app origin is `app://<host>` (host fixed by task 1.05). Never `loadFile`/`file:`. Dev server only in dev builds (`ELECTRON_RENDERER_URL`). Sources: https://www.electronjs.org/docs/latest/api/protocol · https://www.electronjs.org/docs/latest/tutorial/security (avoid `file://`, use custom protocols) |
| Preload surface | `window.kine.post / onMessage / onPortReset / onEngineFatal / relaunch / getPathForFile` only (main accepts `relaunch` only after the engine went fatal) ([03](03-api-contract.md#6-typed-ipc-bridge-desktop-transport)) |
| New windows | `setWindowOpenHandler(() => ({action:'deny'}))`; links go through `shell.openExternal(url)` (returns `Promise<void>`) with an allowlist: `https:` only and **exact hosts** that the UI actually links to (provider consoles/docs, Claude Code docs, GitHub, Freesound `freesound.org`), one constant list in main; anything else is dropped and logged (ruling 2026-11-28, PLAN PL-6). https://www.electronjs.org/docs/latest/api/shell |
| Navigation | `will-navigate` / `will-redirect` → `preventDefault` unless same app origin |
| Permissions | Deny all, except microphone for voice recording (slice 5): `session.setPermissionRequestHandler((webContents, permission, callback, details) => …)` allows only `permission === 'media'` with `details.mediaTypes` exactly `['audio']`, `details.securityOrigin` = the `app://kine` origin and `details.isMainFrame`; `session.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => …)` allows only `'media'` with `details.mediaType === 'audio'` from that origin (whether getUserMedia needs the check handler is UNVERIFIED, so both are installed). macOS: `systemPreferences.getMediaAccessStatus('microphone')` (`not-determined`\|`granted`\|`denied`\|`restricted`\|`unknown`) and `systemPreferences.askForMediaAccess('microphone')` → `Promise<boolean>` (no prompt once denied); `NSMicrophoneUsageDescription` via electron-builder `mac.extendInfo`. The `com.apple.security.device.audio-input` entitlement applies to hardened-runtime apps; V1 builds have hardened runtime off (DL-30), so it is not required. Windows: only the global "Let desktop apps access your microphone" setting; prompt behaviour UNVERIFIED. Sources (docs 2026-11-28, `docs/research/2026-11-28/Q-5-1.md`): https://www.electronjs.org/docs/latest/api/session · https://www.electronjs.org/docs/latest/api/structures/media-access-permission-request · https://www.electronjs.org/docs/latest/api/system-preferences · https://www.electron.build/docs/mac/ · https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.device.audio-input |
| Port handoff | main hands the engine `MessagePort` only to windows whose `webContents.getURL()` is the app origin; validate `event.senderFrame` on every `ipcMain` handler |
| Markdown | `react-markdown` with raw HTML disabled; provider messages rendered as text |

CSP (meta tag + response header in prod; the header is set on the `app://` `Response` from `protocol.handle` — Electron docs do not state header support on custom-scheme responses; **verified 2026-11-27** by task 1.05's e2e that the `app://` Response carries the exact CSP header (read via main-process `net.fetch`). The test does not distinguish whether the header or the meta tag enforces it, so both stay):

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' app-media: data: blob:; media-src 'self' app-media: blob:;
connect-src 'self'; font-src 'self'; object-src 'none'; frame-src 'none';
base-uri 'none'; form-action 'none'
```

`style-src 'unsafe-inline'` is required by React Flow/inline style libs; scripts stay strict. `file:` is not allowed anywhere (V2-4).

## 4. Fuses

Flipped at package time by electron-builder v26 `electronFuses` (before signing; https://www.electron.build/v26/docs/tutorials/adding-electron-fuses) — see [15](15-build-release.md) §2 (https://www.electronjs.org/docs/latest/tutorial/fuses). Distribution is ad-hoc signed / unsigned without notarization (DL-30): integrity rests on the ASAR integrity fuse and the published SHA-256 sums, not on an OS-verified signature.

| Fuse | Release | Note |
|---|---|---|
| `RunAsNode` | off | utilityProcess replaces `fork` |
| `EnableNodeOptionsEnvironmentVariable` | off | |
| `EnableNodeCliInspectArguments` | off | Playwright launch needs it **on** → e2e runs against a separate test build with this fuse on (https://playwright.dev/docs/api/class-electron) |
| `OnlyLoadAppFromAsar` | on | |
| `EnableEmbeddedAsarIntegrityValidation` | on | macOS + Windows only |
| `EnableCookieEncryption` | on | |
| `GrantFileProtocolExtraPrivileges` | off | app uses `app-media://`, not `file:` |
| `LoadBrowserProcessSpecificV8Snapshot` | off (default) | |

Fuses do not cover `--remote-debugging-*`. A packaged build whose argv holds a `--remote-debugging-*` or `--inspect*` switch logs it and exits 1 before `app.whenReady` (DL-116); dev and test builds are unchanged.

CI asserts fuses with `npx @electron/fuses read --app <path>`.

## 5. Logs and crash reports

| Rule | Decision |
|---|---|
| Logger | `pino` in main; the engine writes through the `diagnostics` service (below); files in `<userData>/logs/`, rotated 10 × 10 MB |
| Redaction paths | `*.authorization`, `*.Authorization`, `*.apiKey`, `*.api_key`, `*.key`, `*.secret`, `*.token`, `*.accessKey`, `*.secretKey`, `headers.*`, `*.b64_json`, `*.image_url.url` |
| Value scrubber | every decrypted secret registered in a scrubber set; any log string containing it is replaced with `***<last4>` |
| Payloads | data URIs and base64 truncated to 64 chars; prompts logged at `debug` only, never with images; provider raw responses logged only with redaction and size cap 8 KB |
| Implementation | `packages/core/src/diagnostics/redact.ts` `redact` (plus `capSerialized`, `scrubError`) and the `diagnostics` service (`log`, `count`, `counters`, `registerSecret`) in `diagnostics.module.ts`; the sink is injected (stderr at `warn` in the engine, no-op in tests); the file sink (V17, Q-V17-5) writes JSON lines to `<userData>/logs/engine.log`, rotated at 10 MB with 10 files kept (`engine.log.1` … `engine.log.9`), in `packages/core/src/diagnostics/` using `node:fs` (no pino in the engine) |
| Crash reports | `crashReporter.start({ uploadToServer: false })` — minidumps local only; "Open crash folder" in Settings; nothing reaches us |
| Telemetry | none |

## 6. Process sandboxing

| Child | Rules |
|---|---|
| `claude` | `--tools "Read,Glob,Grep"` or `""`, `--disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*"`, `--permission-mode dontAsk`, `--safe-mode --strict-mcp-config` (unless the user opts in to their config), cwd = project root, prompt via stdin (stream-json), all auth-overriding env vars stripped (DL-28: `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_PROFILE`/federation, `CLAUDE_CODE_USE_BEDROCK/_VERTEX/_FOUNDRY`), no secrets in prompt ([08](08-llm-backends.md#4-invocation)) |
| `ffmpeg` / `ffprobe` | bundled binary path only; `spawn(bin, argsArray)`; input/output paths resolved and checked inside project root or temp |
| Terminal for login | runs only the fixed command `claude` |

## 7. File and import safety

| Surface | Check |
|---|---|
| `app-media://` | asset ID lookup only; resolved path must be inside project root (`path.relative` not starting with `..`, no symlink escape via `fs.realpath`) |
| Skill zip import | zip-slip, size and file-count caps ([11](11-skills.md#4-skill-manager-settings--skills)) |
| Project import | open read-only first; validate `project.db` schema version and that every `rel_path` is relative and inside root; reject absolute paths |
| Media import | copy into project (never reference external paths); probe with ffprobe before accepting |
| Render-path sink (E4-T03b) | the main-process sink receives only frames and PCM from the renderer; paths and ffmpeg args come only from the engine, and no path is ever echoed (the end message is the last ffmpeg line with path-like tokens masked, at most 300 chars) |
| Downloads | only from URLs returned by the provider API for that job; HTTPS required |
| Transcription model downloads (E8-T01b) | `https` only, first request to `huggingface.co`; redirects are followed by hand and only to `https` hosts that are `ALLOWED_MODEL_HOSTS` or their `.hf.co` subdomains (`packages/core/src/transcribe/models.ts`); any other host or `http` fails the download. No token or credential is sent; no URL reaches a log, event or error; files are written to `<file>.part`, checked by size (and sha256 for `.onnx`), then renamed |

## 8. Data honesty (onboarding + README text)

| Destination | What is sent | When |
|---|---|---|
| Image/video providers (BytePlus, Kling, MiniMax, OpenAI, Google) | prompts, reference images/videos/audio, settings | each generation / identity registration |
| Anthropic (through the user's own Claude Code CLI and their account) | script text, film context, shot specs, skills, sheet images and draft frames read by Claude | each LLM step |
| Hugging Face (`huggingface.co` and the redirect hosts under `hf.co` that E8-T01a lists) | requests for the chosen model's files only; no audio, no project data | only when the user confirms a model download (E8-T01b) |
| Kine authors | **nothing** — no server, no telemetry, no crash uploads | never |

## Open items

| # | Item |
|---|---|
| SEC-1 | Confirm React Flow v13 works without `style-src 'unsafe-inline'` (would allow dropping it). |
| SEC-2 | Linux is out of V1; if added, `safeStorage` `basic_text` backend must block key saving. |
| SEC-3 | Windows same-user DPAPI exposure — consider an optional app passphrase later. |
