# Live provider checks (owner-run procedure)

**Owner-run.** No builder, gate or script in the repo calls a provider (CONVENTIONS no-credits rule; FW/OPEN Q-V15-7). The owner runs these rows with a real key. Afterwards the parent records each result in the spec line named in the row (with its source) and in `docs/film-workflow/DECISIONS.md`, and prunes the manifest `unverified[]` entry. The cap is counted in provider tasks, not money. Origin: DL-32, PLAN PL-4 (PRE-RELEASE-S1, PG-6-1/PG-6-2, Q-5-7, 6.02p, S1.2 4k probe), PL-20.

## Setup (once)

```sh
export KINE_SPIKE_BYTEPLUS_API_KEY=...        # never printed
export KINE_SPIKE_OUT=<dir>                   # default: <main checkout>/.spike-out/
# only rows C-07 (asset library):
export KINE_SPIKE_BYTEPLUS_ACCESS_KEY=... KINE_SPIKE_BYTEPLUS_SECRET_KEY=...
```

After every spike row run `node spikes/byteplus/check-fixtures.ts`; it must print `clean`. Eyeball fixtures for raw IDs in free-text errors before committing (`docs/spikes/S1.md` § Deferred minors). The spend ledger (`$KINE_SPIKE_OUT/byteplus/spend-ledger.json`) caps S1 rows at 10 Seedance tasks and 10 Seedream images; rows C-03, C-08 and C-09 are outside the S1 allocation, so their `CAP`/`ALLOC` entries in `spikes/byteplus/lib.ts` are added at this run (slice-6 6.02p, DL-32). Order: C-10 first (C-06 and C-08 need its PNGs), C-02 before C-03.

## Checks

"Spec line" = where the parent writes the result. Spec line numbers drift: search the quoted text.

| ID | Fact to confirm | Confirms (manifest field / spec line) | Command or manual step | Max tasks | Env | Write result to |
|---|---|---|---|---|---|---|
| C-01 | `GET /models` lists `dreamina-seedance-2-5-260628` and `dola-seedream-5-5-261028`; create/get/list/delete round trip; queued→succeeded latency (480p/4 s); `last_frame_url` present and downloadable with `return_last_frame:true` (PG-6-1); expired-task delete behaviour | `seedance-2-5.ts` `status`, `latency`, `params.return_last_frame`; spec 05 §2 task endpoints table (`/contents/generations/tasks`), 06 §4 latency | `node spikes/byteplus/seedance.ts models && node spikes/byteplus/seedance.ts roundtrip && node spikes/byteplus/seedance.ts delete-probe` (S1.1) | 2 Seedance | API key | 05 §2 + 06 §3.1/§4, source "S1.1 live run <date>"; fill S1.1 NOT RUN rows |
| C-02 | Draft→final: finalize resend error class and code; `draft_task_id` field and expiry field names (`execution_expires_after`); draft 480p and final 1080p `succeeded`; draft ID validity 7 vs 14 d; `usage` draft vs final; V4 draft-first assumptions | `seedance-2-5.ts` `capabilities.draft.ttlDays`, `params.execution_expires_after`; spec 05 §2 "draft", 06 §3.1 draft row (14 d) | `node spikes/byteplus/seedance.ts draft-final` (resume `--resume-draft=<id>`) (S1.2) | 2 Seedance | API key | 05 §2 + 06 §3.1 draft rows; S1.2 NOT RUN rows |
| C-03 | 4k finalize from a draft accepted (Seedance 2.0 lists 4k) and `draft_task` must keep the draft's model | 06 §1 row 14 resolutions; `seedance-2-0.ts` | **Manual:** `draft-final` has no 4k option. After C-02, POST a finalize with `resolution:"4k"` on the C-02 draft (still valid, 14 d) to `/contents/generations/tasks`, model `dreamina-seedance-2-0-260128` with a 2.0 draft. If the draft was 2.5, make a 2.0 draft first and count it. Record status and error body. | 1 Seedance (2 if a 2.0 draft is needed) | API key | 06 §1 row 14 resolution cell; S1.2 4k line |
| C-04 | Reconcile: list items carry the fields `matchCandidates` needs; `duration` on a list item vs `-1` request; final reconcile table | spec 07 §6 reconcile (07-generation-tracker.md:145) | `node spikes/byteplus/reconcile.ts lost-submit && node spikes/byteplus/reconcile.ts evaluate-all` (S1.3; list calls only for evaluate-all) | 1 Seedance | API key | 07 reconcile section; paste table in `docs/spikes/S1.md` § S1.6 |
| C-05 | `seed` honoured on Seedance 2.x (SHA-256 of MP4, last frame, mean abs diff) | `seedance-2-5.ts` `capabilities.seed.supported` (stays `false` until proven); 06 §3.1 seed; 05 P-5 / M-1 | `node spikes/byteplus/seedance.ts seed-check` (resume `--resume=<id1>,<id2>`) (S1.4) | 2 Seedance | API key | 06 §3.1 `seed.supported`, 05 P-5 |
| C-06 | Trusted-output: a Seedream output as a Seedance `reference_image` accepted, `real_person_detected` (`Input*SensitiveContentDetected.PrivacyInformation`), or other (PL-1, G2-B) | spec 05 §8 option (c); slice-2 PL-1 switch table (DL-05 stays default until decided) | `node spikes/byteplus/assets.ts trusted-output` (needs `S1.7/A-1K.png` from C-10) (S1.6) | 1 Seedance | API key | 05 §8, 05 §7; verdict is a separate human decision (slice-2 "PL-1 switch" table) |
| C-07 | Asset library: signed call accepted; `ListAssetGroups` shape; `CreateAssetGroup`/`CreateAsset` from a Seedream URL → `Active`; `ProjectName` default/mismatch; rights-missing error body; `asset://` accepted by Seedance 2.5 | 05 §7 asset-library rows (05:336-337), slice-2 G2-C; V13-T01 identity refs | `node spikes/byteplus/assets.ts test-access && node spikes/byteplus/assets.ts register && node spikes/byteplus/assets.ts use` (S1.5). If `test-access` or `CreateAssetGroup` fails, keep the error body from `spikes/byteplus/fixtures/assets-*.json` as the "missing rights" evidence and stop. | 1 Seedance + 1 Seedream | API key, access key, secret key | 05 §7 control-plane bodies and error mapping; S1.5 outcome table |
| C-08 | Frame roles: data-URI `first_frame`; `first_frame`+`last_frame` with `ratio:'adaptive'`; whether `ratio:'16:9'` with a frame is enforced at create; AI-face frame (`PrivacyInformation`); `omni_reference_task_type` in frame mode (PG-6-2) | `seedance-2-5.ts` `unverified[]` frame entries; 05 §6 step 1 frames, SE-2; DL-34 | `node spikes/byteplus/frames.ts run` (6.02p; `--dry-run` shows bodies) | 3 Seedance (a 4xx-rejected submit is not counted) | API key | 05 §6 / 06 SE rules; `docs/spikes/S1-frames.md`; prune `seedance-2-5.ts` `unverified[]` |
| C-09 | Audio refs (Q-5-7): base64 audio data URI accepted; wav/mp3 ≤15 MB, 2–30 s (2.5); 2–15 s (2.0) | `seedance-2-5.ts` `refs.audio` values and audio `unverified[]`; 06 SE-6 | **Manual** (no spike): one 480p/4 s task with one 3 s wav as data URI `audio_url` role `reference_audio`, `generate_audio:false`; record accepted or the error code/message. Optional second probe with a 31 s clip is rejected at create and is not counted. | 1 Seedance | API key | 06 §3.1 Rules SE-6, 05 §6 audio |
| C-10 | Seedream matrix: 1K url dims; 2K `b64_json`; custom `1280x720` and `2560x1440` (sheet size, Q-2-17); `watermark:false` clean (set `watermarkVisible` in `manifest.json` by eye); 10 refs accepted, 11 rejected (`InvalidParameter*`); `usage` keys; latency; `response_format` url vs b64 | `seedream-5-5.ts` `params.size`, `params.output_format`, `params.watermark`, `capabilities.refs.requestMaxBytes`, `capabilities.refs.imageTransport`, `latency`; 06 §2.2; 07 §9 | `node spikes/byteplus/seedream.ts matrix` (resumable) (S1.7) | 4 Seedream (S1 allocation; 5 reserve) | API key | 06 §2.2 rows, 06 §4 "Sync image" latency; S1.7 outcome table |
| C-11 | Expired `content.video_url`: HTTP status or redirect after expiry (PL-20), to replace the refresh-on-403/404/410 heuristic (Q-1-94) | spec 07 / 05 refresh rule; `seedance-2-5.ts` `params.execution_expires_after` | **Manual, no new task:** keep the URL of the C-01 task A (set `execution_expires_after` short in C-02 if shorter is needed); after expiry `curl -sI <url>` and record status, `Location` and body. | 0 | none | 05 §2 URL-expiry line; PLAN PL-20 closed |
| C-12 | Kling: reference image transport (data URI vs URL), `@<name>` ref syntax and negative-prompt field accepted, prompt `maxChars` and recommended length (V7-T04, V13-T01) | `kling-3-0-omni.ts` `capabilities.refs.imageTransport`, `capabilities.refs.image`; `kling-4-0.ts` `capabilities.prompt.maxChars`; manifest `refSyntax`, negative mode, `recommendedChars` | **Manual** (no spike script): one `/omni-video/kling-4.0` task with 2 refs, `@name` tokens and a negative prompt; one over-length prompt rejected at create is not counted. | 1 Kling | Kling key (entered in the app vault or the owner's own curl) | 06 §3.2 Kling rows; 05 §7 transport table |
| C-13 | MiniMax: `Image n` ref syntax and subject reference accepted, `maxChars`, negative handling (V7-T04, V13-T01) | `minimax-h3.ts` `capabilities.prompt`, refs; `minimax-h3-max.ts` `capabilities.frames.lastOnly` | **Manual:** one `POST /v2/video_generation` task with 2 refs and `Image n` tokens, then read the 4xx body if any. | 1 MiniMax | MiniMax key | 06 §3.3 MiniMax rows |
| C-14 | OpenAI image: refs described in words (no `Image n`), `/images/edits` ref count and bytes, `xhigh`/`max` quality and `custom` size on 2.6 (V7-T04, V13-T01) | `gpt-image-2-6-sunburst.ts` `unverified[]`; `gpt-image-2-6-flare.ts` | **Manual:** one `/images/edits` call with 2 refs, `size:"2560x1440"`; one `quality:"max"` only if the first is accepted. | 1 OpenAI image (2 with the quality call) | OpenAI key | 06 §2.1 rows |
| C-15 | Gemini image: refs in words, ref count/bytes and `thinkingLevel` field path on `generateContent` (V7-T04, V13-T01) | `gemini-3-pro-image.ts` `unverified[]`; `gemini-3-1-flash-image.ts` (thinkingLevel path) | **Manual:** one `:generateContent` call with 2 inline refs and `thinkingLevel` set. | 1 Gemini image | Google key | 06 §2.3 rows |

## Task cap (sum of rows)

| Provider | Rows | Max tasks |
|---|---|---|
| Seedance | C-01 2 · C-02 2 · C-03 1 (2) · C-04 1 · C-05 2 · C-06 1 · C-07 1 · C-08 3 · C-09 1 | **14** (15 with the C-03 extra draft) |
| Seedream images | C-07 1 · C-10 4 | **5** |
| Kling | C-12 | 1 |
| MiniMax | C-13 | 1 |
| OpenAI image | C-14 | 1 (2 with the quality call) |
| Gemini image | C-15 | 1 |
| **Total** | | **23** (25 at most). Stop at the total: do not retry a failing row more than once. |

## Rows from earlier plans, accounted for

| Source row | Status |
|---|---|
| S1.1 NOT RUN | C-01 |
| S1.2 NOT RUN, 4k finalize probe | C-02, C-03 |
| S1.3 NOT RUN | C-04 |
| S1.4 NOT RUN | C-05 |
| S1.5 NOT RUN | C-07 |
| S1.6 trusted-output and evaluate-all | C-06, C-04 |
| S1.7 NOT RUN | C-10 |
| G2-A / G2-B / G2-C (slice 2) | C-10 / C-06 / C-07 |
| PG-6-1 | C-01 (`last_frame_url`) |
| PG-6-2 / 6.02p | C-08 |
| Q-5-7 audio probe | C-09 |
| PL-20 expired `video_url` | C-11 |
| S3.1–S3.5 NOT RUN (arm64/Windows ffmpeg, libvpx, `h264_mf`, `hevc_mf`, Resolve, notarization) | no longer needed here: they call no provider (local or CI builds). They stay in PL-11 and `docs/spikes/S3.md`. |
| V4 draft-first | C-02 (BytePlus draft). Other providers have no draft model in the manifests: nothing to check. |

## After the run

1. Owner sends the parent the per-row result (accepted / error code and message, observed values) and the `$KINE_SPIKE_OUT` fixture paths.
2. Parent writes each result to its spec line with the source "live check <date>", updates the manifest `unverified[]`, and appends a `DECISIONS.md` row.
3. A failed row is not retried beyond the cap above; the fact stays UNVERIFIED.
