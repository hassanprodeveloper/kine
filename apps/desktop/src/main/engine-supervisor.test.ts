import { describe, expect, it, vi } from 'vitest';
import { brokerPort, broadcastEngineFatal, createRelaunchGate, ENGINE_FATAL_CHANNEL, EngineSupervisor, type EngineChild } from './engine-supervisor';

class FakeChild implements EngineChild {
  static seq = 100;
  readonly pid = FakeChild.seq++;
  readonly messages: { message: unknown; transfer?: unknown[] }[] = [];
  killed = false;
  private readonly cbs = new Map<string, (arg: never) => void>();
  postMessage(message: unknown, transfer?: unknown[]): void {
    this.messages.push({ message, ...(transfer ? { transfer } : {}) });
  }
  kill(): boolean {
    this.killed = true;
    return true;
  }
  on(e: 'exit', cb: (code: number) => void): void;
  on(e: 'message', cb: (message: unknown) => void): void;
  on(e: 'exit' | 'message', cb: (arg: never) => void): void {
    this.cbs.set(e, cb);
  }
  crash(): void {
    (this.cbs.get('exit') as ((code: number) => void) | undefined)?.(1);
  }
  emit(message: unknown): void {
    (this.cbs.get('message') as ((m: unknown) => void) | undefined)?.(message);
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

describe('EngineSupervisor message relay', () => {
  it('relays engine messages to listeners and post() reaches the current engine', () => {
    const { sup, children } = setup();
    const got: unknown[] = [];
    sup.onMessage((m) => got.push(m));
    sup.start();
    children[0]!.emit({ kind: 'rpc', id: '1' });
    expect(got).toEqual([{ kind: 'rpc', id: '1' }]);
    sup.post({ kind: 'rpc.result' });
    expect(children[0]!.messages.at(-1)!.message).toEqual({ kind: 'rpc.result' });
  });

  it('drops messages from a superseded child and post() while down', () => {
    const { sup, children } = setup();
    const got: unknown[] = [];
    sup.onMessage((m) => got.push(m));
    sup.start();
    const old = children[0]!;
    old.crash(); // restarts: children[1] is current
    old.emit('stale');
    children[1]!.emit('fresh');
    expect(got).toEqual(['fresh']);
    sup.stop();
    const before = children[1]!.messages.length;
    sup.post('x');
    expect(children[1]!.messages).toHaveLength(before);
  });
});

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

describe('broadcastEngineFatal (V15-T07)', () => {
  it('sends the fatal channel to every live window and skips destroyed ones', () => {
    const mk = (destroyed: boolean) => ({ isDestroyed: () => destroyed, webContents: { send: vi.fn() } });
    const [a, b, c] = [mk(false), mk(true), mk(false)];
    broadcastEngineFatal([a, b, c]);
    expect(a.webContents.send).toHaveBeenCalledWith(ENGINE_FATAL_CHANNEL);
    expect(c.webContents.send).toHaveBeenCalledWith(ENGINE_FATAL_CHANNEL);
    expect(b.webContents.send).not.toHaveBeenCalled();
  });
});

describe('relaunch gate (C-13)', () => {
  it('ignores relaunch before the engine went fatal and allows it after markFatal()', () => {
    const gate = createRelaunchGate();
    expect(gate.allow()).toBe(false);
    gate.markFatal();
    expect(gate.allow()).toBe(true);
  });
});
