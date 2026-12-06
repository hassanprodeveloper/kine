// V17-T14: Home Studio cards stay live (H7, H9, H13, H14, G9; A-O4).
import type { CommandMap, KineClient } from '@kine/schema';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HistoryGrid } from './HistoryGrid';
import { toPayloadRefs } from './logic';
import { mergeTakePatches, pendingItem, runGenerate, studioCalls, studioLibraryId, studioStream, withRetryErrors } from './useStudio';
import type { GenItem, StudioRef } from './types';

const LIB = '01HLIBRARY00000000000000000';
const TAKE = '01JZ0000000000000000000001';
const card = (over: Partial<GenItem> = {}): GenItem => ({ id: TAKE, state: 'generating', type: 'video', prompt: 'p', meta: 'm', time: 'Just now', ...over });
const PAYLOAD: CommandMap['studio.generate']['payload'] = { modality: 'video', modelId: 'm', prompt: 'p', options: {}, references: [], refine: false };

describe('studio.retry', () => {
  it('sends studio.retry {takeId} once on the library stream', async () => {
    const calls: Array<[string, unknown, string | undefined]> = [];
    const client = {
      query: () => Promise.resolve({ projectId: LIB }),
      command: (t: string, p: unknown, s?: string) => (calls.push([t, p, s]), Promise.resolve({})),
    } as unknown as KineClient;
    await studioCalls(client).retry(TAKE);
    expect(calls).toEqual([['studio.retry', { takeId: TAKE }, `project:${LIB}`]]);
  });
  it('a refusal shows on the card alert line', () => {
    const out = withRetryErrors([card({ state: 'failed' }), card({ id: 'other' })], { [TAKE]: 'Not retryable.' });
    expect(out[0]!.reason).toBe('Not retryable.');
    expect(out[1]!.reason).toBeUndefined();
  });
});

describe('live take patches (H9)', () => {
  it('a take patch changes the card status with no query; untouched cards keep their object', () => {
    const a = card();
    const b = card({ id: 'b' });
    const out = mergeTakePatches([a, b], { [TAKE]: { status: 'downloading' } });
    expect(out[0]!.state).toBe('downloading');
    expect(out[1]).toBe(b);
    expect(mergeTakePatches([a], {})[0]).toBe(a);
  });
});

describe('pending card (H7)', () => {
  it('is visible before generate resolves, then dropped after the reload; removed on refusal', async () => {
    const seen: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const onPending = vi.fn((it: GenItem) => (seen.push(`add:${it.state}:${it.prompt}`), () => seen.push('drop')));
    const run = runGenerate({
      payload: PAYLOAD,
      generate: async () => (seen.push('call'), gate),
      pending: pendingItem('pending-1', 'p', 'Model', 'video', 1),
      onPending,
      onSent: () => void seen.push('reload'),
      onError: vi.fn(),
    });
    await Promise.resolve();
    expect(seen).toEqual(['add:waiting:p', 'call']);
    release();
    await run;
    expect(seen).toEqual(['add:waiting:p', 'call', 'reload', 'drop']);

    const onError = vi.fn();
    const drops: string[] = [];
    await runGenerate({
      payload: PAYLOAD,
      generate: () => Promise.reject(new Error('No credits')),
      pending: pendingItem('pending-2', 'p', 'Model', 'video', 1),
      onPending: () => () => drops.push('drop'),
      onSent: vi.fn(),
      onError,
    });
    expect(drops).toEqual(['drop']);
    expect(onError).toHaveBeenCalledWith('No credits');
  });
});

describe('generate payload (A-O4)', () => {
  it('carries the composer refs through toPayloadRefs', async () => {
    const refs: StudioRef[] = [
      { id: 'a1', kind: 'image', tag: 'first' },
      { id: 'a2', kind: 'audio', tag: 'ref' },
    ];
    const generate = vi.fn(() => Promise.resolve(null));
    await runGenerate({ payload: { ...PAYLOAD, references: toPayloadRefs(refs) }, generate, onSent: vi.fn(), onError: vi.fn() });
    const sent = (generate.mock.calls[0] as unknown as [typeof PAYLOAD])[0];
    expect(sent.references).toEqual(toPayloadRefs(refs));
    expect(sent.references).toHaveLength(2);
  });
});

describe('history error (G9)', () => {
  it('shows the alert with Retry instead of the grid, and Retry re-queries', () => {
    const onReload = vi.fn();
    const tree = HistoryGrid({ items: [], error: true, onReload }) as unknown as { props: { children: unknown[] } };
    const h = renderToStaticMarkup(<HistoryGrid items={[]} error onReload={onReload} />);
    expect(h).toContain('Could not load your history.');
    expect(h).toContain('role="alert"');
    const btn = tree.props.children.find((c) => typeof (c as { props?: { onPress?: unknown } })?.props?.onPress === 'function') as { props: { onPress(): void } };
    btn.props.onPress();
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});

describe('studioLibraryId', () => {
  it('is the project id `studio.library` answers, so app-media URLs name a project the engine has open', async () => {
    const client = { query: vi.fn().mockResolvedValue({ projectId: '01LIBRARYULID' }) } as unknown as Pick<KineClient, 'query'>;
    expect(await studioStream(client)).toBe('project:01LIBRARYULID');
    expect(studioLibraryId()).toBe('01LIBRARYULID');
  });
});
