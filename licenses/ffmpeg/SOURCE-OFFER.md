# FFmpeg source offer

Kine bundles FFmpeg, built as an LGPL v2.1+ shared build (no `--enable-gpl`, no `--enable-nonfree`). Kine does not modify FFmpeg. The licence text is `LGPL-2.1.txt` in this folder.

You can get the exact source of what Kine ships from the links below. If a link stops working, open an issue on the Kine repository and the source will be provided for at least three years after the release that shipped it.

## macOS (arm64 and x64): built by `tooling/ffmpeg/build-mac.sh`

| Part | Source | SHA-256 |
|---|---|---|
| FFmpeg 9.1 | https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz | `1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433` |
| libvpx v1.17.0 (when bundled) | https://github.com/webmproject/libvpx/archive/refs/tags/v1.17.0.tar.gz | `1020f184046187baa2985dbde38e0691f49c44088bca7a1842b0236c6081dc0a` |

FFmpeg configure flags (the `CONFIGURE` array of `build-mac.sh`; `<prefix>` and `<arch>` are the build's):

```
./configure --prefix=<prefix> --arch=<arch> --cc="clang -arch <arch>"
  --enable-shared --disable-static --disable-autodetect --enable-zlib
  --enable-videotoolbox --disable-doc --disable-debug
  --install-name-dir=@rpath --extra-ldexeflags=-Wl,-rpath,@loader_path/../lib
  [--enable-libvpx] [--disable-x86asm on x86_64 without nasm]
```

libvpx configure flags: `--target=<arm64|x86_64>-darwin20-gcc --enable-vp9 --enable-pic --disable-examples --disable-tools --disable-docs --disable-unit-tests --enable-static --disable-shared`.

Every build also writes its own `buildconf.txt` and a provenance file next to the binaries.

## Windows (x64): BtbN FFmpeg-Builds, unmodified

| Part | Binary and source | SHA-256 |
|---|---|---|
| FFmpeg n9.1-7-gb19b76de55, `win64-lgpl-shared` | https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n9.1-7-gb19b76de55-win64-lgpl-shared-9.1.zip | `6a8af335105d39a89a4314b03d913e5e2d37a54301ba3c88e9d4a02b04fdced7` |

The build scripts and configure flags are in https://github.com/BtbN/FFmpeg-Builds (tag `autobuild-2026-11-30-12-45`; the month-end builds are kept for two years). The FFmpeg commit is `b19b76de55` of https://github.com/FFmpeg/FFmpeg. Pin source: `tooling/ffmpeg/provision.sh` and `docs/research/2026-12-03/PL-19.md`.
