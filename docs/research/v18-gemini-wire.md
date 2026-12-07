# V18-T03 Gemini generateContent image wire format

Checked 2026-12-05. Official sources only. Doc URLs on ai.google.dev 301-redirect to aistudio.google.com; the aistudio URLs are the ones fetched.

Sources:
- IMG = https://aistudio.google.com/docs/image-generation?generate-content=true (legacy generateContent view; ai.google.dev/gemini-api/docs/generate-content/image-generation redirects here). Only chars 0-100000 of 131674 were read.
- REF = https://aistudio.google.com/api-reference/generate-content (chars 0-100000 of 103138 read) and .../generate-content/generate-content (0-100000 of 149681 read).
- ERR = https://aistudio.google.com/docs/api-errors
- MOD = https://aistudio.google.com/docs/models and https://aistudio.google.com/docs/models/gemini-nano-banana-2.1

## 1. Request

| Fact | Value | Source | Quote or note |
|---|---|---|---|
| Endpoint | `POST /v1beta/models/{model}:generateContent`, header `x-goog-api-key` | IMG (REST examples) | Not re-fetched as literal text; unchanged from spec 05 §1. |
| `generationConfig.responseModalities` | Uppercase strings. Both `["TEXT","IMAGE"]` and `["IMAGE"]` appear in official REST examples. IMAGE-only is not stated as required or forbidden. | IMG | "The REST examples use uppercase strings ... `"responseModalities": ["TEXT", "IMAGE"]`. Image-only calls use `["IMAGE"]`" (fetch summary; the page does not say TEXT+IMAGE is required). REF: "The requested modalities must exactly match one of the model's supported combinations, or the API returns an error." Enum: TEXT, IMAGE, AUDIO. Model page for 2.1 lists outputs "Image and text". |
| `imageConfig.aspectRatio` | camelCase, string, e.g. `"16:9"`. Accepted set runs 1:1 to 21:9 and 1:8 (REF); 1:4, 4:1, 1:8, 8:1 only on Nano Banana 2.1 and 3.1 Flash Image. If omitted the model picks from reference images. | REF, IMG | "Optional. The aspect ratio of the image to generate." |
| `imageConfig.imageSize` | camelCase. REF enum: `512`, `1K`, `2K`, `4K`; default 1K. Uppercase K; lowercase `1k` rejected. 512 only on 3.1 Flash Image, written without a suffix. | REF, IMG | "Optional. Specifies the size of generated images." The Interactions page writes `512px` (snake_case `image_size`); that form is not for generateContent. A forum report says `512px` failed and `512` worked (not official, not relied on). |
| Reference images | Parts in `contents[].parts[]`. Official REST examples use snake_case `inline_data` / `mime_type` / `data`; the thought-signature example and the spec use camelCase `inlineData` / `mimeType`. Proto3 JSON accepts both. MIME values shown: `image/png`, `image/jpeg`. | IMG | Casing is inconsistent on the page. UNVERIFIED which the service prefers (both are expected to parse); the contract test should send camelCase and fall back. |
| Max reference images | 14 total. 3.1 Flash and 2.1: up to 10 object + 4 character. 3 Pro: up to 6 object + 5 character + 3 style. | IMG | "Nano Banana models allow you to mix up to 14 reference images" (same wording on the Interactions page). |
| Per-image size and MIME limit | UNVERIFIED | | Not found on the pages read. |
| Images per request (`candidateCount`) | UNVERIFIED | | Not found. |
| thinking | Docs show `"thinkingLevel": "HIGH"` in REST and lowercase `minimal/medium/high` in a table; casing inconsistent. Defaults: medium (2.1), minimal (3.1 Flash). Exact generateContent path UNVERIFIED. | IMG | |

## 2. Response

| Fact | Value | Source | Quote or note |
|---|---|---|---|
| Image location | `candidates[0].content.parts[].inlineData.data` (base64). Parts with `thought: true` are interim thinking output and can be skipped. | IMG | Page code reads `response.candidates[0].content.parts`, text from `text`, image from `inlineData.data`. No raw REST response is shown; `inlineData.mimeType` is per the Blob type. |
| Blob | `mimeType` (IANA type), `data` (base64 bytes), optional `displayName` | REF | "Raw bytes for media formats." |
| `usageMetadata` | promptTokenCount, cachedContentTokenCount, candidatesTokenCount, toolUsePromptTokenCount, thoughtsTokenCount, totalTokenCount, promptTokensDetails, cacheTokensDetails, candidatesTokensDetails, toolUsePromptTokensDetails, serviceTier | REF | "Total token count for the generation request (prompt + tool-use prompt + thoughts + response candidates)." |
| `finishReason` image values | IMAGE_SAFETY, IMAGE_PROHIBITED_CONTENT, IMAGE_OTHER, NO_IMAGE, IMAGE_RECITATION. Others: STOP, MAX_TOKENS, SAFETY, RECITATION, LANGUAGE, OTHER, BLOCKLIST, PROHIBITED_CONTENT, SPII, MALFORMED_FUNCTION_CALL, MALFORMED_RESPONSE, and more. | REF | NO_IMAGE: "The model was expected to generate an image, but none was generated." |
| `promptFeedback.blockReason` | BLOCK_REASON_UNSPECIFIED, SAFETY, OTHER, BLOCKLIST, PROHIBITED_CONTENT, IMAGE_SAFETY | REF | "If set, the prompt was blocked and no candidates are returned." |

## 3. Errors

Source ERR. Body shape: `{"error": {"code": "<snake_case_code>", "message": "<text>"}}`. `code` is a string, not a number, and there is no `status` field and no `details` array on this page.

| HTTP | code |
|---|---|
| 400 | invalid_request, failed_precondition, parameter_unknown |
| 401 | authentication ("API key is missing, invalid, or expired") |
| 402 | payment_required |
| 403 | permission_denied |
| 404 | not_found, model_not_found |
| 429 | rate_limit_exceeded, quota_exceeded, too_many_requests |
| 500 / 503 / 504 | api_error / service_unavailable / deadline_exceeded |

- Troubleshooting page (https://aistudio.google.com/docs/troubleshooting) still cites "a `429 RESOURCE_EXHAUSTED`" and says client errors "(like 400, 402, or 403) ... indicate issues like invalid API keys". So the invalid-key status (400 vs 401 vs 403) is UNVERIFIED for the live service. The legacy `{code:int,status:"INVALID_ARGUMENT"}` shape is not shown on the pages read.
- Safety block arrives as HTTP 200 with `promptFeedback.blockReason` or `candidates[].finishReason`, not as an error body.

## 4. Model ids (MOD, listed as endpoint ids)

- `gemini-3-pro-image` exists (Nano Banana Pro). Verified.
- `gemini-3.1-flash-image` exists (Nano Banana 2). Verified.
- `gemini-nano-banana-2.1` exists (Nano Banana 2.1); Status "Stable"; inputs text, image, video, PDF; outputs image and text; input limit 131,072; output limit 32,768; sizes 1K, 2K, 4K, default 1K.
- Also listed: `gemini-3.1-flash-lite-image`, `gemini-2.5-flash-image`; `imagen-4.0-generate` marked shut down.
- The `-preview` ids are not on the models list. Search snippets show some docs still using them (not relied on).
- Input limits for 3 Pro (spec says 65,536) and 3.1 Flash (spec says 131,072) were not re-checked here.

## Differs from spec

1. docs/spec/06-model-manifests.md:104, "Fixed: `responseModalities: ['IMAGE']`". Official REST examples use both `["TEXT","IMAGE"]` and `["IMAGE"]`, and none says IMAGE-only is required. The owner's production use of `['TEXT','IMAGE']` is consistent with the docs. Not a contradiction, but "fixed" is not supported by the docs.
2. docs/spec/06-model-manifests.md:96 and 05-provider-layer.md:44 say "image docs cover only Interactions" (P-3). The legacy generateContent view at `?generate-content=true` does exist and shows generateContent REST examples. P-3 can be partly closed.
3. docs/spec/06-model-manifests.md:101, "`1K, 2K, 4K`" and "case-sensitive, `1k` rejected". The `1k` rejection is confirmed. The "lowercase `imageSize`" claim in the Q-9-5 item 6 note is not supported by the docs. The docs use uppercase K. `512` has no K, so a lowercase value is not needed.
4. docs/spec/05-provider-layer.md:44, `inlineData` / `{mimeType, data}`. Official REST request examples use snake_case `inline_data` / `mime_type`. camelCase appears in the thought-signature example and is the REST proto3 JSON name. Both are expected to parse (not confirmed). Keep camelCase and cover it with the contract test.
5. docs/spec/05-provider-layer.md:135-142 (P-6), rows keyed on `RESOURCE_EXHAUSTED` and `INVALID_ARGUMENT`. The error page shows only string snake_case codes in `error.code`, with no `status`. The troubleshooting page still mentions `429 RESOURCE_EXHAUSTED`. The live shape stays UNVERIFIED until the contract test.
6. The 401 `authentication` code on the errors page has no row in 05:135-142. The spec's invalid-key guess is 400 or 403 (client.ts:102-104). The docs add 401.
7. docs/spec/06-model-manifests.md:102 (thinkingLevel UNVERIFIED path). The docs show `thinkingLevel` in REST with uppercase "HIGH"; the exact `generationConfig` path is still not confirmed.

Nothing found for: per-image inline size or MIME limit, `candidateCount` for images, and raw REST response example. These stay UNVERIFIED.
