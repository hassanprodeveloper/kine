# S3.5 signing and notarization with bundled ffmpeg

Scope (DL-26, Q-S-10): Phase 0 runs only the local ad-hoc check (`sign-local.sh`). Developer ID signing, notarization and the clean-mac launch are **NOT RUN** (no Apple credentials, no clean Mac) and move to task 1.35.

## Local check (run)

```
KINE_SPIKE_OUT=<repo>/.spike-out bash spikes/package/sign-local.sh
```

Copies the S3.1 x64 build (`bin/` + `lib/`, rpath `@loader_path/../lib`) to `$KINE_SPIKE_OUT/package/Kine Spike.app/Contents/Resources/ffmpeg/darwin-x64/`, signs dylibs, then binaries, then the app with `codesign --force --options runtime --sign -` plus `spikes/package/entitlements.mac.plist` (keeps `com.apple.security.cs.allow-jit`, 15 §3), then `codesign --verify --deep --strict` and runs `ffmpeg -version` from the bundle. Results: `docs/spikes/S3.md` S3.5.

## Full procedure (NOT RUN, for task 1.35)

Env (15 §3, §5): `CSC_LINK`, `CSC_KEY_PASSWORD` (Developer ID Application cert); `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` (App Store Connect API key).

Sourced from spec: Developer ID + hardened runtime + entitlements keeping `allow-jit`, ffmpeg binaries and dylibs signed too, env vars (15 §3). Everything marked UNVERIFIED below is not from the spec or local man output and must be checked at task 1.35.

1. Package with electron-builder: `mac.entitlements` / `mac.entitlementsInherit` pointing at this plist and `extraResources` `ffmpeg/<platform-arch>/...` (15 §1; option names UNVERIFIED). That hardened runtime is on by default in v26 is in 15 §3 ("v26 default true"). Whether electron-builder signs the nested ffmpeg binaries and dylibs itself is UNVERIFIED; if not, sign them first with `codesign --force --options runtime --sign "Developer ID Application: <team>"` (dylibs, then binaries, then app; `--force`, `--options runtime`, `--sign` are from local man codesign; adding `--timestamp` for notarization is UNVERIFIED).
2. Verify: `codesign --verify --deep --strict --verbose=2 "<App>.app"` (used locally). `spctl --assess --type execute -vv "<App>.app"` is UNVERIFIED.
3. Notarize (15 §3 names the three `APPLE_API_*` vars). UNVERIFIED: that electron-builder notarizes automatically when they are set; the manual alternative `xcrun notarytool submit <dmg> --key <AuthKey.p8> --key-id $APPLE_API_KEY_ID --issuer $APPLE_API_ISSUER --wait` and `xcrun stapler staple <dmg>`; confirm with `xcrun notarytool --help` on the release machine.
4. Clean Mac (no dev tools, never saw the build): download the dmg via a browser (quarantine set), drag to Applications, launch, and run an export that spawns the bundled ffmpeg. Pass = Gatekeeper accepts, app launches, ffmpeg spawns.
5. Record on both arm64 and x64 builds; record failures against the ffmpeg dylib layout.
