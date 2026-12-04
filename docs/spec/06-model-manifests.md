# 06 — V1 model manifests

V1 ships **24 models: 11 image and 13 video** (DL-03). The PRD listed 25; the changes are in DL-02/03. Every value below goes into `core/src/providers/<provider>/models/<id>.ts` per the schema in [05 §4](05-provider-layer.md#4-model-manifest). Values marked **UNVERIFIED** go into `manifest.unverified[]` and must be confirmed by the named spike or contract test before the model is enabled by default. Facts were checked on 2026-11-27 and the provider facts re-checked on 2026-12-01.

## 1. Summary

| # | Manifest id | Provider · model id / endpoint | Mod. | Durations (s) | Resolutions / sizes | Aspect ratios | Refs img/vid/aud/elem | Frames F/L | Audio | Draft | Seed | Prompt max | RPM · concurrency | Identity |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `gpt-image-2.6-sunburst` | openai · `gpt-image-2.6-sunburst` · `/images/generations` or `/images/edits` | img | — | auto, 1024², 1536×1024, 1024×1536, custom (**UNVERIFIED** for 2.6) | via size | 16/0/0/0 | — | — | none | no | 32,000 | per tier (UNVERIFIED) · 4 | none |
| 2 | `gpt-image-2.6-flare` | openai · `gpt-image-2.6-flare` | img | — | same | via size | 16/0/0/0 | — | — | none | no | 32,000 | UNVERIFIED · 4 | none |
| 3 | `gpt-image-2.5-sunburst` | openai · `gpt-image-2.5-sunburst` | img | — | same | via size | 16/0/0/0 | — | — | none | no | 32,000 | 20/150/250 IPM by tier · 4 | none |
| 4 | `gpt-image-2.5-flare` | openai · `gpt-image-2.5-flare` | img | — | same | via size | 16/0/0/0 | — | — | none | no | 32,000 | 20/150/250 IPM by tier · 4 | none |
| 5 | `seedream-5.5` | byteplus · `dola-seedream-5-5-261028` · `/images/generations` | img | — | 1K, 1.5K, 2K, custom (921,600–8,294,400 px) | custom ratio 1/16–16 | 10/0/0/0 | — | — | none | no | UNVERIFIED | 50 IPM · 4 (500 IPM on accounts enabled before 2026-11-30 21:00 UTC+8, until 2026-12-04) | none |
| 6 | `seedream-5.0-pro` | byteplus · `dola-seedream-5-0-pro-260628` | img | — | 1K, 1.5K, 2K, custom (921,600–4,624,220 px) | custom | 10/0/0/0 | — | — | none | no | UNVERIFIED | 500 IPM · 4 | none |
| 7 | `seedream-5.0-flash` | byteplus · `dola-seedream-5-0-flash-260915` | img | — | same as 5.0 pro | custom | 10/0/0/0 | — | — | none | no | UNVERIFIED | 500 IPM · 4 | none |
| 8 | `seedream-5.0-lite` | byteplus · `seedream-5-0-260128` | img | — | 2K, 3K, 4K, custom (3,686,400–16,777,216 px) | custom | 14/0/0/0 (in+out ≤15) | — | — | none | no | UNVERIFIED | 500 IPM · 4 | none |
| 9 | `gemini-3-pro-image` | google · `gemini-3-pro-image` · `:generateContent` | img | — | 1K, 2K, 4K | 14 listed (§2.3) | 14 (6 obj + 5 char + 3 style) | — | — | none | UNVERIFIED | UNVERIFIED (65,536 input tokens) | UNVERIFIED · 4 | none |
| 10 | `gemini-3.1-flash-image` | google · `gemini-3.1-flash-image` | img | — | 512, 1K, 2K, 4K | 14 + extremes | 14 (10 obj + 4 char) | — | — | none | UNVERIFIED | UNVERIFIED (131,072 tokens) | UNVERIFIED · 4 | none |
| 11 | `gemini-nano-banana-2.1` | google · `gemini-nano-banana-2.1` | img | — | 1K, 2K, 4K (no 512) | 14 + extremes | 14 (10 obj + 4 char) | — | — | none | UNVERIFIED | UNVERIFIED | UNVERIFIED · 4 | none |
| 12 | `seedance-2.5` | byteplus · `dreamina-seedance-2-5-260628` · `/contents/generations/tasks` | vid | 4–30 or auto | 480p, 720p, 1080p, 4k | 21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive | 30/10/10/0 (50) | ✓/✓ | optional (default on) | **native** 480p → 1080p/4k, 14 d | UNVERIFIED → off | UNVERIFIED | 180 ind. / 600 ent. · 3 / 10 | byteplus_asset |
| 13 | `seedance-2.5-flash` | byteplus · `dreamina-seedance-2-5-flash-261115` | vid | 4–30 or auto | 480p, 720p | same | 10/5/5/0 | ✓/✓ | optional | none | off | UNVERIFIED | 180/600 · 3/10 | byteplus_asset |
| 14 | `seedance-2.0` | byteplus · `dreamina-seedance-2-0-260128` | vid | 4–15 or auto | 480p, 720p, 1080p, 4k | same | 9/3/3/0 | ✓/✓ | optional | none | off | UNVERIFIED | 180/600 (4K: 15) · 3/10 (4K: 1) | byteplus_asset |
| 15 | `seedance-2.0-fast` | byteplus · `dreamina-seedance-2-0-fast-260128` | vid | 4–15 or auto | 480p, 720p | same | 9/3/3/0 | ✓/✓ | optional | none | off | UNVERIFIED | 180/600 · 3/10 | byteplus_asset |
| 16 | `seedance-2.0-mini` | byteplus · `dreamina-seedance-2-0-mini-260615` | vid | 4–15 or auto | 480p, 720p | same | 9/3/3/0 | ✓/✓ | optional | none | off | UNVERIFIED | 180/600 · 3/10 | byteplus_asset |
| 17 | `kling-4.0` | kling · `/text-to-video/kling-4.0`, `/image-to-video/kling-4.0`, `/omni-video/kling-4.0` | vid | 3–30 | 720p, 1080p, 4k (+10-bit HDR) | 21:9, 16:9, 1:1, 9:16, 4:3, 3:4, adaptive | omni: images ≤10, ref videos ≤5, elements ≤7 (≤3 video), voices ≤3, all ≤15 | ✓/✓ (+ multi-keyframe, not in V1) | omni `native`/`original`; T2V/I2V param **UNVERIFIED** | none | no | EN 26,000 / non-EN 11,000 | pack-dependent · 5 | kling_element |
| 18 | `kling-4.0-flash` | kling · `/…/kling-4.0-flash` | vid | 3–20 | 720p | 21:9, 16:9, 9:16, 1:1, 4:3, 3:4 (T2V) | omni: images ≤10, videos ≤5 feature + 1 base, elements ≤7, combined ≤15 | first frame only (I2V) | omni native/original; none on T2V/I2V | none | no | EN 26,000 / non-EN 11,000 | pack · 5 | kling_element |
| 19 | `kling-3.0` | kling · `/text-to-video/kling-3.0`, `/image-to-video/kling-3.0` | vid | 3–15 | 720p, 1080p, 4k | 16:9, 9:16, 1:1 | I2V: frames + ≤3 elements | ✓/✓ | native \| off (default off) | none | no | 3,072 (rec. 2,500) | pack · 5 | kling_element |
| 20 | `kling-3.0-omni` | kling · `/omni-video/kling-3.0-omni` | vid | 3–15 | 720p, 1080p, 4k | 16:9, 9:16, 1:1 | images+elements ≤7 (no ref video); ≤4 with ref video; ≤3 elements with first frame; 1 ref video | ✓/✓ (no last-only) | native \| original \| off | none | no | 3,072 (rec. 2,500) | pack · 5 | kling_element |
| 21 | `kling-3.0-turbo` | kling · `/…/kling-3.0-turbo` | vid | 3–15 | 720p, 1080p | 16:9, 9:16, 1:1 | first frame only | ✓/✗ | **UNVERIFIED** (capability map says native audio; no param on the T2V page) | none | no | 3,072 (rec. 2,500; I2V text 2,500) | pack · 5 | none (UNVERIFIED elements) |
| 22 | `kling-o1` | kling · `/omni-video/kling-o1` | vid | 3–10 | 720p, 1080p | 16:9, 9:16, 1:1 | omni refs + elements | ✓/✓ | **none** (original \| off) | none | no | 2,500 | pack · 5 | kling_element |
| 23 | `minimax-h3` | minimax · `MiniMax-H3` · `/v2/video_generation` | vid | 4–15 | 480P, 768P, 2K | adaptive, 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 | 9/3/3/0 (≤12 mixed) | ✓/✓ (last-only ✓) | optional (default on) | none | no | 7,000 | 300 RPM · 30 in flight | none |
| 24 | `minimax-h3-max` | minimax · `MiniMax-H3-Max` | vid | 5–15 | 480P, 768P | same | 9/3/3/0 | ✓/✓ | optional | none | no | 7,000 | 300 RPM (UNVERIFIED for Max) · 30 | none |

Concurrency column: the default the app uses. For BytePlus, the user picks the account tier (individual 3 / enterprise 10) on the Providers page (DL-61). For Kling, the limit depends on the resource pack: the user sets it, it defaults to 5, and the limiter lowers it on code 1303 (DL-08). Image models: 4 parallel sync calls (UNVERIFIED for tiers; the user can lower it).

Ruling 2026-11-28 (06 vs 07 conflict, slice-9 Q-9-3): the **default** concurrency comes from [07](07-generation-tracker.md) §5 (OpenAI 3, Gemini 3, Kling 3, MiniMax 10, Seedream 4 UNVERIFIED, Seedance by tier); the **maximum** is the documented one (MiniMax 30, Seedream 16); where the docs say the limit depends on the account, max is null with `dependsOnAccount: true`. The concurrency numbers in the table above are superseded where they differ.

Visibility (DL-36, human decision 2026-11-28): a model ships only when every required manifest fact is confirmed from official provider docs (or a recorded contract fixture); a model with an unconfirmable required fact is hidden; an unconfirmed optional capability (e.g. `seed`) ships off. Facts observed in the owner's production integration (2026-11-28, private codebase) count as evidence of working behaviour but are labelled as such.

Turning a model off (PV2) is an app setting, `models.disabled: string[]` (default `[]`), not a manifest field: manifests stay as shipped, and `catalog.models` marks a disabled model not available, so every model menu hides it until it is turned on again.

## 2. Image models

### 2.1 OpenAI GPT Image (4 manifests)

Source (accessed 2026-12-01): https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst (and `-flare`, `gpt-image-2.5-sunburst`, `-flare`) · https://developers.openai.com/api/reference/resources/images/methods/generate · https://developers.openai.com/api/reference/resources/images/methods/edit · https://developers.openai.com/api/docs/guides/image-generation · https://developers.openai.com/api/docs/deprecations

| Param key | Type / options | providerField | Default | Notes |
|---|---|---|---|---|
| `size` | enum: auto, 1024x1024, 1536x1024, 1024x1536, custom | `size` | from project aspect (16:9 → `custom 2560x1440` capped by rule) | Custom: both edges multiples of 16, ratio 1:3–3:1, ≤3840 per edge (max `3840x2160`), 655,360–8,294,400 px; >2560×1440 is experimental. The reference names arbitrary WxH only for `gpt-image-2` and the 2.5 models; for the 2.6 models it is **UNVERIFIED** (the guide states Sunburst/Flare limits generally; contract test: send a custom size to each 2.6 model). The response `size` is a WxH string |
| `quality` | low, medium, high, auto; `xhigh`, `max` (2.5 sunburst/flare and their `-2026-09-08` snapshots confirmed; 2.6 = **UNVERIFIED**: the reference excludes it, the guide lists it for Sunburst/Flare generally; contract test: send `xhigh` to each 2.6 model). `standard`/`hd` are legacy values, not offered | `quality` | auto | |
| `complexity` | low, medium, high | `complexity` | high | 2.5/2.6 only. Guide: default `high` on 2.6; the reference says "the model's configured default". No extra fee, more latency |
| `n` | int 1–10 | `n` | 1 | each output = one take (DL-16) |
| `output_format` | png, jpeg, webp | `output_format` | png | gif/svg exist (preview/project access; svg needs n=1) and are not offered in V1 |
| `output_compression` | int 0–100 (jpeg/webp only) | `output_compression` | 100 | |
| `safety_identifier` | string ≤128 (replaces the deprecated `user`) | `safety_identifier` | — | hidden |
| `background` | auto, opaque, transparent | `background` | opaque | transparent needs png/webp; API default `auto`; preview on `gpt-image-2` |
| `moderation` | auto, low | `moderation` | auto | |

Not exposed in V1 (documented): streaming (`stream`, `partial_images` 0–3), `frame_count`/`frame_duration_ms` (GIF), edits `mask` (exactly one of `file_id`/`image_url`; same format and size as the image, each <50 MB, alpha channel, applies to the first image, prompt-guided), `input_fidelity` (omit for `gpt-image-2`; not documented for 2.5/2.6), `markup` (2.5 and 2.6; transparent PNG, same dimensions as the first image, not with `mask`). The response also carries `created`, `background`, `output_format`, `quality`, `size`, and `usage` `{input_tokens, output_tokens, total_tokens, *_details}`.

Rules: `OA-1` refs > 0 → endpoint `/images/edits` with `images[]` (1–16; JSON `image_url`/`file_id` or multipart `image[]`); `OA-2` no `seed`, so reroll gives a new image and the overlay hides the seed; `OA-3` custom size constraints (block). Org verification is required ("API Organization Verification is needed before using GPT Image models"; the exact 403 message is **UNVERIFIED**, [05 §2](05-provider-layer.md#2-error-mapping)). Output is always `b64_json`, and usage reports input/output tokens.

| Manifest | Extra |
|---|---|
| `gpt-image-2.6-sunburst` | "Latest"; the edit default model; the deprecation notices name it as the replacement. Snapshots: only itself. Endpoints: generations and edits (no Batch or Responses listed). Limits "vary by usage tier and account" (UNVERIFIED; contract test: read `x-ratelimit-*` headers on the first real response, fall back to adaptive 429 handling) |
| `gpt-image-2.6-flare` | Same as sunburst, "fast iteration"; generations and edits only (no Batch or Responses listed); limits UNVERIFIED as above |
| `gpt-image-2.5-sunburst` | IPM 20/150/250 (Build/Launch/Grow; TPM 250k/3M/8M; RPM not listed); alias with default snapshot `-2026-09-08`; Batch supported |
| `gpt-image-2.5-flare` | Same IPM by tier as sunburst; snapshot `-2026-09-08`; Batch supported |

Shutdowns (https://developers.openai.com/api/docs/deprecations, 2026-12-01). These models are **not offered**: `gpt-image-1-mini`, `gpt-image-1.5` (and `-2025-12-16`) and `chatgpt-image-latest` were shut down on 2026-12-01 (replacement: 2.6 sunburst/flare); `gpt-image-1` on 2026-10-23 (replacement: 2.5); `dall-e-2` and `dall-e-3` on 2026-05-12. `gpt-image-2` and `gpt-image-2-2026-04-21` shut down on **2027-02-10** (notice 2026-11-10; replacement: 2.6 sunburst/flare); they are not in the V1 list either. No shutdown is listed for the 2.5 and 2.6 models.

Boot check: if `GET /v1/models` returns a `shutdown_date` for an ID, the model is marked `deprecated` with that date (PF-MODEL).

### 2.2 BytePlus Seedream (4 manifests)

Source (accessed 2026-12-01): https://docs.byteplus.com/docs/en/modelark/image-generation-api.md · https://docs.byteplus.com/docs/en/modelark/model-list.md

| Param key | Type / options | providerField | Default | Notes |
|---|---|---|---|---|
| `size` | enum per model (1K/1.5K/2K or 2K/3K/4K) or custom WxH | `size` | 2K (5.5, 5.0 pro, flash); 2048x2048 lite → project aspect | custom pixel range per model (table §1) |
| `output_format` | png, jpeg | `output_format` | png | API default: png on 5.5, jpeg on 5.0 pro, flash and lite (2026-12-01) |
| `watermark` | bool | `watermark` | **false** (API default true) | sheets must be clean |
| `response_format` | fixed `url` (Kine's choice; the API allows `url` or `b64_json`, default `url`, docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §4, https://docs.byteplus.com/docs/en/modelark/image-generation-api.md) | `response_format` | url | URL needed for identity registration ([05 §8](05-provider-layer.md#8-identity-registration)); downloaded at once |
| `background` | auto/opaque/transparent (enum documented, docs 2026-11-27, not exercised, same source; API default `auto` on 5.5, `opaque` on 5.0 pro/flash; Kine's default `opaque` is its own choice) | `background` | opaque | 5.5, 5.0 pro, flash only. 5.5: text-to-RGBA and image-to-RGBA with ≤10 refs (alpha not required on input); 5.0 pro/flash: image-to-RGBA only, one reference that must have an alpha channel; jpeg with transparent fails; not allowed with layer decomposition (2026-12-01) |
| `sequential` | disabled/auto + max_images ≤15 | `sequential_image_generation` | disabled | lite only; V1 keeps it disabled (variants use `n` takes) |

Rules: `SD-1` refs ≤ 10 (lite: 14 and in+out ≤15); `SD-2` no seed. Synchronous call. IPM per model: 5.5 **50**, 5.0 pro/flash/lite 500 (`ModelAccountIpmRateLimitExceeded`). Seedream 5.5 IPM changes from 500 to 50: accounts that enabled the model at or after 2026-11-30 21:00 UTC+8 default to 50; from 2026-12-05 all accounts move to 50; earlier accounts keep the existing limit through 2026-12-04 inclusive (https://docs.byteplus.com/docs/en/modelark/model-list.md, 2026-12-01). No Seedream concurrency figure is documented, so the default 4 and max 16 stay **UNVERIFIED** (contract test: 20 parallel image calls, watch for 429). Prompt max length is not documented; the docs only recommend about 300 Chinese characters or 600 English words (docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §4), so the 2,000-char soft cap stays UNVERIFIED until a contract test. `seed` is not mentioned in the Seedream request body (docs 2026-11-27 and 2026-12-01, not exercised, same source); **UNVERIFIED**; contract test: send `seed:1` to each Seedream model and record accept, ignore or `InvalidParameter`. The 2,000-char cap contract test: send a 3,000-char prompt and record the result. Other facts (2026-12-01): `response_format` URL is valid 24 hours; `optimize_prompt_options.mode` `fast` only on 5.0 pro and 4.0, `standard` on the others (not exposed); layer decomposition needs exactly one png/jpeg input and is supported on 5.5 (≤99 layers) and 5.0 pro/flash (≤16 layers) (not used in V1).

Seedream 5.5 facts added 2026-11-28 (`docs/research/2026-11-28/Q-2-24.md`): reference images up to 30 MB each ("Size: Up to 30 MB"), formats jpeg, png, webp, bmp, tiff, gif, heic, heif; aspect 1/16–16, each side >14 px, total pixels 196–36,000,000; ≤10 refs (https://docs.byteplus.com/docs/en/modelark/image-generation-api.md). The model list (2026-12-01) now gives 5.5 a max IPM of **50** (was 500 on 2026-11-28; dated change above); "Actual limits depend on platform load and the invocation method." (https://docs.byteplus.com/docs/en/modelark/model-list.md). UNVERIFIED, in `unverified[]`: lifecycle status (manifest `ga`), `refs.requestMaxBytes` (null), concurrency 4, account dependence (`dependsOnAccount: true`). Layer decomposition caps (not used in V1): 5.5 1 base + ≤99 layers. Observed in the owner's production integration (2026-11-28): `response_format:"url"`, refs in `image` (string or array), 5.5 sends `size` as exact width×height and no `seed`.

### 2.3 Google Gemini image (3 manifests)

Source (accessed 2026-12-01): https://aistudio.google.com/docs/models · https://aistudio.google.com/docs/image-generation · https://aistudio.google.com/api-reference/generate-content · https://aistudio.google.com/docs/deprecations · https://aistudio.google.com/docs/rate-limits · https://aistudio.google.com/docs/interactions

The image docs now lead with the Interactions API; Kine stays on `generateContent` (owner decision 2026-12-01, [05 §1](05-provider-layer.md#endpoints-used), P-3). The legacy view `?generate-content=true` of the image docs does show generateContent REST examples (checked 2026-12-05, `docs/research/v18-gemini-wire.md`). The table below is the generateContent shape (`imageConfig` field names confirmed on the API reference).

| Param key | Options | providerField | Default |
|---|---|---|---|
| `aspectRatio` | 1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9; plus 1:4, 4:1, 1:8, 8:1 (3.1 Flash, 2.1 only) | `generationConfig.imageConfig.aspectRatio` | project aspect (if unset, the model chooses from the reference images) |
| `imageSize` | 1K, 2K, 4K; `512` only on 3.1 Flash | `generationConfig.imageConfig.imageSize` | 2K (Kine's choice; the API default is 1K; the value is case-sensitive, so `1k` is rejected; the docs use uppercase `K`, and `512` has no suffix) |
| `thinkingLevel` | 2.1: minimal/medium/high; 3.1 Flash: minimal/high; 3 Pro: UNVERIFIED | UNVERIFIED path on generateContent (Interactions uses `generation_config.thinking_level`) | model default |

Fixed: `responseModalities: ['TEXT','IMAGE']` (official REST examples use both this and `['IMAGE']`; none requires IMAGE-only; V18-T03). Rules: `GM-1` ref slots per model (3 Pro: ≤6 object + ≤5 character + ≤3 style; 3.1 Flash / 2.1: ≤10 object + ≤4 character), so character refs use headshot crops ([05 §7](05-provider-layer.md#7-reference-assembly)); `GM-2` total ≤14. All outputs carry SynthID ("All generated images include a SynthID watermark"). Thinking tokens are billed and reported in `usageMetadata.thoughtsTokenCount`. Free-tier status for image models is **UNVERIFIED** (the rate-limits page is silent; the earlier statement that there is none had no source). Rate limits are per project, not per API key, with RPM, TPM, RPD and an IPM dimension for image models; RPD resets at midnight Pacific; per-model image values are not on the page (UNVERIFIED; contract test: read the 429 message and retry info under load). Tiers: Free; Tier 1 (billing linked, cap $250); Tier 2 ($100 paid + 3 days); Tier 3 ($1,000 + 30 days).

**UNVERIFIED**: images per request (`candidateCount` defaults to 1 as a generic field; contract test: send `candidateCount:2` and count image parts), so `n` takes may need one call each; reference image size and MIME limits (contract test in [05 §7](05-provider-layer.md#7-reference-assembly)).

Model status (2026-12-01): `gemini-nano-banana-2.1` is new and "recommended for all new projects"; `gemini-3.1-flash-image` and `gemini-3-pro-image` are Stable; no shutdown is announced for the three. Not in V1: `gemini-3.1-flash-lite-image` ("fastest and cheapest", not optimised for multiple reference inputs; sizes and ref count UNVERIFIED) and `gemini-2.5-flash-image` (legacy; shutdown 2027-03-15 at the earliest; replacement `gemini-3.1-flash-lite-image`; API access limited to existing users), neither offered. Imagen is shut down (2026-08-17; previews 2026-02-17) and not built.

## 3. Video models

### 3.1 BytePlus Seedance (5 manifests)

Source (accessed 2026-12-01): https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md · https://docs.byteplus.com/docs/en/modelark/seedance-2-5.md · https://docs.byteplus.com/docs/en/modelark/seedance-2-0.md · https://docs.byteplus.com/docs/en/modelark/model-list.md · https://docs.byteplus.com/docs/en/modelark/video-generation-tutorial.md. The docs list no shutdown or deprecation for any Seedance or Seedream model (model-release-announcement page, 2026-12-01).

**Draft (DL-115).** The `draft` param follows the take kind, which follows `ProjectSettings.draftDefault` or the per-generation `draft?` override. Shots: on → native draft where `capabilities.draft.kind === 'native'`, then `take.finalize`; off → a `standard` take at manifest defaults. Image drafts: a sheet on an image model with a `size` param makes a `draft` take at `1280x720` (921,600 px, the minimum of §1's Seedream 5.5 range 921,600–8,294,400; three-view thirds hold) and `take.finalize` makes the `final` at `SHEET_SIZE`; a model with no `size` param makes a standard take ("This model has no draft size"). See 03 `sheet`/`take`.

Common params (shown only where the model supports them):

| Param key | Options | providerField | Default | Models |
|---|---|---|---|---|
| `resolution` | per model (table §1) | `resolution` | 720p (draft forces 480p) | all |
| `ratio` | 21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive | `ratio` | project aspect | all |
| `duration` | int range or `auto` (-1) | `duration` | shot duration | all |
| `generate_audio` | bool | `generate_audio` | true | all |
| `return_last_frame` | fixed true (the API default is **false**, so Kine sends `true` explicitly; docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §2, https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md) | `return_last_frame` | true | all (feeds chaining) |
| `watermark` | fixed false | `watermark` | false | all |
| `output_format` | mp4, mov | `output_format` | mp4 | 2.5 series only (2.0 family: mp4 only) |
| `draft` | bool (hidden; set by take kind) | `draft` | true when project draft default and model = 2.5 | 2.5 only |
| `omni_reference_task_type` | auto, reference (the API also has edit and extend; not in V1) | `omni_reference_task_type` | auto | 2.5 series |
| `execution_expires_after` | int 3600–259200 | same | 172800 | all (advanced) |

Not exposed: `seed` (P-5; `seed.supported=false` until S1 proves 2.x honours it; the docs document `seed` for Seedance 1.0 pro / pro fast only, docs 2026-11-27, not exercised; S1.4 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/seedance.ts seed-check`; docs 2026-12-01 still list `seed` for 1.0 pro/fast only, 2.x **UNVERIFIED**; contract test: send `seed:42` twice and compare the `seed` echoed in the GET response), `camera_fixed` (1.0 only), `service_tier=flex` (not on 2.x), `callback_url` (no public URL), `priority` (int 0–9, default 0, 2.5 and 2.0, not with `flex`), `safety_identifier` (≤64 chars). **UNVERIFIED**: one video per task (the create page has no count parameter; contract test: submit one task, assert exactly one `content.video_url` and that an `n` field is rejected). 2.0 family: reference images or videos with real human faces cannot be uploaded directly (seedance-2-0 page, 2026-12-01; consistent with DL-06). 4K output is 10-bit H.265 (some players cannot play it); 2.0 1080p is 8-bit, 2.5 1080p is 10-bit.

Rules:

| ID | Rule | Severity | Models |
|---|---|---|---|
| SE-1 | Modes `first_frame`, `first_last`, `references` are mutually exclusive. **Frames win (DL-34):** when a start frame exists, auto-attached look refs **and voice (audio) refs** are dropped (frame and reference modes cannot be mixed; owner's production integration, observed 2026-11-28; Q-GB-23) — the user may switch the card to `references` mode | set (auto-attached refs) / block (user-chosen refs in both modes) | all |
| SE-2 | 2.5: frame modes require `ratio = adaptive` → Kine **sets** `ratio=adaptive` with a note (DL-34; was a block) | set | 2.5, 2.5-flash |
| SE-3 | `draft = true` requires `resolution = 480p`; finalize requires `1080p`/`4k`; finalize must not resend prompt/refs/seed/duration/ratio/generate_audio/`omni_reference_task_type` | block | 2.5 |
| SE-4 | Audio refs require ≥1 image or video ref | block | 2.0 series |
| SE-5 | Video refs: each 2–30 s, total ≤30 s (2.5); 2–15 s, total ≤15 s (2.0); ≤200 MB; URL or `asset://` only | block | all |
| SE-6 | Audio refs: wav/mp3 ≤15 MB, each 2–30 s (2.5) / 2–15 s (2.0), totals as video | block | all |
| SE-7 | 4K → limiter concurrency 1, RPM 15 (own slot pool, `limits.byResolution`) | set | **2.0 only** (model-list: "4K (all users): 15 / 1", docs 2026-12-01). The model-list row for `dreamina-seedance-2-5-260628` has the same limits as non-4K and no separate 4K limit, so the 2.5 4K slot pool is unsupported (the 2026-11-28 reading is superseded); the 2.5 manifest drops `byResolution['4k']` |
| SE-8 | Image refs: ratio 0.4–2.5, sides 300–6000 px, <30 MB, body ≤64 MB (engine downsizes) | set/block | all |
| SE-9 | Character without identity → its ref is omitted (DL-05) + PF-ID-1 | warn | all |

Custom form: `seedance-omni-refs` shows tagged reference slots (images/videos/audios with counters per model) and the token preview "Image 1…". Result fields: `content.video_url` (24 h; 2.5: ≤100 downloads), `content.last_frame_url`, `usage.completion_tokens`/`total_tokens` (shown raw, DL-17).

Seedance 2.5 facts added 2026-11-28 (`docs/research/2026-11-28/Q-1-5.md`, Q-5-4.md; https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md, https://docs.byteplus.com/docs/en/modelark/model-list.md, https://docs.byteplus.com/docs/en/modelark/seedance-2-5-prompt-guide.md):
- Lifecycle label: none on the model list → manifest `status: 'ga'`, listed in `unverified[]`; `shutdownDate: null`.
- Prompt: no hard limit; "Recommended prompt length: no more than 500 Chinese characters or 1,000 English words." → `prompt.maxChars` = **6000** as a Kine soft cap (≈1,000 English words), in `unverified[]`.
- Negative prompt: no `negative_prompt` param; the guide puts exclusions in the prompt text → `negativePrompt: 'inline'`.
- Rate limits (model list, re-confirmed 2026-12-01): Individual 180 RPM / 3 concurrent, Enterprise 600 RPM / 10; no separate 4K limit on 2.5 (2.0 only: 4K 15 RPM / 1); over RPM → 429; at the concurrency limit tasks queue; no queued-task cap stated (UNVERIFIED).
- Audio refs (SE-6): wav|mp3, ≤15 MB each, request body ≤64 MB; 2.5: ≤10 clips, 2–30 s each, ≤30 s total; 2.5-flash: ≤5 clips (durations UNVERIFIED); 2.0: ≤3 clips, 2–15 s, ≤15 s total; base64 `data:audio/<fmt>;base64,…` accepted; 2.5 accepts audio without images.

Observed in the owner's production integration (2026-11-28, private codebase; evidence of working requests, not a Kine fixture): endpoint `POST /api/v3/contents/generations/tasks`, `GET …/tasks/{id}`; content items `{type:'image_url'|'video_url'|'audio_url', <type>:{url}, role}` with roles `first_frame`, `last_frame`, `reference_image`, `reference_video`, `reference_audio`; `omni_reference_task_type` on the 2.5 family when references are used; `duration:-1` = smart duration; terminal statuses `succeeded` / `failed` / `cancelled` / `expired`, video at `content.video_url`; errors `{error:{code,message}}` incl. `Input*SensitiveContentDetected[.PolicyViolation|.PrivacyInformation]`, `Output*SensitiveContentDetected` (random per attempt), `InvalidParameter.TaskTypeMismatch|TaskTypeConstraint`, `QuotaExceeded` (queue busy or account quota); no `seed` sent; `return_last_frame` and usage fields never used there (Kine's use of `return_last_frame` stays docs-only, UNVERIFIED).

| Manifest | Durations | Resolutions | Refs | Draft | Limits |
|---|---|---|---|---|---|
| `seedance-2.5` | 4–30 / auto (edit tasks require auto) | 480p, 720p (8-bit), 1080p (10-bit), 4k (10-bit) | 30/10/10 (50 total); audio-only allowed | native: 480p → 1080p/4k; draft task ID valid 14 days (7 days for drafts created before 2026-10-28 10:00 UTC+8; docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §2) | RPM 180/600; conc 3/10 |
| `seedance-2.5-flash` | 4–30 / auto | 480p, 720p (8-bit) | 10/5/5 (20 total) | none ("does not support Draft mode") | same |
| `seedance-2.0` | 4–15 / auto | 480p, 720p, 1080p (8-bit), 4k (10-bit) | 9/3/3 | none | same; 4K: RPM 15, conc 1 (confirmed 2026-12-01) |
| `seedance-2.0-fast` | 4–15 / auto | 480p, 720p | 9/3/3 | none | same |
| `seedance-2.0-mini` | 4–15 / auto | 480p, 720p | 9/3/3 | none | same |

Above the concurrency limit, BytePlus **queues** tasks rather than rejecting them. A queued-task cap exists (`QuotaExceeded`), but its number is UNVERIFIED. The limiter keeps in-flight ≤ concurrency anyway ([07](07-generation-tracker.md)). Not in V1 (docs 2026-12-01): `seedance-1-0-pro-250528` and `seedance-1-0-pro-fast-251015` (no omni reference; 1.0 supports `seed`, `flex`, `frames`, `camera_fixed`). Seedance needs model activation (balance > USD 30, savings plan or resource pack); otherwise `ModelNotOpen` → `model_not_enabled`.

### 3.2 Kling (6 manifests, new API only)

Source (accessed 2026-12-01; the `.md` form of each page returns the text): https://kling.ai/document-api/guides/capability-map/video.md · https://kling.ai/document-api/api/video/3-0-omni/video-omni.md · https://kling.ai/document-api/api/video/3-0-omni/text-to-video.md · https://kling.ai/document-api/api/video/3-0-omni/image-to-video.md · https://kling.ai/document-api/api/video/3-0-turbo/text-to-video.md · https://kling.ai/document-api/api/video/o1/video-omni.md · https://kling.ai/document-api/api/video/4-0/text-to-video.md · https://kling.ai/document-api/api/video/4-0/image-to-video.md · https://kling.ai/document-api/api/video/4-0/video-omni.md · https://kling.ai/document-api/api/video/4-0-flash/text-to-video.md · https://kling.ai/document-api/api/get-started/concurrency-rules.md · https://kling.ai/document-api/updates/api.md

Name mapping: manifest IDs follow the **new API path names**. The PRD and legacy names are kept as `aliases` for display and import: `kling-v3` → `kling-3.0`, `kling-v3-omni` → `kling-3.0-omni`, `kling-video-o1` → `kling-o1`. The PRD's `kling-v2-6`, `kling-v2-5-turbo` and `kling-v2-1` are dropped (DL-02).

Endpoint selection (adapter, from mode): no image refs → `/text-to-video/{m}`; first or first+last frame only → `/image-to-video/{m}`; elements or reference images/video → `/omni-video/{m}` (3.0-omni, o1, 4.0; 4.0-flash omni is `POST /omni-video/kling-4.0-flash` (720p, 3–20 s; types `prompt`, `first_frame`, `refer_image`, `feature_video`, `base_video`, `element`; no `middle_frame`, `last_frame` or `voice`; read 2026-12-05, docs/research/v18-kling-wire.md); 3.0-turbo has no omni page). Body shape: T2V has a top-level `prompt`; I2V and omni take `contents[]` items `{type, text|url|element_id|voice_id, id?}` with types such as `prompt`, `first_frame`, `last_frame`, `refer_image`, `element` (frames are `contents[]` items, not body fields). The create answer is `data.id` (the custom id echoes as `data.external_id`); `GET /tasks?task_ids=a,b` and `?external_task_ids=` answer `data: [task]` (verified in docs/research/v18-kling-wire.md). The new API has no `mode` (std/pro) and no `model` body field; the model is in the path. 4.0: `settings.dynamic_range` sdr/hdr (hdr only on 1080p/4k); I2V (`kling-4.0` only; `kling-4.0-flash` takes `first_frame` only) takes `first_frame`, `middle_frame`, `last_frame`, up to 10 images; the omni `audio` is `native` (default) or `original` (needs a base/feature video; not with voice).

| Param key | Options | providerField | Default | Models |
|---|---|---|---|---|
| `resolution` | per model | `settings.resolution` | 1080p | all |
| `aspect_ratio` | per model | `settings.aspect_ratio` (T2V and omni only; no field on I2V of 3.0, 3.0-turbo, 4.0, 4.0-flash) | project aspect | all (required without first frame / ref video) |
| `duration` | int in range | `settings.duration` | shot duration | all |
| `audio` | native, off (3.0 T2V/I2V); native, original, off (3.0-omni); native, original (4.0 and 4.0-flash omni); original, off (o1). 3.0-turbo, 4.0 and 4.0-flash T2V/I2V have no audio field | `settings.audio` (omni and 3.0 only) | native if dialogue present, else off | per model |
| `watermark` | fixed false | `options.watermark_info.enabled` | false | all |
| `external_task_id` | hidden = `job.idem_key` | `options.external_task_id` | — | all |

Rules:

| ID | Rule | Severity | Models |
|---|---|---|---|
| KL-1 | No last-frame-only | block | all |
| KL-2 | 3.0-omni ref limits: no ref video → images+elements ≤7; with video-character elements → ≤3 video elements and images+multi-image ≤4; with ref video → ≤4; with first frame → ≤3 elements; ≤1 ref video (3–15.5 s, ≤200 MB) | block | 3.0-omni |
| KL-3 | `base_video` → no frames, no native audio | block | 3.0-omni |
| KL-4 | Prompt ≤3,072 (warn >2,500); multi-shot prompts not used in V1. 4.x: EN ≤26,000 / non-EN ≤11,000 (E/26000 + N/11000 ≤ 1); turbo I2V text 2,500 | block/warn | 3.x (o1: 2,500); 4.x per its own limit |
| KL-5 | 3.0-turbo: first frame only | block | 3.0-turbo |
| KL-6 | o1: `audio=native` not allowed | block | o1 |
| KL-7 | Negative prompt → inline ("Avoid: …"); no `negative_prompt` field in the new API | set | all |
| KL-8 | I2V on 3.0: ≤3 elements | block | 3.0 |

Adapter realization (V18-T05, `providers/kling/adapter.ts`): endpoint is omni when the manifest endpoint is omni or refs need it and the model takes reference images or videos; otherwise I2V (so `kling-3.0` keeps ≤3 elements on `/image-to-video/`, KL-8). Items: `{type:'prompt', text}`, `{type:'first_frame'|'last_frame'|'refer_image', url}`, `{type:'feature_video', url}` (URL only), `{type:'element', element_id, id}` with `id` the element name and the prompt token rewritten to `@name` (item shape **UNVERIFIED**, A-V18-T05-1). Images go as a URL or raw base64 (no `data:` prefix, UNVERIFIED, A-V18-T05-2). KL-1, KL-6 and KL-8 are family code keyed on manifest data (A-V18-T05-5).

No seed, `cfg_scale` or `camera_control` in the current docs (assumed unsupported). No cancel endpoint is documented (**UNVERIFIED**; contract test: `POST /tasks/{id}/cancel` and `DELETE /tasks/{id}`, expect 404 / 1202). Result URLs (`outputs[].url`, with `id`, `watermark_url`, `duration`) are kept 30 days and are hotlink-protected. Statuses: `submitted`, `processing`, `succeeded`, `failed`. The billed duration is `usage.output_duration` (documented for 4.0 and 4.0-flash only; 3.x and o1 tasks show `billing[]`, so treat `usage` as optional). Create rate: no QPS limit on creates, only concurrency per account and pack (slot held until the task finishes, failed included; highest value wins across packs; over the limit → 1303). The concurrency number depends on the pack and is **UNVERIFIED**; `GET /tasks` rate limit is **UNVERIFIED** (contract test: poll at 1 req/s for 30 s). No deprecation dates: the changelog says no model was taken offline. `kling-v2-6` and `kling-v2-5-turbo` are in the capability map but stay dropped (DL-02). Custom form: `kling-elements` (element picker from looks with active `kling_element` identities, shown as `@name`).

| Manifest | Durations | Resolutions | Ratios | Audio | UNVERIFIED |
|---|---|---|---|---|---|
| `kling-4.0` | 3–30 | 720p, 1080p, 4k, 10-bit HDR | 21:9, 16:9, 1:1, 9:16, 4:3, 3:4, adaptive (omni; I2V takes the image's ratio) | omni native/original; no param on T2V/I2V | — |
| `kling-4.0-flash` | 3–20 | 720p | 21:9, 16:9, 9:16, 1:1, 4:3, 3:4 (T2V) | omni native/original; no param on T2V/I2V | — |
| `kling-3.0` | 3–15 | 720p, 1080p, 4k | 16:9, 9:16, 1:1 | native/off (`settings.audio`, default off) | — |
| `kling-3.0-omni` | 3–15 | 720p, 1080p, 4k | 16:9, 9:16, 1:1 | native/original/off | — |
| `kling-3.0-turbo` | 3–15 | 720p, 1080p | 16:9, 9:16, 1:1 | no audio param on the page (capability map says native) | elements, omni, last frame ("not yet supported") |
| `kling-o1` | 3–10 | 720p, 1080p | 16:9, 9:16, 1:1 | none | — |

### 3.3 MiniMax H3 (2 manifests)

Source (accessed 2026-12-01): https://platform.minimax.io/docs/api-reference/video-generation-v2-create · https://platform.minimax.io/docs/api-reference/video-generation-v2-query.md · https://platform.minimax.io/docs/api-reference/video-generation-v2-list.md · https://platform.minimax.io/docs/api-reference/video-generation-v2-delete.md · https://platform.minimax.io/docs/api-reference/errorcode · https://platform.minimax.io/docs/guides/video-generation.md · https://platform.minimax.io/docs/guides/rate-limits

| Param key | Options | providerField | Default | Models |
|---|---|---|---|---|
| `resolution` | H3: 480P, 768P, 2K · Max: 480P, 768P | `resolution` (required) | 768P | both |
| `duration` | H3: 4–15 · Max: 5–15 | `duration` (required) | shot duration | both |
| `ratio` | adaptive, 21:9, 16:9, 4:3, 1:1, 3:4, 9:16 (T2V needs a concrete value; I2V is always adaptive) | `ratio` | project aspect | both |
| `generate_audio` | bool | `generate_audio` | true | both |
| `prompt_expansion_mode` | disabled, balanced, quality | `extra.prompt_expansion_mode` | disabled (Kine writes the prompt; the API default is `balanced`) | Max (and Max-Turbo, not in V1); H3 has no prompt-optimizer flag; unknown fields are rejected |

Rules: `MM-1` frame roles and reference roles are mutually exclusive (block); `MM-2` refs ≤9 images, ≤3 videos (2–15 s, total ≤15 s, ≤50 MB), ≤3 audios (total ≤15 s, ≤15 MB), ≤12 mixed (block); `MM-3` exactly one non-empty text item ≤7,000 chars (block); `MM-4` T2V requires a ratio other than adaptive (block); `MM-5` I2V forces adaptive (set). There is no client idempotency field, so reconcile works by list + time window ([07](07-generation-tracker.md#unknown-submits)). Tasks can be queried for only 7 days. Cancel works only while `queued` (no charge); `succeeded`/`failed` records are deleted; running and cancelled return an error whose HTTP code is **UNVERIFIED**. `response_format` at create is `task` (default, `{"task":{…}}`) or `flat`; query follows it. Recommended polling: every 10 s. Output URL `content.url` is time-limited with no stated TTL (**UNVERIFIED**; contract test: record the time until it returns 403; re-query for a fresh URL); the legacy v1 `download_url` (1 hour) is not used. Success returns `usage` `{total_seconds, input_seconds, output_seconds, input_image_count, input_audio_seconds, total_tokens, prompt_tokens, completion_tokens}`. Output fps is **UNVERIFIED** (contract test: ffprobe a result). Input limits (2026-12-01): images JPG/JPEG/PNG/WEBP/HEIC/HEIF ≤30 MB, 256–5,760 px, aspect 0.4–2.5 (first frame ≤1, last ≤1, references ≤9); ref videos mp4/mov H.264/H.265 ≤50 MB, 23.976–60 fps, 256–5,760 px; ref audio wav/mp3 ≤15 MB; body ≤64 MB; i2v and reference modes cannot be mixed. The GUIDE page lists H3 as "768P or 2K"; the create page (480P too) wins as the model table. Only H3 and H3-MG support 2K. H3-Max does not support 4 s. H3 480P is "served by RunningHub", and the `-MG`/`-NC` variants (hosted by third parties) are excluded from V1. Pay-as-you-go API is required for H3. Not in V1 (docs 2026-12-01; per-model support of each mode is **UNVERIFIED**, contract test: submit each mode per model, record 400): `MiniMax-H3-Highspeed` (480P, 768P, 4–15 s), `MiniMax-H3-Lite` (480P, 768P; no `adaptive` ratio), `MiniMax-H3-Max-Turbo` (480P, 768P, 5–15 s), `MiniMax-H3-MG` (768P, 2K, 4–15 s), `MiniMax-H3-NC` (480P, 768P; needs a concrete ratio). No retirement dates are listed for video models (an H3-family deprecation is **UNVERIFIED**; code 2069 exists for removed models). Legacy `MiniMax-Hailuo-2.3`, `-2.3-Fast`, `-02` stay on v1 and are not used.

## 4. Latency seeds (tracker)

`manifest.latency` seeds the adaptive poll schedule ([07](07-generation-tracker.md)) until local history replaces it. Providers publish **no** latency figures, so all seeds are UNVERIFIED placeholders, to be measured in spikes and contract runs.

| Family | baseSec | perOutputSec (per s of video) | Resolution factor |
|---|---|---|---|
| Seedance 2.x | 60 | 8 | 480p 0.5 · 720p 1 · 1080p 1.8 · 4k 3.5 |
| Kling 3.x/4.x/o1 | 90 | 10 | 720p 1 · 1080p 1.5 · 4k 3 |
| MiniMax H3 | 60 | 8 | 480P 0.6 · 768P 1 · 2K 2 |
| Sync image | 20 (OpenAI ≤120) | — | 4K ×2 |

## Open items

| # | Item | Confirmed by |
|---|---|---|
| M-1 | Seedance 2.x `seed` support (P-5); prompt max length for Seedance/Seedream | Spike S1. Partial (docs 2026-11-27, not exercised, Q-S-4 §2, §4): recommendations only, about 500 Chinese chars or 1,000 English words (Seedance), about 300 Chinese chars or 600 English words (Seedream); no hard maximum documented; `seed` on 2.x stays UNVERIFIED (S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/seedance.ts seed-check`) 2026-11-28: Seedance `prompt.maxChars` = 6000 Kine soft cap (unverified[]); `seed` stays off (DL-36; not sent in the owner's production integration). |
| M-2 | Seedance queued-task cap value | Spike S1 (load test with 15 submits). UNVERIFIED; none of tasks S1.1–S1.7 (`docs/plans/slice-S.md`) tests the queued-task cap; S1 NOT RUN 2026-11-27 (DL-26, PL-4) |
| M-3 | Kling 4.0 / 4.0-flash: param paths, T2V/I2V audio param, 4.0-flash omni details (4.0 omni endpoint, ref limits and prompt limit are answered, docs 2026-12-01) | Slice 9 contract test |
| M-4 | Kling 3.0-turbo: elements, omni, audio (T2V and I2V) | Slice 9 contract test |
| M-5 | MiniMax H3-Max RPM/in-flight (assumed same as the V2 row); result URL TTL; list `page_size` max | Slice 9 contract test |
| M-6 | OpenAI 2.6 `xhigh`/`max` quality, custom size and per-tier limits (2.5 sunburst/flare IPM is confirmed, docs 2026-12-01); input image formats; `moderation_blocked` HTTP status | Slice 9 contract test |
| M-7 | Gemini `seed` determinism, `thinkingLevel` field path, per-tier IPM, inline size cap, images per request (`candidateCount`), free tier | Slice 9 contract test |
| M-8 | Seedream `background` enum and prompt limit | Slice 2 contract test. Enum answered on paper (docs 2026-11-27, not exercised, Q-S-4 §4): `auto`/`transparent`/`opaque`; prompt limit is a recommendation only (see M-1) |
| M-9 | All latency seeds (§4) | Spikes + contract runs. S1 NOT RUN 2026-11-27 (DL-26, PL-4): latencies are recorded by `node spikes/byteplus/seedance.ts roundtrip` and `node spikes/byteplus/seedream.ts matrix` |
