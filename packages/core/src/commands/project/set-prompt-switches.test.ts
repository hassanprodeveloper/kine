// project.setPromptSwitches (V10-T06): merge, keep other settings, one project.updated, strict payload.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';
import { promptSwitchesOf } from '../../domain/prompt-switches';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
let engine: Engine | undefined;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sw-'))));
afterEach(async () => {
  await engine?.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: (cb) => ({ cb }), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 7777 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  engine = await createEngine({ paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations }, host, boot: { devFlags: [], testMode: true }, modules: [appDbModule, projectModule, probe] });
  const call = async (type: string, payload: unknown, stream = 'app'): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 50; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  return { projects, call };
}

describe('project.setPromptSwitches (V10-T06)', () => {
  it('registers, merges, keeps other settings, emits one project.updated, refuses unknown keys', async () => {
    expect(discoverCommands().get('project.setPromptSwitches')?.stream).toBe('project');
    expect(commandSchemas['project.setPromptSwitches']).toBeDefined();
    const { projects, call } = await boot();
    const c = ((await call('project.create', { name: 'Sw' })) as { data: unknown }).data as { id: string };
    await call('project.open', { id: c.id });
    const stream = `project:${c.id}`;
    const sqlite = projects.current(c.id)!.db.sqlite;
    sqlite.prepare('UPDATE project SET settings_json = ?').run('{"draftDefault":false}');
    const before = (sqlite.prepare("SELECT COUNT(*) AS n FROM event WHERE type = 'project.updated'").get() as { n: number }).n;
    const r1 = await call('project.setPromptSwitches', { constantsBlock: false }, stream);
    expect(r1.ok ? r1.data : r1.error).toEqual({ promptSwitches: { ownershipSentences: true, constantsBlock: false } });
    const r2 = await call('project.setPromptSwitches', { ownershipSentences: false }, stream);
    expect(r2.ok ? r2.data : r2.error).toEqual({ promptSwitches: { ownershipSentences: false, constantsBlock: false } });
    const s = JSON.parse((sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string }).s) as Record<string, unknown>;
    expect(s).toEqual({ draftDefault: false, promptSwitches: { ownershipSentences: false, constantsBlock: false } });
    expect(promptSwitchesOf(sqlite)).toEqual({ ownershipSentences: false, constantsBlock: false });
    const after = (sqlite.prepare("SELECT COUNT(*) AS n FROM event WHERE type = 'project.updated'").get() as { n: number }).n;
    expect(after - before).toBe(2);
    expect((await call('project.setPromptSwitches', { bogus: true }, stream)).ok).toBe(false);
  });
});
