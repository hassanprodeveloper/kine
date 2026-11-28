import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';
import SheetNode from './SheetNode';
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
