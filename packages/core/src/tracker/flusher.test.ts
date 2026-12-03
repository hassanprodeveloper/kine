// DirtyFlusher (07 §4): last write wins per field, one apply (one tx + one frame) per 250 ms, one timer.
import { describe, expect, it } from 'vitest';
import { createDirtyFlusher } from './flusher';

function fakeTimers() {
  let now = 0;
  const pending = new Map<number, { at: number; cb: () => void }>();
  let next = 1;
  return {
    timers: {
      setTimeout: (cb: () => void, ms: number) => {
        const id = next++;
        pending.set(id, { at: now + ms, cb });
        return id;
      },
      clearTimeout: (h: unknown) => void pending.delete(h as number),
    },
    advance(ms: number) {
      now += ms;
      for (const [id, t] of [...pending]) if (t.at <= now) { pending.delete(id); t.cb(); }
    },
    count: () => pending.size,
  };
}

describe('DirtyFlusher', () => {
  it('coalesces two patches to the same field (last wins) into one apply after 250 ms', () => {
    const ft = fakeTimers();
    const applied: Array<Map<string, { a?: number; b?: number }>> = [];
    const f = createDirtyFlusher<{ a?: number; b?: number }>({ timers: ft.timers, apply: (batch) => void applied.push(new Map(batch)) });
    f.patch('e1', { a: 1, b: 1 });
    f.patch('e1', { a: 2 });
    f.patch('e2', { a: 9 });
    ft.advance(249);
    expect(applied).toHaveLength(0);
    ft.advance(1);
    expect(applied).toHaveLength(1);
    expect(applied[0]!.get('e1')).toEqual({ a: 2, b: 1 });
    expect(applied[0]!.get('e2')).toEqual({ a: 9 });
  });
  it('flushes only when dirty and holds exactly one timer while dirty', () => {
    const ft = fakeTimers();
    let n = 0;
    const f = createDirtyFlusher<{ a: number }>({ timers: ft.timers, apply: () => void n++ });
    ft.advance(1000);
    expect(n).toBe(0);
    expect(ft.count()).toBe(0);
    f.patch('x', { a: 1 });
    f.patch('y', { a: 1 });
    expect(ft.count()).toBe(1);
    ft.advance(250);
    expect(ft.count()).toBe(0);
    expect(n).toBe(1);
  });
  it('flush() applies at once and cancels the timer', () => {
    const ft = fakeTimers();
    let n = 0;
    const f = createDirtyFlusher<{ a: number }>({ timers: ft.timers, apply: () => void n++ });
    f.patch('x', { a: 1 });
    f.flush();
    expect(n).toBe(1);
    expect(ft.count()).toBe(0);
    f.flush();
    expect(n).toBe(1);
  });
  it('a failed apply keeps the patches (newer ones win) and retries on the next interval', () => {
    const ft = fakeTimers();
    const seen: Array<{ a?: number; b?: number }> = [];
    let fail = true;
    const errors: unknown[] = [];
    const f = createDirtyFlusher<{ a?: number; b?: number }>({
      timers: ft.timers,
      onError: (e) => void errors.push(e),
      apply: (batch) => {
        if (fail) throw new Error('db busy');
        seen.push(batch.get('x')!);
      },
    });
    f.patch('x', { a: 1, b: 1 });
    ft.advance(250);
    expect(errors).toHaveLength(1);
    f.patch('x', { a: 2 });
    fail = false;
    ft.advance(250);
    expect(seen).toEqual([{ a: 2, b: 1 }]);
  });
  it('dispose drops pending patches and the timer', () => {
    const ft = fakeTimers();
    let n = 0;
    const f = createDirtyFlusher<{ a: number }>({ timers: ft.timers, apply: () => void n++ });
    f.patch('x', { a: 1 });
    f.dispose();
    ft.advance(1000);
    expect(n).toBe(0);
    expect(ft.count()).toBe(0);
  });
});
