// Shots node on the root canvas (W22, S2-T04b): the strip of the scene's video cards in shot order.
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider, type Node, type NodeProps } from '@xyflow/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectSnapshotProjectSchema } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { GenerationCard } from '../cards/GenerationCard';
import { ShotsNodeView } from '../canvas/design/ShotsNodeView';
import { kineStore } from '../store';
import { connectProjectStream, parseSnapshot, seedFromSnapshot } from '../store/project-stream';
import ShotsNode, { ShotMenu, shotMenuItems, canDeleteShot, createShotEditing, shotAfter, createShotsFooter, draftableCount, finalizableCount, formatDuration, selectShotsSummary, shotsCardKey } from './ShotsNode';
import { blockedReason } from '../scenes/blocked';

const query = vi.hoisted(() => vi.fn());
vi.mock('../kine', () => ({ getKine: () => ({ query, command: vi.fn(), subscribe: vi.fn() }) }));

const NODE = 'shots-1';
const base = () => ({
  nodes: { [NODE]: { id: NODE, type: 'shots', canvas: 'root', ref_id: 'sc1' } },
  scenes: { sc0: { id: 'sc0', order_key: 'a', slugline: 'EXT. DOCK' }, sc1: { id: 'sc1', order_key: 'b', slugline: 'INT. ROOM' } },
  shots: {
    h1: { id: 'h1', scene_id: 'sc1', order_key: 'b', folder_name: 'SH02', prompt_override: 'second', duration_sec: 10, chain_prev: true, approved_at: 5 },
    h0: { id: 'h0', scene_id: 'sc1', order_key: 'a', folder_name: 'SH01', prompt_override: 'first', duration_sec: 82, chain_prev: false, approved_at: null },
    hx: { id: 'hx', scene_id: 'sc0', order_key: 'a', folder_name: 'SH01', prompt_override: 'other', duration_sec: 4 },
  },
  cards: {
    c1: { id: 'c1', kind: 'shot_video', shot_id: 'h1', node_id: 'legacy-n1', current_take_id: null, take_count: 0 },
    c0: { id: 'c0', kind: 'shot_video', shot_id: 'h0', node_id: NODE, current_take_id: null, take_count: 0 },
    cx: { id: 'cx', kind: 'shot_video', shot_id: 'hx', node_id: 'legacy-nx', current_take_id: null, take_count: 0 },
    sheet: { id: 'sheet', kind: 'sheet', shot_id: null },
  },
});

describe('Shots node strip (W22)', () => {
  beforeEach(() => kineStore.setState((s) => ({ entities: { ...s.entities, ...base(), shotsCards: {} } })));

  it('lists the scene\'s shot cards in shot order_key order, wherever the card sits', () => {
    expect(shotsCardKey(kineStore.getState(), NODE)).toBe('c0,c1');
  });

  it('starts from the snapshot shotsCards list and adds live cards it does not hold', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, shotsCards: { [NODE]: ['c1'] } } }));
    expect(shotsCardKey(kineStore.getState(), NODE)).toBe('c0,c1');
    // Before the card rows load, the snapshot order stands.
    kineStore.setState((s) => ({ entities: { ...s.entities, cards: {}, shots: {}, shotsCards: { [NODE]: ['c9', 'c8'] } } }));
    expect(shotsCardKey(kineStore.getState(), NODE)).toBe('c9,c8');
  });

  it('a Shots node without cards has an empty strip', () => {
    expect(shotsCardKey(kineStore.getState(), 'no-such-node')).toBe('');
  });

  it('summarises the header and footer: scene number and name, count, duration, approved count', () => {
    expect(selectShotsSummary(kineStore.getState(), NODE, 'c0,c1')).toEqual({ title: 'S02 · INT. ROOM', sub: '2 shots · 1:32', summary: '1 of 2 approved', allApproved: false });
    expect(formatDuration(0)).toBe('0:00');
  });

  it('renders the cards in order in the horizontally scrolling k-vstrip, a chain glyph before a chained card', () => {
    const ids = shotsCardKey(kineStore.getState(), NODE).split(',');
    const html = renderToStaticMarkup(
      <ShotsNodeView
        title="S02 · INT. ROOM"
        sub="2 shots · 1:32"
        badge={{ tone: 'neutral', icon: null, label: 'Ready' }}
        cards={[]}
        items={ids.map((id, i) => ({ key: id, chained: i === 1, card: <GenerationCard cardId={id} shotId={`SH0${i + 1}`} prompt="p" /> }))}
        summary="1 of 2 approved"
      />,
    );
    expect(html).toMatch(/^<div class="k-node k-node--shots"/);
    const strip = /<div class="k-vstrip [^"]* nodrag" data-testid="shots-strip">(.*)<\/div><\/div><div class="k-node__foot">/s.exec(html)?.[1] ?? '';
    expect([...strip.matchAll(/data-card-id="([^"]+)"/g)].map((m) => m[1])).toEqual(['c0', 'c1']);
    expect(strip).toMatch(/<span class="k-vlink"><svg/);
    expect(html).toContain('<span class="k-node__sub">1 of 2 approved</span>');
  });

  it('a preparing node reads "Splitting scene" and "Claude is splitting the scene into shots" (W20)', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, nodes: { [NODE]: { ...(s.entities['nodes']![NODE] as object), state: 'preparing' } } } }));
    expect(selectShotsSummary(kineStore.getState(), NODE, '')).toEqual({
      title: 'S02 · INT. ROOM',
      sub: 'Splitting scene',
      summary: 'Claude is splitting the scene into shots',
      allApproved: false,
    });
    kineStore.setState((s) => ({ entities: { ...s.entities, nodes: { [NODE]: { ...(s.entities['nodes']![NODE] as object), state: 'ready' } } } }));
    expect(selectShotsSummary(kineStore.getState(), NODE, 'c0').sub).toBe('1 shot · 1:22');
  });

  it('renders the header only below 40% zoom (C7)', () => {
    const html = renderToStaticMarkup(<ShotsNodeView title="S02 · INT. ROOM" sub="0 shots · 0:00" badge={{ tone: 'neutral', icon: null, label: 'Ready' }} cards={[]} items={[]} summary="0 of 0 approved" lod />);
    expect(html).toContain('k-node__title');
    expect(html).not.toContain('k-vstrip');
  });
});

// S2-T04d: the strip reads the shot, card, take and attempt rows that `seedFromSnapshot` fills from `project.snapshot`.
describe('Shots node on a project-snapshot store (S2-T04d)', () => {
  const PID = '01JZZZZZZZZZZZZZZZZZZZZZZZ';
  const shot = (id: string, order: string, folder: string, prompt: string, sec: number) => ({
    id, scene_id: 'sc1', order_key: order, folder_name: folder, duration_sec: sec, model_id: null, settings: {}, spec: {},
    prompt_override: prompt, chain_prev: false, stale_chain_at: null, status: 'draft_spec', approved_at: null,
  });
  const card = (id: string, shotId: string, takeId: string | null) => ({
    id, node_id: NODE, kind: 'shot_video', look_id: null, shot_id: shotId, selected_take_id: null, current_take_id: takeId, take_count: takeId === null ? 0 : 1,
  });
  const snapshot = (lastSeq: number) => ({
    project: {
      id: PID, name: 'P', slug: 'p', schema_version: 1, script_locked_version_id: null, brief: null, paused_reason: null, created_at: 1, updated_at: 1,
      video_type: 'custom', preferences: { fields: {}, custom: [], profileOverrides: {} }, benchmark: null, style_policy: { inAssetImages: true, inVideoPrompts: true }, style_lock: null,
      settings: ProjectSnapshotProjectSchema.shape.settings.parse({}), style: ProjectSnapshotProjectSchema.shape.style.parse({}),
    },
    lastSeq,
    nodes: [{ id: NODE, type: 'shots', canvas: 'root', ref_id: 'sc1', idem_key: 'shots:sc1', state: 'ready', state_reason: null, approval: 'none', x: 0, y: 0, created_at: 1, updated_at: 1 }],
    scenes: [{ id: 'sc1', order_key: 'a', folder_name: 'S01', slugline: 'INT. ROOM', summary: null, location_subject_id: null, est_duration_sec: null, style_override: null, approved_at: null, shots_node_id: NODE, autopilot: null }],
    subjects: [], looks: [], identities: [], ideas: [], lessons: [],
    shots: [shot('h0', 'a', 'SH01', 'first prompt', 10), shot('h1', 'b', 'SH02', 'second prompt', 5)],
    cards: [card('c0', 'h0', 't0'), card('c1', 'h1', null)],
    takes: [{ id: 't0', card_id: 'c0', number: 1, variant_index: 0, kind: 'draft', parent_take_id: null, model_id: null, provider: null, status: 'ready', output_asset_id: null, approved_at: null, created_at: 1, finished_at: 2 }],
    attempts: [{ id: 'a0', take_id: 't0', number: 1, trigger: 'user', state: 'ready', pause_reason: null, auto_retry_count: 0, next_retry_at: null, created_at: 1, submitted_at: 1, finished_at: 2 }],
    shotLooks: [], sceneSubjects: [], shotsCards: { [NODE]: ['c0', 'c1'] },
  });
  /** Server rendering reads the store's initial state (as canvas.test.tsx does), so it mirrors the live store for one render. */
  const render = (): string => {
    const initial = kineStore.getInitialState().entities;
    const saved = { ...initial };
    Object.assign(initial, kineStore.getState().entities);
    try {
      return renderToStaticMarkup(
        <ReactFlowProvider>
          <ShotsNode {...({ id: NODE, data: { id: NODE }, selected: false } as unknown as NodeProps<Node<{ id: string }>>)} />
        </ReactFlowProvider>,
      );
    } finally {
      for (const k of Object.keys(initial)) delete initial[k];
      Object.assign(initial, saved);
    }
  };
  const expectStrip = (html: string): void => {
    expect([...html.matchAll(/data-card-id="([^"]+)"/g)].map((m) => m[1])).toEqual(['c0', 'c1']);
    expect([...html.matchAll(/<span class="k-vcard__id">([^<]+)<\/span>/g)].map((m) => m[1])).toEqual(['SH01', 'SH02']);
    expect([...html.matchAll(/<div class="k-vcard__prompt">([^<]+)<\/div>/g)].map((m) => m[1])).toEqual(['first prompt', 'second prompt']);
    expect(html).toContain('<span class="k-pill k-pill--l">10 s</span>');
    expect(html).toContain('2 shots · 0:15');
  };
  beforeEach(() => {
    query.mockReset();
    kineStore.setState({ entities: seedFromSnapshot(parseSnapshot(snapshot(1))) });
  });

  it('renders each card\'s folder, prompt and duration from the seeded store and sends no query', () => {
    expectStrip(render());
    expect(query).not.toHaveBeenCalled();
  });

  it('shows the same cards after a stream.reset re-seed', async () => {
    const resets: (() => void)[] = [];
    const snaps = [snapshot(1), snapshot(9)];
    const client = {
      query: vi.fn(async () => snaps.shift()),
      command: vi.fn(),
      subscribe: (_s: string, _a: number | null, _f: unknown, onReset?: () => void) => (onReset && resets.push(onReset), () => undefined),
    } as unknown as KineClient;
    const conn = connectProjectStream(client, kineStore, PID);
    await conn.ready;
    expectStrip(render());
    resets[0]!();
    await vi.waitFor(() => expect(kineStore.getState().streams[`project:${PID}`]).toBe(9));
    expectStrip(render());
    expect(query).not.toHaveBeenCalled();
    conn.dispose();
  });
});

describe('ShotsNodeView Retry (C6, W4)', () => {
  const props = { title: 'S01', sub: 'x', badge: { tone: 'danger' as const, icon: 'alert' as const, label: 'Failed' }, cards: [], summary: '0 of 0 approved' };
  it('shows Retry in the footer of a failed or interrupted node', () => {
    const onRetry = vi.fn();
    for (const frame of ['failed', 'interrupted'] as const) {
      const html = renderToStaticMarkup(<ShotsNodeView {...props} frame={frame} onRetry={onRetry} />);
      expect(html).toContain(`k-node--${frame}`);
      expect(html).toMatch(/k-node__foot[\s\S]*Retry/);
    }
  });
  it('shows no Retry on a ready node', () => {
    expect(renderToStaticMarkup(<ShotsNodeView {...props} onRetry={vi.fn()} />)).not.toContain('Retry');
  });
});

// V17-T13: footer flow with a stub client (no DOM; the press handlers call these functions).
describe('Shots node footer (V17-T13)', () => {
  const stream = 'project:p1' as const;
  const make = (counts = { drafts: 3, finalize: 2 }) => {
    const q = vi.fn().mockResolvedValue({ amount: 4, unit: 'credits', confidence: 'exact' });
    const cmd = vi.fn().mockResolvedValue({});
    const dialogs: unknown[] = [];
    const f = createShotsFooter({ query: q, command: cmd } as never, stream, NODE, 'sc1', () => counts, (p) => dialogs.push(p));
    return { f, q, cmd, dialogs };
  };
  it('Generate drafts quotes, confirms, then sends once; Cancel sends nothing', async () => {
    const a = make();
    await a.f.askDrafts();
    expect(a.q).toHaveBeenCalledWith('shots.quote', { shotsNodeId: NODE }, stream);
    expect(a.dialogs[0]).toEqual({ dialog: { kind: 'drafts', text: 'This drafts 3 shots and spends 4 credits.' } });
    a.f.cancel();
    await a.f.confirm();
    expect(a.cmd).not.toHaveBeenCalled();
    await a.f.askDrafts();
    await a.f.confirm();
    await a.f.confirm();
    expect(a.cmd.mock.calls).toEqual([['shots.generateDrafts', { shotsNodeId: NODE }, stream]]);
  });
  it('Finalize approved confirms with fixed copy then sends once', async () => {
    const a = make();
    a.f.askFinalize();
    expect(a.dialogs[0]).toEqual({ dialog: { kind: 'finalize', text: 'Finalize 2 approved shots? This uses provider credits.' } });
    await a.f.confirm();
    expect(a.cmd.mock.calls).toEqual([['shots.finalizeApproved', { shotsNodeId: NODE }, stream]]);
  });
  it('Write prompts sends shot.writePrompts once and is busy meanwhile', async () => {
    const a = make();
    await a.f.writePrompts();
    expect(a.cmd.mock.calls).toEqual([['shot.writePrompts', { sceneId: 'sc1' }, stream]]);
    expect(a.dialogs).toEqual([{ promptsBusy: true }, { promptsBusy: false }]);
  });
  it('counts finalizable and draftable shots from the store', () => {
    kineStore.setState((s) => ({
      entities: {
        ...s.entities,
        ...base(),
        takes: { t1: { kind: 'draft', status: 'ready' } },
        cards: { c1: { id: 'c1', kind: 'shot_video', shot_id: 'h1', selected_take_id: 't1', take_count: 1 }, c0: { id: 'c0', kind: 'shot_video', shot_id: 'h0', take_count: 0 } },
        shotsCards: {},
      },
    }));
    expect(finalizableCount(kineStore.getState(), 'c0,c1')).toBe(1);
    expect(draftableCount(kineStore.getState(), 'c0,c1')).toBe(1);
    expect(finalizableCount(kineStore.getState(), 'c0')).toBe(0);
  });
  it('a blocked scene disables Generate drafts with the reason; the view shows the badge and Write prompts', () => {
    const next = [{ command: 'shots.generateDrafts', scope: { type: 'scene' as const, id: 'sc1' }, blockedBy: { stage: 'plan', reason: 'Confirm this scene\'s plan first.' } }];
    expect(blockedReason(next, 'shots.generateDrafts', 'sc1')).toBe('Confirm this scene\'s plan first.');
    const html = renderToStaticMarkup(
      <ShotsNodeView
        title="t" sub="s" badge={{ tone: 'warning', icon: null, label: 'Needs review' }} cards={[]} items={[]} summary="x"
        actions={{ draftsDisabled: true, finalizeDisabled: true, finalizeVariant: 'secondary' }}
        draftsTitle="Confirm this scene's plan first." onWritePrompts={() => undefined} onGenerateDrafts={() => undefined}
      />,
    );
    expect(html).toContain('Needs review');
    expect(html).toMatch(/data-variant="quiet"[^>]*data-size="sm"|data-size="sm"[^>]*data-variant="quiet"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="Confirm this scene&#x27;s plan first\."[^>]*>Generate drafts/);
  });
});

describe('manual shots (C-09, A-V17-T18-2)', () => {
  const stream = 'project:p1' as const;
  const ids = ['a', 'b', 'c'];

  it('Move left / right send shot.reorder with the right after; nothing at the ends', async () => {
    expect(shotAfter(ids, 'a', 'left')).toBeUndefined();
    expect(shotAfter(ids, 'b', 'left')).toBeNull();
    expect(shotAfter(ids, 'c', 'left')).toBe('a');
    expect(shotAfter(ids, 'a', 'right')).toBe('b');
    expect(shotAfter(ids, 'c', 'right')).toBeUndefined();
    const command = vi.fn(() => Promise.resolve({}));
    const ed = createShotEditing({ command } as never, stream, 'sc1', () => ids);
    await ed.move('b', 'left');
    expect(command).toHaveBeenCalledWith('shot.reorder', { id: 'b', after: null }, stream);
    await ed.move('b', 'right');
    expect(command).toHaveBeenLastCalledWith('shot.reorder', { id: 'b', after: 'c' }, stream);
    await ed.move('c', 'right');
    expect(command).toHaveBeenCalledTimes(2);
  });

  it('Add sends shot.create once; a refusal rejects with its message; Delete sends shot.delete', async () => {
    const command = vi.fn(() => Promise.resolve({}));
    const ed = createShotEditing({ command } as never, stream, 'sc1', () => ids);
    await ed.add('Wide of the dock', 6);
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('shot.create', { sceneId: 'sc1', prompt: 'Wide of the dock', durationSec: 6 }, stream);
    await ed.remove('b');
    expect(command).toHaveBeenLastCalledWith('shot.delete', { id: 'b' }, stream);
    const refuse = createShotEditing({ command: () => Promise.reject(new Error('preflight_failed: 7 seconds is not allowed')) } as never, stream, 'sc1', () => ids);
    await expect(refuse.add('x', 7)).rejects.toThrow('not allowed');
  });

  it('Delete is offered only for an unapproved shot without a take', () => {
    expect(canDeleteShot({ approved_at: null }, { take_count: 0 })).toBe(true);
    expect(canDeleteShot({ approved_at: 5 }, { take_count: 0 })).toBe(false);
    expect(canDeleteShot({ approved_at: null }, { take_count: 1 })).toBe(false);
    const labels = (deletable: boolean, first = false, last = false) => shotMenuItems({ first, last, deletable }).map((i) => i.label);
    expect(labels(true)).toEqual(['Move left', 'Move right', 'Delete shot…']);
    expect(labels(false)).toEqual(['Move left', 'Move right']);
    expect(labels(true, true, true)).toEqual(['Delete shot…']);
    expect(labels(false, true, true)).toEqual([]);
    // the trigger renders closed; the menu and the confirm live in portals
    const trigger = renderToStaticMarkup(<ShotMenu first={false} last={false} deletable onMove={vi.fn()} onDelete={vi.fn()} />);
    expect(trigger).toContain('aria-label="Shot actions"');
    expect(trigger).toContain('aria-haspopup="true"');
    expect(renderToStaticMarkup(<ShotMenu first last deletable={false} onMove={vi.fn()} onDelete={vi.fn()} />)).toBe('');
  });
});
