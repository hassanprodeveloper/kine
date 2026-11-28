# Bundled ffmpeg

Binaries are not committed (`.gitignore`: `apps/desktop/resources/ffmpeg/*/`). Provision them with

```
tooling/ffmpeg/provision.sh <darwin-arm64|darwin-x64|win32-x64>
```

Source, first match wins: `KINE_FFMPEG_DIR` (a local bundle, e.g. `.spike-out/ffmpeg/darwin-x64`), `tooling/ffmpeg/build-mac.sh` (macOS), or the pinned BtbN dated autobuild with its SHA-256 (Windows; pin in the script header).

Layout (P10-m), one directory per `<platform>-<arch>`:

```
<platform>-<arch>/
  bin/ffmpeg[.exe]  bin/ffprobe[.exe]   (Windows: the DLLs sit in bin/ too)
  lib/*.dylib                           (macOS only; rpath @loader_path/../lib)
  LICENSE.ffmpeg.txt  SOURCE.txt  buildconf.txt
```

The engine finds `paths.resources/ffmpeg/<platform>-<arch>/bin/ffmpeg[.exe]`. Tests use `KINE_FFMPEG_DIR` and skip with a visible reason when it is unset.
