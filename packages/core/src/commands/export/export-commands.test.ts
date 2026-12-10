// export.takes / export.timeline / export.cancel: node-first row, background start, cancel, `meta`.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExportRunner } from '../../media/export-runner';
import type { EngineContext } from '../../modules';
import { makeRig, type Rig } from '../../media/export-test-rig';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as cancel, meta as cancelMeta } from './cancel';
import { command as retry, meta as retryMeta } from './retry-delivery';
import { emptyEditorProject, type EditorElement } from '@kine/schema';
import { writeEditorProject } from '../../editor/store';
import { command as editor, meta as editorMeta } from './editor';
import { command as takes, meta as takesMeta } from './takes';
import { command as timeline, meta as timelineMeta } from './timeline';

let rig: Rig;
let started: string[];
let cancelled: string[];
let available: boolean;
let retried: string[];
let lastDir: string | null;
beforeEach(() => {
  rig = makeRig();
  started = [];
  cancelled = [];
  available = true;
  retried = [];
  lastDir = '/last';
});
afterEach(() => rig.dispose());

function ctx(): HandlerCtx {
  const projects = { current: (id: string) => (id === rig.open.id ? rig.open : undefined) };
  const mediaExport = {
    startExport: (_p: string, id: string) => {
      // node-first: the row is already there when the work starts
      started.push(`${id}:${(rig.open.tx((tx) => tx.sqlite.prepare('SELECT state FROM export_job WHERE id = ?').get(id)) as { state: string }).state}`);
    },
    cancelExport: (_p: string, id: string) => (cancelled.push(id), true),
    retryDelivery: (_p: string, id: string) => void retried.push(id),
  };
  const engine = { get: (k: string) => ({ projects, mediaExport, settings: { get: () => lastDir }, media: { status: () => (available ? { available: true } : { available: false, reason: 'x' }) } })[k as 'projects'] } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, projectId: rig.open.id };
}
const jobs = () => rig.open.tx((tx) => tx.sqlite.prepare('SELECT * FROM export_job ORDER BY id').all() as Record<string, unknown>[]);

describe('export commands', () => {
  it('are discovered on the project stream with meta safe / none / reversible', () => {
    const all = discoverCommands();
    for (const t of ['export.editor', 'export.takes', 'export.timeline', 'export.cancel', 'export.retryDelivery']) expect(all.get(t)?.stream).toBe('project');
    for (const m of [editorMeta, takesMeta, timelineMeta, cancelMeta, retryMeta]) expect(m).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('export.takes creates the queued row first, then starts the job', async () => {
    const r = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mov_prores_422' });
    const [j] = jobs();
    expect(j).toMatchObject({ id: r.exportId, kind: 'clips', state: 'queued', progress: 0, tmp_rel_path: `tmp/export-${r.exportId}` });
    expect(JSON.parse(j!['params_json'] as string)).toEqual({ scope: { kind: 'project' }, format: 'mov_prores_422' });
    expect(started).toEqual([`${r.exportId}:queued`]);
  });

  it('the job stores the payload destination, else lastExportDir, else null', async () => {
    const a = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264', destination: '/pick' });
    const b = await timeline.handle(ctx(), { scope: { kind: 'project' }, format: 'edl' });
    lastDir = null;
    const c = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264' });
    const dir = (id: string) => jobs().find((j) => j['id'] === id)!['out_dir'];
    expect([dir(a.exportId), dir(b.exportId), dir(c.exportId)]).toEqual(['/pick', '/last', null]);
  });

  it('export.retryDelivery needs a failed job with kept output, stores a new destination and restarts delivery', async () => {
    const { exportId } = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264' });
    await expect(async () => retry.handle(ctx(), { exportId })).rejects.toMatchObject({ kine: { code: 'invalid_request' } }); // not failed
    await expect(async () => retry.handle(ctx(), { exportId: 'nope' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    rig.open.tx((tx) => void tx.sqlite.prepare("UPDATE export_job SET state = 'failed'").run());
    await expect(async () => retry.handle(ctx(), { exportId })).rejects.toMatchObject({ kine: { code: 'invalid_request' } }); // temp gone
    mkdirSync(join(rig.open.root, `tmp/export-${exportId}`), { recursive: true });
    expect(await retry.handle(ctx(), { exportId, destination: '/new' })).toEqual({});
    expect(retried).toEqual([exportId]);
    expect(jobs()[0]!['out_dir']).toBe('/new');
  });

  it('export.timeline maps the format to the job kind', async () => {
    const a = await timeline.handle(ctx(), { scope: { kind: 'project' }, format: 'fcpxml' });
    const b = await timeline.handle(ctx(), { scope: { kind: 'project' }, format: 'edl' });
    expect(jobs().map((j) => [j['id'], j['kind']])).toEqual([[a.exportId, 'fcpxml'], [b.exportId, 'edl']].sort());
  });

  it('without ffmpeg it refuses and creates no row', async () => {
    available = false;
    await expect(async () => takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(jobs()).toEqual([]);
  });

  it('export.cancel aborts a queued/running job, ignores a finished one, rejects an unknown id', async () => {
    const { exportId } = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264' });
    expect(await cancel.handle(ctx(), { exportId })).toEqual({});
    expect(cancelled).toEqual([exportId]);
    rig.open.tx((tx) => void tx.sqlite.prepare("UPDATE export_job SET state = 'done'").run());
    await cancel.handle(ctx(), { exportId });
    expect(cancelled).toEqual([exportId]);
    await expect(async () => cancel.handle(ctx(), { exportId: 'nope' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });

  describe('export.editor', () => {
    const el = (type: 'video' | 'text', id: string): EditorElement =>
      (type === 'video'
        ? { id, type, name: '', assetId: 'a-x', muted: false, source: null, startTime: 0, duration: 120_000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' }
        : { id, type, name: '', content: 'x', startTime: 0, duration: 120_000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' }) as EditorElement;
    const save = (main: EditorElement[], overlay: EditorElement[] = []) => {
      const d = emptyEditorProject();
      d.tracks.main.elements = main;
      if (overlay.length > 0) d.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: overlay }];
      rig.open.tx((tx) => void writeEditorProject(tx.sqlite, d, 0, 1));
    };

    it('refuses an empty timeline and writes no row', async () => {
      await expect(async () => editor.handle(ctx(), { format: 'mp4_h264' })).rejects.toMatchObject({ kine: { code: 'invalid_request', message: expect.stringMatching(/^empty_timeline:/) } });
      expect(jobs()).toEqual([]);
      expect(started).toEqual([]);
    });

    it('a cut-only document makes an editor row on the fast path, node-first', async () => {
      save([el('video', 'v1')]);
      const r = await editor.handle(ctx(), { format: 'mp4_h264', destination: '/pick' });
      expect(r.path).toBe('fast');
      expect(jobs()[0]).toMatchObject({ id: r.exportId, kind: 'editor', state: 'queued', out_dir: '/pick' });
      expect(JSON.parse(jobs()[0]!['params_json'] as string)).toEqual({ format: 'mp4_h264', path: 'fast', sidecars: false });
      expect(started).toEqual([`${r.exportId}:queued`]);
    });

    it('an overlay text takes the render path', async () => {
      save([el('video', 'v1')], [el('text', 't1')]);
      expect((await editor.handle(ctx(), { format: 'mov_prores_422' })).path).toBe('render');
    });

    it('with the real runner a render job stays running, waiting for the editor', async () => {
      save([el('video', 'v1')], [el('text', 't1')]);
      const runner = createExportRunner({ project: rig.open, runner: { probe: async () => { throw new Error('unused'); }, run: async () => undefined }, platform: 'darwin', now: () => 5, freeBytes: async () => 1 << 40, timers: { setTimeout: () => 0, clearTimeout: () => undefined } });
      const base = ctx();
      const real = { ...base, engine: { get: (k: string) => (k === 'mediaExport' ? { startExport: (_p: string, id: string) => void (running = runner.start(id)) } : (base.engine as unknown as { get(k: string): unknown }).get(k)) } as unknown as EngineContext };
      let running: Promise<void> = Promise.resolve();
      const r = await editor.handle(real, { format: 'mp4_h264', destination: '/pick' });
      expect(r.path).toBe('render');
      await vi.waitFor(() => expect(jobs()[0]).toMatchObject({ id: r.exportId, state: 'running' }));
      runner.cancel(r.exportId);
      await running;
    });
  });
});
