// Engine side of the host RPC (Q-1-28, Q-1-29): `call` engine -> main, `handle` main -> engine.
// Pure message logic over a channel; the desktop engine entry wires the channel to `parentPort`.
import {
  engineRpcMethods,
  HostRpcMessageSchema,
  mainRpcMethods,
  type EngineRpcMethods,
  type ErrorCode,
  type MainRpcMethods,
} from '@kine/schema';
import type * as z from 'zod';
import { KineErrorException, kineError } from '../errors';

export interface HostRpcChannel {
  post(m: unknown): void;
  onMessage(cb: (m: unknown) => void): () => void;
}

declare module './ports' {
  interface HostPorts {
    /** Engine <-> main RPC channel (`parentPort` in the utilityProcess); absent under vitest. */
    hostChannel?: HostRpcChannel;
  }
}

export interface HostRpcClient {
  call<M extends keyof MainRpcMethods>(
    method: M,
    params: z.input<MainRpcMethods[M]['params']>,
  ): Promise<z.output<MainRpcMethods[M]['result']>>;
  handle<M extends keyof EngineRpcMethods>(
    method: M,
    fn: (params: z.output<EngineRpcMethods[M]['params']>) => Promise<z.input<EngineRpcMethods[M]['result']>> | z.input<EngineRpcMethods[M]['result']>,
  ): void;
  close(): void;
}

export interface HostRpcClientOptions {
  /** Default 30 s. */
  timeoutMs?: number;
  now?: () => number;
  /**
   * Default true. False = a call-only client: it ignores main -> engine requests. Every client on a
   * channel sees every request, so only the one that holds the handlers may answer them.
   */
  serve?: boolean;
}


export function createHostRpcClient(channel: HostRpcChannel, opts: HostRpcClientOptions = {}): HostRpcClient {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  // Per-engine random token: ids from a restarted engine never collide with stale replies.
  const token = globalThis.crypto.randomUUID().slice(0, 8);
  let counter = 0;
  const now = opts.now ?? Date.now;
  const pending = new Map<string, { resolve(v: unknown): void; reject(e: unknown): void; timer: ReturnType<typeof setTimeout> }>();
  const handlers = new Map<string, (params: unknown) => unknown>();

  const post = (m: unknown): void => channel.post(m);

  const off = channel.onMessage((raw) => {
    const parsed = HostRpcMessageSchema.safeParse(raw);
    if (!parsed.success) return; // zod-invalid messages are dropped
    const msg = parsed.data;
    if (msg.kind === 'rpc.result') {
      const p = pending.get(msg.id);
      if (p === undefined) return;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new KineErrorException(msg.error));
      return;
    }
    // main -> engine request
    if (opts.serve === false) return;
    const reply = (ok: boolean, payload: { data?: unknown; error?: unknown }): void =>
      post({ kind: 'rpc.result', id: msg.id, ok, ...payload });
    const fail = (code: ErrorCode, message: string): void =>
      reply(false, { error: { code, message, retryable: false, at: now() } });
    const spec = (engineRpcMethods as Record<string, { params: z.ZodType; result: z.ZodType }>)[msg.method];
    const fn = handlers.get(msg.method);
    if (spec === undefined || fn === undefined) return fail('invalid_request', `unknown method ${msg.method}`);
    const params = spec.params.safeParse(msg.params);
    if (!params.success) return fail('invalid_request', `invalid params for ${msg.method}`);
    void Promise.resolve()
      .then(() => fn(params.data))
      .then(
        (data) => {
          const r = spec.result.safeParse(data);
          if (r.success) reply(true, { data: r.data });
          else fail('internal', `invalid result from ${msg.method}`);
        },
        // Only the code of a KineErrorException travels (e.g. `permission_denied`); never its message.
        (e: unknown) => fail(e instanceof KineErrorException ? e.kine.code : 'internal', `${msg.method} failed`),
      );
  });

  return {
    call(method, params) {
      const spec = mainRpcMethods[method] as { params: z.ZodType; result: z.ZodType };
      const p = spec.params.safeParse(params);
      // Messages never echo params: they may carry a secret.
      if (!p.success) return Promise.reject(kineError('invalid_request', `invalid params for ${method}`, { at: now() }));
      const id = `h${token}-${++counter}`;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(kineError('timeout', `${method} timed out`, { at: now(), retryable: true }));
        }, timeoutMs);
        pending.set(id, {
          timer,
          reject,
          resolve: (data) => {
            const r = spec.result.safeParse(data);
            if (r.success) resolve(r.data);
            else reject(kineError('internal', `invalid result from ${method}`, { at: now() }));
          },
        });
        try {
          post({ kind: 'rpc', id, method, params: p.data });
        } catch (e) {
          clearTimeout(timer);
          pending.delete(id);
          reject(e);
        }
      }) as never;
    },
    handle(method, fn) {
      handlers.set(method, fn as (params: unknown) => unknown);
    },
    close() {
      off();
      for (const [id, p] of pending) {
        clearTimeout(p.timer);
        p.reject(kineError('internal', 'host rpc closed', { at: now() }));
        pending.delete(id);
      }
    },
  };
}

/** Channel used when the host provides none (unit tests, headless runs): every call fails clearly. */
export const unavailableHostChannel: HostRpcChannel = {
  post: () => {
    throw kineError('internal', 'host rpc is not available in this host');
  },
  onMessage: () => () => undefined,
};
