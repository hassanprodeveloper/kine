import type { Page } from '@playwright/test';
// Core runs on the Node side; the renderer never imports it (DL-74). The live stub calls `__kineFixtureLayout`.
import { arrange, resolveOverlap } from '../../../../packages/core/src/domain/arrange';

type Placed = { id: string; x: number; y: number; kind?: string };
type Sized = { id: string; w: number; h: number };
type Payload = { nodes: Sized[]; edges: { from: string; to: string }[]; id?: string; x?: number; y?: number };

/** Answers `canvas.arrange` and `node.place` with the core functions (as the engine's commands do). */
export async function exposeLayout(page: Page): Promise<void> {
  await page.exposeFunction('__kineFixtureLayout', (type: string, p: Payload, current: Placed[]): Placed[] => {
    const pos = new Map(current.map((c) => [c.id, c]));
    if (type === 'canvas.arrange') {
      const input = p.nodes.filter((n) => pos.has(n.id)).map((n, order) => ({ id: n.id, kind: pos.get(n.id)?.kind ?? 'x', w: n.w, h: n.h, order }));
      return arrange(input, p.edges ?? []).map(({ id, x, y }) => ({ id, x, y }));
    }
    const rects = p.nodes.map((n) => ({ id: n.id, w: n.w, h: n.h, x: n.id === p.id ? p.x! : (pos.get(n.id)?.x ?? 0), y: n.id === p.id ? p.y! : (pos.get(n.id)?.y ?? 0) }));
    return [{ id: p.id!, ...resolveOverlap(rects, p.id!) }];
  });
}
