import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import appDbModule from '../../app/app-db.module';
import appStreamModule from '../../app/app-stream.module';
import { command as addFromClaude } from '../../commands/skill/add-from-claude';
import { command as scan } from '../../commands/skill/scan';
import type { HandlerCtx } from '../../commands/define';
import { createEngine } from '../../engine';
import { NodeProcessRunner } from '../../host/node-process';
import { KineErrorException } from '../../errors';
import { createFakeBackend, fakeError } from '../../llm/backends/fake';
import { createLlmRegistry } from '../../llm/registry';
import { defineModule, type EngineContext } from '../../modules';
import { query as sources } from '../../queries/skill-sources';
import skillIndexModule from '../index/skill-index.module';
import { makeClaudeLayout, type ClaudeLayout } from '../sources/claude/__fixtures__/layout.js';

const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
let layout: ClaudeLayout;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-claudeimp-'));
  layout = makeClaudeLayout();
});
afterEach(() => {
  layout.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

const fakeLlm = defineModule({
  id: 'llm',
  dependsOn: ['app-db'],
  init(c) {
    const registry = createLlmRegistry();
    const fake = createFakeBackend({ id: 'claude-cli' });
    fake.run = async () => {
      throw new KineErrorException(fakeError('llm_signed_out'));
    };
    registry.register(fake);
    c.provide('llmRegistry', registry);
  },
});

async function boot() {
  let ec!: EngineContext;
  const probe = defineModule({ id: 'probe', dependsOn: ['skill-index', 'app-stream'], init: (c) => void (ec = c) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations },
    host: {
      process: new NodeProcessRunner({ killGraceMs: 100 }),
      clock: { now: () => Date.now() },
      timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
      transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined },
    },
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, appStreamModule, fakeLlm, skillIndexModule, probe],
  });
  const settings = ec.get('settings');
  settings.set('llm.claude-cli', { ...settings.get('llm.claude-cli'), configDir: layout.dir });
  const updates: { changes: Record<string, unknown> }[] = [];
  ec.get('appEvents').tap((events) => {
    for (const e of events) if (e.type === 'settings.updated') updates.push(e.data as { changes: Record<string, unknown> });
  });
  const ctx = { client: { id: 'c', permissions: [] }, now: Date.now(), engine: ec } as HandlerCtx;
  return { engine, ec, ctx, updates };
}

/** Relative path → `mode:sha256` of every file and folder under `root`. */
function tree(root: string, rel = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
    const r = join(rel, e.name);
    const full = join(root, r);
    if (e.isSymbolicLink() || e.name === 'locked') continue;
    const mode = (statSync(full).mode & 0o7777).toString(8);
    if (e.isDirectory()) Object.assign(out, { [r]: mode }, tree(root, r));
    else out[r] = `${mode}:${createHash('sha256').update(readFileSync(full)).digest('hex')}`;
  }
  return out;
}
const idOf = async (ctx: HandlerCtx, name: string) => (await sources.handle(ctx, {})).skills.find((s) => s.name === name)!.id;
const store = (n: string) => join(dir, 'ud', 'skills', n);

describe('addFromClaude (18 §6 Add)', () => {
  it('adds three skills in one call: copies, provenance, one settings.updated; sources stay unchanged', async () => {
    const { engine, ctx, updates } = await boot();
    try {
      await scan.handle(ctx, {});
      const before = tree(layout.dir);
      const ids = [await idOf(ctx, 'storyboard-helper'), await idOf(ctx, 'nested-lens'), await idOf(ctx, 'plugin-color')];
      const r = await addFromClaude.handle(ctx, { ids });
      expect(r.refused).toEqual([]);
      expect(r.added.map((a) => a.name)).toEqual(['storyboard-helper', 'nested-lens', 'plugin-color']);
      const rows = (await sources.handle(ctx, {})).skills;
      const settings = ctx.engine.get('settings');
      const imported = settings.get('skills.imported');
      for (const a of r.added) {
        const row = rows.find((x) => x.id === a.id)!;
        const src = (ctx.engine.get('appDb').sqlite.prepare('SELECT path FROM skill_index WHERE id = ?').get(a.id) as { path: string }).path;
        expect(tree(store(a.name))).toEqual(tree(src));
        expect(readFileSync(join(store(a.name), 'SKILL.md'))).toEqual(readFileSync(join(src, 'SKILL.md')));
        expect(imported[a.name]).toEqual({ from: src, sha256: createHash('sha256').update(readFileSync(join(src, 'SKILL.md'))).digest('hex') });
        expect(settings.get('skills.added')).toHaveProperty(a.name);
        expect(row).toMatchObject({ added: true, updateAvailable: false });
      }
      expect(updates.filter((u) => 'skills.imported' in u.changes)).toHaveLength(1);
      expect(updates).toHaveLength(1);
      expect(tree(layout.dir)).toEqual(before);

      // the source changes: flagged, never overwritten
      const copy = readFileSync(join(store('storyboard-helper'), 'SKILL.md'));
      appendFileSync(join(layout.dir, 'skills', 'storyboard-helper', 'SKILL.md'), '\nchanged\n');
      await scan.handle(ctx, { refresh: true });
      expect((await sources.handle(ctx, {})).skills.find((s) => s.name === 'storyboard-helper')).toMatchObject({ added: true, updateAvailable: true });
      expect(readFileSync(join(store('storyboard-helper'), 'SKILL.md'))).toEqual(copy);
    } finally {
      await engine.stop();
    }
  });

  it('name_taken refuses and writes nothing', async () => {
    const { engine, ctx, updates } = await boot();
    try {
      mkdirSync(store('storyboard-helper'), { recursive: true });
      writeFileSync(join(store('storyboard-helper'), 'SKILL.md'), '---\nname: storyboard-helper\ndescription: mine\n---\nmine\n');
      const mine = tree(store('storyboard-helper'));
      await scan.handle(ctx, {});
      const r = await addFromClaude.handle(ctx, { ids: [await idOf(ctx, 'storyboard-helper')] });
      expect(r.added).toEqual([]);
      expect(r.refused).toMatchObject([{ name: 'storyboard-helper', code: 'name_taken' }]);
      expect(tree(store('storyboard-helper'))).toEqual(mine);
      expect(ctx.engine.get('settings').get('skills.imported')).toEqual({});
      expect(updates).toHaveLength(0);
    } finally {
      await engine.stop();
    }
  });

  it.skipIf(process.platform === 'win32')('a link inside the source folder is import_unsafe and writes nothing', async () => {
    const { engine, ctx } = await boot();
    try {
      await scan.handle(ctx, {});
      symlinkSync(layout.outside, join(layout.dir, 'skills', 'storyboard-helper', 'escape'), 'dir');
      const r = await addFromClaude.handle(ctx, { ids: [await idOf(ctx, 'storyboard-helper')] });
      expect(r.refused).toMatchObject([{ code: 'import_unsafe' }]);
      expect(readdirSync(join(dir, 'ud')).includes('skills')).toBe(false);
      expect(ctx.engine.get('settings').get('skills.imported')).toEqual({});
    } finally {
      await engine.stop();
    }
  });

  it('an unknown id is not_found while the others are added', async () => {
    const { engine, ctx } = await boot();
    try {
      await scan.handle(ctx, {});
      const r = await addFromClaude.handle(ctx, { ids: ['nope', await idOf(ctx, 'nested-lens')] });
      expect(r.refused).toEqual([{ id: 'nope', name: null, code: 'not_found' }]);
      expect(r.added.map((a) => a.name)).toEqual(['nested-lens']);
    } finally {
      await engine.stop();
    }
  });
});
