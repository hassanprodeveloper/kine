// KineClient (03 §6, Q-1-24): typed request/response + resumable subscriptions over any port.
import type { CommandMap } from "./commands";
import { type Envelope, EnvelopeSchema, type Event, type Stream } from "./envelope";
import { type ErrorCode, type KineError } from "./errors";
import { LOCAL_DESKTOP_CLIENT_ID } from "./ids";
import type { QueryMap } from "./queries";
import { ulid } from "./ulid";

/** What the preload exposes as `window.kine` (03 §6). */
export interface ClientPort {
  post(m: unknown): void;
  onMessage(cb: (m: unknown) => void): () => void;
  onPortReset(cb: () => void): () => void;
}

export interface KineClientOptions {
  timeoutMs?: number;
  clientId?: string;
}

export interface Frame {
  stream: Stream;
  fromSeq: number;
  toSeq: number;
  events: Event[];
}

type ResetReason = "compacted" | "schema";

/** Rejection value of a failed request; carries the KineError fields (03 §8). */
export class KineRequestError extends Error implements KineError {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly at: number;
  readonly scope?: KineError["scope"];
  readonly provider?: string;
  readonly providerCode?: string;
  readonly providerMessage?: string;
  readonly attempt?: number;
  constructor(e: KineError) {
    super(e.message);
    this.name = "KineRequestError";
    this.code = e.code;
    this.retryable = e.retryable;
    this.at = e.at;
    if (e.scope !== undefined) this.scope = e.scope;
    if (e.provider !== undefined) this.provider = e.provider;
    if (e.providerCode !== undefined) this.providerCode = e.providerCode;
    if (e.providerMessage !== undefined) this.providerMessage = e.providerMessage;
    if (e.attempt !== undefined) this.attempt = e.attempt;
  }
}

type PayloadOf<K extends string> = K extends keyof CommandMap
  ? CommandMap[K] extends { payload: infer P }
    ? P
    : unknown
  : unknown;
type ResultOf<K extends string> = K extends keyof CommandMap
  ? CommandMap[K] extends { result: infer R }
    ? R
    : unknown
  : unknown;
type QPayloadOf<K extends string> = K extends keyof QueryMap
  ? QueryMap[K] extends { payload: infer P }
    ? P
    : unknown
  : unknown;
type QResultOf<K extends string> = K extends keyof QueryMap
  ? QueryMap[K] extends { result: infer R }
    ? R
    : unknown
  : unknown;

export interface KineClient {
  command<K extends string>(type: K, payload: PayloadOf<K>, stream?: Stream): Promise<ResultOf<K>>;
  query<K extends string>(type: K, payload: QPayloadOf<K>, stream?: Stream): Promise<QResultOf<K>>;
  subscribe(
    stream: Stream,
    afterSeq: number | null,
    onFrame: (f: Frame) => void,
    onReset?: (reason: ResetReason) => void,
  ): () => void;
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: unknown): void;
  timer: unknown;
}

interface Sub {
  stream: Stream;
  lastSeq: number | null;
  onFrame(f: Frame): void;
  onReset: ((r: ResetReason) => void) | undefined;
}

interface TimerApi {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}

export function createKineClient(port: ClientPort, opts: KineClientOptions = {}): KineClient {
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const clientId = opts.clientId ?? LOCAL_DESKTOP_CLIENT_ID;
  const timers = globalThis as unknown as TimerApi;
  const pending = new Map<string, Pending>();
  const subs = new Set<Sub>();

  const internalError = (code: ErrorCode, message: string, retryable: boolean): KineRequestError =>
    new KineRequestError({ code, message, retryable, at: Date.now() });

  function request(envelope: Envelope & { id: string }): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = timers.setTimeout(() => {
        pending.delete(envelope.id);
        reject(internalError("timeout", `no result within ${timeoutMs} ms`, true));
      }, timeoutMs);
      pending.set(envelope.id, { resolve, reject, timer });
      try {
        port.post(envelope);
      } catch (e) {
        pending.delete(envelope.id);
        timers.clearTimeout(timer);
        reject(internalError("internal", e instanceof Error ? e.message : "post failed", true));
      }
    });
  }

  port.onMessage((raw) => {
    const parsed = EnvelopeSchema.safeParse(raw);
    if (!parsed.success) return;
    const m = parsed.data;
    if (m.kind === "result") {
      const p = pending.get(m.id);
      if (p === undefined) return;
      pending.delete(m.id);
      timers.clearTimeout(p.timer);
      if (m.ok) p.resolve(m.data);
      else p.reject(new KineRequestError(m.error));
    } else if (m.kind === "frame") {
      for (const s of [...subs]) {
        if (s.stream !== m.stream) continue;
        if (m.toSeq > 0 && (s.lastSeq === null || m.toSeq > s.lastSeq)) s.lastSeq = m.toSeq;
        s.onFrame(m);
      }
    } else if (m.kind === "stream.reset") {
      for (const s of [...subs]) {
        if (s.stream !== m.stream) continue;
        s.lastSeq = null;
        s.onReset?.(m.reason);
      }
    }
  });

  port.onPortReset(() => {
    for (const [id, p] of pending) {
      timers.clearTimeout(p.timer);
      p.reject(internalError("internal", "port reset", true));
      pending.delete(id);
    }
    for (const s of subs) {
      port.post({ kind: "subscribe", id: ulid(), stream: s.stream, afterSeq: s.lastSeq });
    }
  });

  return {
    command(type, payload, stream = "app") {
      return request({
        kind: "command",
        id: ulid(),
        clientId,
        stream,
        type,
        payload,
        sentAt: Date.now(),
      }) as never;
    },
    query(type, payload, stream = "app") {
      return request({ kind: "query", id: ulid(), clientId, stream, type, payload }) as never;
    },
    subscribe(stream, afterSeq, onFrame, onReset) {
      const sub: Sub = { stream, lastSeq: afterSeq, onFrame, onReset };
      subs.add(sub);
      port.post({ kind: "subscribe", id: ulid(), stream, afterSeq });
      return () => {
        if (!subs.delete(sub)) return;
        if ([...subs].some((o) => o.stream === stream)) return;
        port.post({ kind: "unsubscribe", id: ulid(), stream });
      };
    },
  };
}
