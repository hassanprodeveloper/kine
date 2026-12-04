# V18 Kling wire format (official docs)

Checked 2026-12-05 (all pages fetched via the `.md` form on https://kling.ai/document-api). Caveat: the fetch tool summarises through a small model, so quoted sentences below are short and paraphrase-checked; field names and enums were read from per-endpoint pages. Per-endpoint pages win over overview pages. Base for all paths: `https://api-singapore.klingai.com`. Nothing here edits spec or code.

## 1. Current API, base URL, auth

| Fact | Value | Source (checked 2026-12-05) |
|---|---|---|
| Base URL | `https://api-singapore.klingai.com` (changed from `https://api.klingai.com`) | https://kling.ai/document-api/api/get-started/authentication.md |
| Auth, new API | `Authorization: Bearer <API_KEY>`. Quote: "API Key authentication must be used to call Kling AI API." | same |
| Legacy AK/SK JWT | Marked "API only applicable to legacy version design standards"; still works (JWT sent as `Authorization: Bearer <API Token>`, HS256, access key as issuer, 30 min expiry in sample). Distinguish: model version in the path = new API; value in `model_name` body field = legacy. No sunset date on the page. | same; JWT detail from search snippet of https://kling.ai/document-api/api/get-started/authentication |
| Legacy still supported? | Yes. Changelog 12/01/2026: "The legacy API will remain available"; 07/15/2026: legacy continues, no deprecation plans; 06/17/2026: Kling 3.0 Turbo launches on the new API, API-key-only auth added, "compatible with existing models and can be used alongside AK/SK"; users asked to migrate. | https://kling.ai/document-api/updates/api.md |
| Legacy endpoint shape | `POST /v1/videos/text2video` with `model_name` (the old `model` field renamed 02/14/2025). Legacy page https://kling.ai/document-api/api/video/3-0-omni/text-to-video/legacy is client-rendered; its body was not readable. Legacy body fields, `/v1/videos/*` query paths and status `succeed`: **UNVERIFIED** from official page text (only the search snippet and the owner's integration say so). | search snippet; fetch failed 2026-12-05 |
| Capability-map model IDs | `kling-v3`, `kling-v3-omni`, `kling-video-o1` are legacy `model_name` values; new-API path IDs are `kling-3.0`, `kling-3.0-omni`, `kling-o1`, `kling-4.0`, `kling-4.0-flash`, `kling-3.0-turbo`. | https://kling.ai/document-api/guides/capability-map/video.md |

## 2. Create endpoints (all `POST`, `Content-Type: application/json`, Bearer key)

Two body shapes exist. T2V: top-level `prompt` string. I2V and omni: a `contents[]` array whose items are `{type, text|url|element_id|voice_id, id?}`. No `negative_prompt` field anywhere (negatives go inside the prompt text). The model is in the path, there is no `mode` and no `model` body field. Image `url` accepts URL or Base64 on every I2V/omni page; video `url` is URL only (3.0-omni page says "URL or base64" for videos in its generic row, but its video rules and the o1/4.0 pages say URL only; treat videos as URL only).

Common to every create: `options.callback_url`, `options.external_task_id` ("unique within the account"; duplicate behaviour not documented), `options.watermark_info.enabled` (default false).

### Response (every create)

```json
{ "code": 0, "message": "", "request_id": "...",
  "data": { "id": "<task id>", "status": "submitted", "create_time": 1781080778802, "update_time": 1781080794151, "external_id": "<your external_task_id>" } }
```

Task id = `data.id` (string). The echo of the custom id is `data.external_id`.

### Per model

| Model | T2V path | I2V path | Omni path |
|---|---|---|---|
| `kling-3.0` | `/text-to-video/kling-3.0` | `/image-to-video/kling-3.0` | none (3.0 has no omni page) |
| `kling-3.0-omni` | none documented | none documented | `/omni-video/kling-3.0-omni` |
| `kling-3.0-turbo` | `/text-to-video/kling-3.0-turbo` | `/image-to-video/kling-3.0-turbo` | none documented |
| `kling-4.0` | `/text-to-video/kling-4.0` | `/image-to-video/kling-4.0` | `/omni-video/kling-4.0` |
| `kling-4.0-flash` | `/text-to-video/kling-4.0-flash` | `/image-to-video/kling-4.0-flash` | `/omni-video/kling-4.0-flash` |
| `kling-o1` | none documented | none documented | `/omni-video/kling-o1` (also first/last frame) |

Sources: 3.0 T2V https://kling.ai/document-api/api/video/3-0-omni/text-to-video.md ; 3.0 I2V https://kling.ai/document-api/api/video/3-0-omni/image-to-video.md ; 3.0-omni https://kling.ai/document-api/api/video/3-0-omni/video-omni.md ; turbo https://kling.ai/document-api/api/video/3-0-turbo/text-to-video.md and .../3-0-turbo/image-to-video.md ; 4.0 https://kling.ai/document-api/api/video/4-0/text-to-video.md, .../4-0/image-to-video.md, .../4-0/video-omni.md ; flash .../4-0-flash/text-to-video.md, .../4-0-flash/image-to-video.md, .../4-0-flash/video-omni.md ; o1 https://kling.ai/document-api/api/video/o1/video-omni.md. Index of all pages: https://kling.ai/document-api/llms.txt.

### Body fields per mode

| Model / mode | Prompt | settings.* | Frames / refs |
|---|---|---|---|
| 3.0 T2V | `prompt` (<=3072, 2500 recommended) | `multi_shot` (bool, default true), `audio` native/off (default off), `resolution` 720p/1080p/4k (720p), `aspect_ratio` 16:9/9:16/1:1 (16:9), `duration` 3-15 (5) | none |
| 3.0 I2V | `contents[{type:"prompt",text}]` (<=3072) | `multi_shot`, `audio` native/off, `resolution` 720p/1080p/4k, `duration` 3-15. **No `aspect_ratio`.** | `first_frame` required, `last_frame` optional (last-only not supported), `element` items `{element_id,id}` up to 3; frame url = URL or Base64; jpg/jpeg/png, <=50 MB, >=300 px, ratio 1:2.5-2.5:1 |
| 3.0-omni omni | `contents` prompt item (<=3072; `@id` refs; <=6 shots) | `multi_shot`, `audio` native/original/off (off), `resolution` 720p/1080p/4k, `aspect_ratio` 16:9/9:16/1:1 (required without first frame or ref video), `duration` 3-15 | types `prompt, first_frame, last_frame, refer_image, feature_video, base_video, element`; image url URL or base64; video URL, mp4/mov <=200 MB, 3-15.5 s, <=1 ref video |
| 3.0-turbo T2V | `prompt` (<=3072) | `resolution` 720p/1080p, `aspect_ratio` 16:9/9:16/1:1, `duration` 3-15. **No audio field, no multi_shot field listed.** | none |
| 3.0-turbo I2V | `contents` prompt `text` (<=2500) | `resolution` 720p/1080p, `duration` 3-15. No aspect_ratio, no audio. | `first_frame` only (URL or Base64, <=50 MB). Quote: "First Frame + Last Frame and Last Frame-only are not supported yet". No elements. |
| 4.0 T2V | `prompt` (EN <=26,000; non-EN <=11,000; E/26000+N/11000<=1) | `resolution` 720p/1080p/4k (1080p), `dynamic_range` sdr/hdr (hdr only 1080p/4k), `aspect_ratio` 21:9,16:9,9:16,1:1,4:3,3:4 (16:9), `duration` 3-30 (prompt duration, else 10). **No audio field.** | none |
| 4.0 I2V | `contents` prompt item (same length rule) | `resolution`, `dynamic_range`, `duration` 3-30. **No aspect_ratio, no audio field.** | `first_frame`, `middle_frame`, `last_frame`, order first, middle(s), last; <=10 images; jpg/jpeg/png <=30 MB, >=300 px, ratio 2:5-5:2; URL or Base64 (Base64 format not specified) |
| 4.0 omni | `contents` prompt item | `audio` native/original (native); `original` needs a base/feature video, not with voice. `resolution` 720p/1080p/4k, `dynamic_range`, `aspect_ratio` incl. `adaptive` (default adaptive), `duration` 3-30 | types add `middle_frame`, `voice`; images <=10, URL or base64, <=30 MB; videos URL only, <=300 MB, <=5 refs; elements <=7 (<=3 video-character); images+videos+elements+voices <=15 |
| 4.0-flash T2V | `prompt` (same 4.x lengths) | `resolution` 720p only, `aspect_ratio` 21:9,16:9,9:16,1:1,4:3,3:4, `duration` 3-20. No audio field ("Audio appears only in task output objects"). | none |
| 4.0-flash I2V | `contents` prompt item | `resolution` 720p, `duration` 3-20. No aspect_ratio, no audio. | `first_frame` only, URL or Base64, <=30 MB, ratio 2:5-5:2 |
| 4.0-flash omni | `contents` prompt item (4.x lengths) | `audio` native/original (native), `resolution` 720p, `aspect_ratio` incl. `adaptive` (default), `duration` 3-20 | types `prompt, first_frame, refer_image, feature_video, base_video, element` (no middle/last frame, no voice); images <=10 (<=30 MB, URL or base64); videos URL only, <=300 MB, 3-20 s, <=5 feature, 1 base; elements <=7; combined <=15 |
| o1 omni | `contents` prompt item (<=2500) | `audio` original/off (off), `resolution` 720p/1080p, `aspect_ratio` 16:9/9:16/1:1 (required without first frame/ref video), `duration` 3-10 | types `prompt, first_frame, last_frame, refer_image, feature_video, base_video, element`; image URL or base64, <=50 MB; video URL only, <=200 MB, 3-10 s; multi-image elements only; first frame only with no other refs: duration must be 5 or 10 |

Image format: every I2V and omni page says "URL or Base64" for image `url` (the field is the same `url` string for both). Source of that wording: the pages listed above, 2026-12-05.

## 3. Query and list

All pages say the same (checked on the 4.0 T2V page and the o1, 4.0, 4.0-flash omni pages; 2026-12-05).

| Fact | Value |
|---|---|
| Batch by id | `GET /tasks?task_ids=a,b` (comma-separated) |
| Batch by custom id | `GET /tasks?external_task_ids=a,b`; "not both" in one request |
| Response | `{code, message, request_id, data: [ task ]}` (`data` is an array) |
| Task object | `id, status, message (failure reason), create_time, update_time (ms), external_id, outputs[], usage?, billing[]` |
| Status values | `submitted`, `processing`, `succeeded`, `failed` |
| Output url | `outputs[]` item `type:"video"` with `id, url, watermark_url, duration`; URLs kept 30 days |
| usage | `{input_duration, output_duration}` strings in seconds, only after the task ends; documented for Kling 4.0 / 4.0-flash tasks (4.0 omni page: "only for Kling 4.0 tasks"). 3.x pages list `billing[]` only. |
| Reconcile list | `POST /tasks` body `start_time`, `end_time` (Unix ms; default `end_time` minus 30 days / now), `cursor` (set -> times ignored), `limit` (default 100, max 500), `filters[{key:"status"|"product_type", values:[...]}]` (`product_type` video/image/try_on) |
| List response | `data: {result[] (task objects), count, next_cursor, has_more}` |
| Rate limits | https://kling.ai/document-api/api/get-started/concurrency-rules.md : "The system does not impose any QPS limits"; concurrency applies to creation only ("query interfaces do not consume concurrency"); a failed task still holds its slot until it ends |
| Cancel / delete | No endpoint in https://kling.ai/document-api/llms.txt or the changelog. **UNVERIFIED** (stays a contract test). |

## 4. Error codes (https://kling.ai/document-api/api/get-started/error-codes.md, 2026-12-05)

| HTTP / code | Meaning |
|---|---|
| 200 / 0 | Success |
| 401 / 1000, 1001, 1002, 1003, 1004 | auth failure, header empty, invalid, token not yet active, token expired |
| 429 / 1100 | Account status abnormal |
| 429 / 1101 | Postpaid account in arrears |
| 429 / 1102 | Prepaid pack used up or expired |
| 403 / 1103 | No permission for API or model |
| 400 / 1200 | Invalid request parameters |
| 400 / 1201 | Wrong key or invalid value (use `message`) |
| 404 / 1202 | Invalid request method |
| 404 / 1203 | Resource (e.g. model) does not exist |
| 400 / 1300 | Blocked by platform policy |
| 400 / 1301 | Content security policy triggered |
| 429 / 1302 | Rate limit exceeded |
| 429 / 1303 | Concurrency or QPS over prepaid package limit; concurrency page message "parallel task over resource pack limit", retry with exponential backoff, initial delay >= 1 s |
| 429 / 1304 | IP whitelist policy triggered |
| 403 / 1305 | Request IP not in the key's allowlist (Developer Platform > API Keys > Edit) |
| 500 / 5000 | Internal error |
| 503 / 5001 | Temporarily unavailable (maintenance) |
| 504 / 5002 | Timeout (usually backlog) |

The page gives no response-envelope shape for errors; the create/query envelope has `code`, `message`, `request_id`.

## 5. Elements (touches V18-T04/T05 because omni needs `element_id`)

Source https://kling.ai/document-api/api/video/3-0-omni/elements.md (2026-12-05). `POST /v1/general/advanced-custom-elements`. Required: `element_name` (<=20), `element_description` (<=100), `reference_type` (`image_refer` or `video_refer`). Images go nested: `element_image_list: {frontal_image, refer_images:[{image_url}]}` (1-3 refer images; URL or Base64; <=10 MB; >=300 px; ratio 1:2.5-2.5:1). Create response `data.task_id`, `data.task_status`. Query `GET /v1/general/advanced-custom-elements/{task_id or external_task_id}`: `data.task_status` submitted/processing/`succeed`/failed, `data.task_result.elements[].element_id` shown as a **number** (`0`) in the example, `data.task_status_msg`. Note the elements API keeps the legacy envelope and the status `succeed`, while video tasks use `succeeded`.

## Differs from spec / code

1. `docs/spec/06-model-manifests.md:176` ("I2V takes `first_frame`, `middle_frame`, `last_frame`, up to 10 images") and 05 §1 row naming "first/last frame": in the new API these are `contents[]` items `{type:"first_frame", url}`, not body fields; T2V alone uses top-level `prompt`. The spec never states the `contents[]` shape. Add it.
2. `06:181` `aspect_ratio` row says "all (required without first frame / ref video)" and `providerField settings.aspect_ratio (UNVERIFIED path)`. Path is now verified (`settings.aspect_ratio`, `settings.duration`, `settings.resolution`), but I2V on 3.0, 3.0-turbo, 4.0 and 4.0-flash has no `aspect_ratio` field at all (T2V and omni only). Required-without-frame applies to 3.0-omni and o1 omni only; 4.x omni defaults to `adaptive`, 4.x T2V defaults 16:9.
3. `06:183` audio row ("native, off (3.0) ..."): confirmed for 3.0 T2V/I2V and 3.0-omni, but 3.0-turbo (T2V, I2V), 4.0 T2V/I2V and 4.0-flash T2V/I2V have **no audio field**; only 4.0 and 4.0-flash omni have `settings.audio` (native default, original). The `UNVERIFIED` audio cells at `06:204-205, 208` resolve to "no param documented" for non-omni modes. 4.0-flash omni audio = native/original (`06:205` says UNVERIFIED).
4. `06:176` says the 4.0-flash omni page was not read. Read now: `POST /omni-video/kling-4.0-flash`, 720p, 3-20 s, types without `middle_frame`/`last_frame`/`voice`. `06:208` M-4: 3.0-turbo has no elements, no omni, no last frame (confirmed "not yet supported"); turbo has no omni endpoint documented.
5. `06:176` "4.0: I2V takes ..., up to 10 images" holds only for `kling-4.0`; `kling-4.0-flash` I2V takes first frame only. `06:176` also lists 3.0-omni under `/omni-video/` only; confirmed, and 3.0-omni has no T2V/I2V path (pages titled "3.0 & 3.0 Omni" document `kling-3.0` paths).
6. `06:185` / `06:197` KL-7 and `external_task_id` are consistent (`options.external_task_id`, no `negative_prompt`). Duplicate-id behaviour still undocumented (05 P-4 stands). Response echoes it as `data.external_id`.
7. `06:200` "The billed duration is `usage.output_duration`": documented for 4.0 and 4.0-flash only; 3.x pages show `billing[]` without `usage`. Treat `usage` as optional for 3.x/o1.
8. `06:200` "No cancel endpoint is documented (UNVERIFIED)": still true (nothing in llms.txt or changelog).
9. `05:21` "The legacy AK/SK JWT is not used" and PL-16 / slice-9 Q-9-5 item 6 (owner production uses JWT and `/v1/videos/*`): no spec contradiction in the docs themselves. Legacy is documented as still available with no deprecation plan; the new API (path model version, Bearer API key) is what the docs direct new integrations and all 3.0-turbo / 4.x models to. Legacy `/v1/videos/*` body and status names are UNVERIFIED (page not machine-readable).
10. Code `packages/core/src/providers/kling/elements.ts:32`: body is flat (`frontal_image`, `refer_images` at top level) and omits required `element_description`; docs nest them under `element_image_list`. `elements.ts:47`: `typeof elementId === 'string'` rejects the documented numeric `element_id`. `omni` `contents[].element_id` is typed string, so convert. (Spec `05:417` states the flat shape; the doc contradicts it.)
11. `packages/core/src/providers/kling/client.ts:105` `getTasks` builds `?task_ids=` correctly; no `external_task_ids` or `POST /tasks` method exists yet. The success rule at `client.ts:84` (code 0) matches the envelope.
12. Error table in `05:108-118`: every HTTP/code pair matches the official page. No difference.
