# V18-T02 OpenAI GPT Image wire format

Accessed 2026-12-05. Official sources only. Task: docs/film-workflow/tasks/V18-T02.md.
The old platform.openai.com/docs/api-reference/images URLs return a 301 to https://developers.openai.com/api/reference/resources/images.

Sources:
- G = https://developers.openai.com/api/reference/resources/images/methods/generate
- E = https://developers.openai.com/api/reference/resources/images/methods/edit
- IG = https://developers.openai.com/api/docs/guides/image-generation
- EC = https://developers.openai.com/api/docs/guides/error-codes
- RL = https://developers.openai.com/api/docs/guides/rate-limits
- M = https://developers.openai.com/api/docs/models

## 1. POST /v1/images/generations (source G, plus IG for size limits)

| Field | Value | Quote |
|---|---|---|
| model | string, name it explicitly | "Specify a model explicitly." |
| prompt | required, at most 32000 chars | "The maximum length is 32000 characters." |
| n | 1..10, default 1 | "Must be between 1 and 10." |
| size | default `auto`; `1024x1024`, `1536x1024`, `1024x1536`; custom WxH on newer models | "Width and height must both be divisible by 16 and the requested aspect ratio must be between 1:3 and 3:1." / "Resolutions above `2560x1440` are experimental, and the maximum supported resolution is `3840x2160`." IG adds: total pixels "must be between 655,360 and 8,294,400 (4K)." |
| quality | default `auto`; `low`, `medium`, `high`; Sunburst and Flare also `xhigh`, `max` | G page states the xhigh/max values for Sunburst and Flare models (reference-page summary; see Differs 2) |
| output_format | default `png`; `png`, `webp`, `jpeg`, `gif`, `svg` | "only supported for the GPT image models" |
| output_compression | default 100; webp and jpeg only | "The compression level (0-100%)" |
| background | default `auto`; `transparent`, `opaque`, `auto` | transparent needs png or webp |
| moderation | default `auto`; `low` | `low`: "Less restrictive filtering." (IG) |
| partial_images | 0..3, with stream | |
| stream | default false | |

Response (ImagesResponse):
- `created` (unix seconds).
- `background`, `output_format`, `quality`, `size` echo the request.
- `data[]` holds `b64_json`, `revised_prompt` and `url`. Quote: `b64_json` is "Returned by default for GPT image models".
- `usage`: `input_tokens`, `input_tokens_details{image_tokens,text_tokens}`, `output_tokens`, optional `output_tokens_details{image_tokens,text_tokens}`, `total_tokens`.

## 2. POST /v1/images/edits (source E, plus IG)

- E documents the body as `application/json`. Its examples also show multipart (`-F "image[]=@body-lotion.png"`). IG quotes "Multipart requests accept a file upload." and "JSON requests accept an object containing exactly one of `image_url` or `file_id`". It adds "JSON edit requests use `images` for the input image array."
- JSON `images` is required, an array of `{image_url | file_id}`, `minItems` 1, `maxItems` 16. Quote: "For GPT image models, you can provide up to 16 images."
- `image_url` accepts a data URL. Quote: "A fully qualified URL or base64-encoded data URL." `maxLength` is 20971520.
- Other fields:
  - `mask` is `{image_url | file_id}`. It is not supported with GIF output, and IG says it applies to the first image.
  - `markup` is a transparent PNG with the same dimensions as the first image. It cannot be combined with `mask`.
  - `input_fidelity` is `high`, `low` or null. For gpt-image-2 "omit this parameter."
  - `model` has default `gpt-image-2.6-sunburst`.
  - Also: `n` 1..10, `size`, `quality`, `background`, `moderation`, `output_format`, `output_compression`, `complexity`, `safety_identifier`, `stream`, `partial_images`, `frame_count`, `frame_duration_ms`, `svg`, and `user` (deprecated).
- Response is the same ImagesResponse, plus an optional `svg_usage` and `safety_identifier`. Streaming events are `image_edit.partial_image` and `image_edit.completed`.
- UNVERIFIED: which input image file formats are accepted (png/jpeg/webp/gif), and per-file size for reference images. No official page states them.
- Multipart `image[]` is documented, so the owner's production shape is valid. The JSON `images[{image_url}]` shape is documented too, so both are accepted.

## 3. Errors

- Content-policy rejection (IG): `error.type = "image_generation_user_error"` and `error.code = "moderation_blocked"`. Quotes: "Some image generation failures are user-correctable and may return `error.type = "image_generation_user_error"`." and "When `error.code = "moderation_blocked"`, the error may also include an optional `error.moderation_details` object". Documented example:
  `{"error":{"type":"image_generation_user_error","code":"moderation_blocked","moderation_details":{"moderation_stage":"input","categories":["harassment"]}}}`
  `categories` are coarse labels such as `harassment`, `self-harm`, `sexual`, `violence`. The accepted `moderation_stage` values were in a list the fetch did not return; the example shows `input`. The HTTP status is **UNVERIFIED** (not stated on any page I read).
- Organization verification (IG): "you may need to complete the API Organization Verification from your developer console before using GPT Image models." The 403 status, message and code are **UNVERIFIED**. EC has no organization-verification entry. Its only 403 is "Country, region, or territory not supported".
- Rate limit 429 (EC): "429 - Rate limit reached for requests" (cause: "You are sending requests too quickly."). EC lists no code for it, so the spec's `code slow_down` is **UNVERIFIED** here.
- RL response headers: `Retry-After` ("The minimum number of seconds to wait before retrying a temporary rate-limit error, when present."), `x-ratelimit-limit-requests`, `-limit-tokens`, `-remaining-requests`, `-remaining-tokens`, `-reset-requests`, `-reset-tokens`, `-limit-project-tokens`, `-remaining-project-tokens`, `-reset-project-tokens`. There is no image-specific (IPM) header. IPM is mentioned only as a metric name.
- Insufficient quota 429 (EC): "The broader `error.type` can still be `insufficient_quota`." Codes `credit_balance_exhausted`, `organization_spend_limit_exceeded`, `project_spend_limit_exceeded`, `api_key_spend_limit_exceeded`. Quote: "Retrying billing, spend, or quota errors won't restore API access."

## 4. Model IDs (source M, "Specialized models > Image")

All four are listed:
- "GPT-Image-2.6 Sunburst": "Image generation and editing for detailed visual work"
- "GPT-Image-2.6 Flare": "Image generation and editing for fast iteration"
- "GPT-Image-2.5 Sunburst": "Our most capable model for image generation and editing"
- "GPT-Image-2.5 Flare": "Fast, high-quality everyday image generation"

The lowercase API IDs `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare`, `gpt-image-2.5-sunburst` and `gpt-image-2.5-flare` appear in IG and G. The default edit model is `gpt-image-2.6-sunburst` (E). M shows display names, so the ID strings rest on G, E and IG.

## Differs from spec

1. docs/spec/05-provider-layer.md:43 and :384 say the edits JSON `images[]` and multipart `image[]` are both valid, and the doc agrees. Slice-9 Q-9-5 item 6 (docs/plans/slice-9.md:136) says production sends multipart, which is valid but not the only form. This is not a contradiction. The adapter may use JSON. A plain data URL string for `image_url` is documented.
2. docs/spec/06-model-manifests.md:50-51 mark custom size and `xhigh`/`max` on the 2.6 models as UNVERIFIED. The G reference page I fetched names `xhigh` and `max` for "Sunburst and Flare models" and accepts custom sizes on "newer GPT Image models". This is a reference-page summary. Whether it covers each 2.6 model is still untested, so keep the contract test.
3. 06:54 offers only png, jpeg and webp and says gif/svg need "preview/project access". G lists gif and svg as plain `output_format` values, with no access note in what I read. This does not contradict the spec's V1 choice not to offer them.
4. 05:132 and 05:134 are consistent with the docs. `moderation_blocked` with type `image_generation_user_error` is confirmed. The HTTP status and the organization-verification 403 text are still UNVERIFIED.
5. 05:130 says the 429 has type `rate_limit_error` and code `slow_down`. EC shows no such code. Mark **UNVERIFIED**.
6. 05:129 lists `organization_usage_limit_exceeded`. EC lists `api_key_spend_limit_exceeded` instead and does not list `organization_usage_limit_exceeded`. Add the api-key code.
7. 06:62 says `input_fidelity` is "not documented for 2.5/2.6". E says high/low are supported on gpt-image-1.5, and says nothing about 2.5 or 2.6. This is consistent.
8. 06:56 and 06:52 omit `markup` support details, which are not exposed in V1. E documents `markup` with a 50 MB and 16,777,216 px limit (IG).
