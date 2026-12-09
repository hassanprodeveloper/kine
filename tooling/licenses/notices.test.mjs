// Run: node --test tooling/licenses/notices.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isDisallowed, render } from './notices.mjs';

const script = fileURLToPath(new URL('./notices.mjs', import.meta.url));

function fixture(deps) {
  const root = mkdtempSync(join(tmpdir(), 'kine-notices-'));
  const app = join(root, 'apps/desktop');
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'app', dependencies: Object.fromEntries(Object.keys(deps).map((n) => [n, '1.0.0'])) }));
  for (const [name, license] of Object.entries(deps)) {
    const dir = join(root, 'apps/desktop/node_modules', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', license }));
    writeFileSync(join(dir, 'LICENSE'), `${name} licence text`);
  }
  return root;
}
const run = (root, ...args) => spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' });

test('--check passes on permissive and LGPL deps', () => {
  const r = run(fixture({ alpha: 'MIT', beta: 'Apache-2.0', gamma: 'LGPL-2.1-or-later' }), '--check');
  assert.equal(r.status, 0, r.stderr);
});

test('--check fails on a GPL dep and names it', () => {
  const r = run(fixture({ alpha: 'MIT', copyleft: 'GPL-3.0-only' }), '--check');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /copyleft@1\.0\.0/);
});

test('--check fails on AGPL', () => {
  assert.equal(run(fixture({ x: 'AGPL-3.0-or-later' }), '--check').status, 1);
});

test('an OR choice with a permissive side is allowed', () => {
  assert.equal(isDisallowed('(MIT OR GPL-3.0)'), false);
  assert.equal(isDisallowed('(MIT AND GPL-2.0)'), true);
  assert.equal(isDisallowed('LGPL-3.0'), false);
});

test('writes the notices file with every package', () => {
  const root = fixture({ alpha: 'MIT', beta: 'ISC' });
  const out = join(root, 'out.txt');
  assert.equal(run(root, '--out', out).status, 0);
  const text = readFileSync(out, 'utf8');
  assert.match(text, /alpha@1\.0\.0\nLicense: MIT/);
  assert.match(text, /beta licence text/);
});

test('the notices head names the OpenCut port', () => {
  assert.match(render([]), /\nCode ported from OpenCut \(opencut-classic, MIT\) is covered in licenses\/opencut-classic\/\.\n/);
});
