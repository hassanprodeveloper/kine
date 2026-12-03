// Engine-side Transport over Electron MessagePortMain (01 §1, 03 §6). The engine entry attaches
// the port main brokers; attaching a new one (window reload) replaces the old and fires onReset.

/** Subset of Electron's MessagePortMain. */
export interface EnginePort {
  on(event: 'message', listener: (e: { data: unknown }) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}

export interface PortTransport {
  onMessage(cb: (m: unknown) => void): () => void;
  post(m: unknown): void;
  onReset(cb: () => void): () => void;
  attach(port: EnginePort): void;
}

export function createPortTransport(): PortTransport {
  const listeners = new Set<(m: unknown) => void>();
  const resets = new Set<() => void>();
  let port: EnginePort | null = null;
  // Messages that arrive before the engine has registered its listener are held, in order.
  let held: unknown[] = [];

  const deliver = (m: unknown): void => {
    if (listeners.size === 0) {
      held.push(m);
      return;
    }
    for (const cb of [...listeners]) cb(m);
  };

  return {
    onMessage(cb) {
      listeners.add(cb);
      if (held.length > 0) {
        const backlog = held;
        held = [];
        for (const m of backlog) cb(m);
      }
      return () => {
        listeners.delete(cb);
      };
    },
    post(m) {
      port?.postMessage(m);
    },
    onReset(cb) {
      resets.add(cb);
      return () => {
        resets.delete(cb);
      };
    },
    attach(next) {
      const previous = port;
      port = next;
      previous?.close();
      next.on('message', (e) => {
        if (port === next) deliver(e.data);
      });
      next.on('close', () => {
        if (port !== next) return;
        port = null;
        // The window is gone: its subscriptions must not keep emitting (engine drops them on reset).
        for (const cb of [...resets]) cb();
      });
      next.start();
      for (const cb of [...resets]) cb();
    },
  };
}
