// S2.2: capture `claude auth status` and the Test ping, signed in and signed out (08-llm-backends.md §2, §6).
// Usage: node spikes/cli/auth.ts status|ping|signed-out [--dry-run] [--bin <abs path>] [--save]
// Never reads credential/session files; signed-out is simulated with an empty CLAUDE_CONFIG_DIR (Q-S-r12).
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { childEnv, findMarkers, outDir, pingSummary, redact, redactAuthStatus, spawnCapture, type CaptureResult } from './lib.ts';

const argv = process.argv.slice(2);
const cmd = argv.find((a) => !a.startsWith('--')) ?? '';
const dry = argv.includes('--dry-run');
const save = argv.includes('--save');
const binArg = (() => { const i = argv.indexOf('--bin'); return i >= 0 ? argv[i + 1] : undefined; })();
const home = homedir();
const PING = ['-p', 'Reply with OK', '--output-format', 'json', '--tools', '', '--max-turns', '1'];
const fixtures = new URL('./fixtures/', import.meta.url).pathname;

if (!['status', 'ping', 'signed-out'].includes(cmd)) { console.error('usage: auth.ts status|ping|signed-out [--dry-run] [--bin <path>] [--save]'); process.exit(2); }

async function resolveBin(): Promise<string> {
  if (binArg) return binArg;
  const shell = process.env.SHELL ?? '/bin/zsh';
  const r = await spawnCapture(shell, ['-ilc', 'command -v claude'], { env: childEnv('s2-2-resolve'), timeoutMs: 5000 });
  const l = r.stdout.split('\n').map((s) => s.trim()).filter(Boolean).pop() ?? '';
  if (!l.startsWith('/') || !existsSync(l)) throw new Error('claude not found; pass --bin <abs path>');
  return l;
}

const clean = (t: string) => redact(t, { home });
const describe = (r: CaptureResult) => ({ exitCode: r.code, signal: r.signal, timedOut: r.timedOut, elapsedMs: r.elapsedMs, error: r.error });
function writeFixture(name: string, data: unknown) {
  if (!save) return;
  mkdirSync(fixtures, { recursive: true });
  writeFileSync(join(fixtures, name), JSON.stringify(data, null, 2) + '\n');
  console.log(`saved fixtures/${name}`);
}

function statusFixture(r: CaptureResult, extra: Record<string, unknown> = {}) {
  let json: Record<string, unknown> | null = null;
  try { json = redactAuthStatus(JSON.parse(r.stdout), { home }); } catch { /* not JSON */ }
  return {
    command: 'claude auth status', ...describe(r), ...extra,
    stdoutJson: json, fields: json ? Object.keys(json) : null,
    stdoutText: json ? undefined : clean(r.stdout), stderr: clean(r.stderr),
    markers: findMarkers(r.stdout + r.stderr),
  };
}
function pingFixture(r: CaptureResult, extra: Record<string, unknown> = {}) {
  let result: unknown;
  try { const o = JSON.parse(r.stdout); result = typeof o.result === 'string' ? clean(o.result) : undefined; } catch { /* */ }
  const summary = pingSummary(r.stdout);
  return {
    command: `claude ${PING.map((a) => (a === '' ? "''" : /\s/.test(a) ? `'${a}'` : a)).join(' ')}`, ...describe(r), ...extra,
    summary, result, stdoutText: summary.parsed ? undefined : clean(r.stdout),
    stderr: clean(r.stderr), markers: findMarkers(r.stdout + r.stderr),
  };
}

if (dry) {
  const steps = cmd === 'status' ? [['claude', 'auth', 'status']]
    : cmd === 'ping' ? [['claude', ...PING]]
    : [['claude', 'auth', 'status', '(CLAUDE_CONFIG_DIR=<empty temp dir>)'], ['claude', ...PING, '(same env; only if auth status exits non-zero)']];
  console.log(JSON.stringify({ dryRun: true, cmd, steps, childEnv: 'process.env minus ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, plus KINE_RUN_ID', save }, null, 2));
  process.exit(0);
}

const bin = await resolveBin();
const env = childEnv(`s2-2-${cmd}`);
const raw = outDir('cli');

if (cmd === 'status') {
  const r = await spawnCapture(bin, ['auth', 'status'], { env, timeoutMs: 15000 });
  writeFileSync(join(raw, 'auth-status-signed-in.raw.json'), JSON.stringify(r, null, 2));
  const f = statusFixture(r);
  console.log(JSON.stringify(f, null, 2));
  writeFixture('auth-status-signed-in.json', f);
} else if (cmd === 'ping') {
  const r = await spawnCapture(bin, PING, { env, timeoutMs: 120000 });
  writeFileSync(join(raw, 'ping-signed-in.raw.json'), JSON.stringify(r, null, 2));
  const f = pingFixture(r);
  console.log(JSON.stringify(f, null, 2));
  writeFixture('ping-signed-in.json', f);
} else {
  const dir = mkdtempSync(join(raw, 'signed-out-'));
  const so = { ...env, CLAUDE_CONFIG_DIR: dir };
  const s = await spawnCapture(bin, ['auth', 'status'], { env: so, timeoutMs: 15000 });
  writeFileSync(join(raw, 'auth-status-signed-out.raw.json'), JSON.stringify(s, null, 2));
  const sf = statusFixture(s, { configDirIsEmptyTemp: true });
  console.log(JSON.stringify(sf, null, 2));
  writeFixture('auth-status-signed-out.json', sf);
  if (s.code === 0) {
    const note = { notRun: true, reason: 'auth status still exits 0 (signed in) under an empty CLAUDE_CONFIG_DIR; the signed-out ping was not run (it would spend a model run)', manual: 'Sign out in a throwaway OS user, then run `node spikes/cli/auth.ts signed-out --save`.' };
    console.log(JSON.stringify(note, null, 2));
    writeFixture('ping-signed-out.json', note);
  } else {
    const p = await spawnCapture(bin, PING, { env: so, timeoutMs: 120000 });
    writeFileSync(join(raw, 'ping-signed-out.raw.json'), JSON.stringify(p, null, 2));
    const pf = pingFixture(p, { configDirIsEmptyTemp: true });
    console.log(JSON.stringify(pf, null, 2));
    writeFixture('ping-signed-out.json', pf);
  }
}
