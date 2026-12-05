import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider } from '@xyflow/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';

const h = vi.hoisted(() => ({ low: false }));
vi.mock('@xyflow/react', async (orig) => ({ ...(await orig<typeof import('@xyflow/react')>()), useViewportStore: () => h.low }));

import ElementsNode, { ElementsAddControl } from './ElementsNode';
import { AddElementDialog, DeleteElementDialog, submitAddElement, submitDeleteElement } from './AddElementDialog';
import { ElementDeleteControl, elementStatus, selectElementCard } from './ElementCard';
import { ElementCardView } from '../canvas/design/ElementsNodeView';
import { deriveEdges } from '../canvas/live/edges';
import { PORTS } from '../canvas/live/ports';
import { buildOutline } from '../canvas/OutlineLive';
import { nodeTypeForFile } from '../canvas/nodeTypes';
import { createKineStore, rightPanelFor, select } from '../store';
import { applyFrame } from '../store';
import type { KineState } from '../store';
import { kineStore } from '../store';

const subj = (id: string, kind: string, name: string) => ({ id, kind, name, slug: name, fields: {}, node_id: null });
const look = (id: string, subject_id: string, extra: Record<string, unknown> = {}) => ({ id, subject_id, name: id, locked_at: null, locked_sheet_asset_id: null, ...extra });

function state(entities: Record<string, Record<string, unknown>>): KineState {
  const store = createKineStore();
  store.setState((s) => ({ entities: { ...s.entities, ...entities }, ui: { ...s.ui, projectId: 'p1' } }));
  return store.getState();
}

function html(entities: Record<string, Record<string, unknown>>, low = false): string {
  h.low = low;
  const patch = (s: KineState) => ({ entities: { ...s.entities, ...entities }, ui: { ...s.ui, projectId: 'p1' } });
  kineStore.setState(patch);
  Object.assign(kineStore.getInitialState(), patch(kineStore.getInitialState()));
  return renderToStaticMarkup(
    <ReactFlowProvider>
      <ElementsNode {...({ data: { id: 'n1' }, selected: false } as unknown as NodeProps)} />
    </ReactFlowProvider>,
  );
}

const byId = (rows: unknown[]) => Object.fromEntries((rows as { id: string }[]).map((r) => [r.id, r]));
const ALL = {
  subjects: byId([subj('s1', 'character', 'Ali'), subj('s2', 'location', 'Ferry deck'), subj('s3', 'prop', 'Ticket'), subj('s4', 'character', 'Mara')]),
  looks: byId([look('l1', 's1'), look('l2', 's2'), look('l3', 's3'), look('l4', 's4')]),
};

describe('ElementsNode', () => {
  beforeEach(() => {
    h.low = false;
  });

  it('registers as the `elements` node type with an in and an out port', () => {
    expect(nodeTypeForFile('../nodes/ElementsNode.tsx')).toBe('elements');
    expect(PORTS['elements']).toEqual({ in: true, out: true });
  });

  it('three sections in order Characters, Locations, Props with their cards', () => {
    const out = html(ALL);
    const order = ['Characters', 'Locations', 'Props'].map((t) => out.indexOf(`>${t}<`));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out.match(/data-testid="element-card"/g)).toHaveLength(4);
    expect(out).toContain('k-overline');
    expect(out).toContain('>Elements<');
    expect(out).toContain('>4<');
  });

  it('cards show the kind glyph per kind (DL-79)', () => {
    const out = html(ALL);
    expect(out.match(/lucide-user/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(out).toContain('lucide-map-pin');
    expect(out).toContain('lucide-package');
  });

  it('a section with no subject is not in the DOM', () => {
    const out = html({ subjects: byId([subj('s1', 'character', 'Ali')]), looks: {} });
    expect(out).toContain('>Characters<');
    expect(out).not.toContain('>Locations<');
    expect(out).not.toContain('>Props<');
  });

  it('shows only the header below 40% zoom (0.39)', () => {
    const out = html(ALL, true);
    expect(out).toContain('k-node__head');
    expect(out).not.toContain('element-card');
    expect(out).not.toContain('k-overline');
  });
});

describe('element card', () => {
  const sheet = (lookId: string, cardId: string, takeId: string, asset: string, attempt = 'ready') => ({
    cards: { [cardId]: { id: cardId, kind: 'sheet', look_id: lookId, current_take_id: takeId } },
    takes: { [takeId]: { id: takeId, card_id: cardId, status: 'ready', output_asset_id: asset, number: 1 } },
    attempts: { [`a-${takeId}`]: { id: `a-${takeId}`, take_id: takeId, state: attempt } },
  });
  const merge = (...parts: Record<string, Record<string, unknown>>[]) =>
    parts.reduce<Record<string, Record<string, unknown>>>((acc, p) => {
      for (const [k, v] of Object.entries(p)) acc[k] = { ...(acc[k] ?? {}), ...v };
      return acc;
    }, {});

  it('badge precedence Generating > Locked > Ready > No sheet', () => {
    expect(elementStatus(['ready', 'locked', 'generating', 'none'])).toBe('generating');
    expect(elementStatus(['ready', 'locked'])).toBe('locked');
    expect(elementStatus(['none', 'ready'])).toBe('ready');
    expect(elementStatus([])).toBe('none');
    expect(elementStatus(['none'])).toBe('none');
  });

  it('thumbnail: first locked look, else the newest ready sheet of any look, else the placeholder', () => {
    const base = { subjects: byId([subj('s1', 'character', 'Ali')]) };
    const unlocked = merge(base, { looks: byId([look('l1', 's1'), look('l2', 's1')]) }, sheet('l1', 'c1', 't1', 'asset-first'));
    expect(selectElementCard(state(unlocked), 's1').assetId).toBe('asset-first');
    const locked = merge(base, { looks: byId([look('l1', 's1'), look('l2', 's1', { locked_at: 5, locked_sheet_asset_id: 'asset-locked' })]) }, sheet('l1', 'c1', 't1', 'asset-first'));
    expect(selectElementCard(state(locked), 's1').assetId).toBe('asset-locked');
    // DL-84 (5), the placeholder bug: the first look has no sheet, the second is ready -> the card shows the second look's sheet.
    const second = merge(base, { looks: byId([look('l1', 's1'), look('l2', 's1')]) }, sheet('l2', 'c2', 't2', 'asset-second'));
    expect(selectElementCard(state(second), 's1').assetId).toBe('asset-second');
    expect(selectElementCard(state(merge(base, { looks: byId([look('l1', 's1')]) })), 's1').assetId).toBe('');
    expect(selectElementCard(state(merge(base)), 's1').assetId).toBe('');
  });

  it('a badge reads Generating while a look generates, Locked when locked, Ready, else No sheet', () => {
    const base = { subjects: byId([subj('s1', 'character', 'Ali')]) };
    const gen = merge(base, { looks: byId([look('l1', 's1')]) }, sheet('l1', 'c1', 't1', 'a', 'generating'));
    expect(selectElementCard(state(gen), 's1').status).toBe('generating');
    const ready = merge(base, { looks: byId([look('l1', 's1')]) }, sheet('l1', 'c1', 't1', 'a'));
    expect(selectElementCard(state(ready), 's1').status).toBe('ready');
    expect(selectElementCard(state(merge(base, { looks: byId([look('l1', 's1', { locked_at: 1 })]) })), 's1').status).toBe('locked');
  });

  it('editing one subject changes only its card view, so only its card re-renders', () => {
    const store = createKineStore();
    store.setState((s) => ({ entities: { ...s.entities, ...ALL } }));
    const view = (id: string) => selectElementCard(store.getState(), id);
    const before = { s1: view('s1'), s4: view('s4') };
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: [{ type: 'subject.upserted', entityId: 's1', data: { name: 'Ali B' } } as never] });
    const shallowEq = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);
    expect(view('s1').name).toBe('Ali B');
    expect(shallowEq(before.s1, view('s1'))).toBe(false);
    expect(shallowEq(before.s4, view('s4'))).toBe(true);
  });

  it('a card press sets the `element` selection and opens the Element panel (DL-71)', () => {
    const onPress = vi.fn();
    const out = ElementCardView({ name: 'Ali', icon: 'user', badge: { tone: 'neutral', icon: null, label: 'No sheet' }, thumbSrc: '', onPress });
    (out.props as { onAction(): void }).onAction();
    expect(onPress).toHaveBeenCalled();
    const store = createKineStore();
    select({ kind: 'element', id: 's1' }, store);
    expect(store.getState().ui.selection).toEqual({ kind: 'element', id: 's1' });
    expect(store.getState().ui).toMatchObject({ rightPanel: 'element', elementSubjectId: 's1' });
    expect(rightPanelFor({ kind: 'element', id: 's1' })).toBe('element');
    expect(rightPanelFor({ kind: 'node', id: 'n' })).toBe('inspector');
  });

  it('a pressed card has the brand-mark border', () => {
    const out = ElementCardView({ name: 'Ali', icon: null, badge: { tone: 'neutral', icon: null, label: 'x' }, thumbSrc: '', pressed: true });
    // The brand-mark border is the module rule on `data-pressed` (ElementsNodeView.module.css).
    const item = (out.props as { render(dom: object): { props: Record<string, unknown> } }).render({});
    expect(item.props['data-pressed']).toBe('true');
  });
});

describe('edges and outline', () => {
  const root = (type: string) => ({ type, canvas: 'root' });
  it('Script -> Elements -> every Scenes node; Script -> Scenes only without an Elements node', () => {
    const withEls = deriveEdges({ a: root('script'), b: root('elements'), c: root('scenes'), d: root('scenes') });
    expect(withEls.map((e) => e.id)).toEqual(['a->b', 'b->c', 'b->d']);
    const without = deriveEdges({ a: root('script'), c: root('scenes') });
    expect(without.map((e) => e.id)).toEqual(['a->c']);
  });

  it('the Outline has an Elements row and no Sheets group', () => {
    const o = buildOutline({ entities: { nodes: { e1: root('elements'), s1: root('sheet') }, subjects: { x: { kind: 'character', node_id: 's1' } } } as never }, null);
    expect(o.rows.map((r) => r.label)).toEqual(['Elements']);
    expect(o.target[o.rows[0]!.id]).toBe('e1');
  });

  describe('add and delete wiring (V13-T07)', () => {
    // Walks a React element tree (no DOM in this suite) for elements matching `pred`.
    const find = (n: unknown, pred: (p: Record<string, unknown>, type: unknown) => boolean, out: { props: Record<string, unknown> }[] = []) => {
      if (Array.isArray(n)) n.forEach((c) => find(c, pred, out));
      else if (n !== null && typeof n === 'object' && 'props' in n) {
        const el = n as { type: unknown; props: Record<string, unknown> };
        if (pred(el.props, el.type)) out.push(el);
        find(el.props['children'], pred, out);
      }
      return out;
    };

    it('the Add element button opens the dialog and the dialog sends subject.create', async () => {
      const onOpen = vi.fn();
      const closed = ElementsAddControl({ adding: false, onOpen, onClose: () => undefined });
      const [btn] = find(closed, (p) => p['data-testid'] === 'add-element');
      (btn!.props['onPress'] as () => void)();
      expect(onOpen).toHaveBeenCalled();
      expect(find(closed, (_p, ty) => ty === AddElementDialog)).toHaveLength(0);
      expect(find(ElementsAddControl({ adding: true, onOpen, onClose: () => undefined }), (_p, ty) => ty === AddElementDialog)).toHaveLength(1);
      const send = vi.fn().mockResolvedValue({});
      await submitAddElement('prop', 'Lamp', send);
      expect(send).toHaveBeenCalledWith('subject.create', { kind: 'prop', name: 'Lamp' });
    });

    it('the Delete button asks for confirmation, then subject.delete is sent', async () => {
      const onAsk = vi.fn();
      const idle = ElementDeleteControl({ subjectId: 's1', name: 'Ali', confirming: false, onAsk, onClose: () => undefined });
      (find(idle, (p) => p['data-testid'] === 'element-delete')[0]!.props['onPress'] as () => void)();
      expect(onAsk).toHaveBeenCalled();
      expect(find(idle, (_p, ty) => ty === DeleteElementDialog)).toHaveLength(0);
      expect(find(ElementDeleteControl({ subjectId: 's1', name: 'Ali', confirming: true, onAsk, onClose: () => undefined }), (_p, ty) => ty === DeleteElementDialog)).toHaveLength(1);
      const send = vi.fn().mockResolvedValue({});
      await submitDeleteElement('s1', send);
      expect(send).toHaveBeenCalledWith('subject.delete', { subjectId: 's1' });
    });

    it('a new card appears from the subject.upserted event; a locked refusal keeps the card', async () => {
      const S = { subjects: byId([subj('s1', 'character', 'Ali')]), looks: {} };
      expect(html(S)).not.toContain('Lamp');
      const next = { subjects: byId([subj('s1', 'character', 'Ali'), subj('s9', 'prop', 'Lamp')]), looks: {} };
      const out = html(next);
      expect(out).toContain('Lamp');
      expect(out).toContain('data-testid="add-element"');
      const refusal = await submitDeleteElement('s9', vi.fn().mockRejectedValue(new Error('Used by 2 shots')));
      expect(refusal).toBe('Used by 2 shots');
      const after = html(next); // the refusal changed no store row, so the node still draws the card
      expect(after).toContain('Lamp');
      expect(after.match(/data-testid="element-card"/g)).toHaveLength(2);
    });
  });
});
