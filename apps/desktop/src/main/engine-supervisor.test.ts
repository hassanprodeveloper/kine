import { describe, expect, it, vi } from 'vitest';
import { brokerPort, EngineSupervisor, type EngineChild } from './engine-supervisor';

class FakeChild implements EngineChild {
  static seq = 100;
  readonly pid = FakeChild.seq++;
  readonly messages: { message: unknown; transfer?: unknown[] }[] = [];
  killed = false;
  private exitCb: ((code: number) => void) | undefined;
  postMessage(message: unknown, transfer?: unknown[]): void {
    this.messages.push({ message, ...(transfer ? { transfer } : {}) });
  }
  kill(): boolean {
    this.killed = true;
    return true;
  }
  on(_e: 'exit', cb: (code: number) => void): void {
    this.exitCb = cb;
  }
  crash(): void {
    this.exitCb?.(1);
  }
}

function setup(clock = { t: 0 }) {
  const children: FakeChild[] = [];
  const sup = new EngineSupervisor<string>({
    fork: () => {
      const c = new FakeChild();
      children.push(c);
      return c;
    },
    initMessage: () => ({ type: 'init' }),
    createChannel: () => ({ port1: 'p1', port2: 'p2' }),
    now: () => clock.t,
  });
  return { sup, children, clock };
}

describe('EngineSupervisor', () => {
  it('forks on start and sends the init message first', () => {
    const { sup, children } = setup();
    sup.start();
    expect(children).toHaveLength(1);
    expect(children[0]!.messages[0]!.message).toEqual({ type: 'init' });
    expect(sup.pid).toBe(children[0]!.pid);
  });

  it('restarts after a crash and notifies onDown then onRestart', () => {
    const { sup, children } = setup();
    const order: string[] = [];
    sup.onDown(() => order.push('down'));
    sup.onRestart(() => order.push('restart'));
    sup.start();
    const first = children[0]!.pid;
    children[0]!.crash();
    expect(children).toHaveLength(2);
    expect(sup.pid).not.toBe(first);
    expect(order).toEqual(['down', 'restart']);
  });

  it('allows 3 restarts in 60 s and calls onFatal on the 4th crash', () => {
    const { sup, children, clock } = setup();
    const fatal = vi.fn();
    sup.onFatal(fatal);
    sup.start();
    for (let i = 0; i < 3; i++) {
      clock.t += 1000;
      children.at(-1)!.crash();
    }
    expect(children).toHaveLength(4);
    expect(fatal).not.toHaveBeenCalled();
    clock.t += 1000;
    children.at(-1)!.crash();
    expect(children).toHaveLength(4);
    expect(fatal).toHaveBeenCalledTimes(1);
  });

  it('forgets crashes older than 60 s', () => {
    const { sup, children, clock } = setup();
    const fatal = vi.fn();
    sup.onFatal(fatal);
    sup.start();
    for (let i = 0; i < 6; i++) {
      clock.t += 30_000;
      children.at(-1)!.crash();
    }
    expect(fatal).not.toHaveBeenCalled();
    expect(children).toHaveLength(7);
  });

  it('does not restart after stop()', () => {
    const { sup, children } = setup();
    sup.start();
    const c = children[0]!;
    sup.stop();
    expect(c.killed).toBe(true);
    c.crash();
    expect(children).toHaveLength(1);
  });

  it('kill() terminates the child, which then restarts', () => {
    const { sup, children } = setup();
    sup.start();
    sup.kill();
    expect(children[0]!.killed).toBe(true);
    children[0]!.crash();
    expect(children).toHaveLength(2);
  });

  it('portForWindow transfers one end to the engine and returns the other; null while down', () => {
    const { sup, children } = setup();
    expect(sup.portForWindow()).toBeNull();
    sup.start();
    expect(sup.portForWindow()).toBe('p2');
    expect(children[0]!.messages.at(-1)).toEqual({ message: { type: 'port' }, transfer: ['p1'] });
  });
});

describe('brokerPort', () => {
  const target = (url: string, destroyed = false) => ({
    getURL: () => url,
    isDestroyed: () => destroyed,
    postMessage: vi.fn(),
  });
  const sup = () => ({ portForWindow: vi.fn(() => 'port') });

  it('posts the port to the app origin', () => {
    const t = target('app://kine/index.html');
    expect(brokerPort(t, sup())).toBe(true);
    expect(t.postMessage).toHaveBeenCalledWith('kine:port', null, ['port']);
  });

  it('never posts to a non-app origin', () => {
    for (const url of ['https://example.com', 'http://localhost:5173/', 'app://evil/index.html', 'file:///x', '']) {
      const t = target(url);
      const s = sup();
      expect(brokerPort(t, s)).toBe(false);
      expect(t.postMessage).not.toHaveBeenCalled();
      expect(s.portForWindow).not.toHaveBeenCalled();
    }
  });

  it('allows the dev server origin only when a devUrl is given', () => {
    const t = target('http://localhost:5173/');
    expect(brokerPort(t, sup(), 'http://localhost:5173')).toBe(true);
  });

  it('skips destroyed windows and a down engine', () => {
    const t = target('app://kine/index.html', true);
    expect(brokerPort(t, sup())).toBe(false);
    const t2 = target('app://kine/index.html');
    expect(brokerPort(t2, { portForWindow: () => null })).toBe(false);
    expect(t2.postMessage).not.toHaveBeenCalled();
  });
});
