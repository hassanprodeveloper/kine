#!/usr/bin/env node
// Third-party notices (spec 15 §8, Q-9-17): walks the production dependency tree of apps/desktop, writes
// licenses/THIRD_PARTY_NOTICES.txt, and with --check exits 1 on a GPL/AGPL production dependency.
// No dependencies: reads package.json `license`/`licenses` and each package's LICENSE file.
// Usage: node tooling/licenses/notices.mjs [--check] [--root <dir>] [--out <file>]
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

/** Normalises package.json `license` / `licenses` to one SPDX-ish string ('UNKNOWN' when absent). */
export function licenseOf(pkg) {
  if (typeof pkg.license === 'string') return pkg.license;
  if (pkg.license && typeof pkg.license.type === 'string') return pkg.license.type;
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
    return pkg.licenses.map((l) => (typeof l === 'string' ? l : l.type)).join(' OR ');
  }
  return 'UNKNOWN';
}

/** True when a licence expression forces GPL/AGPL: every OR alternative is GPL/AGPL, or any AND term is. LGPL is allowed. */
export function isDisallowed(expr) {
  const e = expr.replace(/[()]/g, ' ').trim();
  const gpl = (t) => /^A?GPL(-|$|\s|\+)/i.test(t.trim());
  return e
    .split(/\s+OR\s+/i)
    .every((alt) => alt.split(/\s+AND\s+/i).some(gpl));
}

function locate(name, fromDir) {
  let dir = fromDir;
  for (;;) {
    const candidate = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return dirname(realpathSync(candidate));
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function licenseText(dir) {
  const file = readdirSync(dir).find((f) => /^(licen[sc]e|copying|notice)(\.|$)/i.test(f));
  return file ? readFileSync(join(dir, file), 'utf8').trim() : '';
}

/** Production dependency closure of `<root>/apps/desktop` (or `<root>` when it has no apps/desktop). Workspace (`@kine/*`) and private packages are skipped. */
export function collect(root) {
  const appDir = existsSync(join(root, 'apps/desktop/package.json')) ? join(root, 'apps/desktop') : root;
  const seen = new Map();
  const missing = [];
  const visit = (name, from) => {
    const dir = locate(name, from);
    if (dir === null) return void missing.push(name);
    if (seen.has(dir)) return;
    const pkg = readJson(join(dir, 'package.json'));
    if (pkg.private === true || name.startsWith('@kine/')) {
      // First-party: its own prod deps still ship.
      seen.set(dir, null);
    } else {
      seen.set(dir, { name: pkg.name ?? name, version: pkg.version ?? '', license: licenseOf(pkg), text: licenseText(dir), homepage: typeof pkg.homepage === 'string' ? pkg.homepage : '' });
    }
    for (const dep of Object.keys({ ...(pkg.dependencies ?? {}), ...(pkg.optionalDependencies ?? {}) })) visit(dep, dir);
  };
  const root_pkg = readJson(join(appDir, 'package.json'));
  for (const dep of Object.keys(root_pkg.dependencies ?? {})) visit(dep, appDir);
  const packages = [...seen.values()].filter(Boolean).sort((a, b) => (a.name + a.version).localeCompare(b.name + b.version));
  return { packages, missing };
}

export function render(packages) {
  const head = 'Kine is released under the MIT licence (see LICENSE). It includes the third-party software below.\nFFmpeg is covered separately in licenses/ffmpeg/.\nCode ported from OpenCut (opencut-classic, MIT) is covered in licenses/opencut-classic/.\n';
  const body = packages
    .map((p) => `${'='.repeat(72)}\n${p.name}@${p.version}\nLicense: ${p.license}${p.homepage ? `\n${p.homepage}` : ''}\n\n${p.text || '(no licence file in the package; see its homepage)'}\n`)
    .join('\n');
  return `${head}\n${body}`;
}

export function main(argv) {
  const arg = (flag) => (argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined);
  const root = resolve(arg('--root') ?? join(dirname(fileURLToPath(import.meta.url)), '../..'));
  const { packages, missing } = collect(root);
  const bad = packages.filter((p) => isDisallowed(p.license));
  for (const p of bad) console.error(`disallowed licence (GPL/AGPL): ${p.name}@${p.version} ${p.license}`);
  if (missing.length > 0) console.error(`not installed (skipped): ${missing.join(', ')}`);
  if (argv.includes('--check')) {
    if (bad.length > 0) return 1;
    console.log(`licence check ok: ${packages.length} production packages, none GPL/AGPL`);
    return 0;
  }
  const out = resolve(arg('--out') ?? join(root, 'licenses/THIRD_PARTY_NOTICES.txt'));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render(packages));
  console.log(`wrote ${out} (${packages.length} packages)`);
  return bad.length > 0 ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
