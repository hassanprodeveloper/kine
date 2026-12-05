# 05 — Provider layer

The engine reaches each provider through **one client**. On top of the client, each model has a **manifest** (data) and an **adapter** (code). The canvas and tracker never branch on provider or model. Facts were checked on 2026-11-27 and the provider facts re-checked on 2026-12-01; URLs are given per fact.

```mermaid
flowchart LR
  Card[card.generate] --> RA[Reference assembly]
  RA --> PF[Pre-flight rules]
  PF --> FMT[Prompt formatter<br/>per manifest]
  FMT --> AD[ModelAdapter.buildPayload]
  AD --> LIM[Limiter 07]
  LIM --> CL[ProviderClient<br/>auth + HTTP + error map]
  CL --> API[(Provider API)]
```

## 1. Provider clients

| Provider | Base URL | Auth | Test-key call (free) | Source |
|---|---|---|---|---|
| BytePlus ModelArk (data plane) | `https://ark.ap-southeast.bytepluses.com/api/v3` | `Authorization: Bearer <API key>` | `GET /models` (confirmed 2026-12-01) | https://docs.byteplus.com/en/docs/modelark/base-url-and-authentication · https://docs.byteplus.com/en/docs/modelark/models-api |
| BytePlus ModelArk (control plane, **asset library only**) | `https://ark.ap-southeast-1.byteplusapi.com/?Action=<X>&Version=2024-01-01` | AK/SK HMAC-SHA256 request signing (no API key) | `ListAssetGroups` (UNVERIFIED as a cheap test). The control-plane base URL is "Not specified" on the authentication page (https://docs.byteplus.com/docs/en/modelark/base-url-and-authentication.md, 2026-12-01), so it is UNVERIFIED; contract test: one signed `ListAssetGroups` call (spike S1, P-8) | https://docs.byteplus.com/en/docs/modelark/create-asset-api |
| Kling (new API only) | `https://api-singapore.klingai.com` | `Authorization: Bearer <API key>`. The legacy AK/SK JWT is **not used** | `GET /account/costs` (free, QPS ≤1, `start_time` and `end_time` required; confirmed 2026-12-01; see Key tests). Key shown once; optional IP allowlist per key | https://kling.ai/document-api/api/get-started/authentication.md · https://kling.ai/document-api/api/assets/account-usage.md (2026-12-01) |
| MiniMax (international, V2 video) | `https://api.minimax.io` | `Authorization: Bearer <API key>`, no GroupId | `GET /v2/query/video_generation?page_size=1` (**UNVERIFIED** as free; see Key tests) | https://platform.minimax.io/docs/api-reference/video-generation-v2-create |
| OpenAI Images | `https://api.openai.com/v1` | `Authorization: Bearer <API key>` | `GET /models` (also returns `shutdown_date`; **UNVERIFIED** as free, see Key tests) | https://developers.openai.com/api/reference/resources/models/methods/list (2026-12-01) |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | `x-goog-api-key: <key>` | `GET /models` (**UNVERIFIED** as free, see Key tests) | https://aistudio.google.com/api-reference/models (2026-12-01) |

Client rules:

- One `ProviderClient` instance per provider per engine. It gets the key through `SecretStore.get(provider, kind)` on demand and caches it in memory. Keys never leave the engine ([12](12-security.md)).
- HTTP goes through `undici` with per-provider timeouts: connect 10 s; read 30 s for async-task submit and status; **180 s for sync image calls** (OpenAI: "complex prompts may take up to 2 minutes", https://developers.openai.com/api/docs/guides/image-generation).
- Every response passes through `mapError(raw) → KineError` (§2) before anything else sees it. Raw responses are logged only after redaction ([12](12-security.md)).
- Before the request is sent, the client tags failures as `phase: 'before_send'` (DNS, connect refused, TLS) or `'after_send'`. The tracker uses this to choose between retrying and marking the attempt `unknown` ([07](07-generation-tracker.md#unknown-submits)).
- Saving a BytePlus key also lets the user add an optional **Access Key / Secret Key** pair (credential kinds `access_key`/`secret_key`). It is used only for identity registration (§7).

### Endpoints used

| Provider | Submit | Status | Reconcile list | Cancel | Result |
|---|---|---|---|---|---|
| BytePlus video | `POST /contents/generations/tasks` | `GET /contents/generations/tasks/{id}` (20 QPS) | `GET /contents/generations/tasks?filter.task_ids=…&filter.model=…&page_size≤500` (**1 QPS**, no time filter, no client ref) | `DELETE …/{id}` (queued → `cancelled`; running = no-op; succeeded/failed/cancelled/expired records are **deleted**; cancelled records auto-delete after 24 h; docs 2026-11-27, not exercised, https://docs.byteplus.com/docs/en/modelark/cancel-or-delete-video-generation-tasks-api.md · `docs/research/2026-11-27/Q-S-4.md` §3) | `content.video_url` (24 h, 2.5: ≤100 downloads), `content.last_frame_url` |
| BytePlus image | `POST /images/generations` (sync) | — | — | — | `data[].url` (24 h) or `b64_json` |
| Kling | `POST /text-to-video/{model}`, `/image-to-video/{model}`, `/omni-video/{model}` (T2V: top-level `prompt`; I2V and omni: `contents[]` items `{type, text|url|element_id, id?}`, where `first_frame`, `middle_frame`, `last_frame` are item types, not body fields; the create answer is `data.id`) | `GET /tasks?task_ids=a,b` or `?external_task_ids=` (batch) | `POST /tasks` (body `start_time`/`end_time` in ms, default last 30 days; `cursor` set → times ignored; `limit` default 100, max 500; `filters[]` `status` or `product_type`) | none documented (**UNVERIFIED**; contract test: `POST /tasks/{id}/cancel` and `DELETE /tasks/{id}`, expect 404 / 1202) | `outputs[].url` (kept 30 days, hotlink-protected) |
| MiniMax | `POST /v2/video_generation` | `GET /v2/query/video_generation/{task_id}` | `GET /v2/query/video_generation?filter.task_ids=…` (7 days; `page_num`, `page_size` max **UNVERIFIED**; contract test: `page_size` 1, 100, 1000) | `DELETE /v2/video_generation/{task_id}` (queued → `cancelled`, no charge; succeeded/failed → record deleted; running and cancelled → error, HTTP code **UNVERIFIED**; contract test: DELETE a running task, record HTTP and `error.type`) | `task.content.url` (TTL UNVERIFIED; re-query for a fresh URL) |
| OpenAI | `POST /images/generations` (JSON) or `/images/edits` (JSON `images[]` of `{image_url\|file_id}`, or multipart `image[]`) (sync) | — | — | — | `data[].b64_json` (+ `usage`) |
| Gemini | `POST /models/{model}:generateContent` (sync; Interactions equivalent `POST /v1beta/interactions`, not built) | — | — | — | `inlineData` parts (`{mimeType, data}` base64; official REST examples spell them `inline_data`/`mime_type`, proto3 JSON accepts both, Kine sends camelCase and reads either) |

Fact (docs 2026-11-27, not exercised; `docs/research/2026-11-27/Q-S-4.md` §3): the 20 QPS (GET) and 1 QPS (list) figures are **not** on the GET/list task pages (UNVERIFIED there; 07 cites the tutorial page); `page_size` ≤500 is confirmed. The list takes `page_num` [1,500], `page_size` [1,500] default 20, `filter.status`, `filter.task_ids` (repeated), `filter.model` (exact, one value), `filter.service_tier`.

Sources: https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/list-video-generation-tasks-api · https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/image-generation-api · https://kling.ai/document-api/api/video/3-0-omni/video-omni · https://platform.minimax.io/docs/api-reference/video-generation-v2-query · https://platform.minimax.io/docs/api-reference/video-generation-v2-list · https://platform.minimax.io/docs/api-reference/video-generation-v2-delete · https://developers.openai.com/api/reference/resources/images/methods/generate · https://aistudio.google.com/api-reference/generate-content

Decision (owner, 2026-12-01): Gemini stays on `generateContent` (`POST /v1beta/models/{model}:generateContent`). Google's image docs now lead with the Interactions API (`POST /v1beta/interactions`, header `Api-Revision: 2026-05-20`, body `model`, `input`, `response_format{type,mime_type,aspect_ratio,image_size}`, image in `output_image.data`; https://aistudio.google.com/docs/image-generation, 2026-12-01). generateContent is documented as "now considered legacy" and "remains fully supported"; Interactions is "the recommended interface for all new projects" and GA as of June 2026 (https://aistudio.google.com/docs/interactions, 2026-12-01). The image docs cover only Interactions, so nothing there documents the generateContent image request; a contract test covers it. The meaning of `Api-Revision` is **UNVERIFIED** (contract test: call interactions with and without the header and compare). Open item P-3 stays open. Imagen (`:predict`) is **not built**: Google lists it as shut down (`imagen-4.0-generate-001`, `-ultra-`, `-fast-` on 2026-08-17; previews on 2026-02-17; https://aistudio.google.com/docs/models · https://aistudio.google.com/docs/deprecations, 2026-12-01).

### Key tests

Rows S5-T17..T20 build `key-test.ts` from this table. Discovery: core globs `packages/core/src/providers/*/key-test.ts` (`buildKeyTests(files)`); a provider folder without a `key-test.ts` is not listed by `provider.list` and not offered in setup or the Providers page. A key test is `keyTest(engine, candidateKey?)`: with a candidate it tests that pasted key in memory without saving it (`provider.testAndSave`); without one it tests the saved key. A provider may export an optional `afterSave(engine)` that runs after a key is stored. A call that returns the success shape means the key is valid. Anything marked **UNVERIFIED** is pinned by a recorded contract fixture before the adapter relies on it (2026-12-01 unless noted).

| Provider | Request | Success | Failure codes | Source |
|---|---|---|---|---|
| BytePlus | `GET https://ark.ap-southeast.bytepluses.com/api/v3/models`, Bearer | 200 model list | 401 `AuthenticationError`, `InvalidAccountStatus`; 403 `AccountOverdueError`, `OperationDenied.ServiceOverdue` (§2) | https://docs.byteplus.com/docs/en/modelark/models-api.md · https://docs.byteplus.com/docs/en/modelark/error-codes.md |
| OpenAI | `GET https://api.openai.com/v1/models`, Bearer, no params | 200 `{object:"list", data:[{id, created, object:"model", owned_by, shutdown_date?}]}`; `shutdown_date` is an optional date string or null (example "2026-10-23") | 401 "Incorrect API key provided" / "Invalid Authentication" (`error.code` not documented); 403 "Country, region, or territory not supported"; 429 "Rate limit reached for requests" (honor `Retry-After`). **UNVERIFIED**: free of charge (page silent; contract test: spike with a zero-balance key, expect 200) and no quota error on `/models` (contract test: zero-credit key) | https://developers.openai.com/api/reference/resources/models/methods/list · https://developers.openai.com/api/docs/guides/error-codes |
| Gemini | `GET https://generativelanguage.googleapis.com/v1beta/models`, header `x-goog-api-key` | Body lists models (`name` = `models/{model}`, `supportedGenerationMethods[]`); HTTP status not stated on the page (**UNVERIFIED**; the fixture records it) | 429 `rate_limit_exceeded`; 403 `permission_denied`. Invalid key: status **UNVERIFIED** (the api-key page gives none; contract test: `GET /models` with a bad key, expect 400 or 403, record both). **UNVERIFIED**: free of charge (no cost statement; check billing after calls) and pagination (`pageSize` default/max, `nextPageToken`; contract test: `?pageSize=1`) | https://aistudio.google.com/api-reference/models · https://aistudio.google.com/docs/api-errors · https://aistudio.google.com/docs/api-key |
| Kling | `GET https://api-singapore.klingai.com/account/costs?start_time=<ms>&end_time=<ms>`, Bearer. Free ("This API is free to call"); QPS ≤1; both times required, `resource_pack_name` optional; max window **UNVERIFIED** (contract test: 1-day window) | `{code, message, request_id, data:{code, msg, resource_pack_subscribe_infos:[{resource_pack_name, resource_pack_id, resource_pack_type, resource_pack_tier, resource_pack_applicable_models, total_quantity, remaining_quantity (12 h delay), purchase_time, effective_time, invalid_time, status (toBeOnline/online/expired/runOut)}]}}`. HTTP status **UNVERIFIED** (the page lists none; the error-codes table gives 200 / code 0; contract test: live call with a valid key). Treat HTTP 200 and `code === 0` as valid | 401 / 1000–1004 (key invalid; malformed bearer giving 1002 vs 1000 **UNVERIFIED**, test: `Bearer x`); 403 / 1305 (IP not in the key's allowlist: key valid, fix the allowlist). Over QPS: code **UNVERIFIED** (presumably 429 / 1302; test: 3 calls in 100 ms). Empty or unpaid account: **UNVERIFIED** (429 / 1100–1102 or 200 with empty/`runOut` packs; test: key on an account with no packs) | https://kling.ai/document-api/api/assets/account-usage.md · https://kling.ai/document-api/api/get-started/error-codes.md |
| MiniMax | `GET https://api.minimax.io/v2/query/video_generation?page_size=1`, Bearer (owner decision 2026-12-01: this is the key test). Documented read-only list call; **UNVERIFIED** as free (the list and pricing pages say nothing on billing; no other free validation endpoint is documented) | 200 `{items:[…], total:N}` (`items` empty when no task in 7 days) | 401 `authorized_error` (internal 1004 in the documented example; whether 2049 also arrives as 401 is **UNVERIFIED**). The body is `{type:'error', error:{type, message, http_code}, request_id}`: `http_code` is a string and the internal code appears only as a trailing `(NNNN)` in `error.message` (there is no `error.code`; the client reads it from the message); 429 `rate_limit_error`; 500 `server_error`. Validates the key but **cannot detect a zero balance**: 402 `insufficient_balance_error` is documented only on create. Contract test: a recorded fixture of the 200 for a valid key and the 401 for an invalid key (also record the zero-balance 200 vs 402 and confirm the call is not billed) | https://platform.minimax.io/docs/api-reference/video-generation-v2-list.md · https://platform.minimax.io/docs/api-reference/errorcode |

## 2. Error mapping

`ErrorCode` values used by adapters. [09](09-offline-errors.md#error-taxonomy) owns the full taxonomy: retry policy, pause scope and UX.

| ErrorCode | Class | Retry | Pause scope |
|---|---|---|---|
| `network_unreachable` | network | wait for connectivity | target (provider) |
| `timeout` | transient (before send) / unknown (after send) | auto ≤3 / reconcile | card |
| `rate_limited` | rate_limit | auto backoff, unlimited | none |
| `provider_overloaded` | transient | auto ≤3 | card |
| `provider_error` | transient | auto ≤3 | card |
| `quota_exhausted` | quota | never auto | provider |
| `auth_invalid` | auth | never auto | provider |
| `permission_denied` | auth | never auto | provider |
| `model_not_enabled` | model_unavailable | never | card (offer another model) |
| `content_rejected` | content | never auto | card |
| `real_person_detected` | content | never auto | card |
| `invalid_request` | invalid_request | never | card |
| `submit_unconfirmed` | unknown | reconcile | card |
| `result_expired` | expired | never | card (take `lost`) |
| `download_failed` | transient | auto | card |
| `disk_full` | disk | after space is freed | app |
| `llm_signed_out` / `llm_limit` / `llm_invalid_output` | llm | see [08](08-llm-backends.md) | LLM steps |
| `locked` / `preflight_failed` | app | never | card |

### Provider code → ErrorCode

| Provider | Raw (HTTP / code) | ErrorCode | Source |
|---|---|---|---|
| BytePlus | 401 `AuthenticationError`, `InvalidAccountStatus` | `auth_invalid` | https://docs.byteplus.com/en/docs/modelark/error-codes |
| BytePlus | 403 `AccountOverdueError`, `OperationDenied.ServiceOverdue` | `quota_exhausted` | same |
| BytePlus | 403 `OperationDenied.ServiceNotOpen`, `AccessDenied` | `permission_denied` | same |
| BytePlus | 404 `ModelNotOpen` | `model_not_enabled` | same |
| BytePlus | 429 `*RateLimitExceeded*`, `RequestBurstTooFast` | `rate_limited` | same |
| BytePlus | 429 `ServerOverloaded` | `provider_overloaded` | same |
| BytePlus | 429 `QuotaExceeded` + message about **queued tasks** | `rate_limited` (also lowers the limiter, [07](07-generation-tracker.md)) | same |
| BytePlus | 429 `QuotaExceeded` + message about **free trial / 5-hour / weekly / monthly** quota | `quota_exhausted` | same |
| BytePlus | 429 `SetLimitExceeded` (Safe Experience Mode cap) | `quota_exhausted` (message tells the user to change the console setting) | same |
| BytePlus | 400 `Input*SensitiveContentDetected.PrivacyInformation` | `real_person_detected` | same |
| BytePlus | 400 `Input*/Output*SensitiveContentDetected[.PolicyViolation]`, `SensitiveContentDetected` | `content_rejected` | same |
| BytePlus | 400 `InvalidParameter.*` (sync, or async `TaskTypeConstraint`/`TaskTypeMismatch`) | `invalid_request` | same · https://docs.byteplus.com/en/docs/modelark/seedance-2-5 |
| BytePlus | 400 `InvalidParameter.UnsupportedParameter` | `invalid_request` | same (2026-12-01) |
| BytePlus | 400 `OutputImageSensitiveContentDetected.DeepFake` | `content_rejected` | same (2026-12-01) |
| BytePlus | task `expired` | `provider_error` (not auto-retried; the user retries) | https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api |
| Kling | 401 / 1000–1004 | `auth_invalid` | https://kling.ai/document-api/api/get-started/error-codes |
| Kling | 429 / 1100, 1101, 1102 | `quota_exhausted` | same |
| Kling | 403 / 1103 | `permission_denied` | same |
| Kling | 400 / 1200, 1201; 404 / 1202 | `invalid_request` | same |
| Kling | 404 / 1203 | `model_not_enabled` | same |
| Kling | 400 / 1300, 1301 | `content_rejected` | same |
| Kling | 429 / 1302 | `rate_limited` | same |
| Kling | 429 / 1303 (docs 2026-12-01: "parallel task over resource pack limit"; creates have no QPS limit, only concurrency; retry with exponential backoff ≥1 s) | `rate_limited` + lower limiter concurrency by 1 | https://kling.ai/document-api/api/get-started/concurrency-rules.md |
| Kling | 429 / 1304 (IP whitelist) | `permission_denied` | error-codes |
| Kling | 403 / 1305 (request IP not in the key's allowlist; fix under API Keys > Edit) | `permission_denied` | https://kling.ai/document-api/api/get-started/error-codes.md (2026-12-01) |
| Kling | 500 / 5000; 503 / 5001; 504 / 5002 | `provider_error` / `provider_overloaded` / `timeout` | same |
| MiniMax | 401 `authorized_error` (1004), 2049 | `auth_invalid` | https://platform.minimax.io/docs/api-reference/video-generation-v2-create · https://platform.minimax.io/docs/api-reference/errorcode |
| MiniMax | 402 `insufficient_balance_error` (1008) | `quota_exhausted` | same |
| MiniMax | 422 `unprocessable_entity_error` (1026 input, 1027 output) | `content_rejected` | same |
| MiniMax | 429 `rate_limit_error` (1002), 1045 concurrency | `rate_limited` | same |
| MiniMax | 400 `bad_request_error` (2013) | `invalid_request` | same |
| MiniMax | 2069 model no longer available | `model_not_enabled` | errorcode |
| MiniMax | 2022 model does not exist | `model_not_enabled` | https://platform.minimax.io/docs/api-reference/errorcode (2026-12-01) |
| MiniMax | 2064 server high load, 2066 timed out (retryable) | `provider_overloaded` / `timeout` | same |
| MiniMax | 529 `overloaded_error` (HTTP only on create; not in the internal code table, **UNVERIFIED** as an internal code), 500 `server_error` | `provider_overloaded` / `provider_error` | v2-create |
| OpenAI | 401 "Invalid Authentication", "Incorrect API key provided", "You must be a member of an organization to use the API", "IP not authorized" | `auth_invalid` | https://developers.openai.com/api/docs/guides/error-codes (2026-12-01) |
| OpenAI | 429 `credit_balance_exhausted`, `organization_spend_limit_exceeded`, `project_spend_limit_exceeded`, `api_key_spend_limit_exceeded`, `organization_usage_limit_exceeded` (the last one is not in the 2026-12-05 error-codes page; kept as a tolerated code), type `insufficient_quota` ("Retrying won't restore access") | `quota_exhausted` | same |
| OpenAI | 429 "Rate limit reached for requests", matched by HTTP status 429 (type `rate_limit_error` and code `slow_down` are **UNVERIFIED**, no code is listed in the docs); honor `Retry-After` | `rate_limited` | same |
| OpenAI | 503 "Model temporarily overloaded" (type `service_unavailable_error`, code `server_is_overloaded`); 500 "The server had an error while processing your request" | `provider_overloaded` / `provider_error` | same |
| OpenAI | `moderation_blocked` (type `image_generation_user_error`; user-correctable, no auto-retry; optional `moderation_details` `{moderation_stage, categories[]}`). HTTP status **UNVERIFIED** (assume 400; contract test: record a fixture with a policy-violating prompt) | `content_rejected` | https://developers.openai.com/api/docs/guides/image-generation (2026-12-01) |
| OpenAI | 403 "Country, region, or territory not supported" | `permission_denied` | https://developers.openai.com/api/docs/guides/error-codes (2026-12-01) |
| OpenAI | 403 org not verified ("API Organization Verification is needed before using GPT Image models" is documented; the exact 403 message/code is **UNVERIFIED**; match status 403 + message regex `/verif/i`; contract test: mock 403, or record a fixture from a real unverified org) | `permission_denied` (message: verify the organization) | https://developers.openai.com/api/docs/guides/image-generation (2026-12-01) |
| Gemini | 429 `rate_limit_exceeded` (per-minute) / `too_many_requests` (legacy `{code:429, status:'RESOURCE_EXHAUSTED'}`; the errors page shows only string snake_case codes, the troubleshooting page still cites `RESOURCE_EXHAUSTED`, **UNVERIFIED** which form the service returns, P-6; the mapper accepts both) | `rate_limited` | https://aistudio.google.com/docs/api-errors |
| Gemini | 429 `quota_exceeded` (daily) | `quota_exhausted` | same |
| Gemini | 400 `failed_precondition` (billing) | `quota_exhausted` | same |
| Gemini | 400 `invalid_request` / `INVALID_ARGUMENT` | `invalid_request` | same |
| Gemini | 401 `authentication` (missing, invalid or expired key) | `auth_invalid` | same (2026-12-05) |
| Gemini | 403 `permission_denied` | `permission_denied` | same |
| Gemini | 404 `not_found`, `model_not_found` | `model_not_enabled` | same (2026-12-01) |
| Gemini | 500 `api_error` | `provider_error` | same |
| Gemini | 503 `service_unavailable` / 504 `deadline_exceeded` | `provider_overloaded` / `timeout` | same |
| Gemini | `finishReason` ∈ SAFETY, PROHIBITED_CONTENT, IMAGE_SAFETY, IMAGE_PROHIBITED_CONTENT, IMAGE_RECITATION (confirmed 2026-12-01; the enum also has RECITATION, BLOCKLIST, SPII, OTHER, MALFORMED_RESPONSE and others, which fall to `provider_error`); `blockReason` ∈ SAFETY, OTHER, BLOCKLIST, PROHIBITED_CONTENT, IMAGE_SAFETY | `content_rejected` | https://aistudio.google.com/api-reference/generate-content |
| Gemini | `finishReason` NO_IMAGE / IMAGE_OTHER | `provider_error` (auto ≤1, UNVERIFIED that a retry helps) | same |

Unknown codes map to `provider_error` and are logged with the provider code for triage. Google's error page documents the body as `{"error":{"code":"<snake_case>","message":"…"}}` with no uppercase status strings (https://aistudio.google.com/docs/api-errors, 2026-12-01). What `generateContent` actually returns (snake_case or uppercase gRPC status) is **UNVERIFIED** (P-6); contract test: send a malformed body and an invalid key, record `error.code` and `error.status`. MiniMax internal-code → HTTP mapping (e.g. 1004 and 2049 both 401, 1045 → 429) is **UNVERIFIED**; contract test: record HTTP and body code for a bad key and for a rate limit; the adapter keys on both the HTTP status and the code in the message.

## 3. Adapter interface

```ts
// core/src/providers/types.ts (spec shape)
type Mode = 'async' | 'sync';

interface ModelAdapter {
  readonly manifest: ModelManifest;             // §4, zod-validated at boot
  readonly mode: Mode;

  validate(req: GenerationRequest): PreflightIssue[];                 // pure, manifest-driven + model quirks
  formatPrompt(spec: ShotSpec, ctx: FormatContext): FormattedPrompt;  // §6, deterministic
  buildPayload(req: GenerationRequest, refs: ResolvedRef[]): ProviderPayload; // pure

  submit(p: ProviderPayload, o: { idemKey: string; signal: AbortSignal }):
    Promise<{ kind: 'accepted'; providerJobId: string; expiresAt?: number }   // async
          | { kind: 'completed'; result: ProviderResult }>;                   // sync

  getStatus(ids: string[]): Promise<Map<string, ProviderStatus>>;   // batch where supported; async only
  listForReconcile?(q: { model: string; since: number; until: number; idemKey: string }):
    Promise<ReconcileCandidate[]>;                                   // §07 unknown submits
  cancel?(providerJobId: string): Promise<'cancelled' | 'not_cancellable'>;
  extractResult(s: ProviderStatus | ProviderResult): ProviderResult; // urls | b64, expiresAt, usage, lastFrameUrl?
  finalizeFromDraft?(draft: { providerJobId: string }, o: { resolution: string }): ProviderPayload; // draft.kind = 'native' only
}

type ProviderStatus = { state: 'queued'|'running'|'succeeded'|'failed'|'cancelled'|'expired';
                        raw: string; error?: KineError; result?: ProviderResult };
type ProviderResult = { outputs: Array<{ url?: string; b64?: string; mime: string }>;
                        urlExpiresAt?: number; lastFrameUrl?: string;
                        usage?: Record<string, number>; seed?: number };
```

| Mode | Models | Behaviour |
|---|---|---|
| `async` | Seedance, Kling, MiniMax | Submit returns a job ID, the tracker polls, then the result is downloaded. |
| `sync` | Seedream, OpenAI, Gemini | Submit blocks until the image arrives. The limiter still counts it as a running job. A crash mid-request → `unknown` with no reconcile; the user confirms resubmit ([07](07-generation-tracker.md#unknown-submits)). |

Adapters are reached through the `adapters` registry (`core/src/providers/adapters.ts`); each provider module registers its family factories and its status-poll settings (`PollSettings`); `for(modelId)` returns `undefined` for an unregistered family and the submit fails `model_unavailable`.

Adapters are pure apart from `submit/getStatus/list/cancel`, which go through the provider client. One adapter class per **provider family** (e.g. `SeedanceAdapter`) is parameterized by manifest. Model-specific quirks are manifest rules (§4.3), not `if (model === …)`.

## 4. Model manifest

### 4.1 Schema (`@kine/schema/manifest.ts`)

**Native multi-cut (DL-113, Q-V7-1):** no manifest declares native multi-cut input and the schema has no field for it; a native form needs a `kine-researcher` file and a spec change first.

```ts
// Visibility (DL-36): a manifest whose required facts are not confirmed by official docs (or a recorded fixture) is not shipped/visible; unconfirmed optional capabilities ship off.
ModelManifest = z.object({
  id: z.string(),                       // internal, stable (e.g. 'kling-3.0-omni')
  provider: z.enum(['byteplus','kling','minimax','openai','google']),
  providerModelId: z.string(),          // body `model` or path segment
  endpoint: z.string(),                 // e.g. '/omni-video/{providerModelId}'
  displayName: z.string(),
  family: z.string(),                   // 'seedance', 'seedream', 'kling', ...
  modality: z.enum(['image','video']),
  status: z.enum(['ga','preview','deprecated']),
  shutdownDate: z.string().nullable(),
  successor: z.string().nullable(),     // manifest id offered when this model is retired (09 model_unavailable)
  capabilities: z.object({
    durations: z.object({ min: z.number(), max: z.number(), step: z.number().optional(),
                          allowed: z.array(z.number()).optional(), auto: z.boolean() }).nullable(), // video only
    resolutions: z.array(z.string()),
    aspectRatios: z.array(z.string()),  // incl. 'adaptive' where documented
    sizes: z.array(z.string()).optional(), // image models: '1K','2K','1024x1536', 'custom'
    refs: z.object({ images: z.number(), videos: z.number(), audios: z.number(),
                     audio: z.object({ minSec: z.number(), maxSec: z.number(), totalMaxSec: z.number(),
                                       maxBytes: z.number(), formats: z.array(z.string()) }).optional(), // audio-ref limits (DL-07; added 2026-11-28)
                     video: z.object({ minSec: z.number(), maxSec: z.number(), totalMaxSec: z.number(),
                                       maxBytes: z.number() }).optional(),          // per-clip video-ref limits (06 SE-5; added 2026-11-28, Q-1-66)
                     image: z.object({ minRatio: z.number(), maxRatio: z.number(), minSidePx: z.number(),
                                       maxSidePx: z.number(), maxBytes: z.number().optional() }).optional(), // per-image limits (06 SE-8; Q-1-66)
                     elements: z.number(), total: z.number().nullable(),
                     imageMaxBytes: z.number(), requestMaxBytes: z.number().nullable(), // null = not documented (unverified[])
                     videoTransport: z.enum(['url_or_asset','data_uri','none']),
                     imageTransport: z.enum(['data_uri','url','multipart','inline']) }),
    frames: z.object({ first: z.boolean(), last: z.boolean(), lastOnly: z.boolean() }),
    mutuallyExclusiveModes: z.array(z.array(z.enum(['first_frame','first_last','references','elements']))),
    nativeAudio: z.enum(['always','optional','none']),
    draft: z.object({ kind: z.enum(['native','none']), draftResolution: z.string().optional(),
                      finalResolutions: z.array(z.string()).optional(), ttlDays: z.number().optional() }),
    seed: z.object({ supported: z.boolean() }),
    negativePrompt: z.enum(['field','inline','none']),
    prompt: z.object({ maxChars: z.number(), recommendedChars: z.number().optional(), // maxChars may be a Kine soft cap when the provider documents none (listed in unverified[])
                       refSyntax: z.enum(['image_n_text','bracket_image_n','at_name','none']) }),
    identity: z.object({ kind: z.enum(['byteplus_asset','kling_element','none']) }),
    variants: z.object({ max: z.number() }),            // n per request (1 for video)
    lastFrameOutput: z.boolean(),                      // provider can return last frame
  }),
  limits: z.object({ rpm: z.number().nullable(), concurrencyDefault: z.number(),
                     concurrencyMax: z.number().nullable(), dependsOnAccount: z.boolean(),
                     byResolution: z.record(z.object({ rpm: z.number().nullable(), concurrency: z.number() })).optional() }), // e.g. Seedance 4K: own slot pool
  latency: z.object({ baseSec: z.number(), perOutputSec: z.number(), byResolution: z.record(z.number()) }), // seeds tracker ([07])
  params: z.array(ParamSpec),
  rules: z.array(Rule),
  customForm: z.enum(['seedance-omni-refs','kling-elements']).nullable(),
  sources: z.array(z.string().url()),
  unverified: z.array(z.string()),                     // JSON paths still UNVERIFIED
});
```

### 4.2 ParamSpec → form

```ts
ParamSpec = { key: string; type: 'enum'|'int'|'number'|'bool'|'string';
              label: string; help?: string; default: unknown;
              options?: Array<{ value: string|number; label: string }>; min?: number; max?: number; step?: number;
              providerField: string;          // JSON path in payload, e.g. 'settings.resolution'
              showWhen?: Cond; group?: 'basic'|'advanced'; projectDefaultKey?: string;
              fixed?: boolean;                // 06 "fixed <value>": always sent as `default`, never shown or user-editable
              hidden?: boolean }              // 06 "hidden": set by the engine (e.g. `draft` from take kind), never shown
```

`fixed` and `hidden` params are not rendered by the form; `fixed` values are sent verbatim, `hidden` values come from the engine. Per-file reference limits (clip durations, byte sizes, pixel ranges: 06 SE-5/SE-6/SE-8) are numbers in `refs.*` and are enforced by the adapter's `validate()`; the rules DSL checks counts and params only. Advisory behaviour that is not a param check (06 SE-9 "character without identity → ref omitted + PF-ID-1") belongs to reference assembly and pre-flight (slice 2), not to `rules`.

- The form renders **only** `manifest.params` (DL-07). Shared settings (aspect ratio, resolution, duration) appear only when the model declares them, and only with that model's options.
- When a shot switches models, values the new model rejects are dropped. The form marks the dropped fields ("not supported by X") and never carries them over silently.
- Prefill order: shot override → project defaults (`projectDefaultKey`) → manifest `default`.

### 4.3 Rules DSL

```ts
Cond = { param: string; eq?: unknown; in?: unknown[]; gt?: number; lt?: number }
     | { mode: 'first_frame'|'first_last'|'references'|'elements' }
     | { refs: 'images'|'videos'|'audios'; gt?: number; eq?: number }
     | { all: Cond[] } | { any: Cond[] } | { not: Cond };
Rule = { id: string; if: Cond; require?: Cond; forbid?: Cond; set?: Record<string, unknown>;
         severity: 'block'|'warn'; message: string };
```

Rules are evaluated in `validate()` and live in the form, so the user sees a violation before submit. For example, Seedance 2.5: `{if:{any:[{mode:'first_frame'},{mode:'first_last'}]}, require:{param:'ratio', eq:'adaptive'}, severity:'block', message:'Seedance 2.5 frame modes only accept adaptive ratio'}` (https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api).

## 5. ShotSpec

Claude writes the structured shot fields ([08](08-llm-backends.md)); the user can edit them. Stored in `shot.spec_json`.

```ts
ShotSpec = z.object({
  subjectAction: z.string(),                     // who does what
  shotSize: z.enum(['ECU','CU','MCU','MS','MLS','LS','ELS','OTS','POV','INSERT']).nullable(),
  cameraAngle: z.string().nullable(),            // eye-level, low, high, dutch, top-down
  cameraMovement: z.string().nullable(),         // static, pan L, dolly in, handheld…
  lens: z.string().nullable(),                   // '35mm', 'anamorphic 50mm'
  lighting: z.string().nullable(),
  mood: z.string().nullable(),
  environment: z.string().nullable(),
  dialogue: z.array(z.object({ speakerSubjectId: z.string(), line: z.string(), delivery: z.string().nullable() })),
  sound: z.string().nullable(),                  // ambience / SFX for native-audio models
  durationSec: z.number(),
  references: z.array(z.object({
    role: z.enum(['character','prop','location','keyframe_start','keyframe_end','chain_frame','voice','style']),
    subjectId: z.string().nullable(), lookId: z.string().nullable(), assetId: z.string().nullable(),
    purpose: z.string().nullable() })),          // "face + outfit", "set dressing"
  continuityNotes: z.string().nullable(),
  negative: z.string().nullable(),
});
```

**ShotSpec v2 (DL-105).** One shot (one generation) holds one or more cuts, stored as `shot_cut` rows ([02](02-domain-model.md) `shot_cut`) and passed to the formatter beside the spec:

```ts
ShotCut = z.object({
  ord: z.number().int().min(1), startSec: z.number().min(0), endSec: z.number(),   // absolute seconds from shot start; endSec > startSec
  framing: z.enum(['ECU','CU','MCU','MS','MLS','LS','ELS','OTS','POV','INSERT']).nullable(),
  angle: z.string().nullable(), move: z.string().nullable(),
  action: z.string().min(1).max(2000),
  dialogue: z.string().max(2000).nullable(),
  refs: z.array(/* same item as ShotSpec.references */),
}).strict();   // `ShotCutSchema` in packages/schema/src/shotspec.ts; the tiling rule is `cutsTilingProblem` there
```

Rules: cuts tile `0 … durationSec` with no gap or overlap; `durationSec` = the last `endSec`. In v2 the per-cut fields (`subjectAction`, `shotSize`, `cameraAngle`, `cameraMovement`) live on the cut; the shot-level fields (lens, lighting, mood, environment, sound, references, continuityNotes, negative, `durationSec`) stay on the spec. A one-cut shot is identical to today's shot, so V7 migrates old specs by building one cut from them (rule: 02 `shot_cut`).

**One-cut sync (DL-113).** On a one-cut shot every writer of the per-cut spec fields (`shot.create`, `shot.update`, `persistShots`, `shot.writePrompts`) writes the same values to cut 1. On a multi-cut shot the cuts are the source and `shot.writePrompts` writes the spec only.

## 6. Prompt formatter

Deterministic: the same spec, manifest and context always give the same prompt. It is unit-tested with snapshot tests per model.

```ts
formatPrompt(spec, cuts, { manifest, style, sceneStyleOverride, refsOrdered, subjects }) →
  { prompt: string; negative?: string; refsOrdered: ResolvedRef[]; truncatedFields: string[]; chars: number }
```

| Step | Rule |
|---|---|
| 0. Scene constants (DL-113, DL-112) | When the shot's scene has a bible, `sceneConstantsBlock(bible)` (`packages/core/src/scene/bible.ts`) comes first in the prompt, verbatim; the budget never trims it. Emitted only when `promptSwitchesOf(sqlite).constantsBlock` is on (DL-120; absent = on); off omits the step. |
| 0b. Continuity (DL-119) | After the constants block: when the project setting `carryContinuity` is on (absent = on) and the previous shot of the same scene by `order_key` has an approved `shot_video` take with an end state, the lines `Continuity from the previous shot:`, `Pose: …`, `Position: …`, `Light: …`, `Props: <joined ", ">` (omitted when empty), built by `continuityBlock` (`packages/core/src/prompt/continuity.ts`). The budget never trims it. The first shot of a scene gets none. |
| 1. Order refs | Order: keyframes and chain frame, then characters (in order of appearance), props, location, voice. Each ref gets its token index. |
| 1a. Ownership (DL-113) | After the ref tokens are assigned, one sentence per character, prop or location ref, in token order: `The person in <Token> is <Name>.`, `The object in <Token> is <Name>.`, `The place in <Token> is <Name>.` No sentence when `refSyntax` is `none`. The budget never trims these sentences. Emitted only when `promptSwitchesOf(sqlite).ownershipSentences` is on (DL-120; absent = on); off omits the step. The step-6 override check is unchanged. |
| 2. Tokens | `image_n_text`: "Image 1", "Video 1", "Audio 1". Seedance's portrait guide says to name assets as "Image 1", not by ID (https://docs.byteplus.com/en/docs/modelark/seedance-portrait-asset-guide). `bracket_image_n`: `[Image1]` (display in overlay). `at_name`: `@<element name>` for Kling elements (https://kling.ai/document-api/api/video/3-0-omni/video-omni). `none`: describe refs in words (OpenAI, Gemini). Audio refs (docs 2026-11-28, `docs/research/2026-11-28/Q-5-4.md`): `Audio n` (also `@Audio n`), numbered by audio upload order like images; asset IDs must not replace tokens (https://docs.byteplus.com/docs/en/modelark/seedance-2-5-prompt-guide.md, https://docs.byteplus.com/docs/en/modelark/seedance-2-0-prompt-guide.md). |
| 3. Sections | Order: subject+action (with ref tokens) → shot size, angle, movement, lens → environment → lighting, mood → style block (scene override replaces the project style) → dialogue (native-audio models only; Seedance form per its prompt guide, docs 2026-11-28: one binding sentence per speaker with a voice ref, `[Image k depicts <Name> and] <Name> uses the voice timbre from Audio n.`, then each line `<delivery clause> <Name> says in <dialogueLanguage>: {<text>}` — lines in `{}`, language named for non-Chinese lines; exact template fixed by the formatter golden test) → sound (native-audio only) → continuity. |
| 3a. Cuts (DL-105) | One cut: sections as in step 3, unchanged. Several cuts: the prompt lists the cuts in order, each prefixed with its time range (`0–3s:`), each carrying its own framing, angle, movement, action and dialogue; shot-level sections (environment, lighting, mood, style, sound, continuity) are written once. Cuts are always written into one prompt, never split into several generations. No manifest declares native multi-cut input (DL-113, Q-V7-1); every model gets the cuts written into one prompt. Budget (step 5) never drops a cut's action. |
| 3b. Camera lock (DL-113, DL-112) | When the scene's plan is `confirmed` and has a coverage item at the shot's 0-based position among its scene's shots (by `order_key`), every cut's movement is replaced by `Camera: static, no movement.` or `Camera: <label> only, no other movement.` (label = the `CameraLock` move with `_` as a space). Otherwise the cut's `move` text is used as before. |
| 4. Negative | `field` → separate param. `inline` → appended as "Avoid: …". `none` → dropped (listed in `truncatedFields`). |
| 5. Budget | When `chars > prompt.maxChars` (or `recommendedChars` if set), drop or trim fields in order: sound → mood → continuity → lighting detail → environment detail → style free text. Never drop subjectAction, ref tokens or dialogue, nor (DL-113) the constants block (step 0), nor (DL-119) the continuity block (step 0b) or ownership sentences (step 1a). If it is still too long, the prompt is blocked with `preflight_failed` and the user is told to shorten it. |
| 6. Override | A non-empty `shot.prompt_override` (user-edited) is sent verbatim and replaces the output of steps 0–5; the formatter then only validates length and token presence. When it is empty or NULL, Generate sends the formatter output (DL-113, Q-V7-2). |

**Code (DL-113).** `formatShotPrompt` in `packages/core/src/prompt/format.ts`; the context (shot, cuts, scene bible and plan, refs, subjects, style) is built by `shotFormatContext` in `packages/core/src/prompt/context.ts`. The formatter's refs are exactly what Generate sends (Q-V7-9); auto-attaching look sheets is an open item.

**Style text per target (DL-104).** The formatter reads `project.style_policy` through `stylePolicyOf` (core `domain/style-policy`; missing or corrupt JSON reads as both on) and the project's `style_lock` (02 `project`) and inserts the axis words verbatim, never reworded:

| Target | Where the style text goes | Included when |
|---|---|---|
| Asset image (subject, look, location) | After the subject or place description, as the last sentence block, before any negative | `style_policy.inAssetImages` |

**Sheet prompt (DL-115).** The asset description is the design card text from `designCardText` (`packages/core/src/assets/design-card.ts`; 02 `subject`). When `style_policy.inAssetImages` is true the sheet prompt ends with the `styleBlockText` result and the line `Style lock: <label> <words>; …` (one helper, `styleLockText` in `packages/core/src/domain/style.ts`, the same text the shot formatter writes); false → neither.
| Video prompt | In step 3's style block position (after lighting and mood, before dialogue); a scene style override replaces it | `style_policy.inVideoPrompts` |
| Keyframe image | Same as the video prompt | `style_policy.inVideoPrompts` |

The approved style-lock test image is also attached as a style reference where the model's manifest accepts a `style` ref. When a switch is off, the style block is omitted for that target and listed in `truncatedFields`. Step 5 trims style free text first; the lock's axis words are trimmed only after it.

Claude rewrite runs only when a skill applies in mode `rewrite` (DL-14, [11](11-skills.md)). The rewritten prompt goes through steps 5–6. The take stores both prompts in `take.request_json.promptBeforeRewrite` and `.prompt`.

### 6a. Prompt lint (DL-113)

Pure `lintPrompt(formatted, ctx)` in `packages/core/src/lint/prompt.ts` returns `[{code: 'too_long'|'contradiction'|'unowned_ref'|'vague_word', severity: 'warn'|'error', message, match: string|null}]`. `too_long`: `error` above `prompt.maxChars`, `warn` above `recommendedChars`. `contradiction` (word pairs) and `vague_word` (word list) read the data file `packages/core/src/lint/data/prompt.en.json` (English, written fresh). `unowned_ref`: a token in the text with no ref (`error`), or a character, prop or location ref with no ownership sentence (`warn`). `contradiction` and `vague_word` are `warn`. Advisory: never blocks Generate (PF-PROMPT and the budget stay the only prompt blocks); free, no LLM. Surfaced by `shot.promptPreview` ([03](03-api-contract.md)).

## 7. Reference assembly

| Source | Auto-attached when | Provider role mapping |
|---|---|---|
| Locked look sheet (per `shot_look`) | Character, prop or location is in the shot | Seedance: `image_url` role `reference_image`, URL = `asset://<id>` if an identity exists (DL-05). MiniMax: `reference_image`. Kling: element (`type:'element'`) if one exists, else `refer_image`. OpenAI: edits `images[]`. Gemini: inline part (character/object slots) Seedance with **no active identity**: the character ref is **omitted** (DL-05 outranks this table) and PF-ID-1 warns. **Frame mode wins (DL-34):** when a start frame (keyframe or chain frame) exists, look refs are dropped from the Seedance request unless the card is switched to omni-reference mode. Owner's production integration (observed 2026-11-28, private codebase): 2.5-family requests that use references send `omni_reference_task_type` (`reference`\|`edit`\|`extend`); without it 2.5 can fail with `InvalidParameter.TaskTypeConstraint`; frame and reference modes are never mixed; an end frame needs a start frame. |
| Panel crops (`look.panel_crops_json`) | Model has a character-slot limit (Gemini) or needs a Kling element | Headshot crop goes first |
| Voice ref (`look.voice_ref_asset_id`) | Speaker has a dialogue line in the shot and `nativeAudio ≠ none` and refs.audios > 0 | Seedance/MiniMax `reference_audio` Missing on the shot's look → most recently set voice ref of another look of the same character + `PF-VOICE` warning (DL-33). Stored as WAV (`pcm_s16le`, 48 kHz). |
| Keyframe start / end | Approved keyframe takes exist | `first_frame` / `last_frame` |
| Chain frame | `shot.chain_prev` (DL-09) | `first_frame` |

Transport constraints:

| Provider | Images | Video refs | Audio refs | Limits | Source |
|---|---|---|---|---|---|
| BytePlus Seedance | data URI, URL, or `asset://` (jpeg, png, webp, bmp, tiff, gif; heic/heif on 2.0 and later) | **URL or `asset://` only (no base64)** → V1 does not send video refs to Seedance unless they are assets (P-2) | data URI, URL, `asset://` (wav/mp3 ≤15 MB) | image <30 MB, body ≤64 MB | https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api |
| BytePlus Seedream | URL or base64 | — | — | 10–14 images | https://docs.byteplus.com/en/docs/modelark/image-generation-api |
| Kling | URL or base64 (confirmed 2026-12-01 on 4.0 / 4.0-flash / 3.0 / 3.0-turbo I2V, omni and o1) | URL only (3.0-omni, o1); 4.0 omni: mp4/mov ≤300 MB | — | image ≤50 MB (3.x, o1), ≤30 MB (4.x); ≥300 px; ratio 1:2.5–2.5:1 (3.x, o1) / 2:5–5:2 (4.x) | https://kling.ai/document-api/api/video/3-0-omni/video-omni.md · https://kling.ai/document-api/api/video/4-0/image-to-video.md (2026-12-01) |
| MiniMax | public URL, `mm_file://`, or data URI; JPG/JPEG/PNG/WEBP/HEIC/HEIF, ≤30 MB, 256–5,760 px, ratio 0.4–2.5 | same (mp4/mov, H.264/H.265, ≤50 MB, 23.976–60 fps) | same (wav/mp3, ≤15 MB) | body ≤64 MB, ≤12 mixed files | https://platform.minimax.io/docs/guides/video-generation |
| OpenAI | `image_url` (data URL ≤20,971,520 chars) or `file_id` (JSON), or multipart `image[]`; 1–16. Accepted formats **UNVERIFIED** (contract test: post png, jpeg, webp and gif, record which return 400) | — | — | per-file size not documented for reference images ("<50MB" only for image + mask pairs) | https://developers.openai.com/api/reference/resources/images/methods/edit |
| Gemini | inline base64 (≤14 images); size and MIME limits **UNVERIFIED** (the page defers to Image understanding; contract test: 1, 5, 15, 25 MB inline PNG/JPEG/WEBP refs, find the 400 threshold) | — | — | REST inline size UNVERIFIED | https://aistudio.google.com/docs/image-generation |

The engine encodes data URIs in a worker thread (no main-loop stalls). It downscales images to the provider's maximum side or byte size, and keeps the original on disk.

## 8. Identity registration

Goal (DL-05): Seedance requests reference a locked AI character by `asset://<id>`, never by its sheet image. V1 does not support real people (DL-06).

```mermaid
sequenceDiagram
  participant U as User
  participant E as Engine
  participant C as BytePlus control plane (AK/SK)
  U->>E: look.lock (sheet made by Seedream, URL < 24 h old)
  E->>E: identity row pending
  E->>C: CreateAssetGroup (once per project: GroupType AIGC)
  E->>C: CreateAsset {GroupId, URL: Seedream result URL, AssetType: Image}
  C-->>E: {Id: Asset-…}
  loop until Active/Failed (GetAsset 100 QPS)
    E->>C: GetAsset
  end
  E->>E: identity active → auto-attach to Seedance shots
```

| Fact / rule | Decision | Source |
|---|---|---|
| API access | Private virtual-avatar library is invite-only and needs **Advanced Creation Rights**, plus an authorization letter signed in the console (conflict between sources, unresolved, docs 2026-11-27, not exercised: a search summary of the official purchase guide says the free Entry tier cannot create asset groups or assets through the API; ark-mcp says Entry tier "allows API access"; `docs/research/2026-11-27/Q-S-5.md` §4). Kine shows a "Register for Seedance" toggle only when AK/SK are saved and `ListAssetGroups` succeeds. | https://docs.byteplus.com/en/docs/modelark/private-virtual-avatar-library-guide-preview |
| Actions | `CreateAssetGroup{Name, GroupType:'AIGC', ProjectName}`, `CreateAsset{GroupId, URL, AssetType, Name}` (async), `GetAsset{Id}` → `Active/Processing/Failed`. Request details, all **UNVERIFIED** (docs 2026-11-27, not exercised; `docs/research/2026-11-27/Q-S-5.md` §1, non-official `byteplus-sa/ark-mcp` repo plus search summaries, https://github.com/byteplus-sa/ark-mcp/blob/main/docs/assets.md): method **POST**, path `/`, JSON body, region `ap-southeast-1`, service `ark`; `ListAssetGroups` **requires** `Filter:{GroupType:'AIGC'}` (else `MissingParameter.Filter`); `ProjectName` must be the same on `CreateAsset` and `GetAsset` (mismatch = "uploaded but not found"); the asset image limits are ratio 0.4–2.5, sides 300–6000 px, <30 MB. Signing procedure is official: https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature. Rights-missing error code: not stated anywhere readable. Not exercised: S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts test-access && node spikes/byteplus/assets.ts register && node spikes/byteplus/assets.ts use` (`docs/spikes/S1.md` §S1.5). | https://docs.byteplus.com/en/docs/modelark/create-asset-group-api · https://docs.byteplus.com/en/docs/modelark/create-asset-api · https://docs.byteplus.com/en/docs/modelark/get-asset-api **Observed in the owner's production integration (2026-11-28, private codebase):** `POST https://ark.ap-southeast-1.byteplusapi.com/?Action=<X>&Version=2024-01-01`, AK/SK HMAC-SHA256 signing with region `ap-southeast-1`, service `ark`, credential scope `<date>/<region>/<service>/request`; actions `CreateAssetGroup` (`GroupType:"AIGC"`), `CreateAsset` (`GroupId`, `URL`, `AssetType` `Image`\|`Video`\|`Audio`, async), `GetAsset`, `ListAssets` (`Filter`, `NextToken`, sort by `CreateTime`); status `Processing`\|`Active`\|`Failed`; `asset://<id>` used as `reference_image` and `first_frame` on 2.5 / 2.0 / 2.0 fast / 2.0 mini (live-tested there); as `last_frame` untested. CreateAsset per-minute limits encoded there: 3 / 120 / 300 by account level (entry / advanced / premium), UNVERIFIED in docs. Exact error codes for missing rights: still UNVERIFIED. |
| Public URL required | `CreateAsset.URL`: public URL required; base64 not stated in docs, treat as unsupported (UNVERIFIED, Q-S-5). Kine has no public host. Fact (docs 2026-11-27, not exercised; `docs/research/2026-11-27/Q-S-5.md` §3, §5): a search summary of the official guide says "accessible image URL" and ark-mcp says "public HTTPS URL"; base64 for `CreateAsset` is not stated anywhere readable. By contrast the Seedance `image_url.url` itself accepts a public URL, a base64 data URI or `asset://<ID>` (https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md · `docs/research/2026-11-27/Q-S-4.md` §1). Whether a Seedream output URL is accepted by `CreateAsset` is UNVERIFIED (S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts register`). Option (c) probe: S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts trusted-output`. Analysis: `docs/spikes/S1.md` §S1.6. **Strategy:** register immediately at lock time using the Seedream result URL (valid 24 h; `job.result_url_expires_at`). If the look's sheet is older than that, or was uploaded from disk, the **path is UNVERIFIED**; S1.6 (docs only, 2026-11-27) proposes a strategy, decided after the PL-4 re-run (G-4). Options: (a) regenerate the sheet with Seedream and register at once; (b) the user pastes a public URL; (c) rely on the "trusted output" route, where Seedance accepts unedited outputs of the same account's Seedance 2.x/Seedream 5.0 within 30 days (UNVERIFIED: official page unreadable, Q-S-5; proven only by the PL-4 probe). | https://docs.byteplus.com/en/docs/modelark/create-asset-api · https://docs.byteplus.com/en/docs/modelark/seedance-portrait-asset-guide **Observed in the owner's production integration (2026-11-28):** `CreateAsset.URL` must be a public HTTPS URL; base64 is not accepted. So Kine registers at lock time from the fresh Seedream result URL (valid 24 h); uploaded or stale sheets need a re-render (05 §8 option a) — see slice-2 plan switch table. Trusted-output (option c) stays UNVERIFIED until the pre-release live checks (DL-32). |
| Content rule | The portrait must not resemble a real person. The UI states this at registration. | private-virtual-avatar-library-guide-preview |
| Scope | Assets are scoped to a ModelArk project, and the endpoint and asset must be in the same project. `ProjectName` is a provider setting (default `default`, UNVERIFIED). | same (FAQ) |
| Sheet panels | The registered image is the full three-view sheet. Registering the headshot crop instead is UNVERIFIED; S1 tests which gives better identity. | — |
| Kling elements | `POST /v1/general/advanced-custom-elements`, `reference_type: image_refer`, `element_name` ≤20 chars (`elementName` in `kling/elements.ts` trims and cuts it). `element_description` ≤100 chars (required by the doc) is **not built**: `createElement` does not send it. `createElement` sends `frontal_image` (headshot crop) and `refer_images: [{image_url}]` (1–3 crops: front body, back) flat in the body, not nested under `element_image_list` (nesting **UNVERIFIED**). Async: poll get until `succeed`; `getElement` reads `task_result.elements[0].element_id` and accepts a string only (a numeric id is **UNVERIFIED**, A-V18-T05-1). Referenced in prompt as `@name`. | https://kling.ai/document-api/api/video/3-0-omni/elements.md |
| No identity | A Seedance shot that includes a character with no active `byteplus_asset` identity **omits** that character's reference (DL-05: never the sheet image) and gets the pre-flight warning `PF-ID-1`: "no Seedance identity — sheet not sent; register the look or pick another provider". | DL-05 |

Identity rows are listed in [02](02-domain-model.md) `identity`. A new locked look (DL rule "change creates new look") gets a new identity, and old identities stay valid for the shots that use them.

## 9. Pre-flight validation

Runs on `shot.preflight` (each time the form changes, debounced) and again just before submit. Rule checks are free and always run.

| ID | Check | Severity |
|---|---|---|
| PF-KEY | Provider key saved, provider not paused | block |
| PF-MODEL | Model status not `deprecated` past `shutdownDate`, and enabled on the account (last test) | block |
| PF-DUR | Duration within `durations` (`allowed` list if present) | block |
| PF-RES / PF-AR | Resolution and aspect ratio in manifest lists | block |
| PF-REFS | Ref counts ≤ images/videos/audios/elements/total; byte sizes within limits | block |
| PF-MODE | Not mixing `mutuallyExclusiveModes` (e.g. first-frame + reference images on Seedance/MiniMax) | block |
| PF-RULES | All manifest `rules` with severity block | block / warn |
| PF-CHAR | Every character named in `subjectAction`/`dialogue` has a shot_look with a **locked** look | block |
| PF-ID-1 | Seedance + character with no active identity | warn |
| PF-ID-2 | Kling + character with no element: falls back to plain ref image | warn |
| PF-CHAIN | `chain_prev` and the previous shot is not approved (DL-09); or the model lacks `frames.first` | block |
| PF-AUDIO | Dialogue present but model `nativeAudio = none` | warn |
| PF-PROMPT | Formatted prompt ≤ maxChars, all ref tokens present | block |
| PF-DRAFT | `take.finalize` on a model with `draft.kind = none`, or the draft is past its `ttlDays` | block |
| PF-DISK | Free disk > max(2 GB, expected output × 3) | block |

Claude checks (DL-10) run only when the user presses **Check** (`shot.check`; autopilot is removed and nothing generates automatically, DL-50): film-context contradictions and content-filter risk. They return warnings with a suggested rewrite and never block ([08](08-llm-backends.md)).

## 10. Draft → final

Only manifests with `draft.kind = 'native'` (Seedance 2.5) support it (DL-04). `finalizeFromDraft` builds `{model, content:[{type:'draft_task', draft_task:{id}}], resolution}`, with resolution `1080p` or `4k`. Resending prompt, refs, seed, duration, ratio, `generate_audio` or `omni_reference_task_type` errors, so the adapter **omits** them (https://docs.byteplus.com/en/docs/modelark/seedance-2-5; `omni_reference_task_type` added, docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §2). The docs give no specific error code for a resend ("an error occurs even if their values match"); the `InvalidParameter.*` mapping in §2 is not documented for this case (S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/seedance.ts draft-final`). A draft task ID is valid 14 days only when created on or after 2026-10-28 10:00 (UTC+8), 7 days before that; other task IDs 7 days (docs 2026-11-27, not exercised, same source); omitted settings (`return_last_frame`, `output_format`, `watermark`) fall back to model defaults, not the draft's. The draft is submitted with `draft:true, resolution:'480p'`. Other models offer only standard takes. Owner's production integration (observed 2026-11-28): the draft sends `draft:true` with `resolution:"480p"`; the final body is only `content:[{type:"draft_task", draft_task:{id}}]` + `resolution` + `watermark:false`; drafts are used on 2.5 with **1080p** finals only there; 4k finalize is documented by the official page ("supports only 1080p or 4k") and offered per DL-36, not exercised live (pre-release S1.2 4k probe); draft ids expire after 14 days (7 days for ids created before 2026-10-28).

### Demo provider (`demo`, DL-108)

Provider id `demo` is registered only when `app.mode = 'demo'`, with manifests `demo-image`, `demo-video` and `demo-video-draft`, each marked `demo: true`. They implement the adapter interface (§3) in-process with stateless job ids (creation time and latency seed) and optional fault scenarios; no real model ID, endpoint or key is involved. `demo-video-draft` supports draft → final like a native draft model. Outputs carry a visible DEMO mark ([14](14-testing.md#demo-mode-dl-108)).

## 11. Adding a model

1. Add `core/src/providers/<provider>/models/<id>.ts` exporting a manifest (zod-validated in a unit test).
2. Optional: a custom form component keyed by `customForm`.
3. Add a contract fixture ([14](14-testing.md)).
No change to canvas, tracker, schema or store.

## Open items

| # | Item | Resolved by |
|---|---|---|
| P-1 | Identity registration for sheets without a live public URL (G-4) | Spike S1. S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts register` and `trusted-output`; docs-only analysis and recommendation in `docs/spikes/S1.md` §S1.6 2026-11-28: owner's production integration shows `CreateAsset` needs a public URL (base64 not accepted) → default is lock-time registration from the fresh Seedream URL; trusted-output probe moves to the pre-release live checks (DL-32). |
| P-2 | Video refs to Seedance need URL/asset; can a short-lived `asset://` be created via CreateAsset for video refs? | Spike S1. UNVERIFIED; S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts register` (S1.5 registers an image only; no S1 task covers video assets) |
| P-3 | Gemini Interactions API (`/v1beta/interactions`, "recommended for new projects") vs `generateContent`; meaning of the `Api-Revision` header. Owner decision 2026-12-01: stay on `generateContent`; the image docs cover only Interactions, so the generateContent image request is pinned by the contract test | Slice 9 contract test |
| P-4 | Kling new API: duplicate `external_task_id` behaviour (docs say unique per account, nothing on duplicates; test: submit twice with the same id, record the code). Base64 image acceptance is confirmed (docs 2026-12-01) | Slice 9 contract test |
| P-5 | Whether BytePlus honours `seed` on Seedance 2.x (docs list Seedance 1.0 only) | Spike S1. Docs: `seed` is an integer in [-1, 2147483647], default -1, and the documented support list covers Seedance 1.0 pro / pro fast only (docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §2); 2.x stays UNVERIFIED. S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/seedance.ts seed-check` 2026-11-28: the owner's production integration sends no `seed` on any Seedance model (each attempt is a new video) → `seed.supported=false` stands (DL-36: unconfirmed capability ships off). |
| P-6 | Exact Gemini legacy error strings from `generateContent`; invalid-key status on `GET /models` | Slice 9 contract test |
| P-7 | Which identity image (full sheet vs headshot crop) gives the best Seedance consistency | Spike S1. UNVERIFIED; S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts register && node spikes/byteplus/assets.ts use` (full sheet only; a crop needs its own public URL) |
| P-8 | BytePlus asset `ProjectName` default and cheap AK/SK test call | Spike S1. `ListAssetGroups` needs `Filter` (docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-5.md` §1); default and rights error stay UNVERIFIED; S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts test-access` |
