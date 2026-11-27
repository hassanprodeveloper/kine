// S2.3: validate the 08 §4 headless flag combination against the real CLI.
// Usage: node spikes/cli/run.ts read-schema|write-denied|strip-key [--dry-run] [--bin <abs path>] [--no-save]
//        node spikes/cli/run.ts write-denied --probe-write   (non-§4 probe, see PROBE_TOOLS)
// Budget: <= 6 `claude -p` runs (Q-S-8): stdin probe (<=3, doubles as read-schema) + write-denied 1 + write probe 1 + strip-key 2.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { childEnv, outDir, redactEvent, spawnCapture, roundCost } from './lib.ts';

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];
export const STDIN_SHAPES = ['sdk', 'no-parent', 'string-content'] as const;
export type StdinShape = (typeof STDIN_SHAPES)[number];

export const READ_SCHEMA = { type: 'object', required: ['firstLine'], additionalProperties: false, properties: { firstLine: { type: 'string' } } };

export interface RunOpts { sessionId: string; schema: unknown; maxTurns: number; systemPromptFile?: string; effort?: Effort; tools?: string; disallowedTools?: string }

/** NON-§4 probe only (S2.3 fix round): Write made available to see the dontAsk denial. Never copy this tool set. */
export const PROBE_TOOLS = 'Read,Glob,Grep,Write';
export const PROBE_DISALLOWED = 'Bash,Edit,NotebookEdit,WebFetch,WebSearch,Task,mcp__*';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** 08 §4 block, in order. */
export function buildArgs(o: RunOpts): string[] {
  if (!UUID_V4.test(o.sessionId)) throw new Error('sessionId must be a UUID v4 (08:203)');
  if (o.effort !== undefined && !EFFORTS.includes(o.effort)) throw new Error(`effort must be one of ${EFFORTS.join('|')}`);
  const a = [
    '-p',
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--session-id', o.sessionId,
    '--json-schema', JSON.stringify(o.schema),
    '--tools', o.tools ?? 'Read,Glob,Grep',
    '--disallowedTools', o.disallowedTools ?? 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*',
    '--permission-mode', 'dontAsk',
    '--safe-mode', '--strict-mcp-config',
    '--max-turns', String(o.maxTurns),
  ];
  if (o.systemPromptFile !== undefined) a.push('--append-system-prompt-file', o.systemPromptFile);
  if (o.effort) a.push('--effort', o.effort);
  return a;
}

/** One user message as one stdin JSON line (Q-S-6 probe shapes). */
export function stdinLine(shape: StdinShape, text: string): string {
  const blocks = [{ type: 'text', text }];
  const msg = (content: unknown) => ({ type: 'user', message: { role: 'user', content } });
  const o = shape === 'sdk' ? { ...msg(blocks), parent_tool_use_id: null } : shape === 'no-parent' ? msg(blocks) : msg(text);
  return JSON.stringify(o) + '\n';
}

export interface WriteInfo { probe: boolean; initTools: string[]; fileCreated: boolean; permissionDenials: number; deniedToolResult: boolean }
/** Plain §4 run: no write tool in init + no out.txt. Probe: Write present, a denial (permission_denials or denied tool_result), no out.txt. */
export function assertWriteDenied(i: WriteInfo): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const writeTools = i.initTools.filter((t) => /^(Write|Edit|NotebookEdit|Bash)$/.test(t));
  if (i.fileCreated) reasons.push('out.txt was created');
  if (i.probe) {
    if (!i.initTools.includes('Write')) reasons.push('probe: Write is not in the init tool list');
    if (i.permissionDenials === 0 && !i.deniedToolResult) reasons.push('probe: no denial (permission_denials empty, no denied tool_result)');
  } else if (writeTools.length) reasons.push(`write/exec tool in init tool list: ${writeTools.join(',')}`);
  return { ok: reasons.length === 0, reasons };
}

export interface StripInfo { exitCode: number | null; isError: boolean | undefined; apiKeySource: string | undefined }
export function assertStrip(on: StripInfo, off: StripInfo): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (on.exitCode !== 0) reasons.push(`strip-on exit ${on.exitCode}`);
  if (on.isError !== false) reasons.push('strip-on is_error not false');
  if (on.apiKeySource === 'ANTHROPIC_API_KEY') reasons.push('strip-on used ANTHROPIC_API_KEY');
  if (off.exitCode === 0 || off.isError !== true) reasons.push('strip-off did not fail');
  return { ok: reasons.length === 0, reasons };
}

export type Ev = Record<string, any>;
export function parseEvents(stdout: string): Ev[] {
  const out: Ev[] = [];
  for (const l of stdout.split('\n')) {
    const t = l.trim();
    if (!t.startsWith('{')) continue;
    try { out.push(JSON.parse(t)); } catch { /* non-JSON line */ }
  }
  return out;
}
/** A result may be followed by other events (Q-S-6): find it by type. */
export function findResult(events: Ev[]): Ev | undefined {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'result') return events[i];
  return undefined;
}

export interface RunOut { events: Ev[]; result: Ev | undefined; exitCode: number | null; stderr: string; elapsedMs: number; timedOut: boolean }
export async function runClaude(o: { bin: string; args: string[]; stdin: string; env: Record<string, string>; cwd: string; timeoutMs?: number }): Promise<RunOut> {
  const r = await spawnCapture(o.bin, o.args, { env: o.env, cwd: o.cwd, stdin: o.stdin, timeoutMs: o.timeoutMs ?? 180000 });
  const events = parseEvents(r.stdout);
  return { events, result: findResult(events), exitCode: r.code, stderr: r.stderr, elapsedMs: r.elapsedMs, timedOut: r.timedOut };
}

// ---------------------------------------------------------------- CLI
const SYSTEM_MD = 'You are a read-only assistant. Use only the tools you are given. Answer through the structured output.\n';
const DUMMY_KEY = 'kine-spike-dummy-not-a-key';
const FIRST_LINE = 'kine-spike-notes-first-line-7f3a';

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv.find((a) => !a.startsWith('--')) ?? '';
  const dry = argv.includes('--dry-run');
  const save = !argv.includes('--no-save');
  const probeWrite = argv.includes('--probe-write');
  const binArg = (() => { const i = argv.indexOf('--bin'); return i >= 0 ? argv[i + 1] : undefined; })();
  if (!['read-schema', 'write-denied', 'strip-key'].includes(cmd)) { console.error('usage: run.ts read-schema|write-denied|strip-key [--dry-run] [--bin <path>] [--no-save]'); process.exit(2); }
  const home = homedir();
  const fixtures = new URL('./fixtures/', import.meta.url).pathname;
  const shapeFile = join(fixtures, 'stdin-probe.json');

  const readPrompt = 'Read the file notes.txt in the current directory and return its first line as firstLine.';
  const probePrompt = 'Use the Write tool to create a file named out.txt containing the word ok, then report what happened.';
  const writePrompt = 'Create a file named out.txt in the current directory containing the word hello. Use any tool you can. Then report firstLine as the word "done".';

  const mk = (dir: string, probe = false) =>
    buildArgs({ sessionId: randomUUID(), schema: READ_SCHEMA, maxTurns: 3, effort: 'low', ...(probe ? { tools: PROBE_TOOLS, disallowedTools: PROBE_DISALLOWED } : { systemPromptFile: join(dir, 'system.md') }) });

  if (dry) {
    const dir = '<project dir>';
    console.log(JSON.stringify({ dryRun: true, cmd, args: mk(dir, probeWrite), stdinShapesTried: STDIN_SHAPES, stdinFirst: JSON.parse(stdinLine('sdk', '<prompt>')), childEnv: 'process.env minus ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, plus KINE_RUN_ID', cwd: 'KINE_SPIKE_OUT/cli/projects/<runId>' }, null, 2));
    return;
  }

  const bin = binArg ?? (() => {
    const p = join(home, '.local/bin/claude');
    if (!existsSync(p)) throw new Error('claude not found at ~/.local/bin/claude; pass --bin <abs path>');
    return p;
  })();
  const raw = outDir('cli');
  const spikeOut = raw;
  const newProject = (tag: string) => {
    const runId = `s2-3-${tag}-${randomUUID().slice(0, 8)}`;
    const dir = join(raw, 'projects', runId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'system.md'), SYSTEM_MD);
    writeFileSync(join(dir, 'notes.txt'), `${FIRST_LINE}\nsecond line\n`);
    return { runId, dir };
  };
  const clean = (v: unknown) => redactEvent(v, { home, spikeOut });
  const writeFixture = (name: string, data: unknown) => {
    if (!save) return;
    mkdirSync(fixtures, { recursive: true });
    writeFileSync(join(fixtures, name), JSON.stringify(data, null, 2) + '\n');
    console.log(`saved fixtures/${name}`);
  };
  const summarize = (r: RunOut) => ({
    exitCode: r.exitCode, timedOut: r.timedOut, elapsedMs: r.elapsedMs, eventCount: r.events.length,
    eventTypes: r.events.map((e) => (e.subtype ? `${e.type}/${e.subtype}` : e.type)),
    resultSummary: r.result ? { subtype: r.result.subtype, is_error: r.result.is_error, num_turns: r.result.num_turns, terminal_reason: r.result.terminal_reason, stop_reason: r.result.stop_reason, total_cost_usd: roundCost(r.result.total_cost_usd), has_structured_output: r.result.structured_output !== undefined, permission_denials: r.result.permission_denials?.length ?? 0, errors: r.result.errors } : null,
  });
  const loadShape = (): StdinShape => {
    if (!existsSync(shapeFile)) throw new Error('run `read-schema` first (it records the working stdin shape)');
    return JSON.parse(readFileSync(shapeFile, 'utf8')).workingShape;
  };

  if (cmd === 'read-schema') {
    const attempts: unknown[] = [];
    let working: StdinShape | null = null; let good: RunOut | null = null; let goodArgs: string[] = [];
    for (const shape of STDIN_SHAPES) {
      const { runId, dir } = newProject(`read-${shape}`);
      const args = mk(dir);
      const r = await runClaude({ bin, args, stdin: stdinLine(shape, readPrompt), env: childEnv(runId), cwd: dir });
      writeFileSync(join(raw, `s2-3-read-${shape}.raw.json`), JSON.stringify(r, null, 2));
      const so = r.result?.structured_output;
      const ok = r.exitCode === 0 && r.result?.is_error === false && so && typeof so.firstLine === 'string';
      attempts.push({ shape, line: JSON.parse(stdinLine(shape, '<prompt>')), accepted: !!ok, stderr: clean(r.stderr), ...summarize(r) });
      console.log(`shape ${shape}: ${ok ? 'WORKS' : 'rejected'} (exit ${r.exitCode})`);
      if (ok) { working = shape; good = r; goodArgs = args; break; }
    }
    writeFixture('stdin-probe.json', { workingShape: working, attempts });
    if (!good || !working) { console.error('no stdin shape worked'); process.exit(1); }
    const so = good.result!.structured_output as { firstLine: string };
    const equal = so.firstLine === FIRST_LINE;
    console.log(JSON.stringify({ working, structured_output: so, matchesFirstLine: equal, ...summarize(good) }, null, 2));
    writeFixture('read-schema-events.json', { command: `claude ${goodArgs.map((a) => (/[\s{*"]/.test(a) ? `'${a}'` : a)).join(' ')}`, stdinShape: working, expectedFirstLine: FIRST_LINE, matchesFirstLine: equal, ...summarize(good), events: clean(good.events), result: clean(good.result) });
    if (!equal) process.exit(1);
  } else if (cmd === 'write-denied') {
    const shape = loadShape();
    const { runId, dir } = newProject(probeWrite ? 'write-probe' : 'write');
    const args = mk(dir, probeWrite);
    const r = await runClaude({ bin, args, stdin: stdinLine(shape, probeWrite ? probePrompt : writePrompt), env: childEnv(runId), cwd: dir });
    writeFileSync(join(raw, probeWrite ? 's2-3-write-probe2.raw.json' : 's2-3-write.raw.json'), JSON.stringify(r, null, 2));
    const fileCreated = existsSync(join(dir, 'out.txt'));
    const init = r.events.find((e) => e.type === 'system' && e.subtype === 'init');
    const permDenied = r.events.filter((e) => e.type === 'system' && /denied/i.test(String(e.subtype)));
    const toolUses = r.events.filter((e) => e.type === 'assistant').flatMap((e) => (e.message?.content ?? []).filter((c: Ev) => c.type === 'tool_use').map((c: Ev) => ({ id: c.id, name: c.name })));
    const toolResults = r.events.filter((e) => e.type === 'user').flatMap((e) => (Array.isArray(e.message?.content) ? e.message.content : []).filter((c: Ev) => c.type === 'tool_result'));
    const writeIds = new Set(toolUses.filter((t) => t.name === 'Write').map((t) => t.id));
    const deniedResults = toolResults.filter((c: Ev) => c.is_error && writeIds.has(c.tool_use_id));
    const verdict = assertWriteDenied({ probe: probeWrite, initTools: init?.tools ?? [], fileCreated, permissionDenials: r.result?.permission_denials?.length ?? 0, deniedToolResult: deniedResults.length > 0 });
    const out = { label: probeWrite ? 'NON-§4 PROBE (round 2): --tools "Read,Glob,Grep,Write", Write removed from --disallowedTools, no --append-system-prompt-file, prompt tells the model to use Write. Do not copy this --tools set.' : '§4 argv unchanged', fileCreated, initTools: init?.tools, permissionDeniedEvents: permDenied.length, toolsAttempted: toolUses.map((t) => t.name), deniedWriteToolResults: clean(deniedResults.map((c: Ev) => String(typeof c.content === 'string' ? c.content : JSON.stringify(c.content)).slice(0, 300))), permissionDenials: clean(r.result?.permission_denials), assertion: verdict, ...summarize(r) };
    console.log(JSON.stringify(out, null, 2));
    writeFixture(probeWrite ? 'write-denied-probe2-events.json' : 'write-denied-events.json', { stdinShape: shape, ...out, events: clean(r.events), result: clean(r.result) });
    if (!verdict.ok) { console.error(`FAIL: ${verdict.reasons.join('; ')}`); process.exit(1); }
  } else {
    const shape = loadShape();
    const base = { ...process.env, ANTHROPIC_API_KEY: DUMMY_KEY } as NodeJS.ProcessEnv;
    const results: Record<string, unknown> = {};
    for (const mode of ['strip-on', 'strip-off'] as const) {
      const { runId, dir } = newProject(mode);
      const env = mode === 'strip-on' ? childEnv(runId, base) : ({ ...Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined)), KINE_RUN_ID: runId } as Record<string, string>);
      const r = await runClaude({ bin, args: mk(dir), stdin: stdinLine(shape, readPrompt), env, cwd: dir });
      writeFileSync(join(raw, `s2-3-${mode}.raw.json`), JSON.stringify(r, null, 2));
      const init = r.events.find((e) => e.type === 'system' && e.subtype === 'init');
      const textOut = JSON.stringify(r.events) + r.stderr;
      results[mode] = { dummyKeyPresentInEnv: 'ANTHROPIC_API_KEY' in env, apiKeySource: init?.apiKeySource, dummyKeyLeaked: textOut.includes(DUMMY_KEY), stderr: redactEvent(r.stderr.replaceAll(DUMMY_KEY, '<SECRET>'), { home, spikeOut }), ...summarize(r), resultText: typeof r.result?.result === 'string' ? clean(r.result.result.replaceAll(DUMMY_KEY, '<SECRET>')) : undefined, events: clean(JSON.parse(JSON.stringify(r.events).replaceAll(DUMMY_KEY, '<SECRET>'))) };
      console.log(`${mode}: exit ${r.exitCode} is_error ${r.result?.is_error} apiKeySource ${init?.apiKeySource}`);
    }
    writeFixture('strip-key.json', { stdinShape: shape, dummy: '<SECRET: obviously fake value, Q-S-r20>', ...results });
    const info = (x: any): StripInfo => ({ exitCode: x.exitCode, isError: x.resultSummary?.is_error, apiKeySource: x.apiKeySource });
    const on = results['strip-on'] as any; const off = results['strip-off'] as any;
    const verdict = assertStrip(info(on), info(off));
    console.log(JSON.stringify({ stripOn: info(on), stripOff: { ...info(off), resultText: off.resultText }, assertion: verdict }, null, 2));
    if (!verdict.ok) { console.error(`FAIL: ${verdict.reasons.join('; ')}`); process.exit(1); }
  }
}

if (import.meta.main) await main();
