// DL-30 / Q-1-7: ad-hoc sign the packaged mac app (hardened runtime off, no entitlements, no notarization).
// Order (S3.5a): bundled ffmpeg dylibs -> ffmpeg/ffprobe -> the .app (--deep re-seals Electron's own
// frameworks, whose signatures the fuse flip and Info.plist edits invalidated), then codesign --verify.
/* eslint-disable @typescript-eslint/no-require-imports -- electron-builder loads hooks as CommonJS */
'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function codesign(args) {
  execFileSync('codesign', args, { stdio: 'inherit' });
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

module.exports = async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const resources = path.join(app, 'Contents', 'Resources');
  const ffRoot = path.join(resources, 'ffmpeg');
  const sign = (f) => codesign(['--force', '--sign', '-', f]);

  if (fs.existsSync(ffRoot)) {
    for (const arch of fs.readdirSync(ffRoot)) {
      const lib = path.join(ffRoot, arch, 'lib');
      if (fs.existsSync(lib)) walk(lib).filter((f) => f.endsWith('.dylib')).forEach(sign);
      for (const b of ['ffmpeg', 'ffprobe']) {
        const bin = path.join(ffRoot, arch, 'bin', b);
        if (fs.existsSync(bin)) sign(bin);
      }
    }
  }
  codesign(['--force', '--deep', '--sign', '-', app]);
  codesign(['--verify', '--deep', '--strict', '--verbose=2', app]);
};
