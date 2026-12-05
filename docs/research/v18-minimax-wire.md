# V18 MiniMax V2 video wire format

Accessed 2026-12-05 (all pages, `.md` or OpenAPI JSON form). Official MiniMax docs only. Base URL `https://api.minimax.io`, `Authorization: Bearer <key>`, `Content-Type: application/json`.

Sources:
- CREATE https://platform.minimax.io/docs/api-reference/video-generation-v2-create.md
- OPENAPI https://platform.minimax.io/docs/api-reference/video/generation/api/v2-video-generation.json
- QUERY https://platform.minimax.io/docs/api-reference/video-generation-v2-query.md
- LIST https://platform.minimax.io/docs/api-reference/video-generation-v2-list.md
- DELETE https://platform.minimax.io/docs/api-reference/video-generation-v2-delete.md
- ERR https://platform.minimax.io/docs/api-reference/errorcode.md
- RATE https://platform.minimax.io/docs/guides/rate-limits.md
- GUIDE https://platform.minimax.io/docs/guides/video-generation.md

Note: the fetch tool summarises pages with a small model; quotes below are as returned by it, except the error bodies, which came back marked verbatim. Re-read the OPENAPI JSON if a field name is load-bearing.

## 1. POST /v2/video_generation (CREATE, OPENAPI)

| Fact | Value |
|---|---|
| `model` | `MiniMax-H3`, `MiniMax-H3-Max` (also Highspeed, Lite, Max-Turbo, MG, NC; not in V1) |
| `content` | array, required. Items `{type, role?}` plus a value field named after the type |
| text item | `{"type":"text","text":"..."}`; one non-empty text item required, max 7000 chars |
| image item | `{"type":"image_url","image_url":{"url":"..."},"role":"first_frame"}` |
| video item | `{"type":"video_url","video_url":{"url":"..."},"role":"reference_video"}` (reference mode only) |
| audio item | `{"type":"audio_url","audio_url":{"url":"..."},"role":"reference_audio"}` (reference mode only) |
| URL forms | public URL, `mm_file://{file_id}`, or `data:image/<format>;base64,...` / `data:video/mp4;base64,...` / `data:audio/<format>;base64,...`. So both URL and base64 data URI are accepted |
| `role` enum | `first_frame`, `last_frame` (must pair with first_frame), `reference_image`, `reference_video`, `reference_audio` (`base_video` only on /v2/video_regeneration). One image with no role defaults to `first_frame` |
| Mode rule | image-to-video and reference-to-video cannot be mixed. Limits: first ≤1, last ≤1, ref images ≤9, ref videos ≤3 (≤15 s total), ref audio ≤3 (≤15 s total) |
| `resolution` | required. `480P`, `768P`, `2K`. H3: 480P/768P/2K. H3-Max: 480P/768P (no 2K) |
| `duration` | required integer. H3 4-15. H3-Max 5-15 |
| `ratio` | optional, default `adaptive`. `adaptive`,`21:9`,`16:9`,`4:3`,`1:1`,`3:4`,`9:16`. Text-to-video needs a concrete ratio. Image-to-video always adaptive (other values ignored) |
| `extra.prompt_expansion_mode` | `disabled`, `balanced` (default if `extra` omitted), `quality`. Documented only for H3-Max and H3-Max-Turbo. Do not pass undeclared fields in `extra` |
| `generate_audio` | boolean, default `true`; `false` gives a silent video |
| `callback_url` | optional string; server sends a `challenge` that must be echoed within 3 s |
| `response_format` | `task` (default, `{"task":{...}}`) or `flat` (fields at top level); query follows it |
| Response 200 | `{"task_id":"<string>"}` |
| Input limits | images JPG/JPEG/PNG/WEBP/HEIC/HEIF ≤30 MB, 256-5760 px, ratio 0.4-2.5; videos mp4/mov H.264/H.265 ≤50 MB each, 2-15 s, 23.976-60 fps; audio wav/mp3 ≤15 MB each, 2-15 s; body ≤64 MB |
| 2K / 480P note | CREATE: "480P is served by RunningHub under the same model name" |

Request examples (OPENAPI): T2V `{"model":"MiniMax-H3","content":[{"type":"text","text":"..."}],"resolution":"2K","duration":5,"ratio":"16:9"}`; first frame adds `{"type":"image_url","image_url":{"url":"https://.../input.png"},"role":"first_frame"}` with `ratio:"adaptive"`.

## 2. Query and list

GET `/v2/query/video_generation/{task_id}` (QUERY, 2026-12-05).
- Status values: `queued`, `running`, `succeeded`, `failed`, `cancelled`.
- Shape follows `response_format`: `{"task":{...}}` or flat.
- Fields: `id`, `model`, `status`, `error{code,message}` (failed only; example code "1026"), `created_at`/`updated_at` (Unix seconds), `content.url` (success; time-limited, TTL not stated; re-query for a fresh URL), `resolution`, `duration`, `usage{total_seconds,input_seconds,output_seconds,input_image_count,input_audio_seconds?,total_tokens,prompt_tokens,completion_tokens}`, `ratio` (may be ""), `task_type` (`generation`/`h3_context_ir`/`regeneration`), `modality`.
- Only tasks of the last 7 days; older gives "invalid task_id".
- Errors: 400 bad_request_error, 401 authorized_error, 429 rate_limit_error, 500 server_error (402/422/529 types are listed in the schema).
- GUIDE: "A recommended polling interval is 10 seconds".

GET `/v2/query/video_generation` (LIST): `page_num` (int, from 1), `page_size` (int, example 20), `filter.status`, `filter.task_ids` (array of strings, multiple allowed), `filter.model`, `filter.task_type`. Response `{items:[VideoTask...], total}`. **No min/max/default for `page_size` or `page_num`, and no array query-string encoding, is documented.** Last 7 days only.

## 3. DELETE /v2/video_generation/{task_id} (DELETE)

- `queued` -> cancelled (`action=cancelled`, no charge). `succeeded`/`failed` -> record deleted (`action=deleted`). `running` -> error "Can't cancel while processing". `cancelled` -> error "Already cancelled".
- 200 body `{"task_id","action":"cancelled|deleted","status":"cancelled|deleted"}`.
- Documented HTTP: 400, 401, 429, 500 only. **No specific status or error type for cancelling a running or cancelled task is documented** (only "an error is returned"). 402/422 not documented here.

## 4. Errors (ERR, CREATE, OPENAPI)

Error body, real HTTP status (verbatim examples from OPENAPI):
`{"type":"error","error":{"type":"authorized_error","message":"login fail: ... (1004)","http_code":"401"},"request_id":"..."}`.
The `error` object has only `type`, `message`, `http_code` (string). **The internal numeric code appears only as a trailing "(NNNN)" in `message`; there is no `error.code` field.**

| HTTP | error.type | Code in message example |
|---|---|---|
| 400 | bad_request_error | 2013 |
| 401 | authorized_error | 1004 |
| 402 | insufficient_balance_error | 1008 |
| 422 | unprocessable_entity_error | 1026 |
| 429 | rate_limit_error | 1002 |
| 500 | server_error | 1000 |
| 529 | overloaded_error | listed as a type, no response defined |

ERR code table (no HTTP column): 1002 rate limit; 1004 not authorized / token not match group / cookie missing; 1008 insufficient balance; 1026 input flagged; 1027 output flagged; 1045 "rate limit exceeded(task concurrency)"; 2013 invalid parameters; 2022 model is not exist; 2049 invalid API Key; 2064 high load; 2066 timed out; 2069 model no longer available.
- 1045: in ERR only; not in the CREATE/OPENAPI error examples; its HTTP status is undocumented (UNVERIFIED, presumably 429).
- 2049: in ERR only; which HTTP/type carries it is undocumented (UNVERIFIED).
- Failed-task error: `task.error.code` is a string (example "1026") inside a 200 query response.
- Rate limits (RATE): MiniMax-H3 Video Generation V2 = 300 RPM, 30 max in flight. **H3-Max is not listed on that page.**

## Differs from spec

1. `05 §1` MiniMax row / `05` Key tests row (line 62) and `packages/core/.../errors.ts` `parseMinimaxBody` assume an internal code in the error body ("401 `authorized_error` (internal 1004 or 2049, which one is UNVERIFIED)"; "Body shape `{error:{type,code?,message}}`"). Docs show no `error.code` on HTTP errors; the code is the trailing "(NNNN)" in `error.message` and `http_code` is a string. Type-based mapping works; code-based (1045, 2049, 2064, 2066) only works if parsed from the message.
2. `06 §3.3` "unknown fields are rejected" for H3 prompt flag: consistent (extra is Max-only), but CREATE says `extra` is "documented for Max and Max-Turbo"; nothing states H3 rejects it. Treat as UNVERIFIED rather than confirmed.
3. `06 §3.3` / manifest: "Max (RPM 300 UNVERIFIED)" holds: RATE lists only H3. Still UNVERIFIED for Max.
4. `05 §1` list: `page_size` max remains UNVERIFIED; confirmed undocumented. Spec text for filter agrees (`filter.task_ids`).
5. `06 §3.3` "usage ... `tokens`": docs list `total_tokens`, `prompt_tokens`, `completion_tokens`, not `tokens`.
6. `06 §3.3` "running and cancelled return an error whose HTTP code is UNVERIFIED": confirmed still undocumented.
7. `06 §3.3`/manifest `imageTransport: "data_uri"` marked UNVERIFIED: docs now state `data:image/<format>;base64,...` is accepted for images, and audio/video data URIs too. Manifest comment "05 §7: public URL, mm_file:// or data URI" matches.
8. Spec `06 §3.3` GUIDE note "lists H3 as 768P or 2K" matches GUIDE; CREATE adds 480P (spec already says create wins).
9. Spec omits `callback_url` and `response_format` flat shape details are present; `status` also includes `cancelled` in query (spec fine).

No contradiction found on: model ids, resolutions, durations, ratios, roles, delete semantics, 7-day window, 402/422/429/500 mapping.
