// MiniMax adapter goldens and rule blocks (V18-T06; 06 §3.3 MM-1…MM-5). No network.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { GenerationRequest, ResolvedRef } from '../types';
import { createMinimaxAdapter, type MinimaxRequest } from './adapter';
import { manifest as h3 } from './models/minimax-h3';
import { manifest as h3max } from './models/minimax-h3-max';
import type { MinimaxTasks } from './tasks';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/minimax');
interface Golden { input: { prompt: string; params: Record<string, unknown>; refs: ResolvedRef[] }; payload: unknown }
const golden = (p: string) => JSON.parse(readFileSync(join(root, p), 'utf8')) as Golden;
const noTasks = {} as MinimaxTasks;
const adapter = (m: typeof h3) => createMinimaxAdapter(m, noTasks, { now: () => 1 });
const countOf = (refs: ResolvedRef[], k: string) => refs.filter((r) => r.kind === k).length;
const reqOf = (g: Golden, m: typeof h3): MinimaxRequest => ({
  modelId: m.id,
  modes: [],
  params: g.input.params,
  refs: { images: countOf(g.input.refs, 'image'), videos: countOf(g.input.refs, 'video'), audios: countOf(g.input.refs, 'audio') },
  prompt: g.input.prompt,
  refFiles: g.input.refs,
});

describe('buildPayload goldens', () => {
  it.each([
    ['minimax-h3/t2v-16x9.json', h3],
    ['minimax-h3/i2v-first-last.json', h3],
    ['minimax-h3/references.json', h3],
    ['minimax-h3-max/prompt-expansion.json', h3max],
  ])('%s', (file, m) => {
    const g = golden(file);
    expect(adapter(m).buildPayload(reqOf(g, m), g.input.refs)).toEqual(g.payload);
  });

  it('H3 has no extra.prompt_expansion_mode, even if a caller passes it', () => {
    const g = golden('minimax-h3/t2v-16x9.json');
    const req = { ...reqOf(g, h3), params: { ...g.input.params, prompt_expansion_mode: 'quality' } };
    expect(adapter(h3).buildPayload(req, [])).not.toHaveProperty('extra');
  });

  it('frame mode drops look refs (DL-34) and sends exactly one text item', () => {
    const g = golden('minimax-h3/i2v-first-last.json');
    const look: ResolvedRef = { kind: 'image', token: 'Image 1', url: 'data:image/png;base64,AA==' };
    const refs = [...g.input.refs, look];
    const p = adapter(h3).buildPayload({ ...reqOf(g, h3), refFiles: refs }, refs) as { content: Array<{ type: string }> };
    expect(p.content.map((c) => c.type)).toEqual(['text', 'image_url', 'image_url']);
  });
});

describe('validate (MM rules)', () => {
  const base = (over: Partial<GenerationRequest> & { prompt?: string }): MinimaxRequest => ({
    modelId: h3.id,
    modes: [],
    params: { resolution: '768P', ratio: '16:9', duration: 5, generate_audio: true },
    refs: { images: 0, videos: 0, audios: 0 },
    prompt: 'A fox',
    ...over,
  });
  const blocks = (r: MinimaxRequest) => adapter(h3).validate(r).filter((i) => i.severity === 'block').map((i) => i.ruleId);

  it('a clean T2V request has no issues', () => expect(adapter(h3).validate(base({}))).toEqual([]));
  it('MM-1: frame and reference modes mixed', () => expect(blocks(base({ modes: ['references', 'first_frame'], refs: { images: 2, videos: 0, audios: 0 } }))).toContain('MM-1'));
  it('MM-2: 10 images', () => expect(blocks(base({ modes: ['references'], refs: { images: 10, videos: 0, audios: 0 } }))).toContain('MM-2'));
  it('MM-3: empty prompt and an over-long prompt', () => {
    expect(blocks(base({ prompt: '  ' }))).toContain('MM-3');
    expect(blocks(base({ prompt: 'x'.repeat(7001) }))).toContain('MM-3');
  });
  it('MM-4: T2V with adaptive', () => {
    expect(blocks(base({ params: { resolution: '768P', ratio: 'adaptive', duration: 5, generate_audio: true } }))).toContain('MM-4');
  });
  it('MM-5: I2V with a concrete ratio warns and asks for adaptive', () => {
    const issues = adapter(h3).validate(base({ modes: ['first_frame'], refs: { images: 1, videos: 0, audios: 0 } }));
    expect(issues).toContainEqual(expect.objectContaining({ ruleId: 'MM-5', severity: 'warn', set: { ratio: 'adaptive' } }));
  });
  it('a duration of 4 s is blocked on Max (5-15)', () => {
    const r = adapter(h3max).validate(base({ modelId: h3max.id, params: { resolution: '768P', ratio: '16:9', duration: 4, generate_audio: true, prompt_expansion_mode: 'disabled' } }));
    expect(r.some((i) => i.severity === 'block')).toBe(true);
  });
  it('buildPayload throws invalid_request on a block', () => {
    expect(() => adapter(h3).buildPayload(base({ prompt: '' }), [])).toThrow();
  });
});

describe('adapter surface', () => {
  it('is async with cancel and reconcile; listForReconcile asks for the provider model id', async () => {
    let seen: unknown;
    const tasks = { listForReconcile: async (q: unknown) => ((seen = q), []) } as unknown as MinimaxTasks;
    const a = createMinimaxAdapter(h3, tasks);
    expect(a.mode).toBe('async');
    expect(typeof a.cancel).toBe('function');
    await a.listForReconcile!({ model: 'minimax-h3', since: 1, until: 2, idemKey: 'k' });
    expect(seen).toEqual({ model: 'MiniMax-H3', since: 1, until: 2 });
  });
  it('getStatus of one id is a single GET; several go through the list call', async () => {
    const calls: string[] = [];
    const st = { state: 'running', raw: 'running' } as const;
    const tasks = { getStatus: async () => (calls.push('one'), st), getStatuses: async () => (calls.push('list'), new Map()) } as unknown as MinimaxTasks;
    const a = createMinimaxAdapter(h3, tasks);
    await a.getStatus(['x']);
    await a.getStatus(['x', 'y']);
    expect(calls).toEqual(['one', 'list']);
  });
});
