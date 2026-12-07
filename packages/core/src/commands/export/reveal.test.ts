// export.reveal (A-V16-T03-1): a done job's absolute delivered folder goes to host RPC shell.revealPath.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import { makeRig, type Rig } from '../../media/export-test-rig';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as takes } from './takes';
import { command as reveal, meta } from './reveal';

let rig: Rig;
let calls: [string, unknown][];
beforeEach(() => {
  rig = makeRig();
  calls = [];
});
afterEach(() => rig.dispose());

function ctx(): HandlerCtx {
  const projects = { current: (id: string) => (id === rig.open.id ? rig.open : undefined) };
  const mediaExport = { startExport: () => undefined };
  const hostRpc = { call: async (m: string, p: unknown) => (calls.push([m, p]), null) };
  const engine = { get: (k: string) => ({ projects, mediaExport, hostRpc, settings: { get: () => null }, media: { status: () => ({ available: true }) } })[k as 'projects'] } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, projectId: rig.open.id };
}
const set = (sql: string, ...a: unknown[]) => rig.open.tx((tx) => void tx.sqlite.prepare(sql).run(...a));

describe('export.reveal', () => {
  it('is a safe project-stream command', () => {
    expect(discoverCommands().get('export.reveal')?.stream).toBe('project');
    expect(meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('reveals the delivered folder of a done job', async () => {
    const { exportId } = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264' });
    set("UPDATE export_job SET state = 'done', out_rel_path = ?", '/Users/x/Films/a/all');
    expect(await reveal.handle(ctx(), { exportId })).toEqual({});
    expect(calls).toEqual([['shell.revealPath', { path: '/Users/x/Films/a/all' }]]);
  });

  it('refuses an unknown job, a job not done and a job with no delivered folder', async () => {
    const { exportId } = await takes.handle(ctx(), { scope: { kind: 'project' }, format: 'mp4_h264' });
    await expect(async () => reveal.handle(ctx(), { exportId: 'nope' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(async () => reveal.handle(ctx(), { exportId })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    set("UPDATE export_job SET state = 'done', out_rel_path = ?", 'tmp/export-x');
    await expect(async () => reveal.handle(ctx(), { exportId })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(calls).toEqual([]);
  });
});
