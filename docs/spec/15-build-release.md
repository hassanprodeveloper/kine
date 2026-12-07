# 15 — Build & release

## 1. Packaging

| Item | Decision | Source |
|---|---|---|
| Builder | `electron-builder` **26.x** (pin from `docs/research/2026-11-28/Q-1-1.md`: 26.18.1). Use the **v26 docs** (`electron.build/docs` is now v27, which moves signing under `mac.sign`). Config file `electron-builder.yml` (default). Verified keys (docs 2026-11-28, `docs/research/2026-11-28/Q-1-2-Q-1-7.md`): `files`, `extraResources`, `asarUnpack`, `afterPack` (runs before signing), `mac.target`, `mac.hardenedRuntime` (default `true` → Kine sets `false`, DL-30), `mac.entitlements`, `mac.entitlementsInherit`, `mac.extendInfo`, `mac.binaries`, `mac.identity`, `win.target`, `electronFuses`; `directories.buildResources` = `apps/desktop/build` (PLAN PL-9) | https://www.electron.build/v26/docs/configuration · https://www.electron.build/v26/docs/mac · https://www.electron.build/v26/docs/win |
| macOS targets | `dmg` + `zip`, separate `arm64` and `x64` builds | https://www.electron.build/v26/docs/mac |
| Windows targets | NSIS `x64` | https://www.electron.build/v26/docs/win |
| Linux | Out of scope (PRD) | — |
| ASAR | On, with embedded integrity validation (fuse) | https://www.electronjs.org/docs/latest/tutorial/fuses |
| extraResources | `migrations/{app,project}`, `ffmpeg/<platform-arch>/bin/{ffmpeg,ffprobe}[.exe]` + `lib/` (mac dylibs, rpath `@loader_path/../lib`, as built by S3.1 and checked in S3.5a; Windows DLLs stay next to the exes in `bin/`, BtbN layout) + `LICENSE.ffmpeg.txt`, `SOURCE.txt`, `buildconf.txt` beside `bin/` (ruling P10-m, 2026-11-28), `licenses/`, `skills/starter/`, and `resources/` (app icon, PL-9) | S3.1, S3.5a |
| Native modules | `better-sqlite3` (pin 13.1.1, Q-1-1) is rebuilt for the Electron ABI with `@electron/rebuild` (flags `--version`, `--module-dir`, `--which-module`, `--only`, `--force`, `--arch`, `--build-from-source`; no output-dir flag); core tests load the Node build; the engine may load an Electron copy via `new Database(path, {nativeBinding})` (better-sqlite3 api.md). electron-builder `npmRebuild` defaults to `true` (docs 2026-11-28); under pnpm it produced no rebuilt binding (task 1.35, 2026-11-28) and the packaged app loads better-sqlite3's bundled N-API prebuild (`prebuilds/<platform>-<arch>.node`, `NAPI_VERSION` in `binding.gyp`). Loading a `.node` addon in the utilityProcess: VERIFIED on mac x64 (tasks 1.06/1.10 e2e, 1.35 packaged check); arm64/win via release CI | https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules · https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md · `docs/research/2026-11-28/Q-1-2-Q-1-7.md` |

## 2. Fuses (electron-builder v26 `electronFuses` config, flipped before signing; read back with `npx @electron/fuses read --app <path>`)

| Fuse | Release | Draft GitHub release with `.dmg`/`.zip`/`.exe` + SHA-256 sums; a maintainer publishes after a smoke test. The release workflow is `.github/workflows/release.yml` (task 1.35). |
|---|---|---|
| RunAsNode | off | off |
| EnableNodeOptionsEnvironmentVariable | off | off |
| EnableNodeCliInspectArguments | off | **on** (Playwright needs it) |
| EnableCookieEncryption | on | on |
| EnableEmbeddedAsarIntegrityValidation | on | on |
| OnlyLoadAppFromAsar | on | on |
| GrantFileProtocolExtraPrivileges | off | off |

Source: https://www.electronjs.org/docs/latest/tutorial/fuses · https://playwright.dev/docs/api/class-electron. CI verifies with `npx @electron/fuses read --app <path>`.

## 3. Signing & distribution (DL-30, human decision 2026-11-28)

No Apple Developer ID, no Windows code-signing certificate, no app stores. Installers are downloaded from public GitHub Releases or the marketing site.

| Platform | Decision | Source |
|---|---|---|
| macOS | **Ad-hoc signed** (`codesign --sign -`; arm64 Macs need at least an ad-hoc signature to launch; the ad-hoc-signed arm64 build launches — VERIFIED 2026-11-28 by task 1.35, release run 46113911291 packaged checks on `macos-15`), **`mac.hardenedRuntime: false`**, **not notarized** (`mac.notarize: false`). With hardened runtime off, library validation is not enforced, so the bundled ad-hoc-signed ffmpeg dylibs load (S3.5a showed the failure only under hardened runtime). Signing order: dylibs → ffmpeg/ffprobe → app (S3.5a). Skip identity discovery with `CSC_IDENTITY_AUTO_DISCOVERY=false` / `mac.identity` per v26 docs. First launch shows a Gatekeeper warning; the README / download page explains "Open anyway" (System Settings → Privacy & Security). Whether electron-builder signs Mach-O files in `extraResources` itself is UNVERIFIED → `mac.binaries` lists them and task 1.35 checks with `codesign --verify`. | S3.5a · https://www.electron.build/v26/docs/mac · `docs/research/2026-11-28/Q-1-2-Q-1-7.md` |
| Windows | **Unsigned** NSIS installer; SmartScreen warns on first run (download page explains "More info → Run anyway"). | DL-30 |
| Keychain / safeStorage | Ad-hoc builds change identity on every release, so macOS may re-prompt for Keychain access to the `safeStorage` key after an update; accepted for V1 (keys can be re-entered). | https://www.electronjs.org/docs/latest/api/safe-storage |
| Post-V1 | Developer ID signing + notarization + Windows signing if Kine gets certificates (README G-7). | — |

## 4. Updates (DL-30)

| Item | Decision | Source |
|---|---|---|
| Mechanism | **Notify + download link**, both platforms: at start and every 6 h the app reads the public GitHub Releases API of the Kine repo; a newer SemVer shows "Update available" with a link to the `.dmg`/`.zip`/`.exe`. **No silent install** (an unsigned/ad-hoc app is not a supported target for silent macOS updates). | DL-30 |
| Channels | `latest` (stable) and `beta` (pre-releases, opt-in in Settings → About; the setting lives in app settings and reaches main over host RPC) | — |
| Release repo | The Kine GitHub repo is made **public** before the first release; no token ships in the app. | DL-30 |
| Implementation | `packages/core/src/app/update-check.ts` `startUpdateCheck` (started by `app-stream.module.ts`); app settings `updates.check` (boolean, default on) and `updates.channel` (`latest`\|`beta`); event `app.updateAvailable`. | V15-T02 |
| Facts to check at slice 9 (GATE-R) | GitHub Releases API fields and rate limits for unauthenticated clients; pre-release flag semantics | — |

## 5. ffmpeg (LGPL)

| Platform | Source | Notes |
|---|---|---|
| macOS arm64 + x64 | Built from source in a cached CI job: no `--enable-gpl`, no `--enable-nonfree`, `--enable-shared`, `--enable-videotoolbox`; codecs used: native `prores_ks`, `h264_videotoolbox`, `hevc_videotoolbox`, `aac`. No well-known LGPL arm64 binary exists (UNVERIFIED that none exists; not a spike question). Pinned 2026-11-27 ([S3.1](../spikes/S3.md#s31-lgpl-ffmpeg-builds)): FFmpeg 9.1 (SHA-256 `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433`) and libvpx v1.17.0 (SHA-256 `1020f184046187baa2985dbde38e0691f49c44088bca7a1842b0236c6081dc0a`); script `tooling/ffmpeg/build-mac.sh`, workflow `.github/workflows/ffmpeg.yml` (`mac-*` jobs on `macos-15` / `macos-15-intel`, `actions/upload-artifact@v7`). Local x64 build PASS without libvpx; arm64 and CI runs NOT RUN (workflow not validated: no remote, no actionlint); libvpx `--target` values `arm64-darwin20-gcc` / `x86_64-darwin20-gcc` UNVERIFIED | https://ffmpeg.org/legal.html · https://github.com/FFmpeg/FFmpeg/blob/master/configure |
| Windows x64 | BtbN `lgpl-shared` build. **Pinning (Q-1-69, 2026-11-28):** pinned BtbN dated autobuild (tag + asset + SHA-256 in `tooling/ffmpeg/provision.sh`); re-pin to a month-end build (kept two years) before release (PL-19); re-hosting as a Kine release asset is optional (human). `h264_mf`, `hevc_mf`, `prores_ks` presence: from CI job `media-spike-windows` (`ffmpeg.yml` dispatched 2026-11-28, run 46059308952). | https://github.com/BtbN/FFmpeg-Builds |
| Compliance | Ship LGPL text, configure flags, exact source tarball link/offer in `licenses/ffmpeg/`; About box mention; EULA doesn't forbid reverse engineering. Spawning the CLI as a separate process (legal reading UNVERIFIED but common) | https://ffmpeg.org/legal.html |
| Check | CI job runs `ffmpeg -buildconf` and fails if `--enable-gpl` or `--enable-nonfree` appears | — |

## 6. CI (GitHub Actions)

```mermaid
flowchart LR
  PR[pull_request] --> L[ubuntu: lint, typecheck, unit, contract]
  PR --> M[macos-15 arm64: build test-app, integration, e2e]
  PR --> W[windows-latest: build test-app, integration, e2e]
  N[nightly] --> P[perf on seeded 2h project]
  N --> S[8h soak: self-hosted mac runner, DL-37]
  N --> F[ffmpeg mac build cache refresh]
  T[tag v*] --> R[release: build mac arm64/x64 ad-hoc + win x64 unsigned, checksums, draft GitHub release]
```

| Item | Decision |
|---|---|
| Soak | 8 h soak on a **self-hosted macOS runner** nightly (DL-37); a 30-minute variant on GitHub-hosted runners (hosted jobs are capped at 6 h: "If the timeout exceeds the job execution time limit for the runner, the job will be canceled", https://docs.github.com/en/actions/reference/limits) |
| Runners | `ubuntu-latest` (x64), `macos-15` (arm64), `macos-15-intel` (x64), `windows-latest` (x64). `macos-14` is no longer listed (fact fix 2026-11-27). Source: https://docs.github.com/en/actions/reference/runners/github-hosted-runners (`docs/research/2026-11-27/Q-F-1-6-7-8.md`) |
| Actions | `actions/checkout@v7`, `pnpm/action-setup@v6` (reads `packageManager`), then `actions/setup-node@v7` with `cache: 'pnpm'` (pnpm must be installed first). Sources: the actions' GitHub READMEs (`docs/research/2026-11-27/Q-F-1-6-7-8.md`) |
| Caching | pnpm store, turbo remote cache off (local cache per job), ffmpeg build artifact keyed by version+flags |
| Secrets | `GH_TOKEN` (release publish) only. No signing or notarization secrets (DL-30). No provider keys in CI |
| Release | Draft GitHub release (tag `v*` push only) with artifacts + SHA-256 sums; no `latest*.yml` (no electron-updater in V1, DL-30 update check reads the Releases API; mac arm64/x64 names would collide) — Q-1-109; a maintainer publishes after smoke test |
| Branch protection | `main` requires PR checks from [14](14-testing.md#9-ci-gating--policy) |

## 7. Versioning & changelog

| Item | Decision |
|---|---|
| Version | SemVer, single app version in `apps/desktop/package.json`; packages private |
| Commits | Conventional Commits; CI runs the repo's own `.githooks/commit-msg` over the pushed commits (no commitlint dependency; ruling 2026-11-28, PLAN PL-5) |
| Changelog / release PRs | **release-please** (manifest mode); tag `v*` triggers release workflow |

## 8. Licensing

| Item | Decision |
|---|---|
| App | MIT |
| Third-party notices | Generated at build (`license-checker`-style script over production deps) into `licenses/THIRD_PARTY_NOTICES.txt`; shown in About. Bundled fonts (DL-48: Inter + JetBrains Mono replace Geist): Inter and JetBrains Mono (SIL OFL 1.1) — their license texts ship as `licenses/fonts/Inter-OFL.txt` and `licenses/fonts/JetBrainsMono-OFL.txt` (DL-38 typography amendment, DL-48) |
| Disallowed | GPL/AGPL deps in the shipped app (CI license check fails); Remotion not used (PRD) |

## Open items

| # | Item |
|---|---|
| B-1 | Windows arm64 build. |
| B-2 | ~~azureSignOptions / crossOriginHeaders~~ Moot for V1 (DL-30: unsigned Windows, no electron-updater). Recorded fact: v26 Azure `publisherName` "must match exactly the CommonName (CN)" (https://www.electron.build/v26/docs/features/code-signing/code-signing-win), not the full DN. |
| B-3 | Universal mac binary vs two arch builds (download size vs simplicity) — V1: two builds. |
| B-4 | Migration to electron-builder 27 once stable. |
| B-5 | Resolved 2026-11-28: vendor the verified BtbN zip as a Kine GitHub release asset, pinned by SHA-256 (§5). |
