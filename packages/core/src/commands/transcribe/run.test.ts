// transcribe.run / cancel / result (E8-T01c): discovery, meta, delegation to the runner.
import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import { query } from '../../queries/transcribe-result';
import { discoverQueries } from '../../queries/registry';
import { createTranscribeRunner } from '../../transcribe/runner';
import { discoverCommands } from '../registry';
import { command as cancel, meta as cancelMeta } from './cancel';
import { command as run, meta as runMeta } from './run';

const setup = (busyElsewhere = false) => {
  const runner = createTranscribeRunner({
    checkAsset: () => {},
    modelReady: () => true,
    decode: async () => new Float32Array(2),
    transcriber: () => ({ transcribe: async () => [{ text: 'x', startMs: 0, endMs: 5 }] }),
    emit: () => {},
    now: () => 1,
  });
  const runs = { forProject: () => runner, busy: () => busyElsewhere || runner.isActive() };
  const open = { readOnly: false, id: 'p' };
  const engine = { get: (k: string) => (k === 'transcribeRuns' ? runs : { current: () => open }) } as unknown as EngineContext;
  return { runner, ctx: { client: { id: 'c', permissions: [] }, now: 1, engine, projectId: 'p' } };
};

describe('transcribe.run / cancel / result', () => {
  it('are discovered with safe meta', () => {
    expect(discoverCommands().get('transcribe.run')).toBeDefined();
    expect(discoverCommands().get('transcribe.cancel')).toBeDefined();
    expect(discoverQueries().get('transcribe.result')).toBeDefined();
    for (const m of [runMeta, cancelMeta]) expect(m).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });
  it('run returns a run id and the query returns the segments', async () => {
    const { ctx, runner } = setup();
    const { runId } = (await run.handle(ctx, { assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' })) as { runId: string };
    await runner.idle();
    expect(await query.handle(ctx, { runId })).toEqual({ state: 'done', transcripts: [{ assetId: 'a', segments: [{ text: 'x', startMs: 0, endMs: 5 }] }] });
    expect(await cancel.handle(ctx, { runId })).toEqual({ cancelled: false });
  });
  it('a run in another film is busy:', () => {
    const { ctx } = setup(true);
    expect(() => run.handle(ctx, { assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' })).toThrow(/^busy:/);
  });
});
