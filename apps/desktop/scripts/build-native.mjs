// Q-1-2: build better-sqlite3 for Electron's ABI into out/native (the vitest/core build keeps the Node ABI).
// Copies the package source, rebuilds it with @electron/rebuild, and fails if the .node file is missing.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const ELECTRON_VERSION = '45.5.0';

const moduleDir = path.join(root, 'out', 'native');
const target = path.join(moduleDir, 'node_modules', 'better-sqlite3');
const source = path.dirname(require.resolve('better-sqlite3/package.json'));

fs.rmSync(moduleDir, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
for (const entry of ['package.json', 'binding.gyp', 'src', 'deps', 'lib']) {
  const from = path.join(source, entry);
  if (!fs.existsSync(from)) {
    if (entry === 'package.json' || entry === 'lib') throw new Error(`better-sqlite3 is missing ${entry} at ${source}`);
    continue;
  }
  fs.cpSync(from, path.join(target, entry), { recursive: true, dereference: true });
}
// binding.gyp reads `require('node-addon-api').include` at build time: ship better-sqlite3's own dependency.
const addonApiSrc = path.dirname(createRequire(path.join(source, 'package.json')).resolve('node-addon-api/package.json'));
fs.cpSync(addonApiSrc, path.join(moduleDir, 'node_modules', 'node-addon-api'), { recursive: true, dereference: true });
fs.writeFileSync(
  path.join(moduleDir, 'package.json'),
  JSON.stringify({ name: 'kine-native', private: true, version: '0.0.0', dependencies: { 'better-sqlite3': '*' } }),
);

// package.json is not exported by @electron/rebuild; its `bin` is lib/cli.js, next to the main entry.
const cli = path.join(path.dirname(require.resolve('@electron/rebuild')), 'cli.js');
const res = spawnSync(
  process.execPath,
  [cli, '--version', ELECTRON_VERSION, '--module-dir', moduleDir, '--only', 'better-sqlite3', '--force'],
  { stdio: 'inherit' },
);
if (res.status !== 0) throw new Error(`electron-rebuild failed (exit ${res.status ?? res.signal})`);

const binding = path.join(target, 'build', 'Release', 'better_sqlite3.node');
if (!fs.existsSync(binding)) throw new Error(`expected native binding missing: ${binding}`);
console.log(`native: ${binding}`);
