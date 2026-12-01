import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';
vi.mock('@xyflow/react', async (orig) => ({ ...(await orig<typeof import('@xyflow/react')>()), useViewportStore: () => false }));

import SheetNode from './SheetNode';
import { nodeTypeForFile } from '../canvas/nodeTypes';
import { LIVE_PROJECT_ID, LIVE_SEEDS } from '../fixtures/live/seed';
import { kineStore } from '../store';
import { parseSnapshot, seedFromSnapshot } from '../store/project-stream';

/** The node as the canvas mounts it: `data = { id }`, read from the store seeded from a live fixture seed. */
function html(seedName: string, nodeIndex: number): string {
  const seed = LIVE_SEEDS[seedName]!;
  const patch = (s: ReturnType<typeof kineStore.getState>) => ({ entities: seedFromSnapshot(parseSnapshot(seed.snapshot)), ui: { ...s.ui, projectId: LIVE_PROJECT_ID } });
  // Server rendering reads zustand's initial state (React's getServerSnapshot), so the seed goes to both.
  kineStore.setState(patch);
  Object.assign(kineStore.getInitialState(), patch(kineStore.getInitialState()));
  const sheets = seed.snapshot.nodes.filter((n) => n.type === 'sheet');
  return renderToStaticMarkup(
    <ReactFlowProvider>
      <SheetNode {...({ data: { id: sheets[nodeIndex]!.id }, selected: false } as unknown as NodeProps)} />
    </ReactFlowProvider>,
  );
}

describe('SheetNode', () => {
  it('registers as the `sheet` node type', () => {
    expect(nodeTypeForFile('../nodes/SheetNode.tsx')).toBe('sheet');
  });

  it('renders without a dev flag: header, one image well, the variants as chips and the dashed add chip', () => {
    const out = html('canvas-node-spec', 0);
    expect(out).toContain('k-node--sheet');
    expect(out).toContain('>Ali<');
    expect(out).toContain('>Character<');
    expect(out).toContain('No sheet');
    expect(out.match(/data-testid="look-chip"/g)).toHaveLength(2);
    expect(out).toContain('>Jacket<');
    expect(out).toContain('>Suit<');
    expect(out).toContain('k-mini k-mini--add');
    expect(out).toContain('>+ Look<');
  });

  it('a prop and a location add a + Variant', () => {
    expect(html('canvas-node-spec', 1)).toContain('>+ Variant<');
    expect(html('canvas-node-spec', 2)).toContain('>+ Variant<');
  });

  it('the subject fields form is not on the node', () => {
    for (let i = 0; i < 6; i++) {
      const out = html('canvas-node-spec', i);
      expect(out).not.toContain('Save fields');
      expect(out).not.toContain('data-missing');
    }
  });

  it('a sheet with no variant shows No sheet yet with both creation paths and no chips (W13)', () => {
    const out = html('canvas-node-spec', 3);
    expect(out).toContain('>Nadia<');
    expect(out).toContain('No sheet yet');
    expect(out).toContain('Upload');
    expect(out).toContain('Generate with AI');
    expect(out).not.toContain('k-mini');
  });

  it('"Used in N scenes" counts the scenes at the location (pipeline seed: the Ferry deck is the location of three rows)', () => {
    const seed = LIVE_SEEDS['canvas-full-pipeline']!;
    const deck = seed.snapshot.subjects.findIndex((s) => s.name === 'Ferry deck');
    expect(html('canvas-full-pipeline', deck)).toContain('Used in 3 scenes');
    expect(html('canvas-full-pipeline', 0)).not.toContain('Used in');
  });

  it('a failed or interrupted node shows its frame and Retry in the footer; a ready one none (C6, W4)', () => {
    const sheetNode = LIVE_SEEDS['canvas-node-spec']!.snapshot.nodes.filter((n) => n.type === 'sheet')[0]!;
    const withState = (state: string): string => {
      const out = html('canvas-node-spec', 0);
      void out;
      const patch = (st: ReturnType<typeof kineStore.getState>) => ({ entities: { ...st.entities, nodes: { ...st.entities['nodes'], [sheetNode.id]: { ...(st.entities['nodes']?.[sheetNode.id] as object), state } } } });
      kineStore.setState(patch);
      Object.assign(kineStore.getInitialState(), patch(kineStore.getInitialState()));
      return renderToStaticMarkup(
        <ReactFlowProvider>
          <SheetNode {...({ data: { id: sheetNode.id }, selected: false } as unknown as NodeProps)} />
        </ReactFlowProvider>,
      );
    };
    for (const frame of ['failed', 'interrupted']) {
      const out = withState(frame);
      expect(out).toContain(`k-node--${frame}`);
      expect(out).toMatch(/k-node__foot[\s\S]*Retry/);
    }
    expect(withState('ready')).not.toContain('Retry');
  });
});
