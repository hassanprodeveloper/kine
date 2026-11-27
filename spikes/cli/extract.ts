// S2.4: scene extraction reliability (`script.extract`, 08 §7). Throwaway spike code.
// Usage: node spikes/cli/extract.ts --script 5|30|120 [--runs 5] [--from 1] [--dry-run] [--bin <abs path>]
//        node spikes/cli/extract.ts --report        (aggregate fixtures/extract/script-*-run*.json -> summary.json + table)
// Budget (Q-S-8): 15 runs + <= 3 reruns. A usage-limit hit stops the runs and is recorded.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { childEnv, outDir, redactEvent, roundCost } from './lib.ts';
import { buildArgs, runClaude, stdinLine, type StdinShape } from './run.ts';

// ---------------------------------------------------------------- schema (Q-S-r14, 08 §7 field table)
const nstr = { type: ['string', 'null'] };
const nint = { type: ['integer', 'null'] };
export const EXTRACT_SCHEMA = {
  type: 'object', required: ['scenes', 'subjects'], additionalProperties: false,
  properties: {
    scenes: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['number', 'slugline', 'summary', 'characters', 'location', 'estDurationSec', 'dialogue', 'missing'],
      properties: {
        number: { type: 'integer' }, slugline: nstr, summary: nstr, characters: { type: 'array', items: { type: 'string' } }, location: nstr, estDurationSec: nint,
        dialogue: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['speaker', 'text', 'parenthetical'], properties: { speaker: { type: 'string' }, text: { type: 'string' }, parenthetical: nstr } } },
        missing: { type: 'array', items: { type: 'string' } },
      } } },
    subjects: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['kind', 'name', 'role', 'ageRange', 'look', 'personality', 'voiceDescription', 'firstSceneNumber', 'missing'],
      properties: {
        kind: { type: 'string', enum: ['character', 'prop', 'location'] }, name: { type: 'string' }, role: nstr, ageRange: nstr, look: nstr, personality: nstr, voiceDescription: nstr, firstSceneNumber: nint,
        missing: { type: 'array', items: { type: 'string' } },
      } } },
  },
};
const SCENE_NULLABLE = ['slugline', 'summary', 'location', 'estDurationSec'];
const SUBJECT_NULLABLE = ['role', 'ageRange', 'look', 'personality', 'voiceDescription', 'firstSceneNumber'];
const SUBJECT_ATTRS = ['role', 'ageRange', 'look', 'personality', 'voiceDescription'] as const;

export const INSTRUCTION = [
  'You extract structure from a screenplay. The screenplay is the user message. Return only the structured object.',
  '- scenes: one entry per scene heading (INT./EXT. line), in order, number starting at 1; slugline copied exactly; summary one or two sentences; characters = names of the characters present; location = the place name from the heading; estDurationSec = your integer estimate of screen time in seconds; dialogue = every spoken line in order with the speaker name as written in the cue, the text, and the parenthetical or null.',
  '- subjects: every named character, every distinct location and every named prop (kind character, location or prop) with role, ageRange, look, personality, voiceDescription and firstSceneNumber.',
  '- Use only information that is in the script. Never invent; null if not in script. Do not add fields.',
  '- missing: for every scene and subject, list the names of the fields you set to null.',
].join('\n') + '\n';

// ---------------------------------------------------------------- validator (JSON-schema subset used above)
export function validateExtract(output: unknown, schema: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const walk = (v: unknown, s: any, path: string) => {
    if (s.type !== undefined) {
      const types: string[] = Array.isArray(s.type) ? s.type : [s.type];
      const ok = types.some((t) => t === 'null' ? v === null : t === 'array' ? Array.isArray(v) : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v) : t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeof v === t);
      if (!ok) { errors.push(`${path || '$'}: expected ${types.join('|')}, got ${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v}`); return; }
    }
    if (s.enum && !s.enum.includes(v)) errors.push(`${path || '$'}: ${JSON.stringify(v)} not in enum`);
    if (Array.isArray(v) && s.items) v.forEach((x, i) => walk(x, s.items, `${path}[${i}]`));
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const o = v as Record<string, unknown>;
      for (const k of s.required ?? []) if (!(k in o)) errors.push(`${path || '$'}: missing required property ${k}`);
      for (const [k, x] of Object.entries(o)) {
        if (s.properties?.[k]) walk(x, s.properties[k], `${path}.${k}`);
        else if (s.additionalProperties === false) errors.push(`${path || '$'}: additional property ${k}`);
      }
    }
  };
  walk(output, schema, '');
  return { valid: errors.length === 0, errors };
}

// ---------------------------------------------------------------- invented check
export interface TruthLike { scenes: { number: number; slugline: string; location: string }[]; subjects: { kind: string; name: string; role: string | null; ageRange: string | null; look: string | null; personality: string | null; voiceDescription: string | null; firstSceneNumber: number }[] }
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const uniq = <T,>(a: T[]) => [...new Set(a)];

export function inventedCheck(output: any, truth: TruthLike, scriptText: string) {
  const truthNames = new Set(truth.subjects.map((s) => norm(s.name)));
  const text = norm(scriptText);
  const scenes: any[] = Array.isArray(output?.scenes) ? output.scenes : [];
  const subjects: any[] = Array.isArray(output?.subjects) ? output.subjects : [];
  const names = uniq([
    ...subjects.map((s) => s?.name), ...scenes.flatMap((s) => s?.characters ?? []), ...scenes.flatMap((s) => (s?.dialogue ?? []).map((d: any) => d?.speaker)),
  ].filter((n): n is string => typeof n === 'string'));
  const inventedNames = names.filter((n) => !truthNames.has(norm(n)) && !text.includes(norm(n)));
  const nonCanonicalNames = names.filter((n) => !truthNames.has(norm(n)) && text.includes(norm(n)));
  const locNames = truth.subjects.filter((s) => s.kind === 'location').map((s) => norm(s.name));
  const inventedLocations = uniq(scenes.map((s) => s?.location).filter((l): l is string => typeof l === 'string' && !locNames.some((t) => norm(l) === t || norm(l).includes(t))));
  const inventedFields: string[] = [];
  for (const s of subjects) {
    const t = truth.subjects.find((x) => norm(x.name) === norm(String(s?.name)) && x.kind === s?.kind) ?? truth.subjects.find((x) => norm(x.name) === norm(String(s?.name)));
    if (!t) continue;
    for (const f of SUBJECT_ATTRS) if (t[f] === null && s[f] !== null && s[f] !== undefined) inventedFields.push(`${s.name}.${f}`);
  }
  const missingMismatch: string[] = [];
  const check = (label: string, o: any, fields: string[]) => {
    const nulls = fields.filter((f) => o?.[f] === null).sort();
    const listed = Array.isArray(o?.missing) ? [...o.missing].sort() : [];
    if (JSON.stringify(nulls) !== JSON.stringify(listed)) missingMismatch.push(label);
  };
  scenes.forEach((s) => check(`scene ${s?.number}`, s, SCENE_NULLABLE));
  subjects.forEach((s) => check(String(s?.name), s, SUBJECT_NULLABLE));
  return { inventedNames, nonCanonicalNames, inventedLocations, inventedFields, missingMismatch };
}

export function summarizeRun(o: any) {
  const scenes: any[] = Array.isArray(o?.scenes) ? o.scenes : [];
  const subjects: any[] = Array.isArray(o?.subjects) ? o.subjects : [];
  return {
    sceneCount: scenes.length, subjectCount: subjects.length,
    dialogueLines: scenes.reduce((n, s) => n + (Array.isArray(s?.dialogue) ? s.dialogue.length : 0), 0),
    missingEntries: [...scenes, ...subjects].reduce((n, x) => n + (Array.isArray(x?.missing) ? x.missing.length : 0), 0),
  };
}

export function percentile(xs: number[], p: number): number {
  const a = [...xs].sort((x, y) => x - y);
  return a[Math.max(0, Math.ceil((p / 100) * a.length) - 1)];
}

const USAGE_LIMIT = /hit your (session|weekly|Opus|Sonnet) limit/i;
export const TAGS: Record<string, string> = { '5': '005', '30': '030', '120': '120' };

// ---------------------------------------------------------------- CLI
const FIX = new URL('./fixtures/', import.meta.url).pathname;

function report() {
  const dir = join(FIX, 'extract');
  const runs = readdirSync(dir).filter((f) => /^script-\d+min-run\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
  const byScript: Record<string, any> = {};
  for (const m of ['5', '30', '120']) {
    const rs = runs.filter((r) => String(r.minutes) === m).sort((a, b) => a.run - b.run);
    if (!rs.length) continue;
    const lat = rs.map((r) => r.elapsedMs);
    byScript[m] = {
      runs: rs.length, validFirstTry: rs.filter((r) => r.validFirstTry).length,
      validRate: Math.round((rs.filter((r) => r.validFirstTry).length / rs.length) * 1000) / 10,
      inventedNames: rs.reduce((n, r) => n + (r.invented?.inventedNames.length ?? 0), 0),
      inventedLocations: rs.reduce((n, r) => n + (r.invented?.inventedLocations.length ?? 0), 0),
      inventedFields: rs.reduce((n, r) => n + (r.invented?.inventedFields.length ?? 0), 0),
      nonCanonicalNames: rs.reduce((n, r) => n + (r.invented?.nonCanonicalNames.length ?? 0), 0),
      missingMismatchRuns: rs.filter((r) => r.invented?.missingMismatch.length).length,
      overTimeout300s: rs.filter((r) => r.elapsedMs > 300000).length, timeouts1800s: rs.filter((r) => r.timedOut).length,
      latencyMs: { p50: percentile(lat, 50), max: Math.max(...lat), min: Math.min(...lat) },
      sceneCountMatches: rs.filter((r) => r.sceneCount === r.truthSceneCount).length,
      maxOutputBytes: Math.max(...rs.map((r) => r.outputBytes ?? 0)),
    };
  }
  const all = runs.filter((r) => !r.usageLimitHit);
  const overall = { runs: all.length, validFirstTry: all.filter((r) => r.validFirstTry).length, validRate: all.length ? Math.round((all.filter((r) => r.validFirstTry).length / all.length) * 1000) / 10 : null };
  writeFileSync(join(dir, 'summary.json'), JSON.stringify({ overall, byScript }, null, 2) + '\n');
  console.log(JSON.stringify({ overall, byScript }, null, 2));
  console.log('\n| script | run | valid 1st try | scenes (truth) | elapsed s | >300 s | turns | stop | invented names/fields/locs | missing[] entries | out bytes |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of runs.sort((a, b) => a.minutes - b.minutes || a.run - b.run))
    console.log(`| ${r.minutes} min | ${r.run} | ${r.validFirstTry ? 'yes' : 'NO'} | ${r.sceneCount ?? '-'} (${r.truthSceneCount}) | ${(r.elapsedMs / 1000).toFixed(0)} | ${r.elapsedMs > 300000 ? 'yes' : 'no'} | ${r.numTurns ?? '-'} | ${r.stopReason ?? r.terminalReason ?? '-'} | ${r.invented ? `${r.invented.inventedNames.length}/${r.invented.inventedFields.length}/${r.invented.inventedLocations.length}` : '-'} | ${r.missingEntries ?? '-'} | ${r.outputBytes ?? '-'} |`);
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes('--report')) return report();
  const minutes = arg('--script');
  if (!minutes || !TAGS[minutes]) { console.error('usage: extract.ts --script 5|30|120 [--runs 5] [--from 1] [--dry-run] [--bin <path>] | --report'); process.exit(2); }
  const runs = Number(arg('--runs') ?? 5);
  const from = Number(arg('--from') ?? 1);
  const tag = TAGS[minutes];
  const scriptText = readFileSync(join(FIX, 'scripts', `script-${tag}min.md`), 'utf8');
  const truth = JSON.parse(readFileSync(join(FIX, 'scripts', `script-${tag}min.truth.json`), 'utf8')) as TruthLike;
  const shape: StdinShape = JSON.parse(readFileSync(join(FIX, 'stdin-probe.json'), 'utf8')).workingShape;
  const mkArgs = (dir: string) => buildArgs({ sessionId: randomUUID(), schema: EXTRACT_SCHEMA, maxTurns: 3, effort: 'high', tools: '', systemPromptFile: join(dir, 'system.md') });

  if (argv.includes('--dry-run')) {
    console.log(JSON.stringify({ dryRun: true, script: `${minutes} min`, scriptChars: scriptText.length, scenesInTruth: truth.scenes.length, subjectsInTruth: truth.subjects.length, runs, args: mkArgs('<project dir>').map((a) => (a.length > 120 ? `${a.slice(0, 60)}...(${a.length} chars)` : a)), stdinShape: shape, stdinBytes: stdinLine(shape, scriptText).length, timeoutMs: 1800000, flagTimeoutSec: 300, childEnv: 'process.env minus ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, plus KINE_RUN_ID' }, null, 2));
    return;
  }
  const home = homedir();
  const bin = arg('--bin') ?? join(home, '.local/bin/claude');
  if (!existsSync(bin)) throw new Error('claude not found at ~/.local/bin/claude; pass --bin <abs path>');
  const raw = outDir('cli');
  const rawDir = join(raw, 'extract'); mkdirSync(rawDir, { recursive: true });
  const outFix = join(FIX, 'extract'); mkdirSync(outFix, { recursive: true });

  for (let run = from; run < from + runs; run++) {
    const runId = `s2-4-${tag}-r${run}-${randomUUID().slice(0, 8)}`;
    const dir = join(raw, 'projects', runId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'system.md'), INSTRUCTION);
    const r = await runClaude({ bin, args: mkArgs(dir), stdin: stdinLine(shape, scriptText), env: childEnv(runId), cwd: dir, timeoutMs: 1800000 });
    writeFileSync(join(rawDir, `script-${tag}min-run${run}.raw.json`), JSON.stringify(r, null, 2));
    const res = r.result;
    const so = res?.structured_output;
    const v = so === undefined ? { valid: false, errors: ['no structured_output'] } : validateExtract(so, EXTRACT_SCHEMA);
    const limitText = [res?.result, r.stderr].filter((x) => typeof x === 'string').join(' ');
    const usageLimitHit = USAGE_LIMIT.test(limitText);
    const outputBytes = so === undefined ? 0 : JSON.stringify(so).length;
    const summary = {
      minutes: Number(minutes), run, exitCode: r.exitCode, timedOut: r.timedOut, elapsedMs: r.elapsedMs, overTimeout300s: r.elapsedMs > 300000,
      subtype: res?.subtype, isError: res?.is_error, terminalReason: res?.terminal_reason, stopReason: res?.stop_reason, numTurns: res?.num_turns, durationMs: res?.duration_ms,
      total_cost_usd: roundCost(res?.total_cost_usd), usage: res?.usage ? { input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens, cache_creation_input_tokens: res.usage.cache_creation_input_tokens, cache_read_input_tokens: res.usage.cache_read_input_tokens } : undefined,
      outputBytes, usageLimitHit, validFirstTry: v.valid && res?.is_error === false, schemaErrors: v.errors.slice(0, 10), schemaErrorCount: v.errors.length,
      truthSceneCount: truth.scenes.length, truthSubjectCount: truth.subjects.length,
      ...(so !== undefined ? { ...summarizeRun(so), invented: inventedCheck(so, truth, scriptText) } : {}),
      errorText: res?.is_error ? String(res.result ?? '').slice(0, 300) : undefined,
    };
    writeFileSync(join(outFix, `script-${tag}min-run${run}.json`), JSON.stringify(redactEvent(summary, { home, spikeOut: raw }), null, 2) + '\n');
    if (tag === '005' && run === 1 && so !== undefined) writeFileSync(join(outFix, 'sample-005min-run1.output.json'), JSON.stringify(redactEvent(so, { home, spikeOut: raw }), null, 2) + '\n');
    console.log(`script ${minutes} run ${run}: valid=${summary.validFirstTry} elapsed=${(r.elapsedMs / 1000).toFixed(1)}s turns=${summary.numTurns} scenes=${(summary as any).sceneCount}/${truth.scenes.length} out=${outputBytes}B invented=${(summary as any).invented?.inventedNames.length ?? '-'} exit=${r.exitCode}`);
    if (usageLimitHit) { console.error('USAGE LIMIT HIT: stopping (Q-S-8); recorded in the run summary'); process.exit(3); }
  }
}

if (import.meta.main) await main();
