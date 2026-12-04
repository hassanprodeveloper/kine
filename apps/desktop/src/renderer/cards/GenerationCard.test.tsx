import { renderToStaticMarkup } from 'react-dom/server';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { shallow } from 'zustand/shallow';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_STATES } from '../fixtures/canvas-data';
import { applyFrame, createKineStore } from '../store';
import { clockLabel, qualityOf, videoStateOf } from './badge';
import { createPlayerPool } from './player-pool';
import {
  createHoverProxy,
  HOVER_DELAY_MS,
  imageUrl,
  mediaUrl,
  checkThenConfirm,
  sendCardCommand,
  importTake,
  importReference,
  ImportMenuItems,
  setMediaResolver,
  badgeFor,
  formatElapsed,
  FrameChips,
  FrameStrip,
  slotAction,
  type FrameSlot,
  type FrameChipsProps,
  type FrameStripProps,
  latestAttemptId,
  posterAssetId,
  selectCardView,
  takesLabel,
  toneForAttempt,
  videoCardProps,
  type CardNote,
  type CardView,
  type VideoCardCtx,
} from './GenerationCard';
import { warningActions } from './ShotModel';
import { CheckView, ModelHealthRow, applyReplacement, blockingMessage, createPreflightRunner, PREFLIGHT_DEBOUNCE_MS } from './GenerationCard';

const sent = vi.hoisted(() => ({ commands: [] as Array<{ type: string; payload: unknown }>, reply: null as unknown }));
vi.mock('../kine', () => ({
  getKine: () => ({
    command: (type: string, payload: unknown) => {
      sent.commands.push({ type, payload });
      return Promise.resolve(sent.reply);
    },
  }),
}));

const view = (over: Partial<CardView> = {}): CardView => ({
  projectId: 'p1', kind: 'shot_video', lookId: '', takeId: 't1', state: '', attemptId: 'a1', pauseReason: '', errorMessage: '', submittedAt: null,
  assetId: '', posterId: '', takeCount: 1, selected: false, approved: false, pct: null, takeKind: '', preparing: false, prevShot: '', waitingOn: '', avatars: '', shotKey: '', shotModelId: null, modelHealth: 'ok', replacementModelId: '', ...over,
});

beforeEach(() => {
  sent.commands.length = 0;
});

describe('importTake (V14-T06)', () => {
  it('sends media.import for the card as a video take', () => {
    void importTake(view(), 'c1');
    void importReference(view(), 's1');
    expect(sent.commands).toEqual([{ type: 'media.import', payload: { kind: 'video', role: 'take', target: { cardId: 'c1' } } },
      { type: 'media.import', payload: { kind: 'image', role: 'reference', target: { shotId: 's1' } } },
    ]);
  });
});

describe('ImportMenuItems (V14-T06)', () => {
  const items = (kind: string) => {
    const runs: Array<() => Promise<unknown>> = [];
    const el = ImportMenuItems({ v: { projectId: 'p1', kind }, cardId: 'c1', shotId: 's1', autoFocus: true, close: () => undefined, run: (w) => void runs.push(w) }) as ReactElement | null;
    return { el, runs };
  };
  const buttonsOf = (el: ReactElement | null): ReactElement<{ onClick: () => void; children: ReactElement<{ children: string }> }>[] =>
    (el === null ? [] : (el.props as { children: unknown[] }).children.flat()).filter(isValidElement) as never;

  it('clicking each entry sends media.import with the chosen target', async () => {
    const { el, runs } = items('shot_video');
    const b = buttonsOf(el);
    expect(b.map((x) => x.props.children.props.children)).toEqual(['Import video as take', 'Import reference image']);
    b.forEach((x) => x.props.onClick());
    await Promise.all(runs.map((r) => r()));
    expect(sent.commands.map((c) => c.payload)).toEqual([
      { kind: 'video', role: 'take', target: { cardId: 'c1' } },
      { kind: 'image', role: 'reference', target: { shotId: 's1' } },
    ]);
  });
  it('shows nothing on a sheet card', () => {
    expect(items('sheet').el).toBeNull();
  });
});

describe('badgeFor (13 §4 table)', () => {
  it('maps every attempt state to its word, tone, icon, card modifier, extra line and action', () => {
    type Row = [Partial<CardView>, string, string, string | null, string | null, CardNote | null, string | null];
    const rows: Row[] = [
      [{ state: 'waiting' }, 'Waiting', 'neutral', 'clock', 'waiting', null, null],
      [{ state: 'waiting', pauseReason: 'limiter' }, 'Waiting', 'neutral', 'clock', 'waiting', { at: 'poster', text: 'Waiting for slot' }, null],
      [{ state: 'waiting', pauseReason: 'blocked_chain' }, 'Waiting', 'neutral', 'clock', 'waiting', { at: 'poster', text: 'Blocked by the previous shot' }, null],
      [{ state: 'paused', pauseReason: 'offline' }, 'Paused', 'warning', 'pause', 'paused', { at: 'warn', text: 'Waiting for connection' }, null],
      [{ state: 'paused', pauseReason: 'disk_full' }, 'Paused', 'warning', 'pause', 'paused', { at: 'warn', text: 'Disk full' }, null],
      [{ state: 'submitting' }, 'Submitting', 'accent', 'loader', 'submitting', { at: 'poster', text: 'Sending to provider' }, null],
      [{ state: 'unknown' }, 'Unknown', 'warning', 'info', 'unknown', { at: 'warn', text: 'Submit not confirmed. Check status.' }, 'resolve'],
      [{ state: 'generating' }, 'Generating', 'accent', 'loader', 'generating', null, null],
      [{ state: 'downloading', pct: 42 }, 'Downloading', 'accent', 'download', 'downloading', null, null],
      [{ state: 'downloading' }, 'Downloading', 'accent', 'download', 'downloading', null, null],
      [{ state: 'ready' }, 'Ready', 'success', 'check', 'ready', null, null],
      [{ state: 'ready', selected: true, takeCount: 3 }, 'Ready ★', 'success', 'check', 'ready', null, null],
      [{ state: 'failed', errorMessage: 'The key was rejected' }, 'Failed', 'danger', 'alert', 'failed', { at: 'err', text: 'The key was rejected' }, 'retry'],
      [{ state: 'failed' }, 'Failed', 'danger', 'alert', 'failed', null, 'retry'],
      [{ state: 'cancelled' }, 'Cancelled', 'neutral', null, null, null, 'regenerate'],
      [{ state: 'lost' }, 'Lost', 'neutral', null, null, null, 'regenerate'],
      [{ state: '' }, 'Not generated', 'neutral', 'plus', 'empty', null, null],
    ];
    for (const [over, text, tone, icon, modifier, note, action] of rows) {
      const b = badgeFor(view(over));
      expect([b.text, b.tone, b.icon, b.modifier, b.note, b.action], JSON.stringify(over)).toEqual([text, tone, icon, modifier, note, action]);
    }
  });

  it('only generating shows the elapsed time and spins its loader; only failed gets the red border', () => {
    expect(badgeFor(view({ state: 'generating' }))).toMatchObject({ elapsed: true, spin: true, failed: false });
    expect(badgeFor(view({ state: 'failed' }))).toMatchObject({ elapsed: false, spin: false, failed: true });
    expect(badgeFor(view({ state: 'ready' }))).toMatchObject({ elapsed: false, spin: false, failed: false });
    expect(badgeFor(view({ state: 'submitting' }))).toMatchObject({ elapsed: false, spin: false, failed: false });
  });

  it('keeps a failure reason to one short line', () => {
    const b = badgeFor(view({ state: 'failed', errorMessage: `first line\nsecond ${'x'.repeat(200)}` }));
    expect(b.note?.text).not.toContain('\n');
    expect(b.note?.text.length).toBeLessThanOrEqual(80);
  });

  it('labels the take-count pill', () => {
    expect([takesLabel(1), takesLabel(2)]).toEqual(['1 take', '2 takes']);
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

describe('media resolver hook (S2-T11a, PLAN §3 rule 8)', () => {
  afterEach(() => setMediaResolver(null));

  it("without an override both URL paths are today's app-media:// URLs", () => {
    expect(imageUrl('p1', 'a1')).toBe('app-media://p/p1/a1');
    expect(mediaUrl('p1', 'a1', 'poster')).toBe('app-media://p/p1/a1?v=poster');
    expect(mediaUrl('p1', 'a1', 'proxy')).toBe('app-media://p/p1/a1?v=proxy');
  });

  it("imageUrl and the poster mediaUrl return the override's URL; the proxy variant never does", () => {
    setMediaResolver((_p, assetId, kind) => (assetId === 'a1' ? `data:${kind}` : null));
    expect(imageUrl('p1', 'a1')).toBe('data:image');
    expect(mediaUrl('p1', 'a1', 'poster')).toBe('data:poster');
    expect(mediaUrl('p1', 'a1', 'proxy')).toBe('app-media://p/p1/a1?v=proxy');
  });

  it("an asset the override does not know keeps today's URL", () => {
    setMediaResolver(() => null);
    expect(imageUrl('p1', 'a2')).toBe('app-media://p/p1/a2');
    expect(mediaUrl('p1', 'a2', 'poster')).toBe('app-media://p/p1/a2?v=poster');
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

// ---- S2-T15: the live card is the design's video card ------------------------------------------------------------------

const ev = (type: string, entityId: string, data: object) => ({ type, entityId, data }) as never;
const frame = (events: unknown[]) => ({ stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: events as never[] });

/** The rows of one shot card (card c1 of shot sh1, SH02 after SH03 in its scene) in a given attempt state. */
function rowsFor(state: string, o: { take?: boolean; takeCount?: number; asset?: boolean; pause?: string; error?: string; preparing?: boolean; kind?: string } = {}) {
  const take = o.take ?? true;
  const events = [
    ev('node.upserted', 'n1', { state: o.preparing === true ? 'preparing' : 'ready' }),
    ev('shot.upserted', 'sh0', { scene_id: 's1', order_key: 'a0', folder_name: 'SH03', chain_prev: false, status: 'approved' }), // approved: the chained SH02 does not wait (W23)
    ev('shot.upserted', 'sh1', { scene_id: 's1', order_key: 'a1', folder_name: 'SH02', chain_prev: true }),
    ev('card.upserted', 'c1', { node_id: 'n1', kind: 'shot_video', shot_id: 'sh1', current_take_id: take ? 't1' : null, take_count: take ? (o.takeCount ?? 1) : 0 }),
  ];
  if (take) {
    events.push(
      ev('take.upserted', 't1', { card_id: 'c1', kind: o.kind ?? 'draft', status: state, output_asset_id: o.asset === true ? 'as1' : null }),
      ev('attempt.updated', 'a1', { take_id: 't1', number: 1, state, pause_reason: o.pause ?? null, submitted_at: 1_000_000, ...(o.error === undefined ? {} : { error: { code: 'x', message: o.error } }) }),
    );
  }
  return events;
}

const liveView = (events: unknown[], extra: unknown[] = []): CardView => {
  const store = createKineStore();
  store.setState((st) => ({ ui: { ...st.ui, projectId: 'p1' } }));
  applyFrame(store, frame([...events, ...extra]));
  // The shot's looks (S4-T07): rows the snapshot carries, no event; the initials A M H come from the subject names.
  const names = { s1: 'Ali', s2: 'Mara', s3: 'Harbor' };
  store.setState((st) => ({
    entities: {
      ...st.entities,
      subjects: Object.fromEntries(Object.entries(names).map(([id, name]) => [id, { id, name }])),
      shotLooks: Object.fromEntries(Object.keys(names).map((sid) => [`sh1:${sid}`, { id: `sh1:${sid}`, shot_id: 'sh1', subject_id: sid, look_id: `l-${sid}` }])),
    },
  }));
  return selectCardView(store.getState(), 'c1');
};

const noop = (): void => undefined;
const ctxFor = (over: Partial<VideoCardCtx> = {}): VideoCardCtx => ({
  canvasSelected: false, lod: false, playing: false, brokenPoster: null, confirming: false, busy: false, error: null, modelUnavailable: false,
  act: noop, generate: noop, resolve: noop, openConfirm: noop, cancelConfirm: noop, onPosterBroken: noop, ...over,
});

describe('the live card renders VideoCard with the design props of its state (S2-T15, W24)', () => {
  const entryOf = (caption: string) => CARD_STATES.find((c) => c.caption === caption)!.card;
  const DATA = ['state', 'shotId', 'prompt', 'duration', 'takes', 'quality', 'avatars', 'progress', 'waitingFor', 'message', 'selected', 'elapsed'] as const;
  const pick = (o: object, omit: readonly string[]) => Object.fromEntries(DATA.filter((k) => !omit.includes(k) && k in o && (o as Record<string, unknown>)[k] !== undefined).map((k) => [k, (o as Record<string, unknown>)[k]]));

  interface Case {
    caption: string;
    events: unknown[];
    extra?: unknown[];
    selected?: boolean;
    /** Props the rows cannot carry: `progress` (no provider estimate in the rows), `elapsed` (drawn by the ticking wrapper), `quality` (the empty card shows Generate there). */
    omit?: readonly string[];
    poster: boolean;
  }
  const cases: Case[] = [
    { caption: 'Preparing', events: rowsFor('', { take: false, preparing: true }), poster: false },
    { caption: 'Not generated', events: rowsFor('', { take: false }), omit: ['quality'], poster: false },
    { caption: 'Waiting', events: rowsFor('waiting', { pause: 'blocked_chain' }), poster: false },
    { caption: 'Submitting', events: rowsFor('submitting'), omit: ['progress'], poster: false },
    { caption: 'Generating', events: rowsFor('generating'), omit: ['progress', 'elapsed'], poster: false },
    { caption: 'Downloading', events: rowsFor('downloading', { asset: true }), extra: [ev('download.progress', 'as1', { assetId: 'as1', bytesDone: 64, bytesTotal: 100 })], poster: false },
    { caption: 'Ready', events: rowsFor('ready', { asset: true, takeCount: 2 }), poster: true },
    { caption: 'Paused', events: rowsFor('paused', { asset: true, takeCount: 2, pause: 'offline' }), poster: true },
    { caption: 'Failed', events: rowsFor('failed', { asset: true, error: 'Content filter rejected the prompt.' }), poster: true },
    { caption: 'Unknown', events: rowsFor('unknown'), poster: false },
    { caption: 'Selected', events: rowsFor('ready', { asset: true, takeCount: 2 }), selected: true, poster: true },
  ];

  for (const c of cases) {
    it(`${c.caption}: props equal the CARD_STATES entry (poster apart)`, () => {
      const entry = entryOf(c.caption);
      const v = liveView(c.events, c.extra);
      const duration = /^(\d+) s$/.exec(entry.duration ?? '');
      const props = videoCardProps(v, ctxFor({ shotId: entry.shotId, prompt: entry.prompt, ...(duration === null ? {} : { durationSec: Number(duration[1]) }), canvasSelected: c.selected === true }))!;
      expect(props).not.toBeNull();
      expect(pick(props, c.omit ?? [])).toEqual(pick(entry, c.omit ?? []));
      // poster: a resolved image where the entry draws one; avatars: the shot's looks, drawn on every card but Preparing (S4-T07).
      expect(props.posterSrc !== undefined).toBe(c.poster);
      if (c.poster) expect(props.posterSrc).toBe('app-media://p/p1/as1?v=poster');
      expect(props.avatars).toEqual(c.caption === 'Preparing' ? undefined : ['A', 'M', 'H']);
      expect(entry.poster !== undefined).toBe(c.poster);
    });
  }

  it('an approved take (selected, approved_at) is the design\'s Approved card; a merely selected one stays Ready (S4-T09, W24)', () => {
    const approvedEvents = [...rowsFor('ready', { asset: true, takeCount: 2 }), ev('card.upserted', 'c1', { selected_take_id: 't1' }), ev('take.upserted', 't1', { approved_at: 1 })];
    const v = liveView(approvedEvents);
    expect(v.approved).toBe(true);
    expect(videoCardProps(v, ctxFor({ shotId: 'SH02' }))).toMatchObject({ state: 'approved' });
    const selectedOnly = liveView([...rowsFor('ready', { asset: true }), ev('card.upserted', 'c1', { selected_take_id: 't1' })]);
    expect(selectedOnly.approved).toBe(false);
    expect(videoCardProps(selectedOnly, ctxFor())).toMatchObject({ state: 'ready' });
  });

  it('the generating card shows the elapsed clock as the design writes it, from the fixed clock', () => {
    const entry = entryOf('Generating');
    expect(clockLabel(1_042_000 - 1_000_000)).toBe(entry.elapsed);
    expect(clockLabel(65_000)).toBe('1:05');
    expect(videoCardProps(liveView(rowsFor('generating')), ctxFor({ shotId: 'SH03' }))).toMatchObject({ state: 'generating', shotId: 'SH03' });
  });

  it('maps every attempt state to a design state, and cancelled and lost to none (no design, they keep today\'s markup)', () => {
    expect(['waiting', 'paused', 'submitting', 'unknown', 'generating', 'downloading', 'ready', 'failed'].map((x) => videoStateOf(x, false))).toEqual(['waiting', 'paused', 'submitting', 'unknown', 'generating', 'downloading', 'ready', 'failed']);
    expect([videoStateOf('', false), videoStateOf('', true), videoStateOf('cancelled', false), videoStateOf('lost', false)]).toEqual(['empty', 'preparing', null, null]);
    expect(videoCardProps(liveView(rowsFor('cancelled')), ctxFor())).toBeNull();
    expect([qualityOf('draft'), qualityOf('final'), qualityOf('standard'), qualityOf('')]).toEqual(['Draft 480p', 'Final', 'Final', undefined]);
  });

  it('a sheet card gets no video props (its markup is unchanged)', () => {
    const v = liveView([ev('card.upserted', 'c1', { node_id: 'n1', kind: 'sheet', look_id: 'l1', current_take_id: 't1', take_count: 1 }), ev('take.upserted', 't1', { card_id: 'c1', status: 'ready', output_asset_id: 'as7' })]);
    expect(videoCardProps(v, ctxFor())).toBeNull();
  });

  it('passes the resolved poster URL as the image source, the override included; a broken poster or low detail draws none', () => {
    const v = liveView(rowsFor('ready', { asset: true }));
    setMediaResolver((_p, id, kind) => (id === 'as1' && kind === 'poster' ? 'data:poster' : null));
    try {
      expect(videoCardProps(v, ctxFor())!.posterSrc).toBe('data:poster');
    } finally {
      setMediaResolver(null);
    }
    expect(videoCardProps(v, ctxFor())!.posterSrc).toBe('app-media://p/p1/as1?v=poster');
    expect(videoCardProps(v, ctxFor({ brokenPoster: 'as1:' }))!.posterSrc).toBeUndefined();
    expect(videoCardProps(v, ctxFor({ lod: true }))!.posterSrc).toBeUndefined(); // C7
  });

  it('the preparing card needs a preparing node and no take; without them it is the empty card', () => {
    expect(videoCardProps(liveView(rowsFor('', { take: false, preparing: true })), ctxFor())!.state).toBe('preparing');
    expect(videoCardProps(liveView(rowsFor('', { take: false })), ctxFor())!.state).toBe('empty');
  });
});

describe('the unknown card has one control (H14, Q18)', () => {
  const buttons = (node: ReactNode): ReactElement[] => {
    const found: ReactElement[] = [];
    const walk = (n: ReactNode): void => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (isValidElement(n)) {
        const el = n as ReactElement<{ children?: ReactNode; 'aria-label'?: string }>;
        if (el.type === 'button' || (typeof el.type === 'function' && (el.type as { name?: string }).name === 'Button')) found.push(el);
        else if (typeof el.type === 'function') {
          // a Fragment-like wrapper is not used; function components other than Button are not expanded
        }
        walk(el.props.children);
      }
    };
    walk(node);
    return found;
  };
  const nameOf = (b: ReactElement): string => {
    const p = b.props as { 'aria-label'?: string; children?: ReactNode };
    return p['aria-label'] ?? (typeof p.children === 'string' ? p.children : '');
  };
  const harness = () => {
    const v = liveView(rowsFor('unknown'));
    const calls: string[] = [];
    const ctx = (confirming: boolean) =>
      ctxFor({
        confirming,
        shotId: 'SH05',
        act: () => void sendCardCommand(v, 'c1', 'retry'),
        generate: () => void sendCardCommand(v, 'c1', 'generate'),
        resolve: (a) => void sendCardCommand(v, 'c1', a),
        openConfirm: () => void calls.push('open'),
        cancelConfirm: () => void calls.push('cancel'),
      });
    return { v, ctx, calls };
  };

  it('closed: exactly one button, the refresh glyph named "Resubmit"; no Abandon, Retry or Confirm', () => {
    const { v, ctx } = harness();
    const p = videoCardProps(v, ctx(false))!;
    const all = [...buttons(p.retryControl), ...buttons(p.footer)];
    expect(all.map(nameOf)).toEqual(['Resubmit']);
    const html = renderToStaticMarkup(<>{p.retryControl}{p.footer}</>);
    expect(html).toContain('aria-label="Resubmit"');
    expect(html).not.toMatch(/Abandon|Confirm|Retry|confirm-resubmit/);
  });

  it('pressing the glyph sends no command and opens the confirm, which hides the glyph', () => {
    const { v, ctx, calls } = harness();
    const closed = videoCardProps(v, ctx(false))!;
    (buttons(closed.retryControl)[0]!.props as { onClick(): void }).onClick();
    expect(calls).toEqual(['open']);
    expect(sent.commands).toEqual([]);
    const open = videoCardProps(v, ctx(true))!;
    expect(open.retryControl).toBeUndefined();
    expect(buttons(open.footer).map(nameOf)).toEqual(['Confirm', 'Abandon', 'Cancel']);
    expect(renderToStaticMarkup(<>{open.footer}</>)).toContain('data-testid="confirm-resubmit"');
    expect(renderToStaticMarkup(<>{open.footer}</>)).toContain('This may charge twice');
  });

  it('V13-T09: Resubmit runs `check` first; only a non-match opens the unchanged confirm', async () => {
    const { v } = harness();
    const open = vi.fn();
    sent.commands.length = 0;
    sent.reply = { result: 'none' };
    await checkThenConfirm(v, 'c1', open);
    expect(sent.commands).toEqual([{ type: 'attempt.confirmUnknown', payload: { attemptId: 'a1', action: 'check' } }]);
    expect(open).toHaveBeenCalledTimes(1);
    sent.reply = { result: 'matched' };
    await checkThenConfirm(v, 'c1', open);
    expect(open).toHaveBeenCalledTimes(1); // matched: the card goes generating, no confirm
    sent.reply = null;
  });

  it('Cancel sends nothing; Confirm sends exactly one resubmit; Abandon sends abandon; no other control submits', () => {
    const { v, ctx, calls } = harness();
    const [confirm, abandon, cancel] = buttons(videoCardProps(v, ctx(true))!.footer) as Array<ReactElement<{ onClick(): void }>>;
    cancel!.props.onClick();
    expect(calls).toEqual(['cancel']);
    expect(sent.commands).toEqual([]);
    confirm!.props.onClick();
    expect(sent.commands).toEqual([{ type: 'attempt.confirmUnknown', payload: { attemptId: 'a1', action: 'resubmit' } }]);
    abandon!.props.onClick();
    expect(sent.commands.at(-1)).toEqual({ type: 'attempt.confirmUnknown', payload: { attemptId: 'a1', action: 'abandon' } });
    expect(sent.commands.map((c) => c.type)).toEqual(['attempt.confirmUnknown', 'attempt.confirmUnknown']);
  });

  it('the glyph never sends retry, match or resubmit; a failed card\'s glyph is still the Retry button', () => {
    const { v, ctx } = harness();
    (buttons(videoCardProps(v, ctx(false))!.retryControl)[0]!.props as { onClick(): void }).onClick();
    expect(sent.commands).toEqual([]);
    const failed = liveView(rowsFor('failed', { error: 'boom' }));
    const p = videoCardProps(failed, ctxFor({ act: () => void sendCardCommand(failed, 'c1', 'retry') }))!;
    const [retry] = buttons(p.retryControl);
    expect(nameOf(retry!)).toBe('Retry');
    (retry!.props as { onClick(): void }).onClick();
    expect(sent.commands).toEqual([{ type: 'attempt.retry', payload: { attemptId: 'a1', asIs: true } }]);
  });
});

describe('C13: rendering, selecting and opening a card start nothing', () => {
  it('building the props of every state sends no command; only the Generate and Retry presses do', () => {
    for (const state of ['', 'waiting', 'submitting', 'generating', 'downloading', 'ready', 'paused', 'failed', 'unknown']) {
      const v = liveView(rowsFor(state, { take: state !== '', asset: state === 'ready' }));
      const p = videoCardProps(v, ctxFor({ canvasSelected: true }))!;
      renderToStaticMarkup(<>{p.retryControl}{p.footer}</>);
    }
    expect(sent.commands).toEqual([]);
    const v = liveView(rowsFor('', { take: false }));
    void sendCardCommand(v, 'c1', 'generate');
    expect(sent.commands).toEqual([{ type: 'card.generate', payload: { cardId: 'c1' } }]);
  });
});

describe('H10: the hover proxy cap', () => {
  afterEach(() => vi.useRealTimers());

  it('five ready cards hovered past the rest delay play at most four muted proxies; leaving a card stops its proxy', () => {
    vi.useFakeTimers();
    const pool = createPlayerPool();
    const playing = new Map<string, boolean>();
    const cards = ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => createHoverProxy(id, (on) => void playing.set(id, on), pool));
    for (const c of cards) c.enter(true);
    vi.advanceTimersByTime(HOVER_DELAY_MS);
    expect(pool.active()).toHaveLength(4);
    expect([...playing.values()].filter(Boolean)).toHaveLength(4);
    expect(playing.get('c1')).toBe(false); // the least recently used was evicted
    cards[4]!.leave();
    expect(playing.get('c5')).toBe(false);
    expect(pool.active()).not.toContain('c5');
  });

  it('a card that is not playable never starts a proxy, and leaving before the delay cancels it', () => {
    vi.useFakeTimers();
    const pool = createPlayerPool();
    const set = vi.fn();
    const a = createHoverProxy('c1', set, pool);
    a.enter(false);
    vi.advanceTimersByTime(HOVER_DELAY_MS * 2);
    expect(pool.active()).toEqual([]);
    a.enter(true);
    vi.advanceTimersByTime(HOVER_DELAY_MS - 1);
    a.leave();
    vi.advanceTimersByTime(HOVER_DELAY_MS);
    expect(pool.active()).toEqual([]);
    expect(set).not.toHaveBeenCalledWith(true);
  });
});

describe('chained card waits (W23, C11)', () => {
  const ctx = ctxFor({ shotId: 'SH04' });
  it('shows Waiting with a disabled Generate while the previous shot is not approved, Not generated after', () => {
    const waiting = videoCardProps(view({ state: '', takeCount: 0, waitingOn: 'SH03' }), ctx)!;
    expect(waiting.state).toBe('waiting');
    expect(waiting.waitingFor).toBe('After SH03 is approved');
    expect(waiting.showGenerate).toBe(true);
    const after = videoCardProps(view({ state: '', takeCount: 0, waitingOn: '' }), ctx)!;
    expect(after.state).toBe('empty');
  });
});

describe('model warning actions (DL-93 (3), PL-54)', () => {
  it('modelUnavailable with usable models: only Choose model', () => {
    expect(warningActions(2)).toEqual({ chooseModel: true, openProviders: false });
  });
  it('no video model usable: only Open Providers', () => {
    expect(warningActions(0)).toEqual({ chooseModel: false, openProviders: true });
  });
});

describe('keyframe slots and stale chain (V14-T01)', () => {
  const none: FrameSlot = { cardId: '', takeId: '', state: '', approved: false };
  const strip = (over: Partial<FrameStripProps> = {}): string =>
    renderToStaticMarkup(
      <FrameStrip supportsFirst supportsLast start={none} end={none} staleChain={false} busy={false} onRegenerate={() => undefined} onDismiss={() => undefined} {...over} />,
    );

  const chips = (over: Partial<FrameChipsProps> = {}): string =>
    renderToStaticMarkup(<FrameChips projectId="p1" supportsFirst supportsLast start={none} end={none} busy={false} onSlot={() => undefined} {...over} />);

  it('draws the frame chips in the poster well only when the model supports frames (DL-123)', () => {
    expect(chips()).toContain('data-testid="frame-chips"');
    expect(chips()).toContain('data-testid="frame-start"');
    expect(chips()).toContain('data-testid="frame-end"');
    expect(chips({ supportsLast: false })).not.toContain('frame-end');
    expect(chips({ supportsFirst: false, supportsLast: false })).toBe('');
  });

  it('a chip shows the frame image once it has one, and names its action', () => {
    const ready: FrameSlot = { cardId: 'c', takeId: 't', state: 'ready', approved: false, assetId: 'img1' };
    const html = chips({ start: ready });
    expect(html).toContain('src="app-media://p/p1/img1"');
    expect(html).toContain('aria-label="Approve start frame"');
    expect(html).toContain('aria-label="Generate end frame"');
    expect(chips({ end: { ...ready, approved: true } })).toContain('aria-label="End frame approved"');
    expect(chips({ start: { cardId: 'c', takeId: 't', state: 'generating', approved: false } })).toMatch(/aria-label="Start frame generating"[^>]*disabled=""|disabled=""[^>]*aria-label="Start frame generating"/);
  });

  it('the strip under the card keeps only frame errors and the stale warning', () => {
    expect(strip()).toBe('');
    expect(strip()).not.toContain('frame-start');
  });

  it('shows the stale warning with Regenerate and Dismiss', () => {
    const html = strip({ supportsFirst: false, supportsLast: false, staleChain: true });
    expect(html).toContain('data-testid="stale-chain"');
    expect(html).toContain('Regenerate');
    expect(html).toContain('Dismiss');
    expect(strip()).not.toContain('stale-chain');
  });

  it('says why a keyframe failed, and why a slot command was refused', () => {
    const failed: FrameSlot = { cardId: 'c', takeId: 't', state: 'failed', approved: false, error: 'No adapter is available for gpt-image-2.5-flare' };
    const html = strip({ start: failed });
    expect(html).toContain('data-testid="frame-error"');
    expect(html).toContain('Start frame failed: No adapter is available for gpt-image-2.5-flare');
    expect(strip({ error: 'shot has no prompt' })).toContain('shot has no prompt');
    expect(strip()).not.toContain('frame-error');
  });

  it('picks the slot action from the keyframe card state', () => {
    const s = (state: string, approved = false): FrameSlot => ({ cardId: 'c', takeId: 't', state, approved });
    expect([slotAction(none), slotAction(s('')), slotAction(s('ready')), slotAction(s('ready', true)), slotAction(s('generating')), slotAction(s('failed'))]).toEqual(['add', 'generate', 'approve', 'none', 'none', 'generate']);
  });

  it('selectCardView reads the keyframe card ids and the stale marker of the shot', () => {
    const store = createKineStore();
    store.setState({
      entities: {
        cards: { v1: { kind: 'shot_video', shot_id: 'h1' }, k1: { kind: 'keyframe_start', shot_id: 'h1' }, k2: { kind: 'keyframe_end', shot_id: 'other' } },
        shots: { h1: { stale_chain_at: 7 } },
      },
    } as never);
    expect(selectCardView(store.getState(), 'v1')).toMatchObject({ startCard: 'k1', endCard: '', staleChain: true });
  });
});

describe('CheckView (V14-T10)', () => {
  const none = { busy: false, result: null, error: null, onCheck: () => undefined };
  it('shows Check and no result before it is pressed', () => {
    const out = renderToStaticMarkup(<CheckView {...none} />);
    expect(out).toContain('>Check<');
    expect(out).not.toContain('check-issues');
  });
  it('lists issues with type, severity and field, or says nothing was found', () => {
    const out = renderToStaticMarkup(<CheckView {...none} result={{ ok: false, issues: [{ type: 'content_risk', severity: 'high', note: 'May be filtered', field: 'subjectAction' }] }} />);
    expect(out).toContain('high · content risk (subjectAction): May be filtered');
    // The note must not sit in the fixed two-line warning slot (k-vcard__warn clips at 32px), or it is cut off.
    expect(out).not.toContain('k-vcard__warn');
    expect(renderToStaticMarkup(<CheckView {...none} result={{ ok: true, issues: [] }} />)).toContain('No problems found');
  });
  it('is disabled while checking', () => {
    expect(renderToStaticMarkup(<CheckView {...none} busy />)).toMatch(/disabled=""[^>]*>Checking…/);
  });
});

describe('model health flag (V14-T11)', () => {
  it('shows the flag text and a Use action that sends shot.update {modelId}', () => {
    const v = view({ shotKey: 'h1', modelHealth: 'deprecated', replacementModelId: 'seedance-2.5' });
    const html = renderToStaticMarkup(<ModelHealthRow v={v} disabled={false} />);
    expect(html).toContain('Model deprecated');
    expect(html).toContain('Use seedance-2.5');
    void applyReplacement(v);
    expect(sent.commands).toEqual([{ type: 'shot.update', payload: { shotId: 'h1', modelId: 'seedance-2.5' } }]);
  });
  it('removed without a replacement shows the flag and no action', () => {
    const html = renderToStaticMarkup(<ModelHealthRow v={view({ shotKey: 'h1', modelHealth: 'removed' })} disabled={false} />);
    expect(html).toContain('Model removed');
    expect(html).not.toContain('Use ');
  });
});

describe('shot pre-flight (V17-T16, C-06)', () => {
  const issue = (severity: 'block' | 'warn', message: string) => ({ ruleId: 'r', severity, message });
  it('a block shows its message, disables Generate with it as tooltip; a warn leaves Generate enabled', () => {
    const ctx = { canvasSelected: false, lod: false, playing: false, brokenPoster: null, confirming: false, busy: false, error: null, modelUnavailable: false, act() {}, generate() {}, resolve() {}, openConfirm() {}, cancelConfirm() {}, onPosterBroken() {} };
    const v = view({ state: '', shotKey: 'sh' });
    const blocked = videoCardProps(v, { ...ctx, preflight: [issue('block', 'Too long')] })!;
    expect(blocked.showGenerate).toBe(false);
    const html = renderToStaticMarkup(<>{blocked.footer}</>);
    expect(html).toContain('Too long');
    expect(html).toContain('title="Too long"');
    expect(html).toMatch(/data-testid="generate-blocked"[^>]*disabled|disabled=""[^>]*data-testid="generate-blocked"/);
    const warned = videoCardProps(v, { ...ctx, preflight: [issue('warn', 'Soft limit')] })!;
    expect(warned.showGenerate).toBe(true);
    expect(renderToStaticMarkup(<>{warned.footer}</>)).toContain('Soft limit');
    expect(blockingMessage([issue('warn', 'x'), issue('block', 'first'), issue('block', 'second')])).toBe('first');
  });
  it('runs once on start and once per debounced change; a failure shows nothing', async () => {
    vi.useFakeTimers();
    const run = vi.fn().mockResolvedValue([]);
    const show = vi.fn();
    const r = createPreflightRunner(run, show);
    r.start();
    expect(run).toHaveBeenCalledTimes(1);
    r.change();
    vi.advanceTimersByTime(PREFLIGHT_DEBOUNCE_MS - 1);
    r.change();
    vi.advanceTimersByTime(PREFLIGHT_DEBOUNCE_MS - 1);
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(2);
    run.mockRejectedValueOnce(new Error('x'));
    r.start();
    await vi.runAllTimersAsync();
    expect(show).toHaveBeenLastCalledWith([]);
    vi.useRealTimers();
  });
});
