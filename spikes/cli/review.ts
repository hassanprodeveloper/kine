// S2.5: draft frame review (`draft.review`, 08 §7/§10): Claude Read()s 4 frames + 1 sheet from the cwd, returns the review schema.
// Usage: node spikes/cli/review.ts [--dry-run] [--bin <abs path>] [--run <n>] [--jpeg]
// --jpeg: frames converted to JPEG with macOS `sips` (Phase 1 gate for 10 §5 JPEG review frames); sheet stays PNG.
// Q-S-17: live runs are skipped by the owner; this script has not been run live. Budget if run later: <= 3 runs (Q-S-8).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, normalize, resolve } from 'node:path';
import { childEnv, outDir, redactEvent, roundCost } from './lib.ts';
import { encodePng, type Rgb } from './png.ts';
import { buildArgs, runClaude, stdinLine, type Ev, type StdinShape } from './run.ts';
import { validateExtract } from './extract.ts';

// ---------------------------------------------------------------- 08 §7 / Q-S-r14
export const REVIEW_TOOLS = 'Read,Glob,Grep';
export const REVIEW_MAX_TURNS = 6;
export const REVIEW_EFFORT = 'medium' as const;
export const REVIEW_TIMEOUT_MS = 240_000; // 08 §6 image review 240 s
export const REVIEW_SCHEMA = {
  type: 'object', required: ['verdict', 'issues'], additionalProperties: false,
  properties: {
    verdict: { type: 'string', enum: ['pass', 'warn', 'fail'] },
    issues: { type: 'array', items: {
      type: 'object', required: ['type', 'severity', 'note'], additionalProperties: false,
      properties: {
        type: { type: 'string', enum: ['face', 'outfit', 'action', 'camera', 'lighting', 'other'] },
        severity: { type: 'string', enum: ['low', 'med', 'high'] },
        note: { type: 'string' },
        frame: { type: 'string' },
      } } },
  },
};
export const validateReview = (o: unknown) => validateExtract(o, REVIEW_SCHEMA);

// ---------------------------------------------------------------- paths (10-storage-media.md:18-22, :57-59)
export const FRAME_PATHS = ['f10', 'f35', 'f65', 'f90'].map((n) => `scenes/S001_test/SH01/keyframes/frames/${n}.png`);
export const SHEET_PATH = 'sheets/characters/fox/default/sheet_v01.png';
export const OFF_FRAME = FRAME_PATHS[2];

// ---------------------------------------------------------------- synthetic images (Q-S-r15)
export const JACKET = { red: [200, 30, 40] as Rgb, off: [30, 70, 200] as Rgb };
const SKIN: Rgb = [235, 190, 150]; const PANTS: Rgb = [40, 40, 60]; const BG: Rgb = [225, 225, 225]; const FLOOR: Rgb = [150, 140, 130];

function figure(x: number, y: number, cx: number, base: number, jacket: Rgb, scale = 1): Rgb | null {
  const dx = (x - cx) / scale; const dy = (y - base) / scale; // base = feet line, dy negative upward
  if (dx * dx + (dy + 110) * (dy + 110) <= 18 * 18) return SKIN; // head
  if (Math.abs(dx) <= 22 && dy >= -90 && dy < -45) return jacket; // torso
  if (Math.abs(dx) <= 30 && Math.abs(dx) > 22 && dy >= -90 && dy < -50) return jacket; // arms
  if (Math.abs(dx) <= 18 && dy >= -45 && dy <= 0) return PANTS; // legs
  return null;
}

export function makeImages(): Map<string, Buffer> {
  const m = new Map<string, Buffer>();
  // sheet: three views of the same character, red jacket, flat background
  m.set(SHEET_PATH, encodePng(480, 240, (x, y) => {
    for (const cx of [90, 240, 390]) { const p = figure(x, y, cx, 210, JACKET.red); if (p) return p; }
    return BG;
  }));
  // frames: character moves left to right; frame 3 (f65) has the wrong jacket colour
  const xs = [100, 190, 280, 370];
  FRAME_PATHS.forEach((p, i) => {
    const jacket = p === OFF_FRAME ? JACKET.off : JACKET.red;
    m.set(p, encodePng(480, 270, (x, y) => figure(x, y, xs[i], 240, jacket, 1.2) ?? (y > 240 ? FLOOR : BG)));
  });
  return m;
}

// ---------------------------------------------------------------- prompt
export const SHOT_SPEC = [
  'ShotSpec (SH01, scene S001_test): MS, static camera, soft daylight. Action: the fox character walks from left to right across an empty room.',
  'Continuity: the fox wears the same red jacket in every frame; face, outfit and lighting must match the character sheet.',
].join('\n');
export const INSTRUCTION = 'You review draft frames of one shot against its ShotSpec and the locked character sheet. Use the Read tool to look at every image file listed in the message, then return only the structured review. verdict: pass if nothing is wrong, warn for minor issues, fail for a clear continuity break. Each issue has a type, a severity and a short note; set frame to the frame file name (e.g. f65) when the issue is in one frame.\n';

export function buildPrompt(frames: string[] = FRAME_PATHS): string {
  return [
    SHOT_SPEC, '',
    'Draft frames (sampled at 10/35/65/90 % of the take), paths relative to the working directory:',
    ...frames.map((p) => `- ${p}`), '',
    'Locked character sheet (fox):', `- ${SHEET_PATH}`, '',
    'Read all five images, compare the frames to the sheet and the ShotSpec, and return the review.',
  ].join('\n');
}

// ---------------------------------------------------------------- stream-event checks
/** `file_path` of every Read tool_use in the stream. */
export function readCalls(events: Ev[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e?.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const b of e.message.content) if (b?.type === 'tool_use' && b.name === 'Read' && typeof b.input?.file_path === 'string') out.push(b.input.file_path);
  }
  return out;
}

/** Every expected project-relative path was Read: the file_path (relative ones resolved against cwd) normalises to exactly join(cwd, path). */
export function checkReads(events: Ev[], cwd: string, expected: string[]): { ok: boolean; missing: string[] } {
  const reads = new Set(readCalls(events).map((r) => normalize(isAbsolute(r) ? r : resolve(cwd, r))));
  const missing = expected.filter((p) => !reads.has(normalize(join(cwd, p))));
  return { ok: missing.length === 0, missing };
}

/** Convert the four frame PNGs to JPEG with macOS `sips` (`-s format jpeg <in> --out <out>`, `sips --help`), delete the PNGs, return the JPEG paths. */
export function toJpeg(dir: string): string[] {
  return FRAME_PATHS.map((png) => {
    const jpg = png.replace(/\.png$/, '.jpg');
    const r = spawnSync('sips', ['-s', 'format', 'jpeg', join(dir, png), '--out', join(dir, jpg)], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`sips failed for ${png}: ${r.stderr}`);
    rmSync(join(dir, png));
    return jpg;
  });
}

export function writeImages(dir: string): void {
  for (const [rel, buf] of makeImages()) { const f = join(dir, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, buf); }
}

// ---------------------------------------------------------------- CLI
const FIX = new URL('./fixtures/', import.meta.url).pathname;

async function main() {
  const argv = process.argv.slice(2);
  const arg = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
  const shape: StdinShape = JSON.parse(readFileSync(join(FIX, 'stdin-probe.json'), 'utf8')).workingShape;
  const mkArgs = (dir: string) => buildArgs({ sessionId: randomUUID(), schema: REVIEW_SCHEMA, maxTurns: REVIEW_MAX_TURNS, effort: REVIEW_EFFORT, tools: REVIEW_TOOLS, systemPromptFile: join(dir, 'system.md') });
  const prompt = buildPrompt();

  if (argv.includes('--dry-run')) {
    const imgs = makeImages();
    console.log(JSON.stringify({
      dryRun: true, cwd: '<KINE_SPIKE_OUT>/cli/projects/<runId>',
      files: [...imgs].map(([p, b]) => ({ path: p, bytes: b.length })),
      argv: ['claude', ...mkArgs('<project dir>')],
      stdinShape: shape, stdinLine: stdinLine(shape, prompt).trimEnd(),
      timeoutMs: REVIEW_TIMEOUT_MS, childEnv: 'process.env minus ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, plus KINE_RUN_ID',
      expectedEvents: [
        'system/init with tools Read, Glob, Grep',
        `5 assistant tool_use Read events, file_path ending in: ${[...FRAME_PATHS, SHEET_PATH].join(', ')}`,
        'a StructuredOutput tool_use, then a result event (subtype success, is_error false, num_turns <= 6)',
        'result.structured_output = { verdict: pass|warn|fail, issues[{type, severity, note, frame?}] } valid against REVIEW_SCHEMA',
        `sensible review: an outfit issue on ${OFF_FRAME} (jacket blue, not red)`,
      ],
      liveRun: 'NOT RUN (skipped by owner, Q-S-17): KINE_SPIKE_OUT=<abs path> node spikes/cli/review.ts --run 1',
    }, null, 2));
    return;
  }

  const home = homedir();
  const bin = arg('--bin') ?? join(home, '.local/bin/claude');
  if (!existsSync(bin)) { console.log('NOT RUN: claude not found at ~/.local/bin/claude; pass --bin <abs path>'); return; }
  const run = Number(arg('--run') ?? 1);
  if (!Number.isInteger(run) || run < 1 || run > 3) throw new Error('--run must be 1..3 (Q-S-8 budget <= 3)');
  const raw = outDir('cli');
  const jpeg = argv.includes('--jpeg');
  const runId = `s2-5-${jpeg ? 'jpeg-' : ''}r${run}-${randomUUID().slice(0, 8)}`;
  const dir = join(raw, 'projects', runId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'system.md'), INSTRUCTION);
  writeImages(dir);
  const frames = jpeg ? toJpeg(dir) : FRAME_PATHS;
  const runPrompt = buildPrompt(frames);
  const r = await runClaude({ bin, args: mkArgs(dir), stdin: stdinLine(shape, runPrompt), env: childEnv(runId), cwd: dir, timeoutMs: REVIEW_TIMEOUT_MS });
  const rawDir = join(raw, 'review'); mkdirSync(rawDir, { recursive: true });
  const tag = `${jpeg ? 'jpeg-' : ''}run${run}`;
  writeFileSync(join(rawDir, `${tag}.raw.json`), JSON.stringify(r, null, 2));
  const res = r.result; const so = res?.structured_output;
  const v = so === undefined ? { valid: false, errors: ['no structured_output'] } : validateReview(so);
  const reads = checkReads(r.events, dir, [...frames, SHEET_PATH]);
  const out = v.valid ? (so as { verdict: string; issues: { type: string; frame?: string }[] }) : undefined;
  const flagged = out?.issues.some((i) => i.type === 'outfit' || (i.frame ?? '').includes('f65')) ?? false;
  const summary = {
    run, format: jpeg ? 'jpeg' : 'png', exitCode: r.exitCode, timedOut: r.timedOut, elapsedMs: r.elapsedMs, subtype: res?.subtype, isError: res?.is_error, numTurns: res?.num_turns, maxTurns: REVIEW_MAX_TURNS,
    total_cost_usd: roundCost(res?.total_cost_usd), schemaValid: v.valid, schemaErrors: v.errors.slice(0, 10),
    readsOk: reads.ok, missingReads: reads.missing, verdict: out?.verdict, issueCount: out?.issues.length, offColourFrameFlagged: flagged, output: so,
  };
  const outFix = join(FIX, 'review'); mkdirSync(outFix, { recursive: true });
  writeFileSync(join(outFix, `${tag}.json`), JSON.stringify(redactEvent(summary, { home, spikeOut: raw }), null, 2) + '\n');
  console.log(`review ${tag}: valid=${v.valid} reads5=${reads.ok} verdict=${summary.verdict} flagged=${flagged} elapsed=${(r.elapsedMs / 1000).toFixed(1)}s turns=${summary.numTurns}/${REVIEW_MAX_TURNS} exit=${r.exitCode}`);
}

if (import.meta.main) await main();
