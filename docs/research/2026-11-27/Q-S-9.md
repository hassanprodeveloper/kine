# Q-S-9 findings (checked 2026-11-27)

Note: I did not re-read docs/spec files (the Grep of slice-S.md was enough for context). No checksum values were computed. WebFetch summarizes pages, so quotes are as returned by the fetch tool.

## 1. FFmpeg latest stable
- Version: 9.1 "Gauss". Quote: "9.1 was released on 2026-11-20." (https://ffmpeg.org/download.html)
- Tarball: https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz (bz2/gz variants also listed).
- Checksum: NOT STATED. The download page mentions no SHA-256 or other hash. UNVERIFIED that any sha256 file is published, so pin a SHA-256 you compute yourself from the verified tarball.
- Signature: https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz.asc. Quote: "All FFmpeg releases are cryptographically signed with our public PGP key and should be verified for authenticity."
- Post-quantum signature: https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz.pq.asc. Quote: "A release that also has a `.pq.asc` file carries post-quantum signatures."

## 2. LGPL flags
- https://ffmpeg.org/legal.html, quote: compile "**without** "--enable-gpl" and **without** "--enable-nonfree"". Also "Make sure your program is not using any GPL libraries (notably libx264)." Link dynamically (DLLs on Windows).
- legal.html does not mention libvpx, videotoolbox, version3 or `-L`/`-buildconf`.
- LICENSE.md (https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/LICENSE.md): "None of these parts are used by default, you have to explicitly pass `--enable-gpl` to configure to activate them." Nonfree: "pass `--enable-nonfree` to configure. This will cause the resulting binary to be unredistributable." `--enable-version3` is needed only for the listed libs (gmp, libaribb24, liblensfun, mbedTLS, OpenCORE, VisualOn and others). libvpx and VideoToolbox are not mentioned in LICENSE.md.
- configure (master, https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/configure):
  - `--enable-libvpx` is "enable VP8 and VP9 de/encoding via libvpx [no]". libvpx is in EXTERNAL_LIBRARY_LIST and not in the GPL, NONFREE or VERSION3 lists (as far as the fetched part shows).
  - `prores_ks_encoder_select="fdctdsp"`. There is no gpl/nonfree dependency on that line.
  - `h264_videotoolbox_encoder_select="atsc_a53 videotoolbox_encoder"` and `hevc_videotoolbox_encoder_select="atsc_a53 videotoolbox_encoder"`. videotoolbox is not in the gpl/nonfree lists.
  - `libvpx_vp9_encoder_deps="libvpx"`. libvpx needs version >= 1.4.0 (`check_pkg_config libvpx_vp9_encoder "vpx >= 1.4.0" ...`).
- libvpx license: BSD 3-Clause. The LICENSE file begins "Copyright (c) 2010, The WebM Project authors. All rights reserved. Redistribution and use in source and binary forms, with or without modification, are permitted" (https://raw.githubusercontent.com/webmproject/libvpx/main/LICENSE). The fetch tool inferred "BSD 3-Clause" from the text.
- So the configure lists do not require gpl/nonfree/version3 for videotoolbox, prores_ks or libvpx. No FFmpeg page states "LGPL-compatible" outright. The mechanism is that these are not in the gated lists. Confirm with `ffmpeg -L` on the built binary.
- `--disable-x86asm`: help text "  --disable-x86asm         disable use of standalone x86 assembly". Failure message when nasm is missing or too old: "nasm not found or too old. Please install/update nasm or use --disable-x86asm for a build without hand-optimized assembly." No official statement on speed impact beyond "without hand-optimized assembly".
- nasm minimum version: NOT STATED numerically in configure (fetched portion, with a few parts of the file unread) or in doc/platform.texi. platform.texi says only "macOS on x86 requires @command{nasm} to build most of the optimized assembly functions." UNVERIFIED. Latest NASM stable is 3.02 (2026-06-29) per https://www.nasm.us/. Pick that, or whatever version Homebrew installs.

## 3. libvpx
- Latest tag: v1.17.0 (tag date Aug 21, 2026; newer than v1.17.0-rc2 and v1.16.0 from Jan 21, 2026). Source: https://github.com/webmproject/libvpx/tags
- Archives: https://github.com/webmproject/libvpx/archive/refs/tags/v1.17.0.tar.gz (and .zip).
- Checksum: not stated. GitHub archive tarballs are not guaranteed byte-stable, so pin a git commit or tag SHA, or a SHA-256 you compute.

## 4. BtbN FFmpeg-Builds (https://github.com/BtbN/FFmpeg-Builds and /releases)
- Release tags seen: `latest` (floating, "Latest Auto-Build") and `autobuild-YYYY-MM-DD-HH-MM`, e.g. `autobuild-2026-11-27-12-42`. README quote: "The special "latest" build floats and provides consistent URLs always pointing to the latest build." and "The last 14 daily builds are kept."
- Asset names on the `latest` release: `ffmpeg-master-latest-win64-lgpl-shared.zip`, `ffmpeg-n9.0-latest-win64-lgpl-shared-9.0.zip`, `ffmpeg-n8.1-latest-win64-lgpl-shared-8.1.zip`. There is NO 9.1 build listed. The README's version addins go up to 9.0.
- Dated autobuild tag asset (example): `ffmpeg-N-129333-g7fdb4c2341-win64-lgpl-shared.zip` (master). A versioned dated asset name was not seen, so UNVERIFIED.
- Pinning caveat: the `latest` asset names are stable but the content floats. Pin an `autobuild-...` tag plus its SHA-256. The 14-day retention means a pinned tag can disappear, so mirror the zip or record the hash and refresh. The README does not mention retention beyond daily builds.
- Checksums: the README does not mention them. The `latest` release has an asset `checksums.sha256` (5.17 KB). The `autobuild-*` tags did not show one in the fetched content, so UNVERIFIED per tag.
- Variants (README quotes): "`lgpl` Lacking libraries that are GPL-only. Most prominently libx264 and libx265." "`lgpl-shared`: Same again, but with the lgpl set of dependencies." Shared variants ship "the libav* family of shared libs instead of pure static executables."
- The BtbN README does not say whether `--enable-gpl` is absent in lgpl. Verify with `-buildconf`.

## 5. GitHub runners (https://github.com/actions/runner-images)
- macOS 26 Intel: `macos-latest-large`, `macos-26-intel`, `macos-26-large`
- macOS 26 arm64: `macos-latest`, `macos-26`, `macos-26-xlarge`
- macOS 15 Intel: `macos-15-large`, `macos-15-intel`
- macOS 15 arm64: `macos-15`, `macos-15-xlarge`
- Also `xcode-27` and `xcode-27-xlarge` (arm64).
- macos-14: not listed (confirmed). macos-13 and macos-14 are not in the table.
- Your labels `macos-15` (arm64) and `macos-15-intel` (x64) are confirmed. `macos-26` and `macos-26-intel` also exist.
- Homebrew: preinstalled. The macos-15-arm64 readme lists "Homebrew 7.0.14". nasm is NOT in the preinstalled list, so `brew install nasm` is needed. "pkgconf 3.0.11" is listed (not "pkg-config"). Whether the `pkg-config` command is provided was not stated, so `brew install pkg-config` or `pkgconf` stays safe. I only fetched the arm64 readme, not the macos-15-intel readme.

## 6. `-buildconf`
- https://ffmpeg.org/ffmpeg.html (Generic options): "-buildconf: Show the build configuration, one option per line." and "-L, -license: Show license."
