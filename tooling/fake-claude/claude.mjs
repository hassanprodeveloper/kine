#!/usr/bin/env node
// Fake `claude` CLI for tests (14 §5, Q-1-34, Q-1-49). Not a workspace package.
// Output is chosen by argv, then by the step id (`title` of --json-schema), from
//   fixtures/<slice>/<name>/<scenario>.{json,ndjson,txt}   (first slice folder holding <name> wins)
// scenario = $KINE_FAKE_CLAUDE_SCENARIO (default "ok"). $KINE_FAKE_CLAUDE_LOG: append {argv, envNames, stdin} per call.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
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

function findFixture(name) {
  const root = join(here, 'fixtures');
  if (!existsSync(root)) return null;
  for (const slice of readdirSync(root).sort()) {
    for (const ext of ['json', 'ndjson', 'txt']) {
      const p = join(root, slice, name, `${scenario}.${ext}`);
      if (existsSync(p)) return { path: p, ext };
    }
  }
  return null;
}

function emit(name) {
  const f = findFixture(name);
  if (!f) {
    process.stderr.write(`fake-claude: no fixture "${name}/${scenario}"\n`);
    return 2;
  }
  const raw = readFileSync(f.path, 'utf8');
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
    `${JSON.stringify({ argv, envNames: Object.keys(process.env).sort(), stdin })}\n`,
  );
}

let code;
if (argv[0] === '--version') {
  process.stdout.write('2.1.330 (Claude Code)\n');
  code = 0;
} else if (argv[0] === '--help') {
  code = emit('help');
} else if (argv[0] === 'auth' && argv[1] === 'status') {
  code = emit('auth-status');
} else if (argv.includes('-p')) {
  code = emit(stepTitle() ?? 'ping');
} else {
  process.stderr.write(`fake-claude: unsupported argv ${JSON.stringify(argv)}\n`);
  code = 2;
}
process.exitCode = code;
