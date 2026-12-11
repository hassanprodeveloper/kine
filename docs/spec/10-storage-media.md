# 10 — Storage & media

## 1. Folder layout

`<ProjectsRoot>` is the fixed films root (DL-95): `<userData>/films` on macOS and Linux, `%LOCALAPPDATA%\Kine\films` on Windows, `<KINE_USER_DATA>/films` in tests; userData is `<appData>/Kine`. It is not user-chosen.

```
<ProjectsRoot>/<project-slug>/
  project.db                      source of truth (paths relative to this folder)
  project.db.bak-v<N>             pre-migration backups (last 2)
  .kine/
    lock                          open lock (§9)
  context/
    film.md                       film context (Claude + user)
    guide.md                      film guide (DL-97; user-owned, sent with every film step)
    guide-history/                001.md, 002.md … (guide_rev)
    history/                      001.md, 002.md … (film_context_rev)
    runs/<llmRunId>/              prompt.md, system-append.md, output.json, stderr.log (no secrets)
  script/                         v001.md, v002.md
  skills/<skill-name>/SKILL.md    project-scope skills (+ .history/)
  sheets/
    characters/<subject>/<look>/  sheet_v01.png, voice_ref_v01.wav
    props/<subject>/<look>/       sheet_v01.png
    locations/<subject>/<look>/   sheet_v01.png
  scenes/S012_<slug>/
    SH03/keyframes/               start_v01.png, end_v01.png, frames/ (review samples)
    SH03/takes/                   T02_draft_480p_seedance-2-5.mp4 (+ .json sidecar)
    SH03/review/<takeId>/         contact.jpg, strip_01.jpg … strip_04.jpg (take.runQc, DL-117)
  audio/
    voices/<character>/
    dialogue/S012/
  deliverable/                    manifest.json, CREDITS.md (credits.writeManifest, §7)
  imports/                        imported originals not tied to a card yet
  proxies/                        regenerable (safe to delete)
    <assetId>.mp4, <assetId>.jpg
  tmp/export-<jobId>/             export render before delivery to the chosen folder (DL-101)
  tmp/                            .part files, scratch; cleaned on open
```

App-level, outside every project folder: `<userData>/models/transcribe/<modelId>/<revision>/` holds the local transcription model files (E8-T01b; shared by every film, re-downloadable, removed by `transcribe.removeModel`; `.part` files exist only while a download runs).

| Rule | Decision |
|---|---|
| Folders named once | Created at entity creation from slug/number; renames and reorders never move files (PRD). |
| Paths in DB | Always relative to project root, forward slashes; resolved by `storage/paths.ts`. |
| Portability | A project folder is complete: imports are copied in; nothing references outside the root. |
| Proxies/posters/frames | Under `proxies/` (flat, by asset id) except review frames, which sit next to the shot (`keyframes/frames/`). |

## 2. Slugs

| Rule | Decision |
|---|---|
| Charset | ASCII lowercase `a-z0-9-`; transliterate (NFKD + strip diacritics), other chars → `-`, collapse repeats, trim `-` |
| Length | max 40 chars; empty → `untitled` |
| Reserved | Windows reserved names (`con`, `prn`, `aux`, `nul`, `com1`–`com9`, `lpt1`–`lpt9`) get suffix `-x` |
| Collisions | append `-2`, `-3` within the same parent |
| Path length | full absolute path must stay < 200 chars (Windows MAX_PATH margin); if the projects root is too deep, project creation warns and shortens slugs |
| Case | Unique case-insensitively (macOS/Windows default FS) |

## 3. Naming

| Asset | Pattern | Example |
|---|---|---|
| Script version | `script/v{NNN}.md` | `script/v002.md` |
| Sheet | `sheets/{kind}s/{subject}/{look}/sheet_v{NN}.{ext}` | `sheets/characters/ali/jacket/sheet_v03.png` |
| Voice ref | `…/{look}/voice_ref_v{NN}.wav` — every input (recording, wav, mp3, m4a) converted to WAV `-c:a pcm_s16le -ar 48000`, original not kept (ruling 2026-11-28) | `voice_ref_v01.wav` |
| Keyframe | `scenes/S{NNN}_{slug}/SH{NN}/keyframes/{start\|end}_v{NN}.png` | `start_v02.png` |
| Captured last frame | `scenes/S{NNN}_{slug}/SH{NN}/keyframes/last_T{NN}.{jpg\|png}` beside the **source** shot, original bytes (provider JPEG or ffmpeg PNG), referenced by asset id wherever reused (ruling 2026-11-28) | `last_T02.jpg` |
| Take | `…/SH{NN}/takes/T{NN}_{draft\|final\|std}_{res}_{model-short}.{ext}` | `T02_draft_480p_seedance-2-5.mp4` |
| Sidecar | same basename + `.json` | `T02_draft_480p_seedance-2-5.json` |
| Proxy / poster | `proxies/{assetId}.mp4` / `.jpg` | |
| Waveform summary | `proxies/waveforms/{assetId}.json` (E5-T03a, regenerable, counts as proxies) | |
| Export clip | `S{scene}_SH{shot}_T{take}.{mp4\|mov}` (current order numbers, zero-padded 3/2/2) | `S012_SH03_T02.mov` |

`model-short` = manifest `shortName` (e.g. `seedance-2-5`, `kling-3-0-omni`). Numbers in folder names are fixed at creation; export numbers use current order. Scene folder numbers are never reused (`kv` `scene.folderHighWater`, also checked against `scenes/` on disk).

## 4. Atomic writes & downloads

| Kind | Method |
|---|---|
| Text (film.md, script, SKILL.md, sidecar, lock) | write `tmp/<name>.<rand>` → `fsync` → `rename` over target → `fsync(dir)` |
| Downloads | `.part` → hash/size verify → `fsync` → `rename` ([07](07-generation-tracker.md#9-downloads)) |
| Imports | copy to `.part` in the destination folder (same volume) → verify size + sha256 → rename |
| ffmpeg outputs | ffmpeg writes `<target>.tmp.<ext>` → ffprobe check → rename |
| Startup | delete `tmp/*` and stray `*.part` with no in-flight attempt |

## 5. Proxies, posters, frames

Bundled ffmpeg is an **LGPL** build ([§8](#8-ffmpeg-build--licensing)) — no libx264/libx265.

| Output | Settings | Encoder |
|---|---|---|
| Video proxy | long edge 1280 px (960 if source ≤ 720p), source fps, ~3 Mbps, AAC 128 kbps stereo, `-movflags +faststart`, MP4 | `h264_videotoolbox` (macOS) / `h264_mf` (Windows) |
| Proxy fallback | **DL-31 (human decision 2026-11-28):** when no hardware H.264 encoder is available or it fails, Kine makes a **VP9 WebM proxy** (`-c:v libvpx-vp9 -b:v 3M -deadline realtime -cpu-used 8 -row-mt 1`, audio `libopus` else native `opus -strict -2`, 128k stereo) **only if** the shipped ffmpeg lists `libvpx-vp9` (BtbN win64 and the CI mac builds do; measured 2.0–2.1× realtime on `windows-latest`, GATE-WIN-MEDIA run 46066541157, Q-1-68); otherwise **no proxy** and the original plays (Q-1-104). No separate libvpx build work beyond `build-mac.sh` (revisit for ProRes imports in slice 4). Former text: when HW encoder missing/fails: VP9 WebM via `libvpx-vp9` (BSD-licensed lib) — availability in our build **UNVERIFIED**: the local macOS x64 build has no libvpx (no `pkg-config`), so `libvpx-vp9` was NOT RUN; the CI `mac-*` jobs build libvpx v1.17.0 but have not run (NOT RUN). Evidence: [S3.1](../spikes/S3.md#s31-lgpl-ffmpeg-builds), [S3.2](../spikes/S3.md#s32-prores-mov-to-h264-proxy-hardware-encoder) | `libvpx-vp9` |
| Poster | JPEG, frame at 1.0 s (or 0 if shorter), 640 px long edge, q≈4 | `mjpeg` |
| Image thumbnail | JPEG 512 px long edge | `mjpeg` |
| Review frame samples | 4 JPEGs at 10/35/65/90 % of duration, 1024 px long edge | `mjpeg` |
| Last frame (chaining fallback) | PNG of last decodable frame (`-sseof -0.1 -update 1`) | `png` |

**Media checks (DL-117).** `take.runQc` (free, ffmpeg only, `shot_video` takes, on demand) writes into `scenes/S…/SH…/review/<takeId>/`: `contact.jpg` (12 frames in a 4 × 3 grid, 320 px cells, JPEG; `packages/core/src/qc/sheet.ts`) and up to 4 action strips `strip_NN.jpg` (5 frames 0.2 s apart centred on each key moment: cut boundaries from `shot_cut` first, then the starts of timed findings; none → the middle). Each file is an `asset` row with role `frame_sample`, origin `derived` and `parent_asset_id` = the take's output asset, so the renderer shows it by `app-media://<id>`. Checks (`packages/core/src/qc/checks.ts`), thresholds universal data in `packages/core/src/qc/thresholds.ts`, no per-type override in V9:

| Check | Severity | Fails when |
|---|---|---|
| `black_frames` | error | black ≥ 0.5 s at pixel threshold 0.10 |
| `duration_mismatch` | error | \|probed duration − `shot.duration_sec`\| > 0.5 s |
| `loudness_off` | warn | integrated loudness outside −16 LUFS ± 3 LU (only with an audio stream) |
| `silence_gap` | warn | ≥ 1.0 s below −50 dB inside the take (only with an audio stream) |

Findings are stored in `take.review_json.qc` ([02](02-domain-model.md)); they are not `issue` rows. The ffmpeg filters (`blackdetect`, `silencedetect`, `ebur128`) and their log formats are pinned against a real binary by `packages/core/src/qc/checks.ffmpeg.test.ts` (skipped when ffmpeg or ffprobe is absent).

Measured 2026-11-27 (macOS 26.7.1 Intel x86_64, FFmpeg 9.1 LGPL build, `h264_videotoolbox`, 1 min ProRes 422 HQ 1080p24 source, 3 runs): 8.2 to 9.5 s wall, 6.3 to 7.4x realtime, output 1280x720 H.264+AAC, 3144 kbps, `moov` before `mdat` (faststart OK). The build used `--disable-x86asm`, so ProRes decode and scaling were software and may be slower than a normal build. Windows `h264_mf`: NOT RUN (no Windows machine). Source: [S3.2](../spikes/S3.md#s32-prores-mov-to-h264-proxy-hardware-encoder).

Spawn rules: `spawn(ffmpegPath, argsArray, {shell:false})` only; inputs/outputs validated to be inside the project root; `-nostdin -hide_banner -loglevel error -progress pipe:1` for progress; kill on project close. Exception: the render-path encode (§7) runs without `-nostdin` because stdin is its frame pipe.

## 6. Import (MOV / ProRes / MP4 / images)

| Step | Detail |
|---|---|
| Accept | `.mov` (ProRes, H.264, H.265), `.mp4`, `.png`, `.jpg`, `.webp`, audio `.wav/.mp3/.m4a` (voice refs) |
| Copy | original copied untouched into target folder (`imports/` or card folder); never re-encoded. Editor audio imports (`.mp3/.wav/.m4a/.aac/.ogg/.flac`, E5-T04b) land under `imports/<assetId>.<ext>` and need a probed duration |
| Probe | ffprobe → codec, dims, fps, duration, audio; reject undecodable |
| Derive | proxy + poster (ProRes decode is native in libavcodec) |
| Target | as reference (look/shot), or as a take on a card (`origin='imported'`) |

## 7. Export

| Format | Settings | Encoder |
|---|---|---|
| MP4 H.264 | source res, high bitrate (VBR ~20 Mbps @1080p, scaled), AAC 320k | `h264_videotoolbox` / `h264_mf` |
| MP4 H.265 | same, `-tag:v hvc1` | `hevc_videotoolbox` / `hevc_mf` |
| MOV ProRes 422 | `prores_ks -profile:v 2`, PCM s16le 48 kHz | `prores_ks` |
| MOV ProRes 422 HQ | `prores_ks -profile:v 3`, PCM | `prores_ks` |
| Passthrough | if selected take already matches target codec/container → stream copy |
| Availability | H.264/H.265 are "not available on this computer" where the OS encoder is missing (`checkEncoders` test-encodes 1 frame; no GPL software fallback, PL-18) |

| Item | Decision |
|---|---|
| Scope | selected takes of: project, scene(s), or explicit selection |
| Names | `S{scene}_SH{shot}_T{take}` ([§3](#3-naming)) |
| Timeline (editor) | Fast path (A-E4-3, `media/editor-export.ts`), for a cut-only timeline (`planEditorExport`): each main-track video segment is cut with `-ss`/`-t` before `-i`, encoded with the `exportArgs` settings for the chosen format and letterboxed to the first segment's size, then the segments are joined with the concat demuxer (`-f concat -safe 0 -c copy`, `+faststart` for mp4). Shortcut: when every segment is untrimmed, passes `canPassthrough` and shares size, fps and audio, the sources are joined by stream copy with no encode. ProRes never passes through. Output `<project name>.<mp4\|mov>` in `<film-slug>_edit_<timestamp>/`; no sidecars. |
| Timeline (editor), render path | Anything the fast path cannot cut (overlays, audio tracks, images, text, gaps, muted) is drawn by the editor window and encoded by main (A-E4-4, A-E4-5). Output fps = the project `timelineFps`; height = the probed height of the first main `video` (even, rounded down; 1080 when there is none), width = `round(height × aspect)` (`settings.aspect`, default 16:9), even. Frames arrive as `rgba` `rawvideo` on stdin (`-f rawvideo -pix_fmt rgba -s WxH -r fps -i pipe:0`, at most 2 in flight) with `tmp/export-<id>/audio.pcm` (`s16le`, 48 kHz, stereo) as the second input; the encoder and audio settings are those of `exportArgs` for the format (`editorRenderArgs`), then `-shortest`. The renderer half is `apps/desktop/src/renderer/editor/export/` (`run-render.ts` drives `audio.ts` then `video.ts`) and draws what the preview draws: it calls the shared renderer `apps/desktop/src/renderer/editor/render/` (`buildRenderScene`, `drawFrame`), the same module the preview uses, reads sources at `?v=original`, and holds at most one frame buffer. Main spawns ffmpeg with `-hide_banner -loglevel error -progress pipe:1` and without `-nostdin`, because stdin is the frame pipe (the §5 `-nostdin` rule has this one exception). Afterwards the engine probes the output: a duration more than one frame off the plan fails the job `internal` "Rendered file is shorter than the timeline"; otherwise `audio.pcm` is deleted and the file is delivered like the fast path's. |
| Timeline | **EDL** (CMX3600, one video track, NDF at `ProjectSettings.timelineFps` 24\|25\|30; header `TITLE:` + `FCM: NON-DROP FRAME`; reel = 8-char compact `S`+scene(3)+shot(2)+take(2), e.g. `S0120302`, because "The CMX EDL format limits the length of the tape name to eight characters" (Autodesk, https://download.autodesk.com/us/systemdocs/help/2011/smoke/files/WS1a9193826455f5ff1dbc2985116285e2cb47541.htm); each event followed by `* FROM CLIP NAME: <clip file>`; scenes as `* LOC: <tc> YELLOW <scene>`; record start `01:00:00:00`; split into several files above 999 events; event-line layout per the OpenTimelineIO CMX3600 writer (third-party reference); `docs/research/2026-11-28/Q-4-5.md`) and **FCPXML 1.10** (the only version with a published DTD, https://developer.apple.com/documentation/professional-video-applications/document-type-definition; FCP 13.0 writes 1.15, https://support.apple.com/102825; Resolve's supported versions UNVERIFIED) with relative `media-rep src="./<clip>"` (relative URLs documented for FCP), `frameDuration` `1/<fps>s`, scene markers inside each scene's first `asset-clip` (`docs/research/2026-11-28/Q-4-6.md`). Resolve/Premiere/FCP import is a manual checklist at slice-4 verification. Timeline jobs copy each take with an `.mp4` name whatever its container (A-V16-T08-1; `TIMELINE_CLIP_FORMAT` in `packages/core/src/media/export-runner.ts`). |
| Sidecars | A clips export also writes `<film>.srt` (only when a cut has dialogue), `<film>_cues.csv` (cuts, subtitles, sound cues, silences on the V12-T03 timeline clock) and `<film>_credits.txt` (V12-T06 ledger: name, source, licence) beside the video; `params_json.sidecars: false` turns them off; EDL/FCPXML jobs write none. Code: `export/subtitles.ts`, `export/cue-list.ts`, `export/credits-text.ts`. |
| Deliverable manifest | `credits.writeManifest` (03) writes `deliverable/manifest.json` (`{version 1, film, writtenAt, entries[{kind, name, source, licence, ownership, cleared, note, usedBy}], flags}` from `readCreditsLedger`; `usedBy` = take labels for models) and `deliverable/CREDITS.md` in the project folder; refreshed after every delivered clips export (`refreshManifest` in `createExportRunner`; a failed refresh never fails the export); a null source or licence prints "not recorded". Both files are written atomically. No table, no UI yet. Code: `buildDeliverableManifest`, `writeCreditsMarkdown`, `writeDeliverableManifest` in `packages/core/src/export/credits.ts`. |
| Progress | `export_job` rows + volatile `export.progress`; background, cancellable; renders scene by scene |
| Location | A folder the user picks (DL-101): render into `tmp/export-<jobId>/`, deliver to `<destination>/<film-slug>_<scope>_<timestamp>/` (`.part`, rename or EXDEV copy, `-2` on collision, free space checked first); the dialog remembers the last folder (default the OS Videos folder) and offers **Reveal** after the job. Replaces DL-35. |

## 8. ffmpeg build & licensing

| Fact | Source |
|---|---|
| LGPL build: no `--enable-gpl`, no `--enable-nonfree`; ship source + configure flags; attribute in About; dynamic linking | https://ffmpeg.org/legal.html |
| x264/x265 are GPL-only → not in our build | https://github.com/FFmpeg/FFmpeg/blob/master/configure |
| `prores_ks` is native LGPL code, available in LGPL builds | https://github.com/FFmpeg/FFmpeg/blob/master/libavcodec/proresenc_kostya.c |
| `h264/hevc_videotoolbox` and `h264/hevc_mf` depend on OS frameworks, not gpl-gated | https://github.com/FFmpeg/FFmpeg/blob/master/configure |
| Windows: BtbN `lgpl-shared` builds (win64) | https://github.com/BtbN/FFmpeg-Builds |
| macOS: no official/known LGPL arm64 binary (evermeet.cx is GPL, Intel) → **build in CI** (arm64 + x64), cached by version | https://ffmpeg.org/download.html · https://evermeet.cx/ffmpeg/ |
| Shipping the ffmpeg CLI as a separate executable and spawning it | legal reading UNVERIFIED (commonly accepted); a spike cannot decide it, stays open as S-3 |
| Pinned macOS build inputs (2026-11-27): FFmpeg 9.1 (`https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz`, SHA-256 `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433`) and libvpx v1.17.0 (`https://github.com/webmproject/libvpx/archive/refs/tags/v1.17.0.tar.gz`, SHA-256 `1020f184046187baa2985dbde38e0691f49c44088bca7a1842b0236c6081dc0a`). The FFmpeg `.asc` signature was not verified (no gpg locally). Configure line: `tooling/ffmpeg/build-mac.sh`; the local x64 `-buildconf` is recorded in [S3.1](../spikes/S3.md#s31-lgpl-ffmpeg-builds) | [S3.1](../spikes/S3.md#s31-lgpl-ffmpeg-builds) |
| Local x64 build PASS (macOS 26.7.1 Intel, 202 s, `--no-asm`, no libvpx): `check-lgpl.sh` exit 0; `ffmpeg -L` prints LGPL; encoders `prores_ks`, `h264_videotoolbox`, `hevc_videotoolbox`, `aac` present; all libs `@rpath`, `LC_RPATH` `@loader_path/../lib` (relocatable). arm64 and CI runs: NOT RUN | [S3.1](../spikes/S3.md#s31-lgpl-ffmpeg-builds) |
| Export encodes on macOS (2026-11-27, 1 min ProRes 422 HQ 1080p24 source): `prores_ks` profile 2 (`Standard`, `apcn`) and 3 (`HQ`, `apch`), and `hevc_videotoolbox -tag:v hvc1` MP4, are AVFoundation `isPlayable=true` and Quick Look produced thumbnails. DaVinci Resolve import and Windows `hevc_mf`: NOT RUN | [S3.3](../spikes/S3.md#s33-export-encodes-prores-422--422-hq-h265) |

Binaries live in `resources/ffmpeg/<platform>-<arch>/` (ffmpeg, ffprobe, shared libs), plus `LICENSE.ffmpeg.txt`, source link and configure line.

## 9. Lock file

`.kine/lock` JSON: `{ appInstanceId, hostname, pid, openedAt, heartbeatAt, appVersion }`, heartbeat every 30 s (atomic write).

| Situation on open | Action |
|---|---|
| No lock | create, open |
| Lock by this app instance | open (re-entrant) |
| Same host, pid not alive | stale → take over silently |
| Same host, pid alive (another Kine instance) | block: "Open in another window" (single-instance lock normally prevents this) |
| Other host, heartbeat < 10 min old | block: "Open on <hostname>" |
| Other host, heartbeat ≥ 10 min old | ask: "Last opened on <hostname> at <time>. Open anyway?" |
| Close | delete lock |

## 10. Moved / missing projects

| Situation | Behaviour |
|---|---|
| Registry path missing (moved, drive disconnected) | Home card shows "Missing", actions: **Locate…** (folder picker → validate `project.db` id matches → update `abs_path`) or **Remove from list** |
| Drive disconnects while open | file ops fail → project enters read-only "disconnected" mode, tracker pauses downloads (`disk_full` path not used; banner "Project drive unavailable") |
| Import project folder (built, V16-T10) | `project.import`: pick folder → validate `project.db` (schema version ≤ app, zod-validate JSON columns sample, every `rel_path` relative and inside root) → migrate (with backup) → register; a film whose id is already listed is refused with `invalid_request` "This film is already in your list" (pointing to Locate… when that film is missing), nothing registered (`importFilm` in `packages/core/src/project/service.ts`, Q-V16-4) |
| Export project folder | `project.exportFolder {projectId, destination?}` → `{path}` (DL-101 (4); `path` null when the picker is cancelled): copies the whole film folder without `tmp/` and the lock file (`.kine/lock`) into `destination` (from `export.chooseDestination`) as `<destination>/<film-slug>_film_<timestamp>/` through `deliverExport` (`-2` on a collision, destination errors as export). `project.db` is copied with SQLite's backup API, so an open film is consistent (no WAL or SHM files). Proxies are copied (excluding them is optional, OPEN Q-V16-3) |

## 11. Cleanup & storage tools

| Tool | Behaviour |
|---|---|
| Usage | `storage.usage` → bytes by category: originals (takes, sheets, keyframes), imports, proxies, posters/frames, exports, tmp, backups; per scene |
| Delete unselected takes | scope project/scene; excludes selected, approved, and any take used as a chain source or reference; files moved to OS trash via main `shell.trashItem`; take/asset rows kept with `deleted_at` / `state='deleted'`; shows bytes to free before confirm |
| Purge proxies | delete `proxies/*`; rows set `deleted`; regenerated lazily on hover/open |
| Orphan scan | files under managed folders not referenced by any asset row → list with size; user trashes or adopts |
| Clean tmp | on open + button |
| Settings | projects root; warn threshold (default: free < 20 GB); pause threshold (free < 2 GB or < 2 × next expected download, [09](09-offline-errors.md#2-pause--resume-rules)); proxy resolution 960/1280 |
| Disk check | `fs.statfs` on the project volume before each download/export and every 60 s while active. The setup Ready storage row (DL-95) and the status bar read `storage.freeSpace`: `freeBytes` (`bavail × bsize`), `totalBytes` (`blocks × bsize`, for the drive bar) and `writable` (a temp file can be created and removed in the folder or its nearest existing parent; setup needs it true, O2) |

## 12. Sidecar JSON (per take)

Written atomically next to the take file when the attempt becomes `ready`; rewritten on approve/select. Lets files make sense outside the app.

```jsonc
{
  "kine": { "version": "1.0.0", "sidecar": 1 },
  "projectId": "01J…", "projectName": "…",
  "scene": { "number": 12, "folder": "S012_rooftop", "slugline": "EXT. ROOFTOP - NIGHT" },
  "shot": { "number": 3, "folder": "SH03" },
  "take": { "number": 2, "kind": "draft", "variant": 0, "selected": false, "approved": false, "parentTake": null },
  "model": { "id": "dreamina-seedance-2-5-260628", "provider": "byteplus", "displayName": "Seedance 2.5" },
  "providerJobId": "cgt-…",
  "prompt": "…final prompt sent…",
  "promptBeforeRewrite": "…",
  "shotSpec": { /* structured fields */ },
  "references": [ { "token": "[Image1]", "role": "reference_image", "subject": "Ali", "look": "jacket", "path": "../../../../sheets/characters/ali/jacket/sheet_v03.png", "identity": "asset://asset-…" } ],
  "settings": { "resolution": "480p", "ratio": "16:9", "duration": 8, "generate_audio": true },
  "seed": null,
  "skills": [ { "name": "cinematographer", "version": 4, "sha256": "…", "mode": "rewrite" } ],
  "usage": { "completion_tokens": 108900 },
  "timing": { "submittedAt": "2026-…Z", "finishedAt": "2026-…Z" },
  "file": { "sha256": "…", "bytes": 12345678, "codec": "h264", "width": 854, "height": 480, "durationSec": 8.0 }
}
```

Never included: keys, provider URLs, raw provider responses, absolute paths.

## Open items

| # | Item |
|---|---|
| S-1 | (Mostly resolved 2026-11-28, Q-1-68: BtbN win64 has `h264_mf`, `hevc_mf`, `prores_ks`, `libvpx-vp9`; `hevc_mf` fails on hosted runners without an HEVC MFT, PL-18; mac VP9 timing NOT RUN.) libvpx availability and HW encoder presence on Windows VMs/CI (spike S3). Partial 2026-11-27: build side only. Local macOS x64 build has NO `libvpx-vp9` (no `pkg-config`); CI mac jobs expected to include it, NOT RUN. Windows `h264_mf` / `hevc_mf` / `prores_ks` presence in BtbN: NOT RUN (`encoders-present.json` from the CI job `media-spike-windows`). Remains open. Decision 2026-11-28: DL-31 (no VP9 → no proxy); `ffmpeg.yml` dispatched 2026-11-28 (run 46059308952). |
| S-2 | ~~FCPXML target version~~ Resolved 2026-11-28: FCPXML 1.10 (§7). Resolve import confirmed only by the slice-4 manual checklist. |
| S-3 | Legal confirmation of shipping the ffmpeg executable (S3). |
| S-4 | Whether to use APFS clones / hardlinks for project export-folder (not needed in V1). |
