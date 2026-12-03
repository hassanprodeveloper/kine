// export.takes / export.timeline / export.cancel: node-first row, background start, cancel, `meta`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import { makeRig, type Rig } from '../../media/export-test-rig';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as cancel, meta as cancelMeta } from './cancel';
import { command as takes, meta as takesMeta } from './takes';
import { command as timeline, meta as timelineMeta } from './timeline';

let rig: Rig;
let started: string[];
let cancelled: string[];
let available: boolean;
beforeEach(() => {
  rig = makeRig();
  started = [];
  cancelled = [];
  available = true;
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
  };
  const engine = { get: (k: string) => ({ projects, mediaExport, media: { status: () => (available ? { available: true } : { available: false, reason: 'x' }) } })[k as 'projects'] } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, projectId: rig.open.id };
}
const jobs = () => rig.open.tx((tx) => tx.sqlite.prepare('SELECT * FROM export_job ORDER BY id').all() as Record<string, unknown>[]);

describe('export commands', () => {
  it('are discovered on the project stream with meta safe / none / reversible', () => {
    const all = discoverCommands();
    for (const t of ['export.takes', 'export.timeline', 'export.cancel']) expect(all.get(t)?.stream).toBe('project');
    for (const m of [takesMeta, timelineMeta, cancelMeta]) expect(m).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('export.takes creates the queued row first, then starts the job', async () => {
    const r = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mov_prores_422' });
    const [j] = jobs();
    expect(j).toMatchObject({ id: r.exportId, kind: 'clips', state: 'queued', progress: 0, tmp_rel_path: `tmp/export-${r.exportId}` });
    expect(JSON.parse(j!['params_json'] as string)).toEqual({ scope: { kind: 'project' }, format: 'mov_prores_422' });
    expect(started).toEqual([`${r.exportId}:queued`]);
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
});
