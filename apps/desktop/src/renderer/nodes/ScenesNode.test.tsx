import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { moveTarget, missingFields, parseDuration, SceneStyleOverride, ScenesNodeView, sortedScenes, type SceneRow, type ScenesNodeViewProps } from './ScenesNode';
import { nodeTypeForFile } from '../canvas/nodeTypes';

// SSR reads the store's initial state: the flag and the scene's override are stubbed at their hooks.
const stub = vi.hoisted(() => ({ on: false, override: undefined as unknown }));
vi.mock('../store/dev-flags', () => ({ CHARACTERS_FLAG: 'characters', useDevFlag: () => stub.on }));
vi.mock('../store', async (orig) => ({ ...(await orig<typeof import('../store')>()), useEntity: () => stub.override }));

const scene = (n: number, over: Partial<SceneRow> = {}): SceneRow => ({
  id: `s${String(n).padStart(4, '0')}`,
  order_key: String.fromCharCode(64 + n),
  slugline: `INT. ROOM ${n}`,
  summary: `Summary ${n}`,
  est_duration_sec: 30,
  shots_node_id: null,
  ...over,
});

const base: ScenesNodeViewProps = {
  state: 'ready',
  stateReason: null,
  approval: 'none',
  scenes: [],
  draft: null,
  busy: false,
  error: null,
  onAdd: () => undefined,
  onEdit: () => undefined,
  onDraft: () => undefined,
  onSave: () => undefined,
  onCancel: () => undefined,
  onDelete: () => undefined,
  onMove: () => undefined,
  onApprove: () => undefined,
  onRetry: () => undefined,
};
const html = (over: Partial<ScenesNodeViewProps>) => renderToStaticMarkup(<ScenesNodeView {...base} {...over} />);

describe('ScenesNode helpers', () => {
  it('registers as the `scenes` node type (Q-1-36)', () => {
    expect(nodeTypeForFile('../nodes/ScenesNode.tsx')).toBe('scenes');
  });

  it('lists the fields a scene lacks', () => {
    expect(missingFields(scene(1))).toEqual([]);
    expect(missingFields(scene(1, { slugline: null, summary: '  ', est_duration_sec: null }))).toEqual(['slugline', 'summary', 'duration']);
  });

  it('sorts by order key, not by insertion or id', () => {
    const map = { z: { order_key: 'A' }, a: { order_key: 'B' }, m: { order_key: 'AV' } };
    expect(sortedScenes(map).map((s) => s.id)).toEqual(['z', 'm', 'a']);
    expect(sortedScenes(undefined)).toEqual([]);
  });

  it('a scene built from patches reads unset fields as missing, with no shots node', () => {
    const [one] = sortedScenes({ x: { order_key: 'A', slugline: 'INT. X' } });
    expect(one).toEqual({ id: 'x', order_key: 'A', slugline: 'INT. X', summary: null, est_duration_sec: null, shots_node_id: null });
    expect(missingFields(one!)).toEqual(['summary', 'duration']);
  });

  it('names the neighbour a move goes behind', () => {
    const list = [scene(1), scene(2), scene(3)];
    expect(moveTarget(list, 0, -1)).toBeUndefined();
    expect(moveTarget(list, 2, 1)).toBeUndefined();
    expect(moveTarget(list, 1, -1)).toEqual({ after: null });
    expect(moveTarget(list, 2, -1)).toEqual({ after: list[0]!.id });
    expect(moveTarget(list, 0, 1)).toEqual({ after: list[1]!.id });
  });

  it('parses a duration field', () => {
    expect(parseDuration('')).toBeNull();
    expect(parseDuration(' 45 ')).toBe(45);
    expect(parseDuration('4.5')).toBe('invalid');
    expect(parseDuration('abc')).toBe('invalid');
  });
});

describe('ScenesNode view', () => {
  it('ready list: number, slugline, summary, duration, status and the actions', () => {
    const out = html({ scenes: [scene(1), scene(2, { shots_node_id: 'n1' })] });
    expect(out).toContain('INT. ROOM 1');
    expect(out).toContain('Summary 2');
    expect(out).toContain('30 s');
    expect(out).toContain('No shots');
    expect(out).toContain('Has shots');
    expect(out).toContain('Approve list');
    expect(out).toContain('Add scene');
    expect(out).toContain('2 scenes');
    expect(out).not.toContain('Missing');
  });

  it('highlights empty fields with the warning tone', () => {
    const out = html({ scenes: [scene(1, { slugline: null, summary: null, est_duration_sec: null })] });
    for (const t of ['Missing slugline', 'Missing summary', 'Missing duration', '3 missing']) expect(out).toContain(t);
  });

  it('Create videos is visible but disabled until 1.24 passes a handler', () => {
    expect(html({ scenes: [scene(1)] })).toMatch(/<button[^>]*disabled[^>]*>Create videos<\/button>/);
    expect(html({ scenes: [scene(1)], onCreateVideos: () => undefined })).not.toMatch(/<button[^>]*disabled[^>]*>Create videos<\/button>/);
  });

  it('a scene with shots cannot be deleted and its duration is locked while editing', () => {
    const s = scene(1, { shots_node_id: 'n1' });
    const out = html({ scenes: [s], draft: { id: s.id, slugline: 'a', summary: 'b', est: '30' } });
    expect(out).toMatch(/<button[^>]*aria-label="Delete scene"[^>]*disabled/);
    expect(out).toMatch(/<input[^>]*disabled[^>]*value="30"/);
    expect(out).toContain('Save scene');
  });

  it('the first scene cannot move up and the last cannot move down', () => {
    const out = html({ scenes: [scene(1), scene(2)] });
    const up = [...out.matchAll(/<button[^>]*aria-label="Move up"[^>]*>/g)].map((m) => m[0].includes('disabled'));
    const down = [...out.matchAll(/<button[^>]*>Move down<\/button>/g)].map((m) => m[0].includes('disabled'));
    expect(up).toEqual([true, false]);
    expect(down).toEqual([false, true]);
  });

  it('below 40% zoom only the header renders (C7)', () => {
    const out = html({ scenes: [scene(1)], lod: true });
    expect(out).toContain('k-node k-node--scenes');
    expect(out).toContain('k-node__head');
    expect(out).toContain('Scenes');
    expect(out).not.toContain('scene-row');
    expect(out).not.toContain('k-node__foot');
    expect(out).not.toContain('INT. ROOM 1');
  });

  it('rows are k-srow rows; a row with shots carries a port; selected adds the frame', () => {
    const out = html({ scenes: [scene(1), scene(2, { shots_node_id: 'n1' })], selected: true });
    expect(out.match(/class="k-srow"/g)).toHaveLength(2);
    expect(out.match(/class="k-port"/g)).toHaveLength(1);
    expect(out).toContain('S01');
    expect(out).toContain('k-node--selected');
  });

  it('failed and interrupted frames', () => {
    expect(html({ state: 'failed' })).toContain('k-node--failed');
    expect(html({ state: 'interrupted' })).toContain('k-node--interrupted');
  });

  it('approved: no Approve list, a status note instead', () => {
    const out = html({ approval: 'approved', scenes: [scene(1)] });
    expect(out).not.toContain('Approve list');
    expect(out).toContain('Approved');
  });

  it('failed shows the reason and Retry; interrupted shows "Interrupted:"', () => {
    const failed = html({ state: 'failed', stateReason: 'CLI exited', scenes: [] });
    expect(failed).toContain('CLI exited');
    expect(failed).toContain('Retry');
    expect(failed).not.toContain('Add scene');
    const stopped = html({ state: 'interrupted', stateReason: 'app quit' });
    expect(stopped).toContain('Interrupted: app quit');
    expect(stopped).toContain('Retry');
  });

  it('preparing shows progress, no list controls, no Retry', () => {
    const out = html({ state: 'preparing' });
    expect(out).toContain('Extracting scenes');
    expect(out).not.toContain('Retry');
    expect(out).not.toContain('Approve list');
  });

  it('is virtualized: 500 scenes render only a window of rows', () => {
    const many = Array.from({ length: 500 }, (_, i) => scene(i + 1, { order_key: String(1000 + i), id: `id${i}` }));
    const out = html({ scenes: many });
    const rows = out.match(/data-testid="scene-row"/g)?.length ?? 0;
    expect(rows).toBeGreaterThan(0);
    expect(rows).toBeLessThan(30);
    expect(out).toContain('500 scenes');
  });

  it('plain text only (12 §1)', () => {
    const out = html({ scenes: [scene(1, { summary: '<img src=x onerror=alert(1)>' })] });
    expect(out).not.toContain('<img');
  });
});

describe('ScenesNode style override entry (2.04)', () => {
  const entry = () => <SceneStyleOverride sceneId="s0001" />;

  it('the view renders the slot per row and nothing without it', () => {
    const rows = [scene(1), scene(2)];
    expect(html({ scenes: rows })).not.toContain('slot-');
    const out = html({ scenes: rows, renderStyleOverride: (id) => <i>{`slot-${id}`}</i> });
    for (const r of rows) expect(out).toContain(`slot-${r.id}`);
  });

  it('flag off: no override entry', () => {
    stub.on = false;
    expect(renderToStaticMarkup(entry())).toBe('');
  });

  it('flag on: the Style override entry shows; a set override is marked', () => {
    stub.on = true;
    stub.override = null;
    expect(renderToStaticMarkup(entry())).toContain('Style override');
    expect(renderToStaticMarkup(entry())).not.toContain('Overrides project style');
    stub.override = { lens: '85mm' };
    expect(renderToStaticMarkup(entry())).toContain('Overrides project style');
    stub.override = { lens: ' ' };
    expect(renderToStaticMarkup(entry())).not.toContain('Overrides project style');
    stub.on = false;
  });
});
