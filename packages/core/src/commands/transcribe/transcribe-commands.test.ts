// transcribe.* commands and query (E8-T01b): discovery, meta, delegation, and the no-network boot check.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import { discoverQueries } from '../../queries/registry';
import { query } from '../../queries/transcribe-models';
import { createModelStore } from '../../transcribe/store';
import { TRANSCRIBE_MODELS } from '../../transcribe/models';
import { discoverCommands } from '../registry';
import { command as cancel, meta as cancelMeta } from './cancel-download';
import { command as download, meta as downloadMeta } from './download-model';
import { command as remove, meta as removeMeta } from './remove-model';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), 'kine-tc-'));
  dirs.push(dir);
  const calls: string[] = [];
  const store = createModelStore({ userData: dir, emit: () => {}, request: async (u) => { calls.push(u); throw new Error('x'); } });
  const engine = { get: () => store } as unknown as EngineContext;
  return { ctx: { client: { id: 'c', permissions: [] }, now: 1, engine }, calls, store };
};

describe('transcribe commands (E8-T01b)', () => {
  it('are discovered with safe meta', () => {
    const cmds = discoverCommands();
    for (const t of ['transcribe.downloadModel', 'transcribe.cancelDownload', 'transcribe.removeModel']) expect(cmds.get(t)).toBeDefined();
    expect(discoverQueries().get('transcribe.models')).toBeDefined();
    for (const m of [downloadMeta, cancelMeta, removeMeta]) expect(m).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });
  it('the query lists the manifest and the default without a network call; cancel and remove make none', async () => {
    const { ctx, calls } = setup();
    const r = await query.handle(ctx, {});
    expect(r.models.map((m) => m.id)).toEqual(TRANSCRIBE_MODELS.map((m) => m.id));
    expect(r.models.every((m) => m.state === 'absent')).toBe(true);
    expect(r.defaultModelId).toBe('whisper-small');
    expect(await cancel.handle(ctx, { modelId: 'whisper-small' })).toEqual({ cancelled: false });
    expect(await remove.handle(ctx, { modelId: 'whisper-small' })).toEqual({ removed: false });
    expect(calls).toEqual([]);
  });
  it('downloadModel is the only command that calls the request', async () => {
    const { ctx, calls, store } = setup();
    expect(await download.handle(ctx, { modelId: 'whisper-tiny' })).toEqual({ state: 'downloading' });
    await store.idle();
    expect(calls.length).toBe(1);
    expect(store.list().find((m) => m.id === 'whisper-tiny')).toMatchObject({ state: 'failed', error: 'No connection' });
  });
});
