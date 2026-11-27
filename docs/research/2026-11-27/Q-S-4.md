# Q-S-4 findings (BytePlus ModelArk), checked 2026-11-27

Method note: the HTML pages are JS-shells (WebFetch returns only nav). The readable form is `https://docs.byteplus.com/docs/en/modelark/<slug>.md`. The fetch tool summarizes pages, so text in quotes below is the tool's rendering. It is exact where it is short (identifiers, values, ranges) but not guaranteed word-for-word for prose. Re-check any prose quote before copying it into the spec.

Pages read (all official, docs.byteplus.com):
- CREATE = https://docs.byteplus.com/docs/en/modelark/create-video-generation-task-api.md (page footer: last updated 2026-11-27)
- GET = https://docs.byteplus.com/docs/en/modelark/get-video-generation-task-api.md (last updated 2026-11-19)
- LIST = https://docs.byteplus.com/docs/en/modelark/list-video-generation-tasks-api.md
- DELETE = https://docs.byteplus.com/docs/en/modelark/cancel-or-delete-video-generation-tasks-api.md
- SD25 = https://docs.byteplus.com/docs/en/modelark/seedance-2-5.md (draft-mode section, text offset 100000+)
- IMG = https://docs.byteplus.com/docs/en/modelark/image-generation-api.md
- MODELS = https://docs.byteplus.com/docs/en/modelark/model-list.md

## 1. Seedance `content[]` shapes (CREATE)

- Text: `{ "type": "text", "text": "..." }`. Prompt guidance is about 500 Chinese characters or 1,000 English words.
- Image: `{ "type": "image_url", "image_url": { "url": "..." }, "role": "..." }`. CONFIRMS the starting value in Q-S-4.
  - `url` accepts "a public URL, a Base64 data URI, or an `asset://` ID".
  - Base64 form: `data:image/<format>;base64,<data>`. The format must be lowercase, and large files should not use it.
  - `asset://` form: `asset://<ASSET_ID>`.
  - Formats: jpeg, png, webp, bmp, tiff, gif (heic/heif on 2.0 and later). Ratio w/h in [0.4, 2.5], sides 300-6000 px, each file <30 MB.
- Image `role` values:
  - `first_frame`, or blank: first-frame image-to-video.
  - `first_frame` + `last_frame`: first-and-last-frame mode. Both are required.
  - `reference_image`: required on every image in omni-reference mode.
  - No other values are stated.
- Count limits: first frame 1, first+last 2, omni reference 30 (2.5), 10 (2.5 flash), 9 (2.0).
- Video: `{type:"video_url", video_url:{url}, role:"reference_video"}`. URL or `asset://` only, so no base64. mp4/mov, <200 MB.
- Audio: `{type:"audio_url", audio_url:{url}, role:"reference_audio"}`. URL, base64 data URI (`data:audio/<format>;base64,`) or `asset://`. wav/mp3, <15 MB.
- Draft item: `{ "type": "draft_task", "draft_task": { "id": "..." } }`. Seedance 2.5 only.
- "Image-to-video, reference-to-video, and mixed modes cannot be combined."
- Extra body fields (not in spec 06): `omni_reference_task_type` (auto/reference/edit/extend, 2.5 series).
- Also: `priority` [0,9], `safety_identifier` (<=64 chars), `service_tier` (`default`/`flex`; flex not on 2.0/2.5), `callback_url`.

## 2. Seedance params (CREATE), all top-level body fields

- `resolution`: 2.5 and 2.0 take 480p/720p/1080p/4K, default 720p. 2.5 flash, 2.0 fast and 2.0 mini take 480p/720p.
- `ratio`: `16:9, 4:3, 1:1, 3:4, 9:16, 21:9, adaptive`. 2.5 and 2.0 default to `adaptive`. First-frame and edit/extend tasks on 2.5 need `adaptive`.
- `duration`: 2.5 is default -1, range [4,30] or -1. 2.0 is default 5, range [4,15] or -1. `frames` is 1.0 only.
- `seed`: "Integer in [-1, 2147483647], default -1 (random)". The doc says the documented support list covers Seedance 1.0 pro and pro fast. 2.x support is NOT stated.
- `watermark`: default false.
- `draft`: default false. When true it is 480p only, and other resolutions error. 2.5 only.
- `return_last_frame`: default **false**. When true the last frame is returned as a JPEG, no watermark, and is retrieved via the query API.
- `generate_audio`: default true.
- `output_format`: mp4 (default) or mov, 2.5 only.
- `execution_expires_after`: default 172800, range [3600, 259200] s, counted from `created_at`. After that the task is marked `expired`.
- The final request's field is `draft_task` as a content item (not a top-level `draft_task_id`). The GET/list response carries `draft_task_id`.

Draft to final (SD25 draft section, plus CREATE):
- Step 1: `draft=true`, `resolution` 480p, poll until it succeeds.
- Step 2: a `draft_task` content item with the draft ID, plus `resolution` 1080p or 4k. "Required for the final video and supports only 1080p or 4k."
- `model` must match the draft model. `draft` must be omitted or false.
- Auto-reused from the draft, and not to be resent: prompt (`content.text`), `image_url`/`video_url`/`audio_url`, `duration`, `ratio`, `seed`, `generate_audio`, `omni_reference_task_type`.
- Quote: "Do not provide these parameters again. An error occurs even if their values match those used in the Draft task."
- The page gives NO specific error code for resending seed. It says only "an error occurs".
- Omitted other settings (return_last_frame, output_format, watermark, ...) fall back to model defaults, not the draft's values.
- Draft expiry: IDs created at or after 2026-10-28 10:00 (UTC+8) are valid for 14 days. Earlier ones are valid for 7 days. Other task IDs are valid for 7 days. Expired drafts cannot make finals.
- The two steps are billed separately.

## 3. Task response, list and delete

Status values (GET): `queued`, `running`, `succeeded`, `failed`, `cancelled`, `expired`.
- "Only `queued` tasks can be canceled, and canceled records are deleted after 24 hours."

GET response fields: `id`, `model`, `status`, `content.video_url`, `content.last_frame_url` (only if `return_last_frame` was true), `created_at`, `updated_at` (unix seconds), `draft`, `draft_task_id`, `duration` or `frames`, `framespersecond`, `resolution`, `ratio`, `seed`, `generate_audio`, `output_format`, `priority`, `safety_identifier`, `service_tier`, `execution_expires_after`, `error` (`{code, message}` or null), `usage`.

`usage`: `completion_tokens`, `total_tokens`. Input tokens are always 0 for video, so the two are equal. There is a minimum token charge.

URL expiry: `video_url` and `last_frame_url` are valid for 24 hours. 2.5 URLs can be downloaded at most 100 times.

LIST query params:
- `page_num`: default 1, range [1,500].
- `page_size`: default 20, range [1,500].
- `filter.status`: one of queued/running/cancelled/succeeded/failed/expired.
- `filter.task_ids`: string[], repeat the param.
- `filter.model`: exact, one value only. Required when the key permission is Custom.
- `filter.service_tier`: `default` or `flex`.
- NO time filter. No client-reference field.
- Response: `total`, plus items with the same fields as GET, including `resolution`, `ratio`, `duration`/`frames`, `draft`, `draft_task_id`, `seed`, `usage`, `created_at`. So the reconcile match fields (`resolution`, `ratio`, `duration`, `draft`) ARE exposed per the docs.
- QPS: NOT stated on the LIST page or the GET page, as far as the tool returned. The spec's "20 QPS" (GET) and "1 QPS" (LIST) are UNVERIFIED here.

DELETE `DELETE /api/v3/contents/generations/tasks/{id}`:
- queued: removed from the queue and becomes `cancelled`.
- running: not deletable, a no-op, unchanged.
- succeeded, failed, cancelled, expired: the record is deleted and no longer queryable.
- No response body. No error codes documented. Auth is API key only.

## 4. Seedream `POST /api/v3/images/generations` (IMG)

- `model` (required), `prompt` (about 300 Chinese chars or 600 English words recommended).
- `image`: "string or string array", URL or base64 data URI `data:image/<format>;base64,...`. Max 10 refs (5.5, 5.0 pro, 5.0 flash), 14 (5.0 lite, 4.5, 4.0). Each <30 MB, sides >14 px, ratio 1/16 to 16.
- `size`: a tier OR `WxH`, not both.
  - 5.5: 1K/1.5K/2K (default 2K), or pixels 921,600-8,294,400.
  - 5.0 pro and 5.0 flash: 1K/1.5K/2K, or pixels 921,600-4,624,220.
  - 5.0 lite: 2K/3K/4K, or pixels 3,686,400-16,777,216, default `2048x2048`.
  - Ratio 1/16 to 16.
- `response_format`: default `url`; values `url` | `b64_json`. URLs expire 24 hours after generation.
- `watermark`: default **true**.
- `output_format`: png/jpeg. Default png on 5.5, jpeg on others.
- `background`: `auto`/`transparent`/`opaque`. Default auto on 5.5, opaque on 5.0 pro and flash. Not for layer decomposition.
- `sequential_image_generation`: `auto`/`disabled`, supported only on 5.0 lite, 4.5 and 4.0. `sequential_image_generation_options.max_images` 1-15.
- `seed`: "Not mentioned in this document."
- Also: `stream` (lite/4.5/4.0), `safety_identifier`, `optimize_prompt_options.mode`, `layer_decomposition` plus options (5.5).
- Response: `created`, `model`, `data[]` (`url` or `b64_json`, `size`, `output_format`, `background`, per-image `error`), top-level `error`.
- `usage`: `generated_images` (billing basis), `input_images`, `output_tokens` (sum of H*W/256, rounded down), `total_tokens` (= output_tokens).

## 5. Model IDs (MODELS)

- Seedance 2.5: `dreamina-seedance-2-5-260628`
- Seedance 2.5 flash: `dreamina-seedance-2-5-flash-261115`
- Seedance 2.0: `dreamina-seedance-2-0-260128`
- Seedance 2.0 fast: `dreamina-seedance-2-0-fast-260128`
- Seedance 2.0 mini: `dreamina-seedance-2-0-mini-260615`
- Seedream 5.5: `dola-seedream-5-5-261028`
- Seedream 5.0 pro: `dola-seedream-5-0-pro-260628`
- Seedream 5.0 flash: `dola-seedream-5-0-flash-260915`
- Seedream 5.0 lite: `seedream-5-0-lite-260128`, also supported as `seedream-5-0-260128`.
- There is no separate Seedance "draft" model. Draft is a flag on 2.5.

## Differences from the spec

1. 06 §2.2 `response_format` is "fixed `url`". Docs allow `url` and `b64_json` (05:40 already says both). Fixing to `url` is a Kine choice, not a doc limit.
2. 06 §3.1 `return_last_frame` "fixed true". The API default is false. Kine must send true explicitly. This is fine, just not a default.
3. 05:39 / 05:90 DELETE "(queued only)". Docs: DELETE also removes finished/failed/cancelled/expired records. Running is a no-op. Cancelled records auto-delete after 24 h.
4. 05:39 QPS values (20 GET, 1 LIST) are not on the task pages. UNVERIFIED. "page_size ≤500" is confirmed.
5. 05:371 / SE-3 resend list: docs list prompt, refs, duration, ratio, seed, generate_audio and `omni_reference_task_type`. The spec omits `omni_reference_task_type`, so the adapter must omit it too. Docs give no specific error code for the resend, only "an error occurs even if their values match". Q-S-r7's expected `InvalidParameter.*` is not documented.
6. Draft expiry: spec says "14 d". Docs: 14 days only for drafts created on or after 2026-10-28 10:00 UTC+8, and 7 days before that. Plain task IDs are valid for 7 days. This matters for reconcile after a lost submit.
7. 06 §2.2 `sequential` "lite only". Docs also list 4.5 and 4.0 (not in the manifests). Fine.
8. 06 `background`: the enum is now documented (`auto`/`transparent`/`opaque`), so M-8 is partly answerable. The spec says default "opaque" for all, while 5.5's API default is `auto`. Kine's own default is its choice.
9. 06 `watermark` Seedream: the spec says API default true, which is confirmed. Seedance's default is false, confirmed.
10. 06 §2.2 prompt max "2,000 chars soft cap UNVERIFIED". Docs give a recommendation: about 300 Chinese chars or 600 English words (Seedream), and about 500 Chinese chars or 1,000 English words (Seedance).
11. The Seedance `ratio` default on 2.5 is `adaptive` (spec: project aspect, Kine's choice). `seed` on 2.x is still UNVERIFIED (P-5): the range is documented, but 2.x support is not.
12. The fully documented image `role` set is `first_frame`, `last_frame`, `reference_image`, or blank. First-frame mode needs `ratio: adaptive` (matches SE-2).

Model IDs for all 9 spec manifests match the docs. The only variance is the 5.0 lite alias `seedream-5-0-260128` versus the listed `seedream-5-0-lite-260128`. Both are stated to be supported.
