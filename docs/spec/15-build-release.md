# 15 — Build & release

## 1. Packaging

| Item | Decision | Source |
|---|---|---|
| Builder | `electron-builder` **26.x** (npm latest 26.18.0). Docs site default is v27 alpha with different keys — use **v26 docs** (`mac.hardenedRuntime`, `win.azureSignOptions`) | https://www.electron.build/v26/docs/mac · https://www.electron.build/v26/docs/win |
| macOS targets | `dmg` + `zip` (zip required for auto-update), separate `arm64` and `x64` builds | https://www.electron.build/docs/features/auto-update |
| Windows targets | NSIS `x64` (Squirrel.Windows not supported by updater) | same |
| Linux | Out of scope (PRD) | — |
| ASAR | On, with embedded integrity validation (fuse) | https://www.electronjs.org/docs/latest/tutorial/fuses |
| extraResources | `migrations/{app,project}`, `ffmpeg/<platform-arch>/{ffmpeg,ffprobe,libs}`, `licenses/`, `skills/starter/` | — |
| Native modules | `better-sqlite3` rebuilt for Electron ABI with `@electron/rebuild` in `postinstall` and before packaging (whether electron-builder rebuilds automatically is UNVERIFIED — don't rely on it) | https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules |

## 2. Fuses (flipped in `afterPack` via `@electron/fuses`)

| Fuse | Release | e2e test build |
|---|---|---|
| RunAsNode | off | off |
| EnableNodeOptionsEnvironmentVariable | off | off |
| EnableNodeCliInspectArguments | off | **on** (Playwright needs it) |
| EnableCookieEncryption | on | on |
| EnableEmbeddedAsarIntegrityValidation | on | on |
| OnlyLoadAppFromAsar | on | on |
| GrantFileProtocolExtraPrivileges | off | off |

Source: https://www.electronjs.org/docs/latest/tutorial/fuses · https://playwright.dev/docs/api/class-electron. CI verifies with `npx @electron/fuses read --app <path>`.

## 3. Signing & notarization

| Platform | Decision | Source |
|---|---|---|
| macOS | **Signing the bundled ffmpeg under hardened runtime (task 1.35, DL-26; notarization, stapling, clean-Mac launch and arm64 NOT RUN in S3):** with ad-hoc signed dylibs, `ffmpeg -version` from the bundle aborts on library validation (`mapping process and mapped file (non-platform) have different Team IDs`); adding `com.apple.security.cs.disable-library-validation` to the ffmpeg/ffprobe entitlements made it run (VERIFIED locally 2026-11-27, [S3.5a](../spikes/S3.md#s35a-signing-with-bundled-ffmpeg-phase-0-scope-dl-26--q-s-10)). A shared real Developer ID Team ID is expected to satisfy it, NOT RUN. Option choice is open (see S3.md proposed deltas). Developer ID Application cert (`CSC_LINK`, `CSC_KEY_PASSWORD`), hardened runtime (v26 default true). Custom entitlements plist **keeps** `com.apple.security.cs.allow-jit`. Notarize with App Store Connect API key: `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`. Bundled ffmpeg binaries and dylibs signed too | https://www.electron.build/docs/notarization · https://www.electron.build/docs/features/code-signing |
| Windows | Azure Trusted Signing via `win.azureSignOptions` (`publisherName` full DN, `endpoint`, `codeSigningAccountName`, `certificateProfileName` — v26 field names UNVERIFIED); env `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`. ffmpeg exe/dlls signed | https://www.electron.build/docs/features/code-signing/code-signing-win |
| Keychain stability | Signed builds so macOS Keychain doesn't re-prompt for `safeStorage` after updates | https://www.electronjs.org/docs/latest/api/safe-storage |

## 4. Auto-update

| Item | Decision | Source |
|---|---|---|
| Library | `electron-updater` 6.8.x, `publish: { provider: github }` | https://www.electron.build/docs/features/auto-update |
| Flow | `autoUpdater.checkForUpdatesAndNotify()` at start + every 6 h; download in background; **install on quit only** (never restart while jobs are in flight; engine resumes jobs after update anyway) | same |
| `crossOriginHeaders` | Current docs mark it required; existence in 6.8.x UNVERIFIED — check at implementation | same |
| Channels | `latest` (stable) and `beta` (opt-in in Settings → About) | — |
| Requirement | macOS updates only work on signed builds | same |
| Dev testing | `dev-app-update.yml` + `forceDevUpdateConfig = true` | same |

## 5. ffmpeg (LGPL)

| Platform | Source | Notes |
|---|---|---|
| macOS arm64 + x64 | Built from source in a cached CI job: no `--enable-gpl`, no `--enable-nonfree`, `--enable-shared`, `--enable-videotoolbox`; codecs used: native `prores_ks`, `h264_videotoolbox`, `hevc_videotoolbox`, `aac`. No well-known LGPL arm64 binary exists (UNVERIFIED that none exists; not a spike question). Pinned 2026-11-27 ([S3.1](../spikes/S3.md#s31-lgpl-ffmpeg-builds)): FFmpeg 9.1 (SHA-256 `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433`) and libvpx v1.17.0 (SHA-256 `1020f184046187baa2985dbde38e0691f49c44088bca7a1842b0236c6081dc0a`); script `tooling/ffmpeg/build-mac.sh`, workflow `.github/workflows/ffmpeg.yml` (`mac-*` jobs on `macos-15` / `macos-15-intel`, `actions/upload-artifact@v7`). Local x64 build PASS without libvpx; arm64 and CI runs NOT RUN (workflow not validated: no remote, no actionlint); libvpx `--target` values `arm64-darwin20-gcc` / `x86_64-darwin20-gcc` UNVERIFIED | https://ffmpeg.org/legal.html · https://github.com/FFmpeg/FFmpeg/blob/master/configure |
| Windows x64 | BtbN `lgpl-shared` build, pinned by release tag + SHA-256; `h264_mf`, `hevc_mf`, `prores_ks` (presence in the BtbN build UNVERIFIED, NOT RUN: see `encoders-present.json` from CI job `media-spike-windows`). As written in `.github/workflows/ffmpeg.yml` the asset is `ffmpeg-n9.0-latest-win64-lgpl-shared-9.0.zip` from the floating `latest` release tag, with `checksums.sha256` fetched from the same release (see open item B-5) | https://github.com/BtbN/FFmpeg-Builds |
| Compliance | Ship LGPL text, configure flags, exact source tarball link/offer in `licenses/ffmpeg/`; About box mention; EULA doesn't forbid reverse engineering. Spawning the CLI as a separate process (legal reading UNVERIFIED but common) | https://ffmpeg.org/legal.html |
| Check | CI job runs `ffmpeg -buildconf` and fails if `--enable-gpl` or `--enable-nonfree` appears | — |

## 6. CI (GitHub Actions)

```mermaid
flowchart LR
  PR[pull_request] --> L[ubuntu: lint, typecheck, unit, contract]
  PR --> M[macos-15 arm64: build test-app, integration, e2e]
  PR --> W[windows-latest: build test-app, integration, e2e]
  N[nightly] --> P[perf on seeded 2h project]
  N --> S[8h soak]
  N --> F[ffmpeg mac build cache refresh]
  T[tag v*] --> R[release: build mac arm64/x64 + win x64, sign, notarize, checksums, draft GitHub release]
```

| Item | Decision |
|---|---|
| Runners | `ubuntu-latest` (x64), `macos-15` (arm64), `macos-15-intel` (x64), `windows-latest` (x64). `macos-14` is no longer listed (fact fix 2026-11-27). Source: https://docs.github.com/en/actions/reference/runners/github-hosted-runners (`docs/research/2026-11-27/Q-F-1-6-7-8.md`) |
| Actions | `actions/checkout@v7`, `pnpm/action-setup@v6` (reads `packageManager`), then `actions/setup-node@v7` with `cache: 'pnpm'` (pnpm must be installed first). Sources: the actions' GitHub READMEs (`docs/research/2026-11-27/Q-F-1-6-7-8.md`) |
| Caching | pnpm store, turbo remote cache off (local cache per job), ffmpeg build artifact keyed by version+flags |
| Secrets | `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `GH_TOKEN` (release publish). No provider keys in CI |
| Release | Draft GitHub release with artifacts + `latest*.yml` + SHA-256 sums; a maintainer publishes after smoke test |
| Branch protection | `main` requires PR checks from [14](14-testing.md#9-ci-gating--policy) |

## 7. Versioning & changelog

| Item | Decision |
|---|---|
| Version | SemVer, single app version in `apps/desktop/package.json`; packages private |
| Commits | Conventional Commits (enforced by commitlint in CI) |
| Changelog / release PRs | **release-please** (manifest mode); tag `v*` triggers release workflow |

## 8. Licensing

| Item | Decision |
|---|---|
| App | MIT |
| Third-party notices | Generated at build (`license-checker`-style script over production deps) into `licenses/THIRD_PARTY_NOTICES.txt`; shown in About |
| Disallowed | GPL/AGPL deps in the shipped app (CI license check fails); Remotion not used (PRD) |

## Open items

| # | Item |
|---|---|
| B-1 | Windows arm64 build. |
| B-2 | Confirm v26 `azureSignOptions` field names and `crossOriginHeaders` in electron-updater 6.8.x. |
| B-3 | Universal mac binary vs two arch builds (download size vs simplicity) — V1: two builds. |
| B-4 | Migration to electron-builder 27 once stable. |
| B-5 | BtbN `FFmpeg-Builds` `latest` is a floating release tag, and autobuild releases are retained for a limited time (14 days, per ruling Q-S-9; not re-verified in S3), so a pinned asset name/SHA-256 may stop resolving, and the checksum fetched from the same release does not independently pin the binary. Decide a pinning/mirroring strategy (e.g. vendor the verified zip as a release asset) before the first release build. |
