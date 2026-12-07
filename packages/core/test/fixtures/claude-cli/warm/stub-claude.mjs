#!/usr/bin/env node
// Stub `claude` for the warm-spike test. Synthetic numbers: never a measurement.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
if (argv.includes('--version')) {
  console.log('0.0.0-stub (Claude Code stub)');
  process.exit(0);
}
const val = (flag) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : undefined;
};
let stdin = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) stdin += chunk;

const session = val('--session-id') ?? val('--resume') ?? 'none';
const log = process.env.STUB_LOG;
let earlier = 0;
if (log) {
  if (existsSync(log)) {
    earlier = readFileSync(log, 'utf8').split('\n').filter((l) => l && JSON.parse(l).session === session).length;
  }
  appendFileSync(log, `${JSON.stringify({ session, argv })}\n`);
}
const resumed = argv.includes('--resume');
console.log(JSON.stringify({
  type: 'result',
  subtype: 'success',
  is_error: false,
  session_id: session,
  uuid: 'stub-uuid-1',
  request_id: 'stub-req-1',
  cwd: `${process.env.HOME}/stub-cwd`,
  result: '',
  structured_output: {},
  total_cost_usd: Math.round((0.1 + 0.05 * earlier) * 1e4) / 1e4,
  usage: {
    input_tokens: 10,
    output_tokens: 20,
    cache_read_input_tokens: resumed ? 1000 : 0,
    cache_creation_input_tokens: resumed ? 50 : 1000,
    cache_creation: { ephemeral_1h_input_tokens: resumed ? 50 : 1000, ephemeral_5m_input_tokens: 0 },
  },
}));
