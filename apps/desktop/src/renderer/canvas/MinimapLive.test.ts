import { describe, expect, it } from 'vitest';
import { layoutMinimap, minimapState } from './MinimapLive';

describe('MinimapLive (C9)', () => {
  it('maps node state to marks', () => {
    expect(minimapState('working')).toBe('run');
    expect(minimapState('preparing')).toBe('run');
    expect(minimapState('ready')).toBe('ok');
    expect(minimapState('failed')).toBe('bad');
    expect(minimapState('paused')).toBeUndefined();
  });
  it('fits nodes and viewport inside 176x112', () => {
    const l = layoutMinimap(
      [
        { id: 'a', x: 0, y: 0, width: 300, height: 200, state: 'ok' },
        { id: 'b', x: 2000, y: 800, width: 300, height: 200 },
      ],
      { x: 100, y: 100, width: 1000, height: 600 },
    );
    for (const r of [...l.nodes, l.view]) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(176);
      expect(r.y + r.height).toBeLessThanOrEqual(112);
    }
    expect(l.nodes[0]?.state).toBe('ok');
    expect(l.view.width).toBeCloseTo(1000 * l.scale);
  });
});
