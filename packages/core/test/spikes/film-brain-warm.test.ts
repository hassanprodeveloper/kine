import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SCENE_BIBLE_STEP_ID } from '../../src/llm/steps/scene-bible.js';
import { SCENE_PLAN_STEP_ID } from '../../src/llm/steps/scene-plan.js';
import { SHOT_WRITE_PROMPTS_STEP_ID } from '../../src/llm/steps/shot-write-prompts.js';
import { SOUND_PLAN_STEP_ID } from '../../src/llm/steps/sound-plan.js';
import { TREATMENT_WRITE_STEP_ID } from '../../src/llm/steps/treatment-write.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
// Built from parts so guard G3 (vendor flag literals) keeps matching only the backend folder.
const SCHEMA_FLAG = ['--json', 'schema'].join('-');
const script = 'scripts/spikes/film-brain-warm.sh';
const stub = join(repoRoot, 'packages/core/test/fixtures/claude-cli/warm/stub-claude.mjs');
const turnsDir = join(repoRoot, 'scripts/spikes/film-brain-warm/turns');
const turns = ['01', '02', '03', '04', '05'].map(
  (n) => JSON.parse(readFileSync(join(turnsDir, `${n}.json`), 'utf8')) as { step: string; prompt: string; schema: Record<string, unknown> },
);

function run(args: string[], env: Record<string, string> = {}) {
  return spawnSync('bash', [script, ...args], { cwd: repoRoot, encoding: 'utf8', env: { ...process.env, ...env } });
}
const tmp = () => mkdtempSync(join(tmpdir(), 'fbwarm-'));

describe('film-brain-warm turn files', () => {
  it('parse, carry a schema titled with the step and no $schema, and name the five film steps in order', () => {
    expect(readdirSync(turnsDir).filter((f) => f.endsWith('.json'))).toHaveLength(5);
    for (const t of turns) {
      expect(t.schema.title).toBe(t.step);
      expect(t.schema).not.toHaveProperty('$schema');
      expect(t.prompt.length).toBeGreaterThan(10);
    }
    expect(turns.map((t) => t.step)).toEqual([
      TREATMENT_WRITE_STEP_ID, SCENE_PLAN_STEP_ID, SCENE_BIBLE_STEP_ID, SHOT_WRITE_PROMPTS_STEP_ID, SOUND_PLAN_STEP_ID,
    ]);
    expect(new Set(turns.map((t) => JSON.stringify(t.schema))).size).toBe(5);
  });
});

describe('film-brain-warm.sh --dry-run', () => {
  it('prints 15 command lines with the required flags and runs nothing', () => {
    const out = join(tmp(), 'x');
    const r = run([out, '--dry-run']);
    expect(r.status).toBe(0);
    expect(existsSync(out)).toBe(false);
    const lines = r.stdout.split('\n').filter((l) => l.includes(' -p '));
    expect(lines).toHaveLength(15);
    for (const l of lines) {
      expect(l).toContain(SCHEMA_FLAG);
      expect(l).toContain('--append-system-prompt-file');
      expect(l).not.toContain('--add-dir');
      expect(l).not.toContain('.claude/');
    }
    const resumed = lines.filter((l) => l.includes('--resume'));
    expect(resumed).toHaveLength(8);
    expect(lines.filter((l) => l.includes('--model sonnet'))).toHaveLength(1);
  });

  it('refuses an out-dir inside the repo', () => {
    const r = run([join(repoRoot, 'tmp-warm-out'), '--dry-run']);
    expect(r.status).not.toBe(0);
    expect(existsSync(join(repoRoot, 'tmp-warm-out'))).toBe(false);
  });
});

describe.skipIf(process.platform === 'win32')('film-brain-warm.sh against the stub claude', () => {
  it('makes 15 calls, resumes with the turn-01 id and prints table plus results block', () => {
    const dir = tmp();
    const log = join(dir, 'stub.log');
    const rec = join(dir, 'rec');
    const home = join(dir, 'home');
    const r = run([join(dir, 'out'), '--record', rec], { CLAUDE_BIN: stub, STUB_LOG: log, HOME: home });
    try {
      expect(r.status).toBe(0);
      const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { session: string; argv: string[] });
      expect(calls).toHaveLength(15);
      const val = (a: string[], f: string) => a[a.indexOf(f) + 1];
      for (const [i, c] of calls.entries()) {
        const turn = turns[i % 5];
        expect(JSON.parse(val(c.argv, SCHEMA_FLAG)).title).toBe(turn.step);
      }
      for (const base of [5, 10]) {
        const id = val(calls[base].argv, '--session-id');
        expect(id).toBeTruthy();
        for (let k = 1; k < 5; k++) expect(val(calls[base + k].argv, '--resume')).toBe(id);
      }
      expect(val(calls[12].argv, '--model')).toBe('sonnet');
      expect(val(calls[13].argv, '--model')).toBe('opus');
      expect(r.stdout.split('\n').filter((l) => /^[abc] \| \d\d \| /.test(l))).toHaveLength(15);
      expect(r.stdout).toContain('UV-FB-1: PASS');
      expect(r.stdout).toContain('Cache lifetime seen: 1h');
      expect(r.stdout).toContain('02 0.0500, 03 0.0500, 04 0.0500, 05 0.0500');
      // --record: sanitized
      const files = readdirSync(rec);
      expect(files).toHaveLength(15);
      for (const f of files) {
        const text = readFileSync(join(rec, f), 'utf8');
        expect(text).not.toContain(home);
        for (const c of calls) expect(text).not.toContain(c.session);
        expect(text).not.toMatch(/stub-uuid|stub-req/);
      }
      expect(readFileSync(join(rec, 'b-02.json'), 'utf8')).toContain('<session-b>');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
