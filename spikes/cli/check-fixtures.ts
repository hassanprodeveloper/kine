// Fails if a secret / URL / e-mail / data URI / home path survives in committed S2 fixtures (slice-S Spike conventions).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = new URL('./fixtures/', import.meta.url).pathname;
const rules: [string, RegExp][] = [
  ['https:// URL', /https?:\/\//],
  ['e-mail', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
  ['data: URI', /data:[a-z]+\/[a-z0-9.+-]+;base64,/i],
  ['Bearer', /Bearer\s/],
  ['sk- key', /sk-ant-[A-Za-z0-9_-]+/],
  ['home path', new RegExp(homedir().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))],
];
for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) if (process.env[k]) rules.push([`env ${k} value`, new RegExp(process.env[k]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))]);
const files: string[] = [];
const walk = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
walk(root);
let bad = 0;
for (const f of files) {
  const t = readFileSync(f, 'utf8');
  for (const [name, re] of rules) if (re.test(t)) { console.error(`FAIL ${f}: ${name}`); bad++; }
}
console.log(`checked ${files.length} fixture file(s), ${bad} violation(s)`);
process.exit(bad ? 1 : 0);
