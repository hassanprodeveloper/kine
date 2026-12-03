# Release checklist

Proposed by V15-T03 on 2026-12-04. "Blocker?" values are proposals; the owner confirms the set. Status reflects the repo at that date. Owner review of this copy: pending. No blocker is left without an owner.

Owners: owner = human product owner; maintainer = person who cuts the release; parent = planning session.

## 1. README global items



| ID | Item (short) | Blocker? (proposed) | Owner | Status | Evidence |
|---|---|---|---|---|---|
| G-1 | Anthropic terms re-read | yes | owner | Open, see section 3 | spec/README.md; 08 C-1 |
| G-2 | Real-person verification | no | owner | Post-V1 | spec/README.md § Open items (global) |
| G-3 | Duplicate / story versions | no | owner | Post-V1 | spec/README.md § Open items (global) |
| G-4 | BytePlus CreateAsset needs public URL | yes | owner | Open, pre-release live checks (DL-32) | spec 05 §8 |
| G-5 | Built-in editor | no | owner | v1.1 | spec/README.md § Open items (global) |
| G-6 | User-chosen export destination | no | owner | Done (DL-101) | spec/README.md § Open items (global) |
| G-7 | Signing / notarization / auto-update | no | owner | Post-V1 (DL-30) | spec 15 §3 |

## 2. Spec Open items

One row per ID from `grep -n "## Open items" docs/spec/*.md` tables (T-x in 14 is tagged `(14)` to stay unique against 07).

| ID | Item (short) | Blocker? (proposed) | Owner | Status | Evidence |
|---|---|---|---|---|---|
| A-1 | utilityProcess entry and preload | no | parent | Settled 2026-11-28 | spec/01-architecture.md § Open items |
| A-2 | MessagePort throughput for 1,500-shot snapshots | no | parent | Open (perf) | spec/01-architecture.md § Open items |
| A-3 | Electron 46 / Node 26 upgrade | no | parent | Post-V1 | spec/01-architecture.md § Open items |
| D-1 | Event compaction thresholds tuning | no | parent | Open (perf) | spec/02-domain-model.md § Open items |
| D-2 | Content-addressed request_json if DB >100 MB | no | parent | Open (perf) | spec/02-domain-model.md § Open items |
| D-3 | llm_run.status values | no | parent | Settled (task 1.21) | spec/02-domain-model.md § Open items |
| API-1 | Undo/redo scope engine-side, not persisted | no | parent | Accepted for V1 | spec/03-api-contract.md § Open items |
| API-2 | V2 per-client permissions | no | parent | Post-V1 | spec/03-api-contract.md § Open items |
| SM-1 | Auto-revision of a rejected draft | no | owner | Accepted: no (V1) | spec/04-state-machines.md § Open items |
| SM-2 | Stale-chain auto-regeneration | no | owner | Accepted: warn only | spec/04-state-machines.md § Open items |
| P-1 | Identity registration without public URL (G-4) | yes | owner | Open, needs key (PRE-RELEASE-S1) | spec/05-provider-layer.md § Open items |
| P-2 | Seedance video refs via CreateAsset | no | owner | Open, UNVERIFIED (S1) | spec/05-provider-layer.md § Open items |
| P-3 | Gemini Interactions vs generateContent | no | parent | Owner decision recorded in spec 05 | spec/05-provider-layer.md § Open items |
| P-4 | Kling duplicate external_task_id | no | owner | Open, contract test | spec/05-provider-layer.md § Open items |
| P-5 | Seedance 2.x seed support | no | owner | Open (ships off, DL-36) | spec/05-provider-layer.md § Open items |
| P-6 | Gemini legacy error strings | no | owner | Open, contract test | spec/05-provider-layer.md § Open items |
| P-7 | Identity image choice for consistency | no | owner | Open (S1) | spec/05-provider-layer.md § Open items |
| P-8 | BytePlus ProjectName default, AK/SK test call | no | owner | Open (S1) | spec/05-provider-layer.md § Open items |
| M-1 | Seedance seed, prompt max length | no | owner | Open (S1) | spec/06-model-manifests.md § Open items |
| M-2 | Seedance queued-task cap | no | owner | Open (S1 load test) | spec/06-model-manifests.md § Open items |
| M-3 | Kling 4.0 params | no | owner | Open, contract test | spec/06-model-manifests.md § Open items |
| M-4 | Kling 3.0-turbo elements/omni/audio | no | owner | Open, contract test | spec/06-model-manifests.md § Open items |
| M-5 | MiniMax RPM, URL TTL, page_size | no | owner | Open, contract test | spec/06-model-manifests.md § Open items |
| M-6 | OpenAI quality/size/limits | no | owner | Open, contract test | spec/06-model-manifests.md § Open items |
| M-7 | Gemini seed, thinkingLevel, limits | no | owner | Open, contract test | spec/06-model-manifests.md § Open items |
| M-8 | Seedream background enum, prompt limit | no | owner | Open, contract test | spec/06-model-manifests.md § Open items |
| M-9 | Latency seeds | no | owner | Open (S1 roundtrip) | spec/06-model-manifests.md § Open items |
| T-1 | BytePlus queued-task cap | no | owner | Open (S1) | spec/07-generation-tracker.md § Open items |
| T-2 | MiniMax page_size and TTL | no | owner | Open | spec/07-generation-tracker.md § Open items |
| T-3 | Kling resubmit behaviour | no | owner | Open, contract test | spec/07-generation-tracker.md § Open items |
| T-4 | Initial latency p50 per model | no | owner | Open (S1) | spec/07-generation-tracker.md § Open items |
| T-5 | BytePlus list items for reconcile | no | owner | Open (S1) | spec/07-generation-tracker.md § Open items |
| C-1 (G-1) | Anthropic terms re-read (see G-1 section) | yes | owner | Open, sign-off pending | spec/08-llm-backends.md § Open items |
| C-2 | Minimum CLI version, flag versions | no | owner | Open, re-run S2.5/S2.7 | spec/08-llm-backends.md § Open items |
| C-3 | Expired-login, usage-limit texts | no | owner | Open | spec/08-llm-backends.md § Open items |
| C-4 | script.extract latency, chunking | no | parent | Open (PL-2) | spec/08-llm-backends.md § Open items |
| C-5 | --max-turns | no | parent | Settled | spec/08-llm-backends.md § Open items |
| C-6 | --json-schema with stream-json, --resume | no | parent | Verified | spec/08-llm-backends.md § Open items |
| C-11 | Auth routes env stripping cannot remove | no | parent | Open, backstop in place | spec/08-llm-backends.md § Open items |
| C-7 | Kine MCP server | no | parent | Post-V1 | spec/08-llm-backends.md § Open items |
| C-9 | anthropic-api backend | no | owner | Out of V1 (DL-28) | spec/08-llm-backends.md § Open items |
| C-10 | codex-cli / local backends | no | owner | Post-V1 | spec/08-llm-backends.md § Open items |
| C-8 | Persisted CLI sessions cleanup action | no | owner | Open | spec/08-llm-backends.md § Open items |
| E-1 | Signed-out behaviour | no | parent | Verified 2026-11-27 | spec/09-offline-errors.md § Open items |
| E-2 | BytePlus QuotaExceeded strings | no | owner | Open, pre-release capture (DL-32) | spec/09-offline-errors.md § Open items |
| E-3 | Probe hosts: HEAD / accepted | no | owner | Open, pre-release check | spec/09-offline-errors.md § Open items |
| S-1 | Windows ffmpeg encoders | no | parent | Mostly resolved (PL-18) | spec/10-storage-media.md § Open items |
| S-2 | FCPXML version | no | owner | Resolved; Resolve import by slice-4 manual checklist | spec/10-storage-media.md § Open items |
| S-3 | Legal confirmation of shipping ffmpeg | yes | owner | Open | spec/10-storage-media.md § Open items |
| S-4 | APFS clones / hardlinks | no | parent | Not needed in V1 | spec/10-storage-media.md § Open items |
| SK-1 | Script-writing step | no | parent | Built (PL-39) | spec/11-skills.md § Open items |
| SK-2 | Token counting approximation | no | parent | Accepted (chars/4) | spec/11-skills.md § Open items |
| Q22 | Built-in skills text | no | owner | Open, none ship until supplied | spec/11-skills.md § Open items |
| SEC-1 | React Flow without style-src unsafe-inline | no | parent | Open | spec/12-security.md § Open items |
| SEC-2 | Linux basic_text backend | no | parent | Linux out of V1 | spec/12-security.md § Open items |
| SEC-3 | Windows DPAPI same-user exposure | no | owner | Post-V1 | spec/12-security.md § Open items |
| UI-1 | Virtualization library | no | parent | Confirmed at scaffold | spec/13-ui.md § Open items |
| UI-2 | Compare mode >2 takes | no | parent | Post-V1 | spec/13-ui.md § Open items |
| UI-3 | Voice-compare waveform | no | parent | Open | spec/13-ui.md § Open items |
| UI-4 | Theming | no | parent | Closed (DL-48) | spec/13-ui.md § Open items |
| T-1 (14) | HW H.264 on hosted Windows runners | no | parent | Open | spec/14-testing.md § Open items |
| T-2 (14) | FCPXML DTD not committed | no | parent | Resolved | spec/14-testing.md § Open items |
| T-3 (14) | Fixture re-record cadence | no | owner | Open | spec/14-testing.md § Open items |
| B-1 | Windows arm64 build | no | parent | Post-V1 | spec/15-build-release.md § Open items |
| B-2 | azureSignOptions | no | parent | Moot (DL-30) | spec/15-build-release.md § Open items |
| B-3 | Universal mac binary | no | parent | V1: two builds | spec/15-build-release.md § Open items |
| B-4 | electron-builder 27 | no | parent | Post-V1 | spec/15-build-release.md § Open items |
| B-5 | Windows ffmpeg pin | no | maintainer | Resolved 2026-11-28; pin re-checked in PL-19 | spec/15-build-release.md § Open items |
| ST-1 | Send to a project | no | parent | Post-V1 | spec/16-studio.md § Open items |
| ST-2 | History search/tags/albums | no | parent | Post-V1 | spec/16-studio.md § Open items |
| ST-3 | Studio refine skills | no | parent | Closed (DL-68) | spec/16-studio.md § Open items |
| ST-4 | Audio generation type | no | parent | Post-V1 | spec/16-studio.md § Open items |
| ST-5 | Promote studio item to project | no | parent | Post-V1 | spec/16-studio.md § Open items |

## 3. G-1 legal review

Source: `docs/spec/08-llm-backends.md` Open items C-1 (G-1). Page: https://code.claude.com/docs/en/legal-and-compliance.md

> "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users."

> "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription…"

Kine's model: the user's own unmodified `claude` CLI, signed in by the user; Kine strips auth-overriding environment variables and never handles plan credentials (spec 08 §1, DL-28).

The quotes above are copied from the spec, not re-fetched. The human re-reads the live page and confirms it still matches. Copy review: owner review pending.

Reviewed by ______________ on ______________ (unsigned)

## 4. PLAN Open items

PL-1 to PL-81 from `docs/spec/PLAN.md` § Open items (status as read on 2026-12-04; the Phase 1 accounting rows repeat PL-1…PL-11 and are not listed again). The four unnumbered bullets there are listed after the table.

| ID | Item (short) | Blocker? (proposed) | Owner | Status | Evidence |
|---|---|---|---|---|---|
| PL-1 | Task estimates / S1 lock-time registration | no | owner | Assigned (slice 2); live part open | spec/PLAN.md § Open items |
| PL-2 | script.extract latency | no | parent | Assigned (1.22a) | spec/PLAN.md § Open items |
| PL-3 | Windows proxy timings | no | owner | Assigned (GATE-WIN-MEDIA) | spec/PLAN.md § Open items |
| PL-4 | S1 live runs without key | yes | owner | Open: PRE-RELEASE-S1 (DL-32) | spec/PLAN.md § Open items |
| PL-5 | Commitlint in CI | no | parent | Done (1.37) | spec/PLAN.md § Open items |
| PL-6 | openExternal allow-list etc. | no | parent | Assigned (1.10) | spec/PLAN.md § Open items |
| PL-7 | Dev CSP relaxation | no | parent | Ruled | spec/PLAN.md § Open items |
| PL-8 | guard.sh bare import gap | no | parent | Done (1.37) | spec/PLAN.md § Open items |
| PL-9 | App icons | no | parent | Done (1.35) | spec/PLAN.md § Open items |
| PL-10 | Spike decision queue | no | parent | Ruled | spec/PLAN.md § Open items |
| PL-11 | Skipped live runs | yes | owner | Open: re-run before dependent slices | spec/PLAN.md § Open items |
| PL-12 | Seedance return_last_frame untested | no | owner | Open: PRE-RELEASE-S1 S1.2 run | spec/PLAN.md § Open items |
| PL-13 | Export destination | no | parent | Promoted (DL-101) | spec/PLAN.md § Open items |
| PL-14 | Tray keep-alive e2e | no | owner | Closed by V15-T05 except e2e (owner rule) | spec/PLAN.md § Open items |
| PL-15 | VP9 proxy for ProRes | no | parent | Open (slice 4) | spec/PLAN.md § Open items |
| PL-16 | Kling JWT / Gemini preview IDs | yes | owner | Open: GATE-R, DL-36 hidden models | spec/PLAN.md § Open items |
| PL-17 | Engine transport one active port | no | parent | Half closed (V15-T07); rest open | spec/PLAN.md § Open items |
| PL-18 | hevc_mf fails on hosted Windows | no | parent | Open: H.265 fallback path | spec/PLAN.md § Open items |
| PL-19 | BtbN re-pin | no | maintainer | Done (V13-T05) | spec/PLAN.md § Open items |
| PL-20 | content.video_url after expiry | no | owner | Open: PRE-RELEASE-S1 | spec/PLAN.md § Open items |
| PL-21 | e2e trashes into real OS Trash | no | parent | Open | spec/PLAN.md § Open items |
| PL-22 | LLM concurrency setting | no | parent | Done (V14-T09) | spec/PLAN.md § Open items |
| PL-23 | Engine diagnostics port | no | parent | Done | spec/PLAN.md § Open items |
| PL-24 | FFmpeg build cache in release CI | no | maintainer | Open | spec/PLAN.md § Open items |
| PL-25 | remote-debugging switch in packaged builds | no | parent | Done (V15-T09) | spec/PLAN.md § Open items |
| PL-26 | scene.approved_at | no | owner | Open | spec/PLAN.md § Open items |
| PL-27 | Scene folder numbers | no | parent | Closed (V15-T10) | spec/PLAN.md § Open items |
| PL-28 | Core tests on Windows | no | parent | Closed (V15-T11); first run pending GATE-CI | spec/PLAN.md § Open items |
| PL-29 | Offline banner e2e | no | parent | Open (3.22) | spec/PLAN.md § Open items |
| PL-30 | ffplay.exe in Windows bundle | no | maintainer | Open | spec/PLAN.md § Open items |
| PL-31 | Seedream reference limits | no | parent | Partly done (V13-T01) | spec/PLAN.md § Open items |
| PL-32 | Test timeouts under load | no | parent | Open | spec/PLAN.md § Open items |
| PL-33 | sheet-prompt-preview imports | no | parent | Done (V13-T14) | spec/PLAN.md § Open items |
| PL-34 | Sheet UI polish | no | parent | Done (V13-T15) | spec/PLAN.md § Open items |
| PL-35 | shot-card e2e timeout | no | parent | Open | spec/PLAN.md § Open items |
| PL-36 | H10 spec button name | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-37 | Dead style-fields code | no | parent | Done (V13-T14) | spec/PLAN.md § Open items |
| PL-38 | Backspace delete confirmation | no | parent | Done (V13-T06) | spec/PLAN.md § Open items |
| PL-39 | Rough-script rewrite | no | owner | Open | spec/PLAN.md § Open items |
| PL-40 | Manual element add/delete | no | parent | Done (V13-T07) | spec/PLAN.md § Open items |
| PL-41 | Scene count on Elements card | no | owner | Closed, not built | spec/PLAN.md § Open items |
| PL-42 | Canvas context menu Tidy up | no | parent | Done (V14-T15) | spec/PLAN.md § Open items |
| PL-43 | List view | no | parent | Done (V14-T16) | spec/PLAN.md § Open items |
| PL-44 | Convert old sheet nodes | no | owner | Not built | spec/PLAN.md § Open items |
| PL-45 | Re-placement on node growth | no | parent | Done (V14-T15) | spec/PLAN.md § Open items |
| PL-46 | Dev menu-bar name | no | parent | Open, UNVERIFIED | spec/PLAN.md § Open items |
| PL-47 | Settings defaults | no | parent | Resolved (DL-102) | spec/PLAN.md § Open items |
| PL-48 | Settings storage | no | parent | Resolved (DL-102) | spec/PLAN.md § Open items |
| PL-49 | project to film rename | no | owner | Open, later slice | spec/PLAN.md § Open items |
| PL-50 | Style suffix for hand-typed prompts | no | owner | Open | spec/PLAN.md § Open items |
| PL-51 | Cross-film learning | no | parent | Built (V14-T17) | spec/PLAN.md § Open items |
| PL-52 | AI writing assistant settings | no | owner | Open | spec/PLAN.md § Open items |
| PL-53 | Default model chip in renderer | no | parent | Open | spec/PLAN.md § Open items |
| PL-54 | Warning-row buttons | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-55 | M3/M4 IDs on cards | no | parent | Applied by convention | spec/PLAN.md § Open items |
| PL-56 | README Scenes footer | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-57 | KINE_TEST_PROJECTS_ROOT | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-58 | Sidebar film row menu | no | parent | Done (V13-T06, V16-T10) | spec/PLAN.md § Open items |
| PL-59 | DL-96 tooltip/banner | no | parent | Done (V13-T06) | spec/PLAN.md § Open items |
| PL-60 | S16 commit bodies | no | parent | History only | spec/PLAN.md § Open items |
| PL-61 | Spec drift 03 project.create | no | parent | Done (V13-T06) | spec/PLAN.md § Open items |
| PL-62 | defaultVideoModel core test | no | parent | Open | spec/PLAN.md § Open items |
| PL-63 | Edit brief live frame | no | owner | Open (owner sign-off) | spec/PLAN.md § Open items |
| PL-64 | Guide run timing in DL-97 | no | parent | Done (V13-T06) | spec/PLAN.md § Open items |
| PL-65 | guide-template duplicates | no | parent | Done (V13-T14) | spec/PLAN.md § Open items |
| PL-66 | Briefed film without Claude Code | no | owner | Open (owner decision) | spec/PLAN.md § Open items |
| PL-67 | film.md in script.extract | no | owner | Open | spec/PLAN.md § Open items |
| PL-68 | Reference images not sent | no | parent | Done (V13-T01) | spec/PLAN.md § Open items |
| PL-69 | DL-98 spec drift | no | parent | Done (V13-T06) | spec/PLAN.md § Open items |
| PL-70 | A-104 update | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-71 | VariantSection test | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-72 | sample-frames test skip | no | parent | Done (V13-T05) | spec/PLAN.md § Open items |
| PL-73 | Home studio stream | no | parent | Done (V13-T03) | spec/PLAN.md § Open items |
| PL-74 | A-109 amend | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-75 | DL99 fixture assertion | no | parent | Done (V13-T10) | spec/PLAN.md § Open items |
| PL-76 | lesson.upserted never emitted | no | parent | Open | spec/PLAN.md § Open items |
| PL-77 | project.snapshot lessons | no | parent | Open | spec/PLAN.md § Open items |
| PL-78 | Lessons for first-generation steps | no | owner | Open (owner decision) | spec/PLAN.md § Open items |
| PL-79 | project.next provider-readiness | no | parent | Open | spec/PLAN.md § Open items |
| PL-80 | Scene status reopened | no | parent | Open (V17) | spec/PLAN.md § Open items |
| PL-81 | V6 deferrals | no | parent | Open | spec/PLAN.md § Open items |

Unnumbered PLAN bullets: native multi-cut input (Q-V7-1), auto-attached look sheets (Q-V7-9), more prompt-lint languages (Q7) and the diagnostics file sink (Q-V15-6). All are non-blockers, owner parent, status open.

## 5. Gates and pre-release checks



| ID | Item (short) | Blocker? (proposed) | Owner | Status | Evidence |
|---|---|---|---|---|---|
| GATE-PUBLIC | Repo public, one published release, `repository` set in root package.json (DL-30) | yes | owner | Open | slice-9 gates |
| DL-37 soak | Register the self-hosted macOS runner for the 8 h soak (GATE-RUNNER); 30 min hosted variant | no | owner | Open | spec 15 §6 |
| DL-32 pre-release | PRE-RELEASE-S1 (slices 1-3), PG-6-1, PG-6-2, Q-5-7 audio probe, 6.02p frames probe, S1.2 4k finalize probe, PL-20 expiry record, PL-12 | yes | owner | Open, needs BytePlus key | spec README DL-32 |
| DL-36 hidden models | Check every manifest: unconfirmed required fact means hidden, optional means off | yes | parent | Open | spec 06 |
| B-5 Windows ffmpeg pin | Vendored BtbN zip SHA-256 pinned (PL-19) | no | maintainer | Done | spec 10 §, 15 §5 |
| 9.10 manual update test | Install an older build, publish a newer draft release, confirm Update available link on mac and Windows | yes | maintainer | Open | slice-9 Task 9.10a |

## 6. Release steps (spec 15 §6-§7)

1. Every row marked "yes" above is closed, with evidence, and G-1 is signed.
2. CI is green on `main` (PR checks from spec 14 §9).
3. release-please PR merged: SemVer version in `apps/desktop/package.json`, changelog updated.
4. Push the `v*` tag; the release workflow builds mac arm64 and x64 (ad-hoc signed), Windows x64 (unsigned), writes SHA-256 sums and opens a draft GitHub release.
5. Maintainer downloads the artifacts and runs the smoke test on mac and Windows; verifies sums.
6. Run the manual update test against the draft's successor (section 5).
7. Maintainer publishes the draft release. No signing secrets are used; the update check reads the Releases API.
