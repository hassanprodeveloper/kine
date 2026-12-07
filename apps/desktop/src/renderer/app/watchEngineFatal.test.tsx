import { describe, expect, it, vi } from 'vitest';
import { watchEngineFatal } from './watchEngineFatal';

describe('App engine-fatal subscription (V15-T07 follow-up)', () => {
  it('renders without the preload bridge: window.kine undefined subscribes to nothing', () => {
    expect(() => watchEngineFatal(undefined, vi.fn())).not.toThrow();
    expect(watchEngineFatal(undefined, vi.fn())).toBeUndefined();
    expect(watchEngineFatal({}, vi.fn())).toBeUndefined();
  });
  it('with the bridge it subscribes and returns the unsubscribe', () => {
    const off = vi.fn();
    const on = vi.fn(() => off);
    const cb = vi.fn();
    expect(watchEngineFatal({ onEngineFatal: on }, cb)).toBe(off);
    expect(on).toHaveBeenCalledWith(cb);
  });
});
