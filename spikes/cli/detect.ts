// S2.1: find `claude` the way a GUI-launched app must (08-llm-backends.md §1).
// Usage: node spikes/cli/detect.ts [--gui-env] [--platform darwin|win32] [--dry-run] [--override <abs path>]
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { childEnv, inheritedClaudeVarNames, missingFlags, parseVersion, redact, spawnCapture } from './lib.ts';

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(n);
const val = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const platform = val('--platform') ?? process.platform;
const dry = flag('--dry-run');
const guiEnv = flag('--gui-env');
const override = val('--override');
const home = platform === 'win32' ? (process.env.USERPROFILE ?? homedir()) : homedir();
const env = childEnv('s2-1-detect');
const sep = platform === 'win32' ? '\\' : '/';
const j = (...p: string[]) => p.join(sep);

interface Step { source: string; describe: string; run: () => Promise<string | null> }

const lastLine = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() ?? '';

async function npmPrefixBin(): Promise<string | null> {
  const r = await spawnCapture('npm', ['prefix', '-g'], { env, timeoutMs: 5000 });
  const p = lastLine(r.stdout);
  return r.code === 0 && p ? join(p, 'bin', 'claude') : null;
}

function steps(): Step[] {
  const s: Step[] = [];
  if (override) s.push({ source: 'override', describe: `override ${override}`, run: async () => (existsSync(override) ? override : null) });
  if (platform === 'win32') {
    s.push({ source: 'where', describe: 'where.exe claude', run: async () => {
      const r = await spawnCapture('where.exe', ['claude'], { env, timeoutMs: 5000 });
      return r.code === 0 ? (r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] ?? null) : null;
    } });
    for (const p of [j(home, '.local', 'bin', 'claude.exe'), j(process.env.APPDATA ?? j(home, 'AppData', 'Roaming'), 'npm', 'claude.cmd')])
      s.push({ source: 'known-path', describe: p, run: async () => (existsSync(p) ? p : null) });
  } else {
    const shell = process.env.SHELL ?? '/bin/zsh';
    s.push({ source: 'login-shell', describe: `${shell} -ilc 'command -v claude'`, run: async () => {
      const r = await spawnCapture(shell, ['-ilc', 'command -v claude'], { env, timeoutMs: 5000 });
      noise = r.stdout.split('\n').filter(Boolean).length > 1 || r.stderr.trim().length > 0;
      const l = lastLine(r.stdout);
      return r.code === 0 && l.startsWith('/') && existsSync(l) ? l : null;
    } });
    for (const p of [`${home}/.local/bin/claude`, '/opt/homebrew/bin/claude', '/usr/local/bin/claude'])
      s.push({ source: 'known-path', describe: p, run: async () => (existsSync(p) ? p : null) });
    s.push({ source: 'known-path:npm-prefix-g', describe: '$(npm prefix -g)/bin/claude', run: async () => { const p = await npmPrefixBin(); return p && existsSync(p) ? p : null; } });
  }
  return s;
}
let noise = false;

const t0 = Date.now();
const plan = steps();
if (dry) {
  console.log(JSON.stringify({ dryRun: true, platform, guiEnv, order: plan.map((p) => `${p.source}: ${redact(p.describe, { home })}`), then: ['claude --version', 'claude --help'] }, null, 2));
  process.exit(0);
}
if (platform !== process.platform) {
  console.log(`NOT RUN: --platform ${platform} on ${process.platform}`);
  process.exit(0);
}

let path: string | null = null; let source: string | null = null; const timings: Record<string, number> = {};
for (const st of plan) {
  const s0 = Date.now();
  const p = await st.run();
  timings[st.source] = Date.now() - s0;
  if (p) { path = p; source = st.source; break; }
}
let version: string | null = null; let missing: string[] | null = null;
if (path) {
  const v = await spawnCapture(path, ['--version'], { env, timeoutMs: 5000 });
  version = parseVersion(v.stdout);
  const h = await spawnCapture(path, ['--help'], { env, timeoutMs: 10000 });
  missing = h.code === 0 ? missingFlags(h.stdout + '\n' + h.stderr) : null;
}
const elapsedMs = Date.now() - t0;
console.log(JSON.stringify({
  path: path && redact(path, { home }), source, version, missingFlags: missing, elapsedMs,
  resolveMs: timings, loginShellNoise: source === 'login-shell' ? noise : undefined, guiEnv, platform,
  inheritedClaudeVarNames: inheritedClaudeVarNames(), pathEnv: redact(process.env.PATH ?? '', { home }),
}, null, 2));
if (!path) process.exitCode = 1;
