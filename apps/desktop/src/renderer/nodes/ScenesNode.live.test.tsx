// The live Scenes node (container): rows come from the store, a row press opens the scene panel (R1), Add scene sends
// `scene.create`. No DOM library is installed, so the node renders to static markup and the test presses the props the
// design components receive (SceneRow.onRow, ScenesNodeView.onAddScene).
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScenesNodeViewProps as DesignProps } from '../canvas/design/ScenesNodeView';
import { kineStore } from '../store';

const h = vi.hoisted(() => ({
  rows: [] as { row: { id: string; selected?: boolean }; onRow?: (id: string) => void }[],
  views: [] as { onAddScene?: () => void }[],
  command: vi.fn(() => Promise.resolve({})),
  query: vi.fn(() => Promise.reject(new Error('no detail in this test'))),
}));

vi.mock('../kine', () => ({ getKine: () => ({ command: h.command, query: h.query }) }));
vi.mock('@xyflow/react', async (orig) => ({ ...(await orig<typeof import('@xyflow/react')>()), useViewportStore: () => false }));
vi.mock('../canvas/design/ScenesNodeView', async (orig) => {
  const real = await orig<typeof import('../canvas/design/ScenesNodeView')>();
  return {
    ...real,
    SceneRow: (p: Parameters<typeof real.SceneRow>[0]) => {
      h.rows.push(p);
      return real.SceneRow(p);
    },
    ScenesNodeView: (p: DesignProps) => {
      h.views.push(p);
      return real.ScenesNodeView(p);
    },
  };
});

import ScenesNode from './ScenesNode';

const render = (): string =>
  renderToStaticMarkup(<ScenesNode {...({ id: 'n1', data: { id: 'n1' }, selected: false } as unknown as Parameters<typeof ScenesNode>[0])} />);

// Server rendering reads zustand's initial state (React's getServerSnapshot), so the seed goes to both.
function seed(patch: (s: ReturnType<typeof kineStore.getState>) => Partial<ReturnType<typeof kineStore.getState>>): void {
  kineStore.setState(patch);
  Object.assign(kineStore.getInitialState(), patch(kineStore.getInitialState()));
}

beforeEach(() => {
  h.rows.length = 0;
  h.views.length = 0;
  h.command.mockClear();
  seed((s) => ({
    ui: { ...s.ui, projectId: 'p1', selection: null, rightPanel: null },
    entities: {
      ...s.entities,
      nodes: { n1: { state: 'ready', approval: 'none' } },
      scenes: { a: { order_key: 'A', slugline: 'INT. ONE' }, b: { order_key: 'B', slugline: 'INT. TWO' } },
    },
  }));
});

describe('live Scenes node', () => {
  it('pressing a live row selects the scene and opens the scene panel (R1)', () => {
    render();
    expect(h.rows.map((r) => r.row.id)).toEqual(['a', 'b']);
    expect(h.rows[1]!.onRow).toBeTypeOf('function');
    h.rows[1]!.onRow!('b');
    expect(kineStore.getState().ui.selection).toEqual({ kind: 'scene', id: 'b' });
    expect(kineStore.getState().ui.rightPanel).toBe('scene');
  });

  it('draws k-srow--selected on the row of the selected scene only', () => {
    seed((s) => ({ ui: { ...s.ui, selection: { kind: 'scene', id: 'b' } } }));
    const out = render();
    expect(h.rows.map((r) => r.row.selected)).toEqual([false, true]);
    expect(out.match(/k-srow k-srow--selected/g)).toHaveLength(1);
    expect(out).toMatch(/k-srow k-srow--selected" data-scene="b"/);
  });

  it('the footer Add scene sends scene.create', () => {
    render();
    h.views.at(-1)!.onAddScene!();
    expect(h.command).toHaveBeenCalledWith('scene.create', {}, 'project:p1');
  });
});
