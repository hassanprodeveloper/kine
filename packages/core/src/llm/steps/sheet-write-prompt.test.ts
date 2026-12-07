// sheet.writePrompt (S4-T03, W11/W12): input carries the auto-attached locked variants, the output schema is closed, a
// location asks for 16:9 only when the manifest has a size param, and the command runs the step through the runner.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, SheetWritePromptOutputSchema, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { manifest as seedream } from '../../providers/byteplus/models/seedream-5-5';
import { createFakeBackend } from '../backends/fake';
import { createStepRunner } from '../runner';
import { sheetOutputSpec } from '../templates/sheet';
import { discoverSteps } from './registry';
import { sheetAspectRatio, step } from './sheet-write-prompt';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sheetwp-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const baseInput = {
  nodeId: 'n',
  subjectId: 's',
  kind: 'character' as const,
  subjectName: 'Ali',
  name: 'Suit',
  description: 'in a suit',
  designCard: '',
  outputSpec: sheetOutputSpec('character'),
  aspectRatio: null,
  references: [{ relPath: 'refs/a.png', mime: 'image/png' }],
  lockedVariants: [{ name: 'default', relPath: 'sheets/characters/ali/default/sheet_v01.png', mime: 'image/png' }],
  style: null,
  skillIds: ['noir'],
};

describe('sheet.writePrompt step', () => {
  it('is discovered and its context attaches the locked variants and the references', () => {
    expect(discoverSteps().get('sheet.writePrompt')).toBe(step);
    const ctx = step.buildContext(baseInput, { projectRoot: dir }) as { user: string; attachments: { relPath: string; purpose: string }[] };
    expect(ctx.attachments.map((a) => a.relPath)).toEqual(['sheets/characters/ali/default/sheet_v01.png', 'refs/a.png']);
    expect(ctx.user).toContain('Locked variants');
    expect(ctx.user).toContain('Skills: noir');
  });

  it('adds a Design card line only when non-empty (V4-T01)', () => {
    const none = step.buildContext(baseInput, { projectRoot: dir }) as { user: string };
    expect(none.user).not.toContain('Design card:');
    const some = step.buildContext({ ...baseInput, designCard: 'hair red.' }, { projectRoot: dir }) as { user: string };
    expect(some.user).toContain('Design card: hair red.');
  });

  it('output schema is closed', () => {
    expect(SheetWritePromptOutputSchema.safeParse({ prompt: 'p' }).success).toBe(true);
    expect(SheetWritePromptOutputSchema.safeParse({ prompt: 'p', extra: 1 }).success).toBe(false);
    expect(SheetWritePromptOutputSchema.safeParse({ prompt: ' ' }).success).toBe(false);
  });

  it('revise mode attaches the source take first and carries the instruction and issues', () => {
    const input = { ...baseInput, mode: 'revise' as const, primary: { relPath: 'sheets/characters/ali/default/sheet_v01.png', mime: 'image/png' }, instruction: 'red jacket', issueIds: ['i1'] };
    const ctx = step.buildContext(input, { projectRoot: dir }) as { user: string; attachments: { relPath: string }[] };
    expect(ctx.attachments[0]!.relPath).toBe('sheets/characters/ali/default/sheet_v01.png');
    expect(ctx.user).toContain('Mode: revise');
    expect(ctx.user).toContain('Instruction: red jacket');
    expect(ctx.user).toContain('Selected inspect issues: i1');
    expect(step.instructions).toContain('keep identity, layout and outfit; change only the listed points');
  });

  it('per-type wording; a location requests 16:9 from the manifest size param', () => {
    expect(sheetOutputSpec('character')).toContain('front without the head');
    expect(sheetOutputSpec('prop')).toContain('front, side, back, detail');
    expect(sheetOutputSpec('location')).toContain('16:9');
    expect(sheetAspectRatio('location', seedream)).toBe('16:9');
    expect(sheetAspectRatio('character', seedream)).toBeNull();
    expect(sheetAspectRatio('location', { ...seedream, params: seedream.params.filter((p) => p.key !== 'size') })).toBeNull();
  });
});

describe('sheet.writePrompt command', () => {
  it('runs the step with the subject\'s locked variants attached and returns the prompt', async () => {
    const listeners = new Set<(m: unknown) => void>();
    const sent: Envelope[] = [];
    const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
    const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
    const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: { prompt: 'Written by Claude' } }] });
    let projects!: ProjectService;
    const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
    const runnerModule = defineModule({
      id: 'llm-runner',
      dependsOn: ['project'],
      init(ctx) {
        const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
        runner.attach(ctx.get('projects'));
        ctx.provide('llmRunner', runner);
      },
    });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, catalogModule, projectModule, probe, runnerModule],
    });
    engines.push(engine);
    const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
      const id = ulid();
      listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
      for (let i = 0; i < 500; i++) {
        const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
        if (r) return r;
        await new Promise((res) => setTimeout(res, 2));
      }
      throw new Error(`no result for ${type}`);
    };
    const created = ((await call('project.create', { name: 'W' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
    await call('project.open', { id: created.id }, 'app');
    const open: OpenProject = projects.current(created.id)!;
    const stream = `project:${created.id}`;
    const subj = ((await call('subject.create', { kind: 'location', name: 'Dock' }, stream)) as Extract<Result, { ok: true }>).data as { subjectId: string; lookId: string };
    open.db.sqlite
      .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES ('a1','image','sheet','sheets/locations/dock/default/sheet_v01.png','ready','generated','image/png',1)")
      .run();
    open.db.sqlite.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1 WHERE id = ?").run(subj.lookId);
    const res = await call('sheet.writePrompt', { lookId: subj.lookId, modelId: 'seedream-5.5' }, stream);
    expect(res.ok && res.data).toEqual({ prompt: 'Written by Claude' });
    const req = backend.calls[0]!.req!;
    expect(req.attachments.map((a) => a.relPath)).toEqual(['sheets/locations/dock/default/sheet_v01.png']);
    expect(req.user).toContain('Aspect ratio: 16:9');
  });
});

describe('sheet.writePrompt style line (V4-T02)', () => {
  it('adds the Style line only when non-null, words verbatim', () => {
    const none = step.buildContext(baseInput, { projectRoot: dir }) as { user: string };
    expect(none.user).not.toContain('Style');
    const some = step.buildContext({ ...baseInput, style: 'Style: palette teal. Style lock: lens 35mm.' }, { projectRoot: dir }) as { user: string };
    expect(some.user).toContain('Style (use these words verbatim): Style: palette teal. Style lock: lens 35mm.');
  });
});
