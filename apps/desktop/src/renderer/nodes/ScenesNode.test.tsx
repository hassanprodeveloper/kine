import { isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';
import type { SceneDetailResult } from '@kine/schema';
import { canDeleteScene, countApproved, openScene, reorderAfter, rowHandlers, RowMenu, rowMenuItems, rowMeta, rowStatus, ScenesNodeView, sortedScenes, type SceneRowData, type ScenesNodeViewProps } from './ScenesNode';
import { SceneRow } from '../canvas/design/ScenesNodeView';
import { nodeTypeForFile } from '../canvas/nodeTypes';
import { kineStore } from '../store';

const scene = (n: number, over: Partial<SceneRowData> = {}): SceneRowData => ({
  id: `s${String(n).padStart(4, '0')}`,
  order_key: String.fromCharCode(64 + n),
  slugline: `INT. ROOM ${n}`,
  summary: `Summary ${n}`,
  est_duration_sec: 30,
  shots_node_id: null,
  approved_at: null,
  ...over,
});

const detail = (over: Partial<SceneDetailResult> = {}): SceneDetailResult => ({
  id: 's0001',
  number: 1,
  name: 'INT. ROOM 1',
  status: 'not_approved',
  scriptVersionId: null,
  slugline: 'INT. ROOM 1',
  estDurationSec: 72,
  characterCount: 3,
  location: { subjectId: 'l1', name: 'Ferry deck', lookUsed: null },
  summary: null,
  text: null,
  characters: [],
  props: [],
  filmLook: { overridden: false, lens: null, lighting: null, palette: null, filmLook: null, freeText: null },
  approved: false,
  shotsNodeId: null,
  ...over,
});

const base: ScenesNodeViewProps = {
  nodeId: 'n1',
  state: 'ready',
  stateReason: null,
  approval: 'none',
  scenes: [],
  approvedCount: 0,
  busy: false,
  error: null,
  onRow: () => undefined,
  onAdd: () => undefined,
  onRetry: () => undefined,
};
const html = (over: Partial<ScenesNodeViewProps>) => renderToStaticMarkup(
    <ReactFlowProvider>
      <ScenesNodeView {...base} {...over} />
    </ReactFlowProvider>,
  );

describe('ScenesNode helpers', () => {
  it('registers as the `scenes` node type (Q-1-36)', () => {
    expect(nodeTypeForFile('../nodes/ScenesNode.tsx')).toBe('scenes');
  });

  it('sorts by order key, not by insertion or id', () => {
    const map = { z: { order_key: 'A' }, a: { order_key: 'B' }, m: { order_key: 'AV' } };
    expect(sortedScenes(map).map((s) => s.id)).toEqual(['z', 'm', 'a']);
    expect(sortedScenes(undefined)).toEqual([]);
  });

  it('a scene built from patches reads unset fields as missing, with no shots node and not approved', () => {
    const [one] = sortedScenes({ x: { order_key: 'A', slugline: 'INT. X' } });
    expect(one).toEqual({ id: 'x', order_key: 'A', slugline: 'INT. X', summary: null, est_duration_sec: null, shots_node_id: null, approved_at: null });
  });

  it('row status is the engine row status (S2-T09, 04 §6) drawn as the reference badges', () => {
    const s = scene(1);
    expect(rowStatus('not_approved', s, null)).toMatchObject({ label: 'Not approved' });
    expect(rowStatus('in_progress', s, 'n1')).toMatchObject({ label: 'In progress' });
    expect(rowStatus('all_shots_approved', s, 'n1')).toMatchObject({ label: 'All approved' });
    expect(rowStatus('reopened', s, 'n1')).toMatchObject({ label: 'Reopened', tone: 'warning' });
    expect(rowStatus('approved', s, 'n1')).toMatchObject({ label: 'Approved' });
    // An approved scene without a Shots node shows the row button, not a badge.
    expect(rowStatus('approved', s, null)).toBe('generate');
  });

  it('before the detail arrives the badge follows approved_at alone', () => {
    expect(rowStatus(null, scene(1), null)).toMatchObject({ label: 'Not approved' });
    expect(rowStatus(null, scene(1, { approved_at: 5 }), 'n1')).toMatchObject({ label: 'Approved' });
  });

  it('row meta: characters, location, duration; a missing part is left out', () => {
    expect(rowMeta(detail(), scene(1))).toBe('3 characters · Ferry deck · 1:12');
    expect(rowMeta(detail({ characterCount: 1, location: null, estDurationSec: null }), scene(1))).toBe('1 character');
    expect(rowMeta(null, scene(1, { est_duration_sec: 65 }))).toBe('1:05');
  });

  it('countApproved counts scenes with approved_at set (DL-91)', () => {
    expect(countApproved([scene(1), scene(2)])).toBe(0);
    expect(countApproved([scene(1, { approved_at: 1 }), scene(2)])).toBe(1);
    expect(countApproved([scene(1, { approved_at: 1 }), scene(2, { approved_at: 2 })])).toBe(2);
    // One scene edited after approval loses `approved_at`, so it no longer counts.
    expect(countApproved([scene(1, { approved_at: 1 }), scene(2, { approved_at: null })])).toBe(1);
  });
});

describe('ScenesNode view', () => {
  it('ready list: number, slugline, meta, status, port, and the footer summary and Add scene', () => {
    const out = html({ scenes: [scene(1), scene(2, { shots_node_id: 'n1', approved_at: 1 })], approvedCount: 1 });
    expect(out).toContain('INT. ROOM 1');
    expect(out).toContain('S01');
    expect(out).toContain('S02');
    expect(out).toContain('Not approved');
    expect(out).toContain('Approved');
    expect(out.match(/class="k-srow"/g)).toHaveLength(2);
    expect(out.match(/aria-label="INT\. ROOM \d"/g)).toHaveLength(2);
    expect(out.match(/class="k-port"/g)).toHaveLength(1);
    expect(out).toContain('2 scenes · 1 of 2 approved');
    expect(out).toContain('Add scene');
  });

  it('the inline edit form, row tools, style override and list approval are gone (U24, U25)', () => {
    const out = html({ scenes: [scene(1), scene(2)] });
    for (const gone of ['Approve list', 'Edit scene', 'Move up', 'Move down', 'Delete scene', 'Add scene below', 'Style override', 'Save scene']) {
      expect(out).not.toContain(gone);
    }
  });

  it('an approved scene without a Shots node shows the drawn "Generate videos" row button, and nothing else does (W20)', () => {
    // Without the detail, `approved_at` and a null shots node give the approved-without-shots row.
    const out = html({ scenes: [scene(1, { approved_at: 1 })], onGenerateVideos: () => undefined });
    expect(out).toContain('Generate videos');
    expect(out).not.toContain('Create videos');
    expect(html({ scenes: [scene(1)] })).not.toContain('Generate videos');
    expect(html({ scenes: [scene(1, { approved_at: 1, shots_node_id: 'n1' })] })).not.toContain('Generate videos');
  });

  it('a missing slugline reads as missing', () => {
    expect(html({ scenes: [scene(1, { slugline: ' ' })] })).toContain('Missing slugline');
  });

  it('header badge: Approved when the node is approved, else its state', () => {
    expect(html({ approval: 'approved' })).toContain('Approved');
    expect(html({ approval: 'none' })).toContain('Ready');
  });

  it('below 40% zoom only the header renders (C7)', () => {
    const out = html({ scenes: [scene(1)], lod: true });
    expect(out).toContain('k-node k-node--scenes');
    expect(out).toContain('k-node__head');
    expect(out).not.toContain('scene-row');
    expect(out).not.toContain('k-node__foot');
    expect(out).not.toContain('INT. ROOM 1');
  });

  it('selected adds the frame; failed and interrupted frames', () => {
    expect(html({ selected: true })).toContain('k-node--selected');
    expect(html({ state: 'failed' })).toContain('k-node--failed');
    expect(html({ state: 'interrupted' })).toContain('k-node--interrupted');
  });

  it('failed shows the reason and Retry; interrupted shows "Interrupted:"; neither lists scenes', () => {
    const failed = html({ state: 'failed', stateReason: 'CLI exited' });
    expect(failed).toContain('CLI exited');
    expect(failed).toContain('Retry');
    expect(failed).not.toContain('Add scene');
    const stopped = html({ state: 'interrupted', stateReason: 'app quit' });
    expect(stopped).toContain('Interrupted: app quit');
    expect(stopped).toContain('Retry');
  });

  it('paused for a signed-out CLI explains it and offers Sign in and Retry; other pauses show the reason', () => {
    const out = html({ state: 'paused', stateReason: 'Not logged in', stateReasonCode: 'llm_signed_out', onSignIn: () => {} });
    expect(out).toContain('Claude Code is signed out');
    expect(out).toContain('Sign in');
    expect(out).toContain('Retry');
    const other = html({ state: 'paused', stateReason: 'Usage limit reached', stateReasonCode: 'llm_limit' });
    expect(other).toContain('Usage limit reached');
    expect(other).not.toContain('Sign in');
  });

  it('preparing shows progress, no list controls, no Retry', () => {
    const out = html({ state: 'preparing' });
    expect(out).toContain('Extracting scenes');
    expect(out).not.toContain('Retry');
    expect(out).not.toContain('Add scene');
  });

  it('an action error shows under the list', () => {
    expect(html({ scenes: [scene(1)], error: 'boom' })).toContain('boom');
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
    const out = html({ scenes: [scene(1, { slugline: '<img src=x onerror=alert(1)>' })] });
    expect(out).not.toContain('<img');
  });
});

describe('R1: a row press opens the scene panel', () => {
  it('pressing the row button calls onRow with the scene id; the Generate videos button is a sibling and does not press the row', () => {
    const onRow = vi.fn();
    const onGenerate = vi.fn();
    const spec = { id: 's0003', no: 'S03', title: 't', meta: 'm', status: 'generate' as const, port: false };
    const root = SceneRow({ row: spec, onRow, onGenerateVideos: onGenerate }) as ReactElement<{ children: unknown[] }>;
    const buttons = (root.props.children as unknown[]).filter((c): c is ReactElement<{ onPress(): void; 'aria-label'?: string; children?: unknown }> => isValidElement(c) && typeof c.type === 'function' && (c.props as { onPress?: unknown }).onPress !== undefined);
    expect(buttons).toHaveLength(2);
    const [rowButton, generate] = buttons as [(typeof buttons)[number], (typeof buttons)[number]];
    expect(rowButton.props['aria-label']).toBe('t');
    rowButton.props.onPress();
    expect(onRow).toHaveBeenCalledWith('s0003');
    generate.props.onPress();
    expect(onGenerate).toHaveBeenCalledWith('s0003');
    expect(onRow).toHaveBeenCalledTimes(1);
  });

  it('openScene selects the scene and opens the scene panel in the right slot', () => {
    kineStore.setState((s) => ({ ui: { ...s.ui, selection: null, rightPanel: null } }));
    openScene('s0005');
    expect(kineStore.getState().ui.selection).toEqual({ kind: 'scene', id: 's0005' });
    expect(kineStore.getState().ui.rightPanel).toBe('scene');
  });
});

describe('row menu (V17-T17, A-V17-T17-2)', () => {
  const rows = [scene(1), scene(2), scene(3), scene(4)];
  it('Move up / Move down name the scene.reorder neighbour; the first row up and the last row down do nothing', () => {
    expect(reorderAfter(rows, 's0004', 'up')).toBe('s0002');
    expect(reorderAfter(rows, 's0002', 'up')).toBeNull();
    expect(reorderAfter(rows, 's0001', 'up')).toBeUndefined();
    expect(reorderAfter(rows, 's0002', 'down')).toBe('s0003');
    expect(reorderAfter(rows, 's0004', 'down')).toBeUndefined();
  });

  it('Delete is offered only for a scene the engine would delete', () => {
    expect(canDeleteScene(scene(1))).toBe(true);
    expect(canDeleteScene(scene(1, { approved_at: 5 }))).toBe(false);
    expect(canDeleteScene(scene(1, { shots_node_id: 'n' }))).toBe(false);
  });

  const items = (s: SceneRowData, first = false, last = false) => rowMenuItems(s, first, last);
  const trigger = (s: SceneRowData, first = false, last = false) =>
    renderToStaticMarkup(<RowMenu scene={s} first={first} last={last} onMove={() => undefined} onDelete={() => undefined} />);

  it('offers Move up, Move down and Delete scene; an approved scene has no Delete; the ends lose one move', () => {
    expect(items(scene(2))).toEqual(['Move up', 'Move down', 'Delete scene']);
    expect(items(scene(2, { approved_at: 5 }))).toEqual([]);
    expect(items(scene(1), true)).toEqual(['Move down', 'Delete scene']);
    expect(items(scene(4), false, true)).toEqual(['Move up', 'Delete scene']);
  });

  it('the trigger is the kit icon button "Scene actions" with a menu popup; nothing renders for a row with no actions', () => {
    const out = trigger(scene(2));
    expect(out).toContain('aria-label="Scene actions"');
    expect(out).toContain('aria-haspopup="true"');
    expect(out).not.toContain('Delete this scene?');
    expect(trigger(scene(2, { approved_at: 5 }))).toBe('');
  });
});

describe('row handlers reach the command sender (V17-T17)', () => {
  const rows = [scene(1), scene(2), scene(3)];
  it('Move sends scene.reorder {id, after}; Delete sends scene.delete {id}; an end move sends nothing', () => {
    const send = vi.fn();
    const h = rowHandlers(rows, send);
    h.onMove('s0003', 'up');
    expect(send).toHaveBeenLastCalledWith('scene.reorder', { id: 's0003', after: 's0001' });
    h.onMove('s0001', 'down');
    expect(send).toHaveBeenLastCalledWith('scene.reorder', { id: 's0001', after: 's0002' });
    h.onMove('s0001', 'up');
    expect(send).toHaveBeenCalledTimes(2);
    h.onDelete('s0002');
    expect(send).toHaveBeenLastCalledWith('scene.delete', { id: 's0002' });
  });

  it('the menu has one "Delete scene" item; the confirm dialog (a portal) is not drawn until it is pressed', () => {
    expect(rowMenuItems(rows[1]!, false, false).filter((l) => l === 'Delete scene')).toHaveLength(1);
    const noop = () => undefined;
    const closed = renderToStaticMarkup(<RowMenu scene={rows[1]!} first={false} last={false} onMove={noop} onDelete={noop} />);
    expect(closed).not.toContain('alertdialog');
  });
});
