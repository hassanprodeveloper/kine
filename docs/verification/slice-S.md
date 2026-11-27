# Verification report: unit S (Spikes S1, S2, S3)

**Verdict: PASS** (no FAIL; every NOT RUN has a stated reason, a committed script, the exact re-run command and an open item, per Q-S-11 / DL-26 / Q-S-16 / Q-S-17).

- Verifier: kine-verifier, 2026-11-28, macOS 26 Intel x86_64, Node v24.21.0.
- Branch `slice/S-spikes`, worktree `.worktrees/S-int`, range `cb960d5..b3206ca` (26 commits).
- Every result below comes from a command run by the verifier in this session, or from a `path:line` the verifier read. Builder reports were not taken as evidence.

## Checklist

| # | Check | Result | Evidence |
|---|---|---|---|
| V1 | Gates | PASS | `pnpm verify` → exit 0 (turbo 10/10, guards G1–G9 ok, `guards: PASS`). This first run came from the turbo cache, so it was repeated uncached: `pnpm exec turbo run lint typecheck test build --force` → `Tasks: 10 successful, 10 total`, `Cached: 0 cached`, exit 0. `bash scripts/guard.sh` → `guards: PASS`, exit 0. Spike tests: `node --test spikes/byteplus/*.test.ts spikes/cli/*.test.ts spikes/media/*.test.ts spikes/protocol/range.test.mjs` → `tests 151, pass 151, fail 0`. The root `package.json:6` `verify` = `turbo run lint typecheck test build && bash scripts/guard.sh`. There is no separate `contract` script, so contract tests are not run separately (none exist for S). |
| V2 | Slice e2e | N/A | PLAN § Spikes defines no Playwright e2e for S, and none was found under `spikes/`. |
| V3 | Acceptance | PASS (with accepted NOT RUN) | Per-task table below. The verifier re-ran every `--dry-run` command (25 commands, all exit 0), every live S1 path (`NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset` / `NOT RUN: AK/SK not set`, exit 0), both `check-fixtures` scripts (S1 `clean`, S2 `35 files, 0 violations`), the S2.1 GUI-env detect, the S3.4 Electron bench, the S3.5a signing script, the S3.1 LGPL check, and ffprobe/AVFoundation checks on the S3.2/S3.3 outputs. |
| V4 | Drift | PASS (minor divergences listed) | See "Divergences". None changes a DL or a spec decision. |
| V5 | Grounding | PASS | Model IDs `dreamina-seedance-2-5-260628` / `dola-seedream-5-5-261028` and base URL (`spikes/byteplus/lib.ts:13-15`) match 06/05 as cited in plan Shared exact values. The asset-API host, actions and fields (`spikes/byteplus/assets.ts:22`) are marked UNVERIFIED (15 markers in `assets.ts`, `:177`) with ark-mcp / Q-S-5 sources. The signing page URL is official. The CLI argv matches 08 §4 (test `buildArgs equals the 08 §4 list, exact order and values`). The ffmpeg/libvpx SHA-256 values are pinned (`tooling/ffmpeg/build-mac.sh:8,11`). Workflow runners and actions match 15 §6 (`docs/spec/15-build-release.md:72-73`). `upload-artifact@v7` is cited with a release URL (`docs/spikes/S3.md:61`; the parent confirmed it via gh, ledger). The libvpx `--target` values are marked UNVERIFIED (`S3.md:62`). Every spec fact edit carries a source URL or a `docs/research/2026-11-27/Q-S-*.md` reference, and the verifier confirmed those notes exist and contain the facts (e.g. `Q-S-4.md:43,53,56`, `Q-S-5.md:45-46`). |
| V6 | Contract | PASS (one note) | No commands, events or tables were added. The 03 §7 edits (`docs/spec/03-api-contract.md` Range/Errors rows + new "CSP interplay" row) keep the scheme, URL, privileges and status codes unchanged. The verifier reproduced them: 206 `bytes 0-2224485206/2224485207`, 416 `bytes */2224485207`, 404 ×9, 403 ×2, no path leaks. Note: the Errors row now also states `Cache-Control: no-store` on error bodies, labelled "spike choice, not in the spec before" (see Divergences D2). |
| V7 | Commits | PASS | One Conventional Commit per task, and every message matches its plan **Commit** line (20/20: S1.1 `596110b`, S1.2 `0c11fd8`, S1.3 `8bcfdf1`, S1.4 `774f756`, S1.7 `88983d6`, S1.5 `4fbca5f`, S1.6 `0b9ba93`, S2.1 `a533d22`, S2.2 `2703628`, S2.3 `7c1728d`, S2.4 `cf74c4e`, S2.5 `c2037ed`, S2.7 `05e8889`, S2.6 `54d8497`, S3.1 `c68fb76`, S3.2 `d909ac8`, S3.3 `f1a106c`, S3.4 `0534ebc`, S3.5a `c30928d`, S3.5b `748f569`). The parent commits are `b68d8dc`, `8d902a8`, `15f920b`, `a5a1839` (plan answers), `0591f69` (wave-prep), `b3206ca` (PLAN/README close-out). `git log --format='%h %s%n%b' cb960d5..HEAD \| grep -iE 'co-authored\|generated with\|claude code\|anthropic'` → no match. Each commit's files fall inside its task's Owns (`git show --stat` per commit). |
| V8 | Rulings | PASS | Spot checks are listed below. Q-S-16/Q-S-17 are honoured: S2.4 has 13 runs and its fixtures stop at 120-min run 3. S2.5 has no `fixtures/review/`. S2.7's only fixture is a re-export of the S2.3 run (`S2.md:225`). No `claude -p` was started by S2.5, S2.6 or S2.7 per the docs. The verifier did not start any `claude -p` either. DL-26 (`docs/spec/README.md:57`) covers the scope cuts. No builder edited README/PLAN (only `b3206ca`, parent). |
| V9 | Open items | PASS | Updated: 05 P-1, P-2, P-5, P-7, P-8; 06 M-1, M-2, M-8, M-9; 07 T-1, T-4, T-5; 08 C-2..C-6; 09 E-1; 10 S-1; 15 B-5 (new). PLAN PL-1, PL-2, PL-3 were rewritten from the spike results. PL-10 (decision queue) and PL-11 (live runs to re-run) were added. README G-4 was updated by the parent. |
| V10 | Perf | N/A | Spikes. |
| V11 | Clean workspace | PASS | `git worktree list` → only the main checkout and `.worktrees/S-int`. `git branch --list 'task/S/*'` → empty. All branches: `main`, `slice/S-spikes`. `git status --short` → clean (before this report). |

### Done-line items

| Item | Result | Evidence |
|---|---|---|
| `docs/spikes/S1.md`, `S2.md`, `S3.md`: each task PASS/FAIL/NOT RUN with evidence | PASS | Result/Status line per section: `S1.md:7,143,304,357,405,546,696`; `S2.md:7-15,49,85,118,160,200,221`; `S3.md:5-11,15,67,118,162,235-245` |
| Settled UNVERIFIED facts updated in owning spec with evidence + date | PASS | 05/06/07 (S1.6, labelled "docs 2026-11-27, not exercised"); 08/09 (S2.6); 03/10/15 (S3.5b). The diff was read in full |
| S2.6 minimum Claude CLI version in 08 | PASS | `docs/spec/08-llm-backends.md` §1 "Minimum: **2.1.330** (set 2026-11-27 …)", provisional per Q-S-17 |
| No decision changed by builders (proposals only, PL-10) | PASS (see D2) | Decision lists are in `S1.md` §S1.6 "Decisions for the parent", `S2.md:19-29`, `S3.md:247-258`, and are collected in PLAN PL-10. The S2.6 fix round removed decision text from 08 (ledger) |
| PLAN PL-1…PL-3 updated | PASS | `docs/spec/PLAN.md` PL-1, PL-2, PL-3 (commit `b3206ca`) |
| Secrets never committed | PASS (see H1, H2) | Scans over all 97 changed files. No `sk-ant-`/AKIA/`X-Amz-Signature`/`Signature=`/Bearer tokens outside test fixtures. No base64 run ≥200 chars. No signed or query URLs in fixtures. E-mails only synthetic test values (`a@b.com`, `me@example.com`, …). `auth-status-signed-in.json:16-21` masks email/orgId/orgName/subscriptionType/planTier. No `/Users/<name>` in files the slice changed, except pre-existing lines in the plan (H2). Fixture paths use `<SPIKE_OUT>`/`<HOME>` |
| `spikes/` never imported by `packages/`/`apps/`; not in pnpm workspace | PASS | `grep -rn spikes packages apps tooling/eslint` → no match. `pnpm-workspace.yaml` lists `packages/*`, `apps/*`, `tooling/eslint` only. `spikes/protocol` has its own `pnpm-workspace.yaml` + lockfile (`--ignore-workspace`). Root `package.json`/lockfile unchanged in range |

## Per-task results

| Task | Result | Acceptance evidence (verifier-run unless noted) |
|---|---|---|
| S1.1 Seedance round trip | NOT RUN (live; no key, DL-26/PL-4), Phase 0 acceptance PASS | `seedance.ts models\|roundtrip\|delete-probe --dry-run` exit 0. `seedance.ts roundtrip` → `NOT RUN: KINE_SPIKE_BYTEPLUS_API_KEY unset`, exit 0. Tests: `buildSeedanceCreate: … explicit return_last_frame:true`, `buildListQuery: repeated filter.task_ids`, redaction ×6, `ledger: … track cap of 10`. Re-run command `S1.md` §S1.1 + PL-4 |
| S1.2 Draft → final | NOT RUN (live), Phase 0 PASS | `draft-final --dry-run` exit 0: the probe and finalize bodies contain only `model`, `draft_task`, `resolution` (+`seed` on the probe). Tests `buildFinalize omits every resend-list field`, `draftValidityDays: 14 d …, else 7 d` |
| S1.3 Reconcile via list | NOT RUN (live), Phase 0 PASS | `reconcile.ts lost-submit --dry-run`, `evaluate-all --dry-run` exit 0. 11 `matchCandidates` tests (window edges −5/+120 s, near-miss decoys, claimed exclusion, 0/1/>1). Field inventory `S1.md:306-` |
| S1.4 Seed on 2.x | NOT RUN (live), Phase 0 PASS | `seed-check --dry-run` exit 0. 15 `bmpMeanAbsDiff`/`seedVerdict`/create-error tests. `seed.supported` stays false (06 "Not exposed" row) |
| S1.7 Seedream | NOT RUN (live), Phase 0 PASS | `seedream.ts matrix --dry-run` exit 0. `matrix` → NOT RUN exit 0. Tests on tier XOR WxH, image string/array, `watermark` always false, refs 10/11 |
| S1.5 Asset library | NOT RUN (no AK/SK, no rights), Phase 0 PASS | `assets.ts register --dry-run` exit 0. `test-access` → `NOT RUN: AK/SK not set`. Signature-chain self-consistency test (labelled UNVERIFIED) |
| S1.6 G-4 + close-out | NOT RUN (probe), Phase 0 PASS | `assets.ts trusted-output --dry-run` exit 0. G-4 analysis and recommendation `S1.md` §S1.6. 05/06/07 edits were read. 05 §8 strategy text was not changed by the builder. Tests `reusableGroupId`, `refsSource` (Q-S-15). D1 applies |
| S2.1 Detect claude | PARTIAL: macOS PASS, Windows NOT RUN | Verifier: `env -i … PATH=/usr/bin:/bin:/usr/sbin:/sbin node spikes/cli/detect.ts --gui-env` → `source: login-shell`, `version 2.1.330`, `missingFlags: ["--max-turns"]`, `elapsedMs 2190` (≤5000). Windows command `S2.md:80` |
| S2.2 Auth outputs | PASS (expired-login markers NOT OBSERVED) | Fixtures: `auth-status-signed-in` exit 0, `auth-status-signed-out` exit 1, `ping-signed-in` exit 0, `ping-signed-out` exit 1. No `~/.claude` path read in code (`grep -rn '\.claude' spikes/…` → only a test string in `stream.test.ts:72`). The verifier did not re-run live auth (fixture-based) |
| S2.3 Flag combo | PASS (fixture-based; ≤6 runs) | `read-schema-events.json`: exit 0, `structured_output.firstLine` present. `write-denied-events.json`: `fileCreated:false`. `write-denied-probe2-events.json`: `permissionDenials` = Write, `fileCreated:false`, `assertion.ok:true`. `strip-key.json`: strip-on exit 0 `apiKeySource:none`, strip-off exit 1 `ANTHROPIC_API_KEY`. `stdin-probe.json` `workingShape: sdk`. `run.ts read-schema --dry-run` exit 0 |
| S2.4 Extraction | PARTIAL: 13/15 runs, 2 NOT RUN (owner, Q-S-16/17) | `fixtures/extract/summary.json`: 13/13 valid first try, 0 invented, p50 35.5/212.0/754.4 s, `missingMismatchRuns` 1 (120-min). Chunking recommendation `S2.md:186-190` (provisional, PL-2). `extract.ts --script 5 --dry-run` exit 0 |
| S2.5 Image review | NOT RUN (owner, Q-S-17) | `review.ts --dry-run` exit 0. 8 png/review tests pass. Re-run `S2.md:217` |
| S2.7 Stream/resume/config | PARTIAL: stream+schema VERIFIED via S2.3; resume and `-p` config-dir NOT RUN (Q-S-17) | `stream.ts schema-stream\|resume-retry\|config-dir --dry-run` exit 0. 7 stream tests pass. Re-run `S2.md:245` |
| S2.6 Min CLI version | PASS | 08 §1 Minimum 2.1.330 (provisional). The unexercised facts are listed UNVERIFIED (08 C-6, §3 Config dir). Only 08/09 were changed by S2 |
| S3.1 LGPL ffmpeg | PARTIAL: mac x64 PASS; arm64/Windows/CI NOT RUN | `bash -n` both scripts OK. `check-lgpl.sh <spike-out>/ffmpeg/darwin-x64/bin/ffmpeg` → `LGPL check PASS`, exit 0 (prores_ks, h264/hevc_videotoolbox, aac present; libvpx-vp9 absent, optional). SHA-256 pinned at `build-mac.sh:8,11` and `S3.md:23-24`. Workflow has `workflow_dispatch` + nightly `schedule`, `mac-*` ×2, `windows`, `media-spike-windows` |
| S3.2 Proxy | PARTIAL: mac VT PASS; VP9 and Windows NOT RUN | ffprobe on `proxy-h264_videotoolbox.mp4`: h264 High 1280x720, 3.01 Mbps video, AAC LC 128k, total 3.14 Mbps. `proxy.ts … --dry-run` exit 0. 8 proxy tests pass |
| S3.3 Export | PARTIAL: mac PASS; Resolve/Windows NOT RUN | `swift spikes/media/playable.swift` on the three exports → `isPlayable=true codec=apcn`, `…apch`, `…hvc1` |
| S3.4 app-media range | PASS (macOS) | Verifier re-ran `KINE_SPIKE_OUT=<scratch> pnpm exec electron main.mjs --bench` (hard link of the 2.07 GiB file) → exit 0, Electron 45.5.0. 21/21 ranged requests 206 with correct `Content-Range`. Seek p50 46.6 / p95 111.3 / max 497.6 ms (≤500). 16/16 handler cases ok. `fetch()` blocked by `connect-src` (3 violations). Range unit tests 11/11 |
| S3.5a Signing | PASS (Phase 0 scope); notarization/clean Mac NOT RUN → task 1.35 | Verifier re-ran `KINE_SPIKE_OUT=<scratch> bash spikes/package/sign-local.sh` → exit 0. Baseline library validation FAILED (Team ID mismatch). The variant with `disable-library-validation` → `ffmpeg version 9.1`, `ffprobe version 9.1`. `plutil -lint` OK. Procedure in `spikes/package/README.md` |
| S3.5b S3 close-out | PASS | Only 03/10/15 were changed (`748f569`). Facts carry date + `S3.md` anchors. Decisions are in `S3.md:247-258` / PL-10. D2 applies |

## Divergences

- **D1 (doc accuracy, minor).** `docs/spikes/S1.md` §S1.6 "Close-out: fact updates applied" table, row "07 Unknown submits", says the classification rule (4xx rejected, 5xx/unknown counted) was "marked a spike observation" in 07. 07 does not contain it: `grep classif docs/spec/07-generation-tracker.md` finds only the pre-existing sequence diagram. That is the correct outcome, because the S1.6 fix round moved the rule to proposals (ledger) and it appears under S1.md "Proposed spec deltas". The table row is stale.
- **D2 (contract addition without a decision, minor).** The `docs/spec/03-api-contract.md` §7 Errors row now says error bodies "carry `Cache-Control: no-store` (spike choice, not in the spec before)". It is labelled as a spike choice, but it now reads as contract text and is not in the PL-10 decision queue. The parent should either accept it (spec-change) or reword it as an observation only.
- **D3 (stale wording, minor).** 05 §8 "Public URL required" still says the path "is UNVERIFIED and decided in spike S1 (G-4)". README G-4 now says it is decided after the PL-4 re-run.
- **D4 (test-command deviation, documented).** S3.4 ran `electron main.mjs --bench` instead of the plan's `electron . --bench`, because the parent-owned `spikes/protocol/package.json` has no `main` (`S3.md:172`).
- **D5 (evidence nuance).** S2.7's `fixtures/stream/schema-stream.ndjson` is a re-export of the S2.3 run, not a new run. This is disclosed in `S2.md:225`.
- **D6 (persisted artifact).** `codesign --verify --deep --strict` on the persisted `.spike-out/package/Kine Spike.app` fails ("a sealed resource is missing or invalid"). The variant step re-signs ffmpeg after the app seal (`S3.md:243`, `sign-local.sh:61`). A fresh run verifies before the variant, so the acceptance holds.
- **D7 (wave-prep message).** The plan's wave-4 commit was `chore(deps): add electron 45 for slice S wave 4`; the actual commit is `0591f69 chore(deps): add electron for spike protocol`. It is a parent commit and still Conventional.
- **D8 (numbers).** The verifier's S3.4 re-run gave p95 111.3 ms, outside the recorded 65.5–97.8 ms range but well under the 500 ms bar. The 03 §7 text cites "p95 65.5 to 97.8 ms over 3 runs". That stays true for those runs, but the measurement varies.

## What a human should look at

1. **H1 – CLI usage data in fixtures.** `spikes/cli/fixtures/write-denied*.json`, `read-schema-events.json` and `strip-key.json` keep `rate_limit_event` blocks unredacted: `rateLimitType five_hour`, utilization 0.4 / 0.49, `overageStatus rejected`, `overageDisabledReason org_level_disabled` (e.g. `write-denied-events.json:364-380`). The plan tier itself is masked. Decide whether account usage/overage state is acceptable in a public repo.
2. **H2 – Pre-existing home path.** `docs/plans/slice-S.md:48` and `:363` contain `/Users/hassan/.local/bin/claude`. These lines were not introduced by this slice (`git blame` → `503a700`, already present at `cb960d5`), but the file is committed.
3. **D2.** The `no-store` header in 03 §7: accept it via kine-spec-change or reword it.
4. **PL-10 decision queue** (Phase 1 batch). The weightiest items:
   - G-4 identity path: trusted-output vs lock-time registration. Gated by the PL-4 probes.
   - PL-2 chunking (provisional: 120-min denominator 3).
   - ffmpeg signing option A vs B for 1.35.
   - Renderer `fetch()` of `app-media://` (blocked by the current CSP).
   - Capability probe handling of the unlisted `--max-turns`.
5. **Provisional minimum CLI 2.1.330.** S2.5 image review, `--resume` retry and the `-p` `CLAUDE_CONFIG_DIR` passthrough are unexercised (PL-11). Re-run them before slice 1 relies on them.
6. **PL-4.** No BytePlus fact was exercised. Every S1 "fact" in 05/06/07 is docs-only, and slices 1 (1.14/1.16) and 2 (2.10–2.12) depend on the re-run.


## Parent follow-ups (2026-11-28, before merge)

Commit `docs(spike): address verification follow-ups`: D1 S1.md line corrected (rule is a proposal, not in 07); D2 03 §7 `Cache-Control: no-store` reworded as a spike proposal and added to PLAN PL-10; D3 05 §8 "decided in spike S1" → proposed in S1.6, decided after the PL-4 re-run; H1 CLI fixtures: rate-limit `utilization`, `resetsAt`, `overageDisabledReason` values masked (`<REDACTED>`; the `redact()` helper should mask them on the PL-11 re-run); H2 home path removed from `docs/plans/slice-S.md`. Re-checked: `node --test spikes/cli/*.test.ts` 48/48, `check-fixtures.ts` 0 violations, `bash scripts/guard.sh` PASS.
