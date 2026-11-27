// S2.7: stream-json + --json-schema, --resume retry turn, CLAUDE_CONFIG_DIR passthrough.
// Usage: node spikes/cli/stream.ts schema-stream|resume-retry|config-dir [--dry-run] [--bin <abs path>]
// Q-S-17: live runs are skipped by the owner. This script has NOT been run live; --dry-run prints the exact argv.
// Budget if run later: <= 5 `claude -p` runs (Q-S-8): schema-stream 1, resume-retry 3 (first, resume, unknown-id resume), config-dir 0.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { childEnv, outDir, redactEvent, spawnCapture } from './lib.ts';
import { buildArgs, stdinLine, runClaude, READ_SCHEMA, type Ev } from './run.ts';

/** Line-oriented NDJSON splitter: partial lines buffered, non-JSON lines -> `stderr` bucket (08 §5). */
export class NdjsonSplitter {
  events: Ev[] = [];
  stderr: string[] = [];
  private buf = '';
  push(chunk: string): void {
    this.buf += chunk;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) { this.line(this.buf.slice(0, i)); this.buf = this.buf.slice(i + 1); }
  }
  end(): void { if (this.buf) this.line(this.buf); this.buf = ''; }
  private line(raw: string): void {
    const t = raw.trim();
    if (!t) return;
    try { const o = JSON.parse(t); if (o && typeof o === 'object' && !Array.isArray(o)) { this.events.push(o); return; } } catch { /* fallthrough */ }
    this.stderr.push(t);
  }
}

export interface Inventory {
  types: string[]; resultIndex: number; resultFollowedByEvents: boolean; initTools: string[]; sessionId?: string;
  subtype?: string; isError?: boolean; hasStructuredOutput: boolean; errors?: unknown[]; numTurns?: number; hasDurationMs: boolean;
  structuredOutputToolEvents: number;
}
/** Event-type inventory; the result is found by `type`, never by position (Q-S-6). */
export function inventory(events: Ev[]): Inventory {
  const types = events.map((e) => (e.subtype ? `${e.type}/${e.subtype}` : String(e.type)));
  let resultIndex = -1;
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'result') { resultIndex = i; break; }
  const r = resultIndex >= 0 ? events[resultIndex] : undefined;
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
  const soEvents = events.filter((e) => e.type === 'assistant' && Array.isArray(e.message?.content) && e.message.content.some((b: Ev) => b?.type === 'tool_use' && b.name === 'StructuredOutput')).length;
  return {
    types, resultIndex, resultFollowedByEvents: resultIndex >= 0 && resultIndex < events.length - 1,
    initTools: init?.tools ?? [], sessionId: r?.session_id ?? init?.session_id,
    subtype: r?.subtype, isError: r?.is_error, hasStructuredOutput: r?.structured_output !== undefined, errors: r?.errors,
    numTurns: r?.num_turns, hasDurationMs: typeof r?.duration_ms === 'number', structuredOutputToolEvents: soEvents,
  };
}

// ---------------------------------------------------------------- scenarios
export const STRICT_SCHEMA = {
  type: 'object', required: ['firstLine'], additionalProperties: false,
  properties: { firstLine: { type: 'string', minLength: 10, pattern: '^kine-spike-' } },
};
const MAX_TURNS = 3;

/** 08 §5: the retry user message. */
export const retryMessage = (issues: string) => `Your previous output failed validation: ${issues}; return the corrected object`;

export function firstRunArgs(sessionId: string, systemPromptFile?: string): string[] {
  return buildArgs({ sessionId, schema: READ_SCHEMA, maxTurns: MAX_TURNS, effort: 'low', systemPromptFile });
}
/** Resume turn: same flags, the stricter schema, `--resume <id>` in place of `--session-id <id>` (08:204). */
export function resumeArgs(sessionId: string, systemPromptFile?: string): string[] {
  const a = buildArgs({ sessionId, schema: STRICT_SCHEMA, maxTurns: MAX_TURNS, effort: 'low', systemPromptFile });
  const i = a.indexOf('--session-id');
  a.splice(i, 2, '--resume', sessionId);
  return a;
}

/** `auth status` reports the config dir; compare with the dir we passed (never read the folder, 08:177). */
export function configDirCheck(passed: string, authStatusStdout: string): { ok: boolean; reported?: string } {
  try {
    const o = JSON.parse(authStatusStdout);
    return { ok: o.configDirectory === passed, reported: o.configDirectory };
  } catch { return { ok: false }; }
}

const FIX = new URL('./fixtures/stream/', import.meta.url).pathname;
const PROMPT = 'Read the file notes.txt in the current directory and return its first line as firstLine.';

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv.find((a) => !a.startsWith('--')) ?? '';
  const arg = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  if (!['schema-stream', 'resume-retry', 'config-dir'].includes(cmd)) { console.error('usage: stream.ts schema-stream|resume-retry|config-dir [--dry-run] [--bin <path>]'); process.exit(2); }
  const live = (c: string) => `NOT RUN (skipped by owner, Q-S-17): KINE_SPIKE_OUT=<abs path> node spikes/cli/stream.ts ${c}`;
  const env = 'process.env minus ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, plus KINE_RUN_ID';
  const sid = '00000000-0000-4000-8000-000000000001'; // placeholder for <session uuid v4>
  const unknownId = '00000000-0000-4000-8000-000000000002'; // placeholder for <unknown uuid v4>

  if (argv.includes('--dry-run')) {
    const sdk = JSON.parse(stdinLine('sdk', PROMPT));
    const plan = {
      'schema-stream': {
        argv: ['claude', ...firstRunArgs(sid, '<project dir>/system.md')], stdinLine: sdk, childEnv: env,
        expected: ['system/init (tools incl. StructuredOutput)', 'result/success with structured_output', 'result may be followed by system/session_state_changed'],
        evidence: 'S2.3 already recorded this on 2.1.330: fixtures/stream/schema-stream.ndjson (= fixtures/read-schema-events.json events)',
      },
      'resume-retry': {
        run1: ['claude', ...firstRunArgs(sid, '<project dir>/system.md')],
        run2: { argv: ['claude', ...resumeArgs(sid, '<project dir>/system.md')], stdinLine: JSON.parse(stdinLine('sdk', retryMessage('<zod issues>'))), expected: 'same session_id continues; valid structured_output against STRICT_SCHEMA' },
        run3_unknownId: { argv: ['claude', ...resumeArgs(unknownId, '<project dir>/system.md')], expected: 'record the error shape (08 §5 fallback: fresh run with issues appended)' },
        childEnv: env,
      },
      'config-dir': {
        argv: ['claude', 'auth', 'status'], extraEnv: { CLAUDE_CONFIG_DIR: '<empty temp dir under $KINE_SPIKE_OUT/cli/config-dir>' }, childEnv: env,
        expected: 'stdout JSON .configDirectory === the passed dir (no model run); then a -p run with the same env -> init/auth succeeds or signs out, never reads the folder',
        evidence: 'S2.2 recorded auth status reflecting CLAUDE_CONFIG_DIR: fixtures/auth-status-signed-out.json (configDirIsEmptyTemp:true)',
      },
    }[cmd];
    console.log(JSON.stringify({ dryRun: true, scenario: cmd, ...plan, liveRun: live(cmd) }, null, 2));
    return;
  }

  const home = homedir();
  const bin = arg('--bin') ?? join(home, '.local/bin/claude');
  if (!existsSync(bin)) { console.log('NOT RUN: claude not found at ~/.local/bin/claude; pass --bin <abs path>'); return; }
  const raw = outDir('cli');
  const clean = (v: unknown) => redactEvent(v, { home, spikeOut: raw });
  const mkProject = (tag: string) => {
    const runId = `s2-7-${tag}-${randomUUID().slice(0, 8)}`;
    const dir = join(raw, 'projects', runId); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'system.md'), 'You are a read-only assistant. Use only the tools you are given. Answer through the structured output.\n');
    writeFileSync(join(dir, 'notes.txt'), 'kine-spike-notes-first-line-7f3a\nsecond line\n');
    return { runId, dir };
  };
  const save = (name: string, events: Ev[]) => { mkdirSync(FIX, { recursive: true }); writeFileSync(join(FIX, name), events.map((e) => JSON.stringify(clean(e))).join('\n') + '\n'); console.log(`saved fixtures/stream/${name}`); };

  if (cmd === 'config-dir') {
    const d = mkdtempSync(join(outDir('cli'), 'config-dir-'));
    const r = await spawnCapture(bin, ['auth', 'status'], { env: { ...childEnv('s2-7-config'), CLAUDE_CONFIG_DIR: d } });
    console.log(JSON.stringify({ exit: r.code, ...configDirCheck(d, r.stdout) }));
    return;
  }
  const { runId, dir } = mkProject(cmd);
  const sessionId = randomUUID();
  const r1 = await runClaude({ bin, args: firstRunArgs(sessionId, join(dir, 'system.md')), stdin: stdinLine('sdk', PROMPT), env: childEnv(runId), cwd: dir });
  const inv1 = inventory(r1.events);
  console.log(JSON.stringify({ run: 'first', ...inv1 }));
  if (cmd === 'schema-stream') { save('schema-stream.ndjson', r1.events); return; }
  const r2 = await runClaude({ bin, args: resumeArgs(sessionId, join(dir, 'system.md')), stdin: stdinLine('sdk', retryMessage('firstLine must match ^kine-spike- and be >= 10 chars')), env: childEnv(runId), cwd: dir });
  const inv2 = inventory(r2.events);
  console.log(JSON.stringify({ run: 'resume', sameSession: inv2.sessionId === inv1.sessionId, ...inv2 }));
  const r3 = await runClaude({ bin, args: resumeArgs(randomUUID(), join(dir, 'system.md')), stdin: stdinLine('sdk', retryMessage('x')), env: childEnv(runId), cwd: dir });
  console.log(JSON.stringify({ run: 'resume-unknown', exit: r3.exitCode, stderr: clean(r3.stderr), ...inventory(r3.events) }));
  save('resume-retry.ndjson', [...r1.events, ...r2.events, ...r3.events]);
}

if (import.meta.main) await main();
