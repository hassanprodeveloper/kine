import { shallow } from 'zustand/shallow';
import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../store';
import { imageUrl, badgeFor, formatElapsed, latestAttemptId, posterAssetId, selectCardView, toneForAttempt, type CardView } from './GenerationCard';

const view = (over: Partial<CardView> = {}): CardView => ({
  projectId: 'p1', kind: 'shot_video', lookId: '', takeId: 't1', state: '', attemptId: 'a1', pauseReason: '', errorMessage: '', submittedAt: null,
  assetId: '', posterId: '', takeCount: 1, selected: false, pct: null, ...over,
});

describe('badgeFor (13 §4 table)', () => {
  it('maps every attempt state to its text, tone and action', () => {
    const rows: [Partial<CardView>, string, string, string | null][] = [
      [{ state: 'waiting' }, 'Waiting', 'neutral', null],
      [{ state: 'waiting', pauseReason: 'limiter' }, 'Waiting for slot', 'neutral', null],
      [{ state: 'waiting', pauseReason: 'blocked_chain' }, 'Blocked by the previous shot', 'neutral', null],
      [{ state: 'paused', pauseReason: 'offline' }, 'Paused · Waiting for connection', 'warning', null],
      [{ state: 'paused', pauseReason: 'disk_full' }, 'Paused · Disk full', 'warning', null],
      [{ state: 'submitting' }, 'Submitted', 'accent', null],
      [{ state: 'unknown' }, 'Needs check', 'warning', 'resolve'],
      [{ state: 'generating' }, 'Generating', 'accent', null],
      [{ state: 'downloading', pct: 42 }, 'Downloading · 42%', 'accent', null],
      [{ state: 'downloading' }, 'Downloading', 'accent', null],
      [{ state: 'ready' }, 'Ready', 'success', null],
      [{ state: 'ready', selected: true, takeCount: 3 }, 'Ready ★ · 3 takes', 'success', null],
      [{ state: 'failed', errorMessage: 'The key was rejected' }, 'Failed · The key was rejected', 'danger', 'retry'],
      [{ state: 'failed' }, 'Failed', 'danger', 'retry'],
      [{ state: 'cancelled' }, 'Cancelled', 'neutral', 'regenerate'],
      [{ state: 'lost' }, 'Lost', 'neutral', 'regenerate'],
      [{ state: '' }, 'No takes', 'neutral', null],
    ];
    for (const [over, text, tone, action] of rows) {
      const b = badgeFor(view(over));
      expect([b.text, b.tone, b.action], JSON.stringify(over)).toEqual([text, tone, action]);
    }
  });

  it('only generating shows the elapsed time and pulses; only failed gets the red border', () => {
    expect(badgeFor(view({ state: 'generating' }))).toMatchObject({ elapsed: true, pulse: true, failed: false });
    expect(badgeFor(view({ state: 'failed' }))).toMatchObject({ elapsed: false, pulse: false, failed: true });
    expect(badgeFor(view({ state: 'ready' }))).toMatchObject({ elapsed: false, pulse: false, failed: false });
  });

  it('keeps a failure reason to one short line', () => {
    const b = badgeFor(view({ state: 'failed', errorMessage: `first line\nsecond ${'x'.repeat(200)}` }));
    expect(b.text).not.toContain('\n');
    expect(b.text.length).toBeLessThanOrEqual('Failed · '.length + 80);
  });

  it('exposes the tone for a bare state', () => {
    expect([toneForAttempt('ready'), toneForAttempt('failed'), toneForAttempt(undefined)]).toEqual(['success', 'danger', 'neutral']);
  });
});

describe('formatElapsed', () => {
  it('formats mm:ss', () => {
    expect([formatElapsed(0), formatElapsed(4_999), formatElapsed(65_000), formatElapsed(3_600_000), formatElapsed(-5)]).toEqual(['00:00', '00:04', '01:05', '60:00', '00:00']);
  });
});

function seeded() {
  const store = createKineStore();
  const events = (type: string, entityId: string, data: object) => ({ type, entityId, data }) as never;
  applyFrame(store, {
    stream: 'project:p1' as never,
    fromSeq: 1,
    toSeq: 2,
    events: [
      events('card.upserted', 'c1', { node_id: 'n1', kind: 'shot_video', current_take_id: 't1', take_count: 1 }),
      events('card.upserted', 'c2', { node_id: 'n2', kind: 'shot_video', current_take_id: 't2', take_count: 1 }),
      events('take.upserted', 't1', { card_id: 'c1', status: 'waiting', output_asset_id: null }),
      events('take.upserted', 't2', { card_id: 'c2', status: 'waiting', output_asset_id: null }),
      events('attempt.updated', 'a1', { take_id: 't1', number: 1, state: 'waiting' }),
      events('attempt.updated', 'a2', { take_id: 't2', number: 1, state: 'waiting' }),
    ],
  });
  return store;
}

describe('card view selection', () => {
  it('reads the latest attempt of the current take', () => {
    const store = seeded();
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 3, toSeq: 3, events: [{ type: 'attempt.updated', entityId: 'a1b', data: { take_id: 't1', number: 2, state: 'failed', error: { code: 'x', message: 'boom' } } } as never] });
    const v = selectCardView(store.getState(), 'c1');
    expect([v.attemptId, v.state, v.errorMessage]).toEqual(['a1b', 'failed', 'boom']);
    expect(latestAttemptId(store.getState().entities['attempts'], 't1')).toBe('a1b');
  });

  it('falls back to the take status when a take has no attempt (imported)', () => {
    const store = seeded();
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 3, toSeq: 3, events: [{ type: 'take.upserted', entityId: 't9', data: { card_id: 'c9', status: 'ready', output_asset_id: 'as9' } } as never, { type: 'card.upserted', entityId: 'c9', data: { current_take_id: 't9' } } as never] });
    expect(selectCardView(store.getState(), 'c9')).toMatchObject({ state: 'ready', assetId: 'as9' });
  });

  it('turns volatile download progress into a percent, only while downloading', () => {
    const store = seeded();
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 3, toSeq: 3, events: [
      { type: 'take.upserted', entityId: 't1', data: { output_asset_id: 'as1' } } as never,
      { type: 'attempt.updated', entityId: 'a1', data: { state: 'downloading' } } as never,
      { type: 'download.progress', entityId: 'as1', data: { assetId: 'as1', bytesDone: 50, bytesTotal: 200 } } as never,
    ] });
    expect(selectCardView(store.getState(), 'c1').pct).toBe(25);
    expect(selectCardView(store.getState(), 'c2').pct).toBeNull();
  });

  it('one attempt update changes exactly one card view (the other keeps its shallow-equal view, so it does not re-render)', () => {
    const store = seeded();
    const before = { c1: selectCardView(store.getState(), 'c1'), c2: selectCardView(store.getState(), 'c2') };
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 3, toSeq: 3, events: [{ type: 'attempt.updated', entityId: 'a1', data: { state: 'generating', submitted_at: 1000 } } as never] });
    const after = { c1: selectCardView(store.getState(), 'c1'), c2: selectCardView(store.getState(), 'c2') };
    expect(shallow(before.c1, after.c1)).toBe(false);
    expect(shallow(before.c2, after.c2)).toBe(true);
  });

  it('a download.progress tick of one card leaves the others untouched', () => {
    const store = seeded();
    const c2 = selectCardView(store.getState(), 'c2');
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 0, toSeq: 0, events: [{ type: 'download.progress', entityId: 'as1', data: { assetId: 'as1', bytesDone: 1, bytesTotal: 2 } } as never] });
    expect(shallow(c2, selectCardView(store.getState(), 'c2'))).toBe(true);
  });
});

describe('poster asset', () => {
  it('is known only once ready: a pending poster 404s, so the img must be re-keyed by the ready event', () => {
    const store = createKineStore();
    const poster = (state: string) => ({ type: 'asset.updated', entityId: 'p1', data: { kind: 'image', role: 'poster', parent_asset_id: 'as1', state } }) as never;
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: [poster('pending')] });
    expect(posterAssetId(store.getState().entities['assets'], 'as1')).toBe('');
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 2, toSeq: 2, events: [poster('ready')] });
    expect(posterAssetId(store.getState().entities['assets'], 'as1')).toBe('p1');
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 3, toSeq: 3, events: [poster('deleted')] });
    expect(posterAssetId(store.getState().entities['assets'], 'as1')).toBe('');
    expect(posterAssetId(undefined, 'as1')).toBe('');
    expect(posterAssetId(store.getState().entities['assets'], '')).toBe('');
  });
});

describe('sheet card image preview (Q-2-57)', () => {
  const sheetEvents = [
    { type: 'card.upserted', entityId: 'sc1', data: { node_id: 'n1', kind: 'sheet', look_id: 'l1', current_take_id: 'st1', take_count: 1 } },
    { type: 'take.upserted', entityId: 'st1', data: { card_id: 'sc1', status: 'ready', output_asset_id: 'as7' } },
  ] as never[];

  it('builds the preview URL without a ?v= variant', () => {
    expect(imageUrl('p1', 'as7')).toBe('app-media://p/p1/as7');
  });

  it('reads the card kind and look id into the view', () => {
    const store = createKineStore();
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: sheetEvents });
    expect(selectCardView(store.getState(), 'sc1')).toMatchObject({ kind: 'sheet', lookId: 'l1', assetId: 'as7', state: 'ready' });
  });
});
