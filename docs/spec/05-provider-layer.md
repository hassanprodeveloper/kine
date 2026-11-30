# 05 — Provider layer

The engine reaches each provider through **one client**. On top of the client, each model has a **manifest** (data) and an **adapter** (code). The canvas and tracker never branch on provider or model. Facts were checked on 2026-11-27; URLs are given per fact.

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
| BytePlus ModelArk (data plane) | `https://ark.ap-southeast.bytepluses.com/api/v3` | `Authorization: Bearer <API key>` | `GET /models` | https://docs.byteplus.com/en/docs/modelark/base-url-and-authentication · https://docs.byteplus.com/en/docs/modelark/models-api |
| BytePlus ModelArk (control plane, **asset library only**) | `https://ark.ap-southeast-1.byteplusapi.com/?Action=<X>&Version=2024-01-01` | AK/SK HMAC-SHA256 request signing (no API key) | `ListAssetGroups` (UNVERIFIED as a cheap test) | https://docs.byteplus.com/en/docs/modelark/create-asset-api |
| Kling (new API only) | `https://api-singapore.klingai.com` | `Authorization: Bearer <API key>`. The legacy AK/SK JWT is **not used** | `GET /account/costs` (≤1 QPS) | https://kling.ai/document-api/api/get-started/authentication · https://kling.ai/document-api/api/assets/account-usage |
| MiniMax (international, V2 video) | `https://api.minimax.io` | `Authorization: Bearer <API key>`, no GroupId | `GET /v2/query/video_generation?page_size=1` (UNVERIFIED as free) | https://platform.minimax.io/docs/api-reference/video-generation-v2-create |
| OpenAI Images | `https://api.openai.com/v1` | `Authorization: Bearer <API key>` | `GET /models` (also returns `shutdown_date`) | https://developers.openai.com/api/reference/resources/models/methods/list |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | `x-goog-api-key: <key>` | `GET /models` | https://aistudio.google.com/api-reference/models |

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
| Kling | `POST /text-to-video/{model}`, `/image-to-video/{model}`, `/omni-video/{model}` | `GET /tasks?task_ids=a,b` or `?external_task_ids=` (batch) | `POST /tasks` (cursor, ≤500, 30-day window) | none | result URL (kept 30 days) |
| MiniMax | `POST /v2/video_generation` | `GET /v2/query/video_generation/{task_id}` | `GET /v2/query/video_generation?filter.task_ids=…` (7 days) | `DELETE /v2/video_generation/{task_id}` (queued only) | `task.content.url` (TTL UNVERIFIED; re-query for a fresh URL) |
| OpenAI | `POST /images/generations` or `/images/edits` (sync) | — | — | — | `data[].b64_json` |
| Gemini | `POST /models/{model}:generateContent` (sync) | — | — | — | `inlineData` parts |

Fact (docs 2026-11-27, not exercised; `docs/research/2026-11-27/Q-S-4.md` §3): the 20 QPS (GET) and 1 QPS (list) figures are **not** on the GET/list task pages (UNVERIFIED there; 07 cites the tutorial page); `page_size` ≤500 is confirmed. The list takes `page_num` [1,500], `page_size` [1,500] default 20, `filter.status`, `filter.task_ids` (repeated), `filter.model` (exact, one value), `filter.service_tier`.

Sources: https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/list-video-generation-tasks-api · https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/image-generation-api · https://kling.ai/document-api/api/video/3-0-omni/video-omni · https://platform.minimax.io/docs/api-reference/video-generation-v2-query · https://platform.minimax.io/docs/api-reference/video-generation-v2-list · https://platform.minimax.io/docs/api-reference/video-generation-v2-delete · https://developers.openai.com/api/reference/resources/images/methods/generate · https://aistudio.google.com/api-reference/generate-content

Decision: Gemini uses `generateContent`. Google describes it as "legacy" but "fully supported". The Interactions API is an open item (P-3).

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
| BytePlus | task `expired` | `provider_error` (not auto-retried; the user retries) | https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api |
| Kling | 401 / 1000–1004 | `auth_invalid` | https://kling.ai/document-api/api/get-started/error-codes |
| Kling | 429 / 1100, 1101, 1102 | `quota_exhausted` | same |
| Kling | 403 / 1103 | `permission_denied` | same |
| Kling | 400 / 1200, 1201; 404 / 1202 | `invalid_request` | same |
| Kling | 404 / 1203 | `model_not_enabled` | same |
| Kling | 400 / 1300, 1301 | `content_rejected` | same |
| Kling | 429 / 1302 | `rate_limited` | same |
| Kling | 429 / 1303 | `rate_limited` + lower limiter concurrency by 1 | https://kling.ai/document-api/api/get-started/concurrency-rules |
| Kling | 429 / 1304 (IP whitelist) | `permission_denied` | error-codes |
| Kling | 500 / 5000; 503 / 5001; 504 / 5002 | `provider_error` / `provider_overloaded` / `timeout` | same |
| MiniMax | 401 `authorized_error` (1004), 2049 | `auth_invalid` | https://platform.minimax.io/docs/api-reference/video-generation-v2-create · https://platform.minimax.io/docs/api-reference/errorcode |
| MiniMax | 402 `insufficient_balance_error` (1008) | `quota_exhausted` | same |
| MiniMax | 422 `unprocessable_entity_error` (1026 input, 1027 output) | `content_rejected` | same |
| MiniMax | 429 `rate_limit_error` (1002), 1045 concurrency | `rate_limited` | same |
| MiniMax | 400 `bad_request_error` (2013) | `invalid_request` | same |
| MiniMax | 2069 model no longer available | `model_not_enabled` | errorcode |
| MiniMax | 529 overloaded, 500 | `provider_overloaded` / `provider_error` | v2-create |
| OpenAI | 401 | `auth_invalid` | https://developers.openai.com/api/docs/guides/error-codes |
| OpenAI | 429 `credit_balance_exhausted`, `*_spend_limit_exceeded`, `organization_usage_limit_exceeded`, type `insufficient_quota` | `quota_exhausted` | same |
| OpenAI | 429 "Rate limit reached…", `slow_down` | `rate_limited` | same |
| OpenAI | 503 `server_is_overloaded`; 5xx | `provider_overloaded` / `provider_error` | same |
| OpenAI | `moderation_blocked` (type `image_generation_user_error`) | `content_rejected` | https://developers.openai.com/api/docs/guides/image-generation |
| OpenAI | 403 org not verified | `permission_denied` (message: verify the organization) | same |
| Gemini | 429 `rate_limit_exceeded` / `too_many_requests` (legacy `RESOURCE_EXHAUSTED`) | `rate_limited` | https://aistudio.google.com/docs/api-errors |
| Gemini | 429 `quota_exceeded` (daily) | `quota_exhausted` | same |
| Gemini | 400 `failed_precondition` (billing) | `quota_exhausted` | same |
| Gemini | 400 `invalid_request` / `INVALID_ARGUMENT` | `invalid_request` | same |
| Gemini | 403 `permission_denied` | `permission_denied` | same |
| Gemini | 503 / 504 | `provider_overloaded` / `timeout` | same |
| Gemini | `finishReason` ∈ SAFETY, PROHIBITED_CONTENT, IMAGE_SAFETY, IMAGE_PROHIBITED_CONTENT, IMAGE_RECITATION; `blockReason` set | `content_rejected` | https://aistudio.google.com/api-reference/generate-content |
| Gemini | `finishReason` NO_IMAGE / IMAGE_OTHER | `provider_error` (auto ≤1, UNVERIFIED that a retry helps) | same |

Unknown codes map to `provider_error` and are logged with the provider code for triage. The exact Gemini code strings returned by `generateContent` are UNVERIFIED (P-6).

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

Adapters are pure apart from `submit/getStatus/list/cancel`, which go through the provider client. One adapter class per **provider family** (e.g. `SeedanceAdapter`) is parameterized by manifest. Model-specific quirks are manifest rules (§4.3), not `if (model === …)`.

## 4. Model manifest

### 4.1 Schema (`@kine/schema/manifest.ts`)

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

## 6. Prompt formatter

Deterministic: the same spec, manifest and context always give the same prompt. It is unit-tested with snapshot tests per model.

```ts
formatPrompt(spec, { manifest, style, sceneStyleOverride, refsOrdered, subjects }) →
  { prompt: string; negative?: string; refsOrdered: ResolvedRef[]; truncatedFields: string[]; chars: number }
```

| Step | Rule |
|---|---|
| 1. Order refs | Order: keyframes and chain frame, then characters (in order of appearance), props, location, voice. Each ref gets its token index. |
| 2. Tokens | `image_n_text`: "Image 1", "Video 1", "Audio 1". Seedance's portrait guide says to name assets as "Image 1", not by ID (https://docs.byteplus.com/en/docs/modelark/seedance-portrait-asset-guide). `bracket_image_n`: `[Image1]` (display in overlay). `at_name`: `@<element name>` for Kling elements (https://kling.ai/document-api/api/video/3-0-omni/video-omni). `none`: describe refs in words (OpenAI, Gemini). Audio refs (docs 2026-11-28, `docs/research/2026-11-28/Q-5-4.md`): `Audio n` (also `@Audio n`), numbered by audio upload order like images; asset IDs must not replace tokens (https://docs.byteplus.com/docs/en/modelark/seedance-2-5-prompt-guide.md, https://docs.byteplus.com/docs/en/modelark/seedance-2-0-prompt-guide.md). |
| 3. Sections | Order: subject+action (with ref tokens) → shot size, angle, movement, lens → environment → lighting, mood → style block (scene override replaces the project style) → dialogue (native-audio models only; Seedance form per its prompt guide, docs 2026-11-28: one binding sentence per speaker with a voice ref, `[Image k depicts <Name> and] <Name> uses the voice timbre from Audio n.`, then each line `<delivery clause> <Name> says in <dialogueLanguage>: {<text>}` — lines in `{}`, language named for non-Chinese lines; exact template fixed by the formatter golden test) → sound (native-audio only) → continuity. |
| 4. Negative | `field` → separate param. `inline` → appended as "Avoid: …". `none` → dropped (listed in `truncatedFields`). |
| 5. Budget | When `chars > prompt.maxChars` (or `recommendedChars` if set), drop or trim fields in order: sound → mood → continuity → lighting detail → environment detail → style free text. Never drop subjectAction, ref tokens or dialogue. If it is still too long, the prompt is blocked with `preflight_failed` and the user is told to shorten it. |
| 6. Override | `shot.prompt_override` (user-edited) replaces the output of steps 1–5. The formatter then only validates length and token presence. |

Claude rewrite runs only when a skill applies in mode `rewrite` (DL-14, [11](11-skills.md)). The rewritten prompt goes through steps 5–6. The take stores both prompts in `take.request_json.promptBeforeRewrite` and `.prompt`.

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
| BytePlus Seedance | data URI, URL, or `asset://` | **URL or `asset://` only (no base64)** → V1 does not send video refs to Seedance unless they are assets (P-2) | data URI, URL, `asset://` (wav/mp3 ≤15 MB) | image <30 MB, body ≤64 MB | https://docs.byteplus.com/en/docs/modelark/create-video-generation-task-api |
| BytePlus Seedream | URL or base64 | — | — | 10–14 images | https://docs.byteplus.com/en/docs/modelark/image-generation-api |
| Kling | URL or base64 (UNVERIFIED for the new API; contract test) | URL | — | image ≤10 MB | https://kling.ai/document-api/api/video/3-0-omni/video-omni |
| MiniMax | public URL, `mm_file://`, or data URI | same (≤50 MB) | same (≤15 MB) | body ≤64 MB, ≤12 mixed files | https://platform.minimax.io/docs/guides/video-generation |
| OpenAI | `image_url` (data URL ≤20,971,520 chars) or `file_id`; 1–16 | — | — | — | https://developers.openai.com/api/reference/resources/images/methods/edit |
| Gemini | inline base64 (≤14 images) | — | — | REST inline size UNVERIFIED | https://aistudio.google.com/docs/image-generation |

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
| Kling elements | `POST /v1/general/advanced-custom-elements`, `reference_type: image_refer`, `frontal_image` = headshot crop, `refer_images` = 1–3 crops (front body, back), `element_name` ≤20 chars. Async: poll get until `succeed`. Referenced in prompt as `@name`. | https://kling.ai/document-api/api/video/3-0-omni/elements.md |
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
| P-3 | Gemini Interactions API (`/v1beta/interactions`, "recommended for new projects") vs `generateContent`; meaning of the `Api-Revision` header | Slice 9 contract test |
| P-4 | Kling new API: base64 image acceptance; duplicate `external_task_id` behaviour | Slice 9 contract test |
| P-5 | Whether BytePlus honours `seed` on Seedance 2.x (docs list Seedance 1.0 only) | Spike S1. Docs: `seed` is an integer in [-1, 2147483647], default -1, and the documented support list covers Seedance 1.0 pro / pro fast only (docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §2); 2.x stays UNVERIFIED. S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/seedance.ts seed-check` 2026-11-28: the owner's production integration sends no `seed` on any Seedance model (each attempt is a new video) → `seed.supported=false` stands (DL-36: unconfirmed capability ships off). |
| P-6 | Exact Gemini legacy error strings from `generateContent` | Slice 9 contract test |
| P-7 | Which identity image (full sheet vs headshot crop) gives the best Seedance consistency | Spike S1. UNVERIFIED; S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts register && node spikes/byteplus/assets.ts use` (full sheet only; a crop needs its own public URL) |
| P-8 | BytePlus asset `ProjectName` default and cheap AK/SK test call | Spike S1. `ListAssetGroups` needs `Filter` (docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-5.md` §1); default and rights error stay UNVERIFIED; S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/assets.ts test-access` |
