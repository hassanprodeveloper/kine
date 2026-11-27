#!/usr/bin/env bash
# S3.5a local check (DL-26 / Q-S-10): ad-hoc sign the S3.1 ffmpeg build inside a mock app
# bundle with hardened runtime, verify, run ffmpeg from inside the bundle.
# Usage: KINE_SPIKE_OUT=<dir> bash spikes/package/sign-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="${KINE_SPIKE_OUT:?set KINE_SPIKE_OUT}"
SRC="$OUT/ffmpeg/darwin-x64"
APP="$OUT/package/Kine Spike.app"
DEST="$APP/Contents/Resources/ffmpeg/darwin-x64"
ENT="$HERE/entitlements.mac.plist"

[ -x "$SRC/bin/ffmpeg" ] || { echo "missing $SRC/bin/ffmpeg (run S3.1 first)"; exit 2; }
rm -rf "$APP"
mkdir -p "$DEST" "$APP/Contents/MacOS"
# Keep the S3.1 layout (bin/ + lib/): ffmpeg's rpath is @loader_path/../lib.
cp -R "$SRC/bin" "$SRC/lib" "$DEST/"
rm -rf "$DEST/lib/pkgconfig"
cat > "$APP/Contents/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>dev.kine.spike</string>
<key>CFBundleName</key><string>Kine Spike</string>
<key>CFBundleExecutable</key><string>stub</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>
PL
printf '#!/bin/sh\nexit 0\n' > "$APP/Contents/MacOS/stub"; chmod +x "$APP/Contents/MacOS/stub"

SIGN=(codesign --force --options runtime --sign - --timestamp=none)
# 1. real dylibs (not symlinks), 2. binaries with entitlements, 3. the app bundle
find "$DEST/lib" -type f -name '*.dylib' -print0 | while IFS= read -r -d '' f; do "${SIGN[@]}" "$f"; done
for b in ffmpeg ffprobe; do "${SIGN[@]}" --entitlements "$ENT" "$DEST/bin/$b"; done
"${SIGN[@]}" --entitlements "$ENT" "$APP/Contents/MacOS/stub"
"${SIGN[@]}" --entitlements "$ENT" "$APP"

codesign --verify --deep --strict --verbose=2 "$APP"
echo "VERIFY: OK (codesign --verify --deep --strict)"
codesign -dv --verbose=4 "$DEST/bin/ffmpeg" 2>&1 | grep -E 'flags=|Signature|Identifier|Format|TeamIdentifier|Runtime'
codesign -d --entitlements - "$DEST/bin/ffmpeg" 2>&1 | grep -E 'allow-jit' || true

# Run from inside the bundle (library validation: hardened runtime + ad-hoc dylibs).
# A failure is a recorded finding, not a script error (Q-S-10 acceptance); exit stays 0.
run_probe() { "$DEST/bin/ffmpeg" -version 2>&1 | head -1; return "${PIPESTATUS[0]}"; }
if run_probe; then
  echo "LIBRARY-VALIDATION: baseline OK (ffmpeg loaded ad-hoc dylibs under hardened runtime)"
else
  echo "LIBRARY-VALIDATION: baseline FAILED (ad-hoc dylibs have no shared Team ID)"
  # Variant: add disable-library-validation to the ffmpeg executables only.
  VENT="$OUT/package/entitlements.variant.plist"
  cat > "$VENT" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>com.apple.security.cs.allow-jit</key><true/>
<key>com.apple.security.cs.disable-library-validation</key><true/>
</dict></plist>
PL
  for b in ffmpeg ffprobe; do "${SIGN[@]}" --entitlements "$VENT" "$DEST/bin/$b"; done
  if run_probe; then
    echo "LIBRARY-VALIDATION: variant OK with com.apple.security.cs.disable-library-validation on ffmpeg/ffprobe"
  else
    echo "LIBRARY-VALIDATION: variant FAILED too"
  fi
fi
"$DEST/bin/ffprobe" -version 2>&1 | head -1 || true
