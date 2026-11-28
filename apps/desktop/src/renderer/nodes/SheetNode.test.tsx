import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';
import { defaultPanelCrops } from '@kine/schema';
import SheetNode, { cropsInEffect, selectCropSource } from './SheetNode';
import type { KineState } from '../store';
import { nodeTypeForFile } from '../canvas/nodeTypes';

vi.mock('../store/dev-flags', () => ({ CHARACTERS_FLAG: 'characters', useDevFlag: () => false }));

describe('SheetNode', () => {
  it('registers as the `sheet` node type', () => {
    expect(nodeTypeForFile('../nodes/SheetNode.tsx')).toBe('sheet');
  });

  it('flag off: renders nothing', () => {
    expect(renderToStaticMarkup(<SheetNode {...({ data: { id: 'n1' } } as unknown as NodeProps)} />)).toBe('');
  });
});

describe('SheetNode crops entry', () => {
  it('shows the default thirds for a look without crops, or with unreadable ones', () => {
    expect(cropsInEffect(null)).toEqual(defaultPanelCrops());
    expect(cropsInEffect({ front: { x: 2 } })).toEqual(defaultPanelCrops());
  });
  it('reloads saved crops', () => {
    const saved = { ...defaultPanelCrops(), front: { x: 0.1, y: 0.1, w: 0.4, h: 0.5 } };
    expect(cropsInEffect(saved)).toEqual(saved);
  });
  it('offers the locked sheet, else the current ready take, else nothing', () => {
    const entities = (look: object, take: object) => ({ entities: { looks: { l1: { name: 'Day', ...look } }, cards: { c1: { look_id: 'l1', kind: 'sheet', current_take_id: 't1' } }, takes: { t1: take } } }) as unknown as KineState;
    const src = (s: KineState) => JSON.parse(selectCropSource('l1')(s)) as { assetId: string };
    expect(src(entities({ locked_sheet_asset_id: 'a9' }, { status: 'ready', output_asset_id: 'a1' })).assetId).toBe('a9');
    expect(src(entities({}, { status: 'ready', output_asset_id: 'a1' })).assetId).toBe('a1');
    expect(src(entities({}, { status: 'running', output_asset_id: null })).assetId).toBe('');
  });
});
