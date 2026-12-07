import { appendFileSync, chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import appDbModule from '../../app/app-db.module';
import appStreamModule from '../../app/app-stream.module';
import { createEngine } from '../../engine';
import { NodeProcessRunner } from '../../host/node-process';
import { KineErrorException } from '../../errors';
import { createFakeBackend, fakeError } from '../../llm/backends/fake';
import { createLlmRegistry } from '../../llm/registry';
import { defineModule, type EngineContext } from '../../modules';
import skillIndexModule from '../../skills/index/skill-index.module';
import { makeClaudeLayout, type ClaudeLayout } from '../../skills/sources/claude/__fixtures__/layout.js';
import { query as sources } from '../../queries/skill-sources';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as scan } from './scan';
import { command as setRelevance } from './set-relevance';

const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
let layout: ClaudeLayout;
beforeEach(() => {
  triageOn = false;
  dir = mkdtempSync(join(tmpdir(), 'kine-skidxcmd-'));
  layout = makeClaudeLayout();
});
afterEach(() => {
  layout.cleanup();
  rmSync(dir, { recursive: true, force: true });
});

// `llm` module stand-in: the fake backend plays `claude-cli`; it marks every listed skill relevant, or refuses (signed out) when `triageOn` is false so the other tests keep rows `pending`.
let triageOn = false;
const fakeLlm = defineModule({
  id: 'llm',
  dependsOn: ['app-db'],
  init(c) {
    const registry = createLlmRegistry();
    const fake = createFakeBackend({ id: 'claude-cli' });
    fake.run = async (req) => {
      if (!triageOn) throw new KineErrorException(fakeError('llm_signed_out'));
      const { skills } = JSON.parse(/<skills_data>\n([\s\S]*)\n<\/skills_data>/.exec(req.user)![1]!) as { skills: { id: string }[] };
      return { output: { results: skills.map((s) => ({ id: s.id, relevant: true, reason: 'fine' })) }, backendVersion: 'fake' };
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
  const seen: { scanning: boolean }[] = [];
  ec.get('appEvents').tap((events) => {
    for (const e of events) if (e.type === 'skill.index.updated') seen.push(e.data as { scanning: boolean });
  });
  const ctx = { client: { id: 'c', permissions: [] }, now: Date.now(), engine: ec } as HandlerCtx;
  return { engine, ec, ctx, seen };
}

describe('skill index commands', () => {
  it('are discovered', () => {
    expect(discoverCommands().has('skill.scan')).toBe(true);
    expect(discoverCommands().has('skill.setRelevance')).toBe(true);
  });

  it('scan → cached scan → refresh after an edit → override persists across reopen', async () => {
    const { engine, ec, ctx, seen } = await boot();
    try {
      expect(await sources.handle(ctx, {})).toEqual({ skills: [], sources: [] });
      const r = await scan.handle(ctx, {});
      expect(r.counts.pending).toBe(3);
      expect(r.sources).toEqual([{ id: 'claude-code', displayName: 'Claude Code', status: 'ok' }]);
      expect(seen.map((s) => s.scanning)).toEqual([true, false]);
      await scan.handle(ctx, {});
      expect(seen).toHaveLength(2);

      const before = (await sources.handle(ctx, {})).skills;
      const target = before.find((s) => s.name === 'storyboard-helper')!;
      await setRelevance.handle(ctx, { id: before.find((s) => s.name !== 'storyboard-helper')!.id, override: 'show' });
      appendFileSync(join(layout.dir, 'skills', 'storyboard-helper', 'SKILL.md'), '\nmore\n');
      await scan.handle(ctx, { refresh: true });
      const after = (await sources.handle(ctx, {})).skills;
      expect(after.find((s) => s.id === target.id)).toMatchObject({ relevance: 'pending' });
      expect(after.filter((s) => s.id !== target.id)[0]).toMatchObject({ relevance: 'relevant', override: 'show' });

      await setRelevance.handle(ctx, { id: target.id, override: 'hide' });
      ec.get('appDb').close();
      const reopened = (await import('../../app/db')).openAppDb({ userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations });
      try {
        const row = reopened.sqlite.prepare('SELECT override, relevance FROM skill_index WHERE id = ?').get(target.id);
        expect(row).toEqual({ override: 'hide', relevance: 'pending' });
      } finally {
        reopened.close();
      }
    } finally {
      await engine.stop().catch(() => undefined);
    }
  });

  it('scan starts triage in the background and every row ends triaged', async () => {
    triageOn = true;
    const { engine, ec, ctx, seen } = await boot();
    try {
      const r = await scan.handle(ctx, {});
      expect(r.counts.pending).toBe(3); // the result is the scan's, unchanged
      await ec.get('skillTriage').whenIdle();
      const skills = (await sources.handle(ctx, {})).skills;
      expect(skills.map((s) => s.relevance)).toEqual(['relevant', 'relevant', 'relevant']);
      expect(seen.filter((s) => s.scanning === false).length).toBeGreaterThanOrEqual(2);
    } finally {
      await engine.stop();
    }
  });

  it('hide shows relevance hidden; null restores; unknown id is invalid_request', async () => {
    const { engine, ctx } = await boot();
    try {
      await scan.handle(ctx, {});
      const s = (await sources.handle(ctx, {})).skills[0]!;
      await setRelevance.handle(ctx, { id: s.id, override: 'hide' });
      expect((await sources.handle(ctx, {})).skills[0]).toMatchObject({ relevance: 'hidden', override: 'hide' });
      await setRelevance.handle(ctx, { id: s.id, override: null });
      expect((await sources.handle(ctx, {})).skills[0]).toMatchObject({ relevance: 'pending', override: null });
      await expect(setRelevance.handle(ctx, { id: 'nope', override: 'show' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    } finally {
      await engine.stop();
    }
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('an unreadable skills/ makes the source not_available and keeps the rows', async () => {
    const { engine, ctx } = await boot();
    try {
      await scan.handle(ctx, {});
      chmodSync(join(layout.dir, 'skills'), 0o000);
      const r = await scan.handle(ctx, { refresh: true });
      chmodSync(join(layout.dir, 'skills'), 0o755);
      expect(r.sources[0]!.status).toBe('not_available');
      expect(r.counts.pending).toBe(3);
      expect((await sources.handle(ctx, {})).skills).toHaveLength(3);
    } finally {
      await engine.stop();
    }
  });
});
