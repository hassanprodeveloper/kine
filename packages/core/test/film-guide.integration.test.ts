// DL-97 (5) proof (plan 5.5): a film created with an Anime brief has a template guide, and the guide reaches the prompt
// of every film step run on recorded outputs; studio.refinePrompt stays without it. Prints the preamble size (plan §11).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FilmBrief, ScriptExtractOutput } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../src/app/db';
import { FILM_CONTEXT_REL_PATH } from '../src/context/film';
import { ensureNode } from '../src/domain/node';
import { StreamHub } from '../src/events/stream-hub';
import { GUIDE_MAX_WORDS, wordCount } from '../src/film/guide-template';
import { readGuide } from '../src/film/guide';
import type { Paths, Timers } from '../src/host/ports';
import { createFakeBackend } from '../src/llm/backends/fake';
import { filmPreamble, FILM_GUIDE_INSTRUCTION } from '../src/llm/context/film-context';
import { createStepRunner } from '../src/llm/runner';
import { discoverSteps } from '../src/llm/steps/registry';
import { createProjectService, type OpenProject, type ProjectService } from '../src/project/service';

const migrations = resolve(__dirname, '../../../migrations');
const timers: Timers = { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) };
const brief: FilmBrief = { type: 'drama', style: 'anime', aspectRatio: '16:9', tone: ['hopeful'], length: 'short' };
const NOW = 9_000_000;
let dir: string;
let appDb: AppDb;
let svc: ProjectService;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-guide-int-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => NOW },
    timers: { setTimeout: () => ({}), clearTimeout: () => undefined },
    hub: new StreamHub({ timers: { setTimeout: () => ({}), clearTimeout: () => undefined } }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const extractOut: ScriptExtractOutput = {
  scenes: [
    { number: 1, slugline: 'INT. LAMP SHOP - DAY', summary: 'Mara lights the lamp.', characters: ['MARA'], location: 'LAMP SHOP', estDurationSec: 20, dialogue: [{ speaker: 'MARA', text: 'Light.', parenthetical: null }] },
  ],
  subjects: [{ kind: 'character', name: 'MARA', role: null, ageRange: '30s', look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 }],
};

function node(p: OpenProject, type: 'script' | 'shots' | 'sheet' | 'studio', key: string): string {
  return p.tx((tx) => ensureNode(tx, { now: NOW, emit: (i) => p.events.emit(i) }, { type, canvas: 'root', refId: null, idemKey: key, x: 0, y: 0 }).nodeId);
}

describe('film guide reaches every film step (DL-97 (5))', () => {
  it('Anime brief -> template guide -> extract, split, sheet prompts carry the guide; refinePrompt does not', async () => {
    const p = svc.open(svc.create({ name: 'Lamp', root: join(dir, 'projects'), brief }).id);
    const guide = readGuide(p) ?? '';
    expect(guide).toContain('## Visual style');
    expect(guide).toContain('Style: Anime');

    const backend = createFakeBackend({ script: [] });
    const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: { now: () => NOW }, timers });
    const ctx = { project: p };
    const lastUser = (): string => backend.calls[backend.calls.length - 1]?.req?.user ?? '';

    backend.push({ kind: 'ok', output: extractOut });
    await runner.runStep(ctx, { stepId: 'script.extract', nodeId: node(p, 'script', 'script:1'), input: { text: 'INT. LAMP SHOP - DAY\nMara lights the lamp.\n' } });
    const userExtract = lastUser();
    const filmMd = readFileSync(join(p.root, FILM_CONTEXT_REL_PATH), 'utf8');
    expect(filmMd).toContain('Anime');

    const sceneId = (p.db.sqlite.prepare('SELECT id FROM scene').get() as { id: string }).id;
    backend.push({ kind: 'ok', output: { shots: [{ order: 1, durationSec: 5, prompt: 'Mara lights the lamp.', chainPrev: false }] } });
    const r2 = await runner.runStep(ctx, {
      stepId: 'scene.splitShots',
      nodeId: node(p, 'shots', 'shots:1'),
      input: { sceneId, nodeId: '', slugline: 'INT. LAMP SHOP - DAY', summary: 'Mara lights the lamp.', text: 'Mara lights the lamp.', maxDurationSec: 8 },
    });
    expect(r2).toBeDefined();
    const userSplit = lastUser();

    backend.push({ kind: 'ok', output: { prompt: 'Sheet prompt' } });
    await runner.runStep(ctx, {
      stepId: 'sheet.writePrompt',
      nodeId: node(p, 'sheet', 'sheet:1'),
      input: { nodeId: 'n', subjectId: 's', kind: 'character', subjectName: 'Mara', name: 'Default', description: 'a lamp maker', designCard: '', outputSpec: 'front, side, back', aspectRatio: null, references: [], lockedVariants: [], style: null, skillIds: [] },
    });
    const userSheet = lastUser();

    for (const [id, user] of [['script.extract', userExtract], ['scene.splitShots', userSplit], ['sheet.writePrompt', userSheet]] as const) {
      expect(user, id).toContain('## Visual style');
      expect(user, id).toContain(FILM_GUIDE_INSTRUCTION);
    }

    const before = backend.calls.length;
    backend.push({ kind: 'ok', output: { prompt: 'p', charCount: 1 } });
    await runner.runStep(ctx, {
      stepId: 'studio.refinePrompt',
      nodeId: node(p, 'studio', 'studio:1'),
      input: { nodeId: 'n', prompt: 'a lamp', modality: 'image', capabilities: { modelId: 'm', promptMaxChars: 500 }, options: {}, references: [] },
    });
    expect(backend.calls.length).toBe(before + 1);
    const userRefine = lastUser();
    expect(userRefine).not.toContain('## Visual style');
    expect(userRefine).not.toContain(FILM_GUIDE_INSTRUCTION);

    // plan §11: the preamble stays within guide cap + film.md + the style block and the instruction (120 words).
    const preamble = filmPreamble(p);
    const filmMdWords = wordCount(filmMd);
    const words = wordCount(preamble);
    console.log(`film preamble: ${words} words (guide ${wordCount(guide)}, film.md ${filmMdWords}; cap ${GUIDE_MAX_WORDS} + film.md + 120)`);
    expect(words).toBeLessThanOrEqual(GUIDE_MAX_WORDS + filmMdWords + 120);
  });
});
