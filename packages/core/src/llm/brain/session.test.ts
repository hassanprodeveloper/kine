// FB2-T04a: the per-film lock (spec 18 §4.5). The rebuild triggers are covered through the runner in runner-session.test.ts.
import { describe, expect, it } from 'vitest';
import { createFilmSessions } from './session';

const make = () => createFilmSessions({ clock: { now: () => 0 }, newSessionId: () => 'x' });

describe('film lock', () => {
  it('grants in arrival order, one holder at a time', async () => {
    const s = make();
    const order: string[] = [];
    const a = await s.lock('p');
    const b = s.lock('p').then((r) => (order.push('b'), r));
    const c = s.lock('p').then((r) => (order.push('c'), r));
    await Promise.resolve();
    expect(order).toEqual([]);
    a();
    (await b)();
    (await c)();
    expect(order).toEqual(['b', 'c']);
  });

  it('films do not block each other', async () => {
    const s = make();
    const a = await s.lock('p1');
    const b = await s.lock('p2');
    a();
    b();
  });

  it('an aborted waiter leaves the queue', async () => {
    const s = make();
    const a = await s.lock('p');
    const ac = new AbortController();
    const w = s.lock('p', ac.signal);
    ac.abort();
    await expect(w).rejects.toMatchObject({ name: 'AbortError' });
    a();
    (await s.lock('p'))();
  });
});
