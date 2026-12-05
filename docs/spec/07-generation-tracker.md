# 07 — Generation tracker

Lives in `core/src/tracker/`. Owns every attempt from `waiting` to `ready`/`failed`/`lost`. There is no job queue of its own: providers queue on their side; Kine adds a per-provider poller, a limiter, backoff and reconciliation (PRD "Generation status tracking"). Desktop apps have no public URL, so `callback_url` is never used; status is polled.

## 1. Components

```mermaid
flowchart LR
  Cmd[card.generate / attempt.retry] --> Sched[Scheduler<br/>script order + chain gate]
  Sched --> Lim[Limiter<br/>provider×model slots + RPM bucket]
  Lim --> Sub[Submitter<br/>idem_key persisted first]
  Sub -->|async providers| Poll[Poller per provider]
  Sub -->|sync providers| Dl
  Poll -->|succeeded| Dl[Downloader<br/>.part → sha256 → rename]
  Dl --> Media[Media queue<br/>ffprobe, proxy, poster, frames<br/>ffmpeg concurrency 2]
  Media --> Done[attempt ready]
  Sub -->|lost response| Rec[Reconciler<br/>unknown submits]
  Rec --> Poll
  Poll & Sub & Dl & Media --> Dirty[Dirty set]
  Dirty -->|every 250 ms| Flush[one DB tx + one frame]
  Conn[Connectivity monitor] -.pause/resume.-> Lim & Poll & Dl
```

| Component | Instances | State held in memory | Persisted |
|---|---|---|---|
| Scheduler | 1 per open project | ordered ready list | attempt.state, pause_reason |
| Limiter | 1 per provider×model (+ provider RPM bucket) | in-use slots, token bucket | `provider_settings.concurrency` |
| Submitter | stateless | — | job.idem_key, submit_started_at, provider_job_id |
| Poller | **1 per provider** (not per card) | timer wheel of job ids by `next_poll_at` | job.next_poll_at, provider_status, poll_count |
| Downloader | pool, max 4 concurrent per project | open streams | asset.state, bytes_done |
| Media queue | 1, ffmpeg concurrency 2 | queue | asset rows (proxy, poster, frame_sample) |
| Reconciler | 1 per provider | — | attempt/job updates |

## 2. Provider modes

| Provider | Mode | Status endpoint used | Batch? | Source |
|---|---|---|---|---|
| BytePlus Seedance | async | `GET /api/v3/contents/generations/tasks/{id}` (QPS 20); when > 8 jobs in flight: `GET …/tasks?filter.task_ids=a&filter.task_ids=b…&page_size=500` (QPS **1**) | list-by-ids | https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api · https://docs.byteplus.com/en/docs/modelark/list-video-generation-tasks-api · QPS: https://docs.byteplus.com/en/docs/modelark/video-generation-tutorial |
| Kling (new API) | async | `GET /tasks?task_ids=a,b,…` (batch, query calls use no concurrency) | yes | https://kling.ai/document-api/api/video/3-0-omni/video-omni · https://kling.ai/document-api/api/get-started/concurrency-rules |
| MiniMax H3 (V2) | async | `GET /v2/query/video_generation/{task_id}`; list `GET /v2/query/video_generation?filter.task_ids=…` (max page_size **UNVERIFIED**, use 20) | list-by-ids | https://platform.minimax.io/docs/api-reference/video-generation-v2-query · https://platform.minimax.io/docs/api-reference/video-generation-v2-list |
| BytePlus Seedream | sync | — (response holds `data[]`) | — | https://docs.byteplus.com/en/docs/modelark/image-generation-api |
| OpenAI GPT Image | sync | — (`b64_json`; up to ~2 min) | — | https://developers.openai.com/api/docs/guides/image-generation |
| Google Gemini image | sync | — (`generateContent`) | — | https://aistudio.google.com/api-reference/generate-content |
| BytePlus asset library (identity) | async | `GetAsset` until `Active` (100 QPS) | — | https://docs.byteplus.com/en/docs/modelark/get-asset-api |
| Kling elements (identity) | async | `GET /v1/general/advanced-custom-elements/{id}` | — | https://kling.ai/document-api/api/video/3-0-omni/elements.md |

Sync jobs: request runs in-process under the limiter with a 180 s client timeout (OpenAI documents up to 2 min). A `job` row still exists (`mode='sync'`) so crash recovery and provenance are uniform.

## 3. Adaptive poll interval

`expected` = expected generation time for (model, resolution, duration bucket): starts from manifest `latency.p50Sec`, then replaced by local EWMA (α = 0.3) of observed `submitted_at → provider succeeded`, stored in `app.db` `settings` under key `tracker.latencyEwma` (one JSON map per model × bucket; app.db has no `kv` table, 02 §4). Duration buckets: ≤5 s, ≤10 s, ≤15 s, >15 s.

| Phase (elapsed since `submitted_at`) | Interval |
|---|---|
| provider status `queued` | 20 s |
| < 50 % of expected | 30 s |
| 50–90 % | 10 s |
| > 90 % | 4 s |
| > 150 % (overdue) | 15 s |
| > `execution_expires_after` / provider max | stop polling → provider reports `expired` on next check, else `failed:timeout` |

| Rule | Decision |
|---|---|
| Jitter | ±10 % on every interval |
| Budget | Per-provider token bucket on status calls, from the provider's registered poll settings (`PollSettings`, `core/src/providers/adapters.ts`; a provider without settings polls one GET per id at 1 QPS): BytePlus GET 10 QPS (half of documented 20), list 1 QPS; Kling batch ≤ 2 QPS; MiniMax ≤ 2 QPS. If the wheel is behind budget, nearest-due jobs first. |
| Batching | Each poller tick collects all jobs due in the next 1 s into one batch call (provider-specific batch size: Kling 50 ids, BytePlus list 500, MiniMax 20). |
| Stop | On terminal provider status the job is removed from the wheel, `terminal=1`, timers cleared. |
| Offline | Wheel frozen (no calls); `next_poll_at` untouched; on resume, every job is due immediately (staggered over 2 s). |
| Provider paused (quota, key) | Pauses that provider's **new submits** only (`pause_reason='provider_paused'`; the pause set is derived from, and persisted through, the credential status, so it survives a restart). Polls and downloads of jobs already running continue; other providers are unaffected. `provider.resume` re-tests the key and, when valid, releases that provider's waiting attempts to the scheduler in script order; it queues nothing new. |
| Window closed | Polling continues (DL-18). System sleep: `powerMonitor` `suspend` freezes, `resume` = treat as reconnect. |

## 4. Coalesced updates

| Step | Detail |
|---|---|
| Collect | Every state change from tracker components writes into an in-memory dirty map `entityId → patch` (last write wins per field). |
| Flush | Every 250 ms (only if dirty): one SQLite transaction applying all patches + inserting events; then one `frame` per stream ([03](03-api-contract.md#2-events)). |
| Progress | Download bytes → volatile `download.progress` events (seq 0), max 1 per asset per 500 ms, never persisted. |
| Elapsed time | Never sent; renderer computes from `submitted_at`. |
| Crash safety | State transitions that must not be lost before network side effects (`submitting` + `idem_key`) are **written synchronously**, not via the dirty map. |

## 5. Concurrency limiter

Slots per provider × model; plus a provider-level RPM token bucket for creates.

| Provider / model | Default slots | Max user can set | Creation rate | Notes / source |
|---|---|---|---|---|
| Seedance 2.x (all) | account tier: Individual **3**, Enterprise **10** (user picks tier in Settings) | tier value | RPM 180 / 600 | Over concurrency, BytePlus **queues** rather than rejects, but has a queued-task cap (number UNVERIFIED; `QuotaExceeded` message) → Kine never exceeds slots. https://docs.byteplus.com/en/docs/modelark/model-list · https://docs.byteplus.com/en/docs/modelark/video-generation-tutorial |
| Seedance 2.5 @ 4K | **1** | 1 | 15 RPM | Model list row for `dreamina-seedance-2-5-260628` (Individual 180 RPM / 3, Enterprise 600 / 10; 4K 15 RPM / 1), https://docs.byteplus.com/docs/en/modelark/model-list.md, docs 2026-11-28 (`docs/research/2026-11-28/Q-1-5.md`). The 2.0 @ 4K scope is UNVERIFIED (re-check at slice 9 GATE-R). |
| Seedream (all) | 4 (UNVERIFIED: not backed by the 5.x pages, `docs/research/2026-11-28/Q-2-24.md`) | 16 | 500 images/min ("Max IPM of 500") | https://docs.byteplus.com/en/docs/modelark/model-list ; account dependence UNVERIFIED → `dependsOnAccount: true` |
| Kling (all) | 3 | user-set (depends on resource pack) | — (no QPS limit) | On `1303` the slot count for that model is lowered by 1 (min 1) for the session and the attempt goes back to `waiting` with backoff. https://kling.ai/document-api/api/get-started/concurrency-rules |
| MiniMax H3 family | 10 | 30 (in-flight cap) | 300 RPM | https://platform.minimax.io/docs/guides/rate-limits |
| OpenAI images | 3 | tier IPM-derived | IPM per tier (e.g. Build 20) | https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst |
| Gemini images | 3 | user-set | not published per model (UNVERIFIED) | https://aistudio.google.com/docs/rate-limits |

Concurrency settings are per **(provider, family)** (`provider_settings`, 02 §4): BytePlus has separate `seedance` and `seedream` rows, so DL-08's documented maximum holds for each family.

A slot is held from `submitting` until the provider reports terminal (or sync response returns). Download/media work does not hold a slot.

## 6. Scheduling order

1. Candidates: attempts in `waiting` whose causes are clear (online, provider not paused, disk ok, chain gate open).
2. Order: scene `order_key` → shot `order_key` → card kind (`keyframe_start`, `keyframe_end`, `shot_video`) → take created_at. Sheet cards (no scene) come before all shots.
3. A chained shot's cards stay `waiting` with `pause_reason='blocked_chain'` until the previous shot is approved ([04](04-state-machines.md#8-chaining-dl-09-strict)).
4. Pre-flight rules run immediately before `submitting` (cheap, sync); failure → `failed` with `preflight_failed`, no money spent.
5. Independent cards run in parallel up to the limiter.

## 7. Backoff and auto-retry

| Rule | Decision |
|---|---|
| Formula | Full jitter: `delay = random(0, min(60 s, 2 s × 2^n))`, n = auto-retry index |
| Retry-After | If the provider sends `Retry-After` (or Kling/MiniMax rate-limit hints), use `max(header, formula)` |
| Rate limited (`rate_limited`) | Not counted against the 3 auto retries; attempt returns to `waiting` with `next_retry_at`; unlimited while rate-limited, capped at 60 s each |
| Transient (`timeout` before send, `provider_overloaded` with a definitive response, poll-time `provider_error`) | ≤ 3 auto retries (new attempt rows, `trigger='auto_retry'`), then `failed`. A **create** that got a 5xx or a 2xx without an id is `unknown`, not retried (DL-29). |
| Never auto-retried | content, auth, quota, invalid_request, submit_unconfirmed, preflight ([09](09-offline-errors.md#error-taxonomy)) |

## 8. Idempotent submit

```mermaid
sequenceDiagram
  participant T as Tracker
  participant DB as project.db
  participant P as Provider
  T->>DB: sync tx: attempt=submitting, job{idem_key=ULID, submit_started_at}
  T->>P: POST create (Kling: options.external_task_id=idem_key)
  alt response 2xx with id
    T->>DB: job.provider_job_id, attempt=generating
  else failed BEFORE request bytes sent (ENOTFOUND, ECONNREFUSED, EAI_AGAIN, offline gate)
    T->>DB: attempt=waiting (safe: provider never saw it)
  else failed AFTER send (timeout, ECONNRESET, socket hang up, any 5xx, 2xx without task id, app crash)
    T->>DB: attempt=unknown, error submit_unconfirmed
    T->>T: Reconciler
  else definitive 4xx with provider error
    T->>DB: attempt=failed (classified; no task, not billed)
  end
```

Rule (DL-29, human decision 2026-11-28): a create call is **never auto-retried** after the request may have reached the provider; `unknown` is resolved only by the reconciler or the user. Which undici errors mean "not sent" is not stated in the undici docs (`docs/research/2026-11-28/Q-1-15-Q-1-16.md`: only `ConnectTimeoutError` clearly precedes request bytes) → contract test in the submitter (slice 1), default "maybe sent".

Detection of "sent": undici request lifecycle — a connection error raised before the request body is written (connect phase) is "not sent"; anything after the socket wrote the request is "maybe sent".

## Unknown submits

Never resubmitted blindly (PRD: avoid paying twice).

| Provider | Reconcile method | Auto-match rule | Source |
|---|---|---|---|
| Kling | `GET /tasks?external_task_ids=<idem_key>` — exact | Found → match. Not found after 2 checks 30 s apart → safe to resubmit automatically (task never created). Duplicate-ID behaviour on resubmit is UNVERIFIED, so the same `idem_key` is reused on resubmit. | https://kling.ai/document-api/api/video/3-0-omni/video-omni |
| BytePlus Seedance | `GET …/tasks?filter.model=<model>&page_size=100` (QPS 1), filter items by `created_at ∈ [submit_started_at − 5 s, submit_started_at + 120 s]`, and by `resolution`, `ratio`, `duration`, `draft` equal to the request | Exactly one candidate **not already claimed** by another job row → match. 0 → ask. >1 → ask with candidates list. No client reference field exists. | https://docs.byteplus.com/en/docs/modelark/list-video-generation-tasks-api |
| MiniMax H3 | `GET /v2/query/video_generation?filter.model=…` (last 7 days), same time-window + params heuristic | Same as BytePlus | https://platform.minimax.io/docs/api-reference/video-generation-v2-list |
| Seedream, OpenAI, Gemini (sync) | Not possible (no job id, no list) | Always ask | — |

Facts for the BytePlus row (docs 2026-11-27, not exercised; https://docs.byteplus.com/docs/en/modelark/list-video-generation-tasks-api.md · https://docs.byteplus.com/docs/en/modelark/get-video-generation-task-api.md · `docs/research/2026-11-27/Q-S-4.md` §2, §3): the list has **no time filter** and no client-reference field, so the `created_at` window is applied client-side after paging (`page_num`, `page_size` ≤500); items carry `created_at` (unix seconds), `resolution`, `ratio`, `duration` (`frames` on 1.0), `draft`, `draft_task_id`, `seed`, `usage`, `status`, `error`; plain task IDs and draft IDs created before 2026-10-28 10:00 (UTC+8) are valid 7 days, newer draft IDs 14 days, so a submit older than that cannot be reconciled from the list. The heuristic was implemented and unit-tested in `spikes/byteplus/reconcile.ts` (S1.3; synthetic items only, live run NOT RUN).

User prompt (`attempt.confirmUnknown`): shows submit time, params, candidates (thumbnail when the candidate already succeeded). Actions: **Match** (pick candidate) · **Resubmit** (new attempt; warns "may be charged twice") · **Abandon** (`failed`).

## 9. Downloads

| Step | Decision |
|---|---|
| Destination | Final rel path decided at take creation ([10](10-storage-media.md#3-naming)); download writes `<path>.part` |
| Stream | undici stream → hash (sha256) incrementally → write; volatile progress events |
| Verify | bytes written == `Content-Length` (when present) and > 0; ffprobe opens the file (video/image) |
| Commit | `fsync(file)` → `rename(.part → final)` → `fsync(dir)` → asset `ready` |
| Resume | If `.part` exists and server returned `Accept-Ranges: bytes`, send `Range: bytes=<size>-`; on 200 instead of 206, restart from 0. Hash recomputed over the existing part first. |
| Retries | `download_failed` auto-retried with backoff (up to 5) while the URL is valid; provider job id always kept |
| Fresh URL | Before each retry after a failure, re-query status for a fresh URL (MiniMax URLs are time-limited, TTL UNVERIFIED) |
| Expiry → lost | BytePlus `video_url` valid **24 h**, Seedance 2.5 URLs max **100 downloads** (Kine caps itself at 10 tries per URL); Kling results kept **30 days**; MiniMax re-query until task falls out of the 7-day window. Expired → attempt `lost`, take offers Regenerate. https://docs.byteplus.com/en/docs/modelark/get-video-generation-task-api · https://kling.ai/document-api/api/video/3-0-omni/video-omni · https://platform.minimax.io/docs/api-reference/video-generation-v2-query |
| Sync images | `b64_json` decoded straight to `.part` → same commit path; Seedream uses `response_format=url` (06 default; ruling 2026-11-28, also what the owner's production integration sends, observed 2026-11-28) and downloads the URL (valid 24 h) through the same atomic path |
| Seedance last frame | Optional, UNVERIFIED (not used in the owner's production integration, observed 2026-11-28): when `return_last_frame` was requested, `content.last_frame_url` may be downloaded as asset role `keyframe` (24 h validity). V1 primary path is ffmpeg capture (04 §8). |
| URLs | Kept in memory only (never DB, events or logs) |

## 10. Post-download media pipeline

Bounded queue, ffmpeg concurrency 2 (configurable 1–4), lower OS priority (`nice` on mac; `BELOW_NORMAL` on Windows).

| Job | When | Output (asset role) |
|---|---|---|
| ffprobe | every download/import | fills asset mime/codec/dims/duration/fps |
| proxy | video originals | `proxy` ([10](10-storage-media.md#5-proxies-posters-frames)) |
| poster | video | `poster` JPEG |
| frame samples | drafts when review enabled (DL-10) or user presses Review | 4 × `frame_sample` |
| thumbnail | images | 512 px JPEG (`poster` role) |

Attempt becomes `ready` when the original is committed; proxy/poster arrive later as `asset.updated` (card shows a placeholder until then).

## 11. Resume after restart

| Persisted | Boot action |
|---|---|
| attempt `waiting`/`paused` | re-evaluate causes; schedule in script order |
| attempt `submitting`, job without `provider_job_id` | → `unknown`, run reconciler |
| attempt `generating` | put job on the wheel, due now |
| attempt `downloading` | inspect `.part`; resume (Range) or re-query URL |
| attempt `unknown` | reconcile again |
| asset `ready` but proxy missing | enqueue media job |
| job `terminal=1` | ignored |

## 12. Memory and leak rules

- One timer per poller (timer wheel), never per job. No `setInterval` per card.
- Every listener/AbortController registered for a job is removed when the job turns terminal or the project closes.
- Responses are streamed; never buffer whole videos. b64 images decoded in chunks.
- Raw provider responses are dropped after normalization (only `provider_status`, error code/message kept).
- Project close: abort in-flight downloads (keep `.part`), stop pollers; jobs stay persisted.
- Soak test: 8 h with 100 jobs in flight, engine RSS growth < 50 MB ([14](14-testing.md)).

## Open items

| # | Item |
|---|---|
| T-1 | BytePlus queued-task cap value (UNVERIFIED) — measure in spike S1. S1 NOT RUN 2026-11-27 (DL-26, PL-4); none of tasks S1.1–S1.7 (`docs/plans/slice-S.md`) tests the queued-task cap. |
| T-2 | MiniMax list max `page_size` and result URL TTL (UNVERIFIED). |
| T-3 | Kling behaviour when resubmitting an existing `external_task_id` (UNVERIFIED) — contract test in slice 9. |
| T-4 | Initial `latency.p50Sec` per model — seed from spikes, refined by EWMA. S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/seedance.ts roundtrip` and `node spikes/byteplus/seedream.ts matrix`. |
| T-5 | Whether BytePlus list items expose enough params (`resolution`, `ratio`, `duration`, `draft`) for reconcile matching — verify in S1. Documented: yes, all four fields are listed on list items (docs 2026-11-27, not exercised, `docs/research/2026-11-27/Q-S-4.md` §3); live item shape UNVERIFIED, S1 NOT RUN 2026-11-27 (DL-26, PL-4): run `node spikes/byteplus/reconcile.ts lost-submit && node spikes/byteplus/reconcile.ts evaluate-all`. |
