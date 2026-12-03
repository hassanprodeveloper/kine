// DL-76: macOS reads the menu-bar name from the running bundle's Info.plist, so in dev we set
// CFBundleName and CFBundleDisplayName in Electron.app to "Kine". Never touches the bundle id,
// the executable or the helper plists. `--revert` writes "Electron". Idempotent; no-op off macOS.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KEYS = ['CFBundleName', 'CFBundleDisplayName'];

function plutil(args) {
  const r = spawnSync('plutil', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`plutil ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function read(plist, key) {
  const r = spawnSync('plutil', ['-extract', key, 'raw', '-o', '-', plist], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** Sets both keys to `name` in `plist`. Returns the keys it changed. */
export function applyAppName(plist, name, platform = process.platform) {
  if (platform !== 'darwin') return [];
  const changed = [];
  for (const key of KEYS) {
    if (read(plist, key) === name) continue;
    plutil(['-replace', key, '-string', name, plist]);
    changed.push(key);
  }
  return changed;
}

export function electronPlistPath() {
  const require = createRequire(import.meta.url);
  const electronDir = path.dirname(require.resolve('electron/package.json'));
  return path.join(electronDir, 'dist', 'Electron.app', 'Contents', 'Info.plist');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'darwin') {
    console.log('dev-app-name: not macOS, nothing to do');
  } else {
    const name = process.argv.includes('--revert') ? 'Electron' : 'Kine';
    const plist = electronPlistPath();
    const changed = applyAppName(plist, name);
    console.log(changed.length ? `dev-app-name: set ${changed.join(', ')} to "${name}" in ${plist}` : `dev-app-name: already "${name}"`);
  }
}
