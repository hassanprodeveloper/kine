#!/usr/bin/env node
// Fake `claude` CLI for tests (14 §5, Q-1-34, Q-1-49). Not a workspace package.
// Output is chosen by argv, then by the step id (`title` of --json-schema), from
//   fixtures/<slice>/<name>/<scenario>.{json,ndjson,txt}   (first slice folder holding <name> wins)
// scenario = $KINE_FAKE_CLAUDE_SCENARIO (default "ok"); <name>/aliases.json maps a scenario onto another scenario's file. $KINE_FAKE_CLAUDE_LOG: append {argv, cwd, envNames, stdin} per call.
// argv-keyed calls (--help, auth status) fall back to the "ok" fixture when the scenario has none (Q-1-91).
// Stream runs (1.21b): `--session-id <id>` records the session under $KINE_FAKE_CLAUDE_STATE (default <tmp>/kine-fake-claude);
// `--resume <id>` of an unknown session prints the recorded CLI error (08 C-6, exit 1) and resume turns read
// <scenario>.resume.<ext> first. Process scenarios: `crash` (init, then SIGKILL itself), `hang` (init, then waits; SIGTERM -> exit 143).
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const scenario = process.env.KINE_FAKE_CLAUDE_SCENARIO || 'ok';

const readStdin = async () => {
  if (process.stdin.isTTY) return '';
  let s = '';
  process.stdin.setEncoding('utf8');
  for await (const c of process.stdin) s += c;
  return s;
};

function findFixture(name, scen = scenario) {
  const root = join(here, 'fixtures');
  if (!existsSync(root)) return null;
  for (const slice of readdirSync(root).sort()) {
    for (const ext of ['json', 'ndjson', 'txt']) {
      const p = join(root, slice, name, `${scen}.${ext}`);
      if (existsSync(p)) return { path: p, ext };
    }
    // <name>/aliases.json {"<scenario>": "<scenario>"}: a scenario that reuses another one's file (no duplicated data).
    const aliasFile = join(root, slice, name, 'aliases.json');
    if (existsSync(aliasFile)) {
      const target = JSON.parse(readFileSync(aliasFile, 'utf8'))[scen];
      if (typeof target === 'string' && target !== scen) {
        const f = findFixture(name, target);
        if (f) return f;
      }
    }
  }
  return null;
}

const flag = (n) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : undefined;
};
const sessionId = flag('--resume') ?? flag('--session-id');
const withSession = (s) => (sessionId ? s.replaceAll(/<ID:[0-9a-f]+>/g, sessionId) : s);

function emit(name, { fallbackOk = false, resume = false } = {}) {
  let f = resume ? findFixture(name, `${scenario}.resume`) : null;
  f ??= findFixture(name);
  if (!f && fallbackOk) f = findFixture(name, 'ok');
  if (!f) {
    process.stderr.write(`fake-claude: no fixture "${name}/${scenario}"\n`);
    return 2;
  }
  const raw = withSession(readFileSync(f.path, 'utf8'));
  if (f.ext === 'txt') {
    process.stdout.write(raw);
    return 0;
  }
  if (f.ext === 'ndjson') {
    // A real CLI reports the key it was given; mirror that so env stripping is observable.
    const key = process.env.ANTHROPIC_API_KEY ? 'ANTHROPIC_API_KEY' : null;
    let code = 0;
    for (const line of raw.split('\n').filter(Boolean)) {
      const ev = JSON.parse(line);
      if (key && ev.type === 'system' && ev.subtype === 'init') ev.apiKeySource = key;
      if (ev.type === 'result' && ev.is_error) code = 1;
      process.stdout.write(`${JSON.stringify(ev)}\n`);
    }
    return code;
  }
  const j = JSON.parse(raw);
  // Spike wrapper (spikes/cli/fixtures): print the recorded stdout JSON, exit with the recorded code.
  if (j && typeof j === 'object' && 'stdoutJson' in j) {
    process.stdout.write(`${JSON.stringify(j.stdoutJson)}\n`);
    return j.exitCode ?? 0;
  }
  process.stdout.write(`${JSON.stringify(j)}\n`);
  return 0;
}

function stepTitle() {
  const i = argv.indexOf('--json-schema');
  if (i < 0 || argv[i + 1] === undefined) return null;
  try {
    const t = JSON.parse(argv[i + 1]).title;
    return typeof t === 'string' ? t : null;
  } catch {
    return null;
  }
}

const stdin = argv.includes('-p') ? await readStdin() : '';
if (process.env.KINE_FAKE_CLAUDE_LOG) {
  appendFileSync(
    process.env.KINE_FAKE_CLAUDE_LOG,
    `${JSON.stringify({ argv, cwd: process.cwd(), envNames: Object.keys(process.env).sort(), stdin })}\n`,
  );
}

const stateDir = process.env.KINE_FAKE_CLAUDE_STATE || join(tmpdir(), 'kine-fake-claude');

// Recorded in 08 C-6 (spikes/cli/fixtures/stream/resume-retry.ndjson): resume of an unknown session id.
function unknownSession(id) {
  const ev = {
    type: 'result', subtype: 'error_during_execution', duration_ms: 0, is_error: true, num_turns: 0,
    stop_reason: null, session_id: id, total_cost_usd: 0, usage: {}, modelUsage: {}, permission_denials: [],
    errors: [`No conversation found with session ID: ${id}`],
  };
  process.stdout.write(`${JSON.stringify(ev)}\n`);
  return 1;
}

async function streamRun() {
  const title = stepTitle() ?? 'ping';
  const resume = flag('--resume');
  if (resume && !existsSync(join(stateDir, resume))) return unknownSession(resume);
  if (!resume && flag('--session-id')) {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(join(stateDir, flag('--session-id')), '');
  }
  if (scenario === 'crash' || scenario === 'hang') {
    const f = findFixture(title, 'ok');
    const init = f ? readFileSync(f.path, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.subtype === 'init') : null;
    if (init) process.stdout.write(`${withSession(JSON.stringify(init))}\n`);
    if (scenario === 'crash') process.kill(process.pid, 'SIGKILL');
    process.on('SIGTERM', () => process.exit(143));
    setInterval(() => {}, 1000);
    return await new Promise(() => {});
  }
  return emit(title, { resume: Boolean(resume) });
}

let code;
if (argv[0] === '--version') {
  process.stdout.write('2.1.330 (Claude Code)\n');
  code = 0;
} else if (argv[0] === '--help') {
  code = emit('help', { fallbackOk: true });
} else if (argv[0] === 'auth' && argv[1] === 'status') {
  code = emit('auth-status', { fallbackOk: true });
} else if (argv.includes('-p')) {
  code = await streamRun();
} else {
  process.stderr.write(`fake-claude: unsupported argv ${JSON.stringify(argv)}\n`);
  code = 2;
}
process.exitCode = code;
