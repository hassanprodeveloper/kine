// film.updateGuide (S18-T04, DL-97 (4)): validation refusals and the user revision.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GUIDE_HEADINGS, GUIDE_MAX_WORDS, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';
import { writeGuide } from '../../film/guide';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-guide-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(): Promise<{ open: OpenProject; call(type: string, payload: unknown): Promise<Result>; query<T>(type: string): Promise<T> }> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) }));
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('command', 'project.create', { name: 'Gen' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const stream = `project:${created.id}`;
  return {
    open: projects.current(created.id)!,
    call: (type, payload) => call('command', type, payload, stream),
    async query<T>(type: string) {
      const r = await call('query', type, {}, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code}`);
      return r.data as T;
    },
  };
}

const guide = (extra = ''): string => `# Film guide: Gen\n\n${GUIDE_HEADINGS.map((h) => `## ${h}\n\nText. ${extra}`).join('\n\n')}\n`;
const revs = (o: OpenProject) => o.db.sqlite.prepare('SELECT source FROM guide_rev ORDER BY rowid').all() as { source: string }[];

describe('film.updateGuide', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('film.updateGuide')?.stream).toBe('project');
  });

  it('stores a user revision, writes the file, flips the query to ready', async () => {
    const r = await boot();
    writeGuide(r.open, guide('old'), 'template', 1);
    const res = await r.call('film.updateGuide', { markdown: guide('mine') });
    if (!res.ok) throw new Error(JSON.stringify(res.error));
    expect(res).toMatchObject({ ok: true, data: { rev: revs(r.open).length } });
    expect(revs(r.open).at(-1)?.source).toBe('user');
    expect(readFileSync(join(r.open.root, 'context/guide.md'), 'utf8')).toBe(guide('mine'));
    expect(await r.query('film.guide')).toMatchObject({ source: 'user', state: 'ready', markdown: guide('mine') });
  });

  it('refuses a guide missing a heading, naming it, and writes nothing', async () => {
    const r = await boot();
    const before = revs(r.open).length;
    const res = await r.call('film.updateGuide', { markdown: guide().replace('## Do not', '## Nope') });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('invalid_request');
      expect(res.error.message).toContain('"## Do not"');
    }
    expect(revs(r.open).length).toBe(before);
  });

  it('refuses a guide over the word cap, naming the count', async () => {
    const r = await boot();
    const res = await r.call('film.updateGuide', { markdown: guide('word '.repeat(GUIDE_MAX_WORDS)) });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('invalid_request');
      expect(res.error.message).toMatch(/has \d+ words; the maximum is 800/);
    }
  });
});
