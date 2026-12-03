import { describe, expect, it } from 'vitest';
import { MediaQueue } from './queue';

const gate = () => {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('MediaQueue', () => {
  it('runs at most `concurrency` jobs (default 2)', async () => {
    const q = new MediaQueue();
    let running = 0;
    let peak = 0;
    const gates = [gate(), gate(), gate(), gate()];
    gates.forEach((g, i) =>
      q.add({ key: `j${i}`, run: async () => { running++; peak = Math.max(peak, running); await g.p; running--; } }),
    );
    await tick();
    expect(running).toBe(2);
    gates[0]!.open();
    gates[1]!.open();
    await tick();
    gates[2]!.open();
    gates[3]!.open();
    await q.idle();
    expect(peak).toBe(2);
  });

  it('clamps concurrency to 1..4', () => {
    expect(new MediaQueue({ concurrency: 0 }).concurrency).toBe(1);
    expect(new MediaQueue({ concurrency: 9 }).concurrency).toBe(4);
  });

  it('starts lower priority numbers first, FIFO within a priority', async () => {
    const q = new MediaQueue({ concurrency: 1 });
    const order: string[] = [];
    const g = gate();
    q.add({ key: 'first', run: () => g.p });
    q.add({ key: 'proxy1', priority: 2, run: async () => void order.push('proxy1') });
    q.add({ key: 'poster', priority: 1, run: async () => void order.push('poster') });
    q.add({ key: 'proxy2', priority: 2, run: async () => void order.push('proxy2') });
    g.open();
    await q.idle();
    expect(order).toEqual(['poster', 'proxy1', 'proxy2']);
  });

  it('ignores a duplicate key while queued or running', async () => {
    const q = new MediaQueue({ concurrency: 1 });
    let n = 0;
    const g = gate();
    expect(q.add({ key: 'a', run: async () => { n++; await g.p; } })).toBe('queued');
    expect(q.add({ key: 'a', run: async () => void n++ })).toBe('duplicate');
    g.open();
    await q.idle();
    expect(n).toBe(1);
    expect(q.add({ key: 'a', run: async () => void n++ })).toBe('queued');
    await q.idle();
    expect(n).toBe(2);
  });

  it('is bounded: rejects past maxQueued', () => {
    const q = new MediaQueue({ concurrency: 1, maxQueued: 2 });
    const g = gate();
    q.add({ key: 'run', run: () => g.p });
    expect(q.add({ key: 'a', run: async () => undefined })).toBe('queued');
    expect(q.add({ key: 'b', run: async () => undefined })).toBe('queued');
    expect(q.add({ key: 'c', run: async () => undefined })).toBe('full');
    g.open();
  });

  it('a failing job does not stop the queue and reports through onError', async () => {
    const errs: string[] = [];
    const q = new MediaQueue({ concurrency: 1, onError: (k) => errs.push(k) });
    let ran = false;
    q.add({ key: 'bad', run: async () => { throw new Error('x'); } });
    q.add({ key: 'good', run: async () => void (ran = true) });
    await q.idle();
    expect(errs).toEqual(['bad']);
    expect(ran).toBe(true);
  });

  it('cancelGroup drops queued jobs and aborts running ones of that group', async () => {
    const q = new MediaQueue({ concurrency: 1 });
    let aborted = false;
    let ranB = false;
    q.add({ key: 'a', group: 'p1', run: (signal) => new Promise<void>((res) => signal.addEventListener('abort', () => { aborted = true; res(); })) });
    q.add({ key: 'b', group: 'p1', run: async () => void (ranB = true) });
    await tick();
    q.cancelGroup('p1');
    await q.idle();
    expect(aborted).toBe(true);
    expect(ranB).toBe(false);
  });
});
