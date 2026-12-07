// Runs before `pnpm dev`: builds better-sqlite3 for Electron's ABI into out/native when it is missing.
// `pnpm build` always rebuilds it (scripts/build-native.mjs); dev only needs it once per checkout.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const binary = path.join(root, 'out', 'native', 'node_modules', 'better-sqlite3', 'build', 'Release', 'better_sqlite3.node');

if (fs.existsSync(binary)) process.exit(0);
console.log('native module for Electron is missing; building it once (scripts/build-native.mjs)...');
const res = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-native.mjs')], { stdio: 'inherit' });
process.exit(res.status ?? 1);
