import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKineClient, type ClientPort } from "./client";
import { EnvelopeSchema, type Envelope } from "./envelope";
import { UlidSchema } from "./ids";

function fakePort(): {
  port: ClientPort;
  sent: Envelope[];
  deliver(m: unknown): void;
  reset(): void;
} {
  const sent: Envelope[] = [];
  const msg = new Set<(m: unknown) => void>();
  const rst = new Set<() => void>();
  return {
    sent,
    port: {
      post: (m) => sent.push(EnvelopeSchema.parse(m)),
      onMessage: (cb) => {
        msg.add(cb);
        return () => msg.delete(cb);
      },
      onPortReset: (cb) => {
        rst.add(cb);
        return () => rst.delete(cb);
      },
    },
    deliver: (m) => msg.forEach((cb) => cb(m)),
    reset: () => rst.forEach((cb) => cb()),
  };
}

const err = { code: "invalid_request", message: "bad", retryable: false, at: 1 } as const;

describe("createKineClient", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("posts a query envelope with clientId and resolves by id correlation", async () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    const p1 = c.query("app.ping", {});
    const p2 = c.query("other", {});
    expect(f.sent).toHaveLength(2);
    const [a, b] = f.sent as [Extract<Envelope, { kind: "query" }>, Extract<Envelope, { kind: "query" }>];
    expect(a.clientId).toBe("local-desktop");
    expect(a.stream).toBe("app");
    expect(UlidSchema.safeParse(a.id).success).toBe(true);
    expect(a.id).not.toBe(b.id);
    f.deliver({ kind: "result", id: b.id, ok: true, data: "second" });
    f.deliver({ kind: "result", id: a.id, ok: true, data: "first" });
    await expect(p1).resolves.toBe("first");
    await expect(p2).resolves.toBe("second");
  });

  it("rejects and clears the pending entry when port.post throws", async () => {
    const f = fakePort();
    f.port.post = () => {
      throw new Error("closed");
    };
    const c = createKineClient(f.port);
    await expect(c.query("x", {})).rejects.toMatchObject({ code: "internal", message: "closed" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("posts a command with sentAt and rejects with the KineError on ok:false", async () => {
    const f = fakePort();
    const c = createKineClient(f.port, { clientId: "x" });
    const p = c.command("some.cmd", { a: 1 }, "app");
    const e = f.sent[0] as Extract<Envelope, { kind: "command" }>;
    expect(e).toMatchObject({ kind: "command", clientId: "x", type: "some.cmd", payload: { a: 1 } });
    expect(typeof e.sentAt).toBe("number");
    f.deliver({ kind: "result", id: e.id, ok: false, error: err });
    await expect(p).rejects.toMatchObject({ code: "invalid_request", message: "bad", retryable: false });
  });

  it("does not time out before 30 s and rejects exactly at 30 s", async () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    let state = "pending";
    const p = c.query("slow", {}).catch((e: { code: string }) => {
      state = e.code;
    });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(state).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(state).toBe("timeout");
  });

  it("times out when no result arrives", async () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    const p = c.query("slow", {});
    const assertion = expect(p).rejects.toMatchObject({ code: "timeout", retryable: true });
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });

  it("honours opts.timeoutMs", async () => {
    const f = fakePort();
    const c = createKineClient(f.port, { timeoutMs: 100 });
    const p = c.query("slow", {});
    const assertion = expect(p).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
  });

  it("ignores a late result after timeout and unknown ids", async () => {
    const f = fakePort();
    const c = createKineClient(f.port, { timeoutMs: 10 });
    const p = c.query("slow", {});
    const assertion = expect(p).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(10);
    await assertion;
    expect(() => {
      f.deliver({ kind: "result", id: (f.sent[0] as { id: string }).id, ok: true, data: 1 });
      f.deliver({ kind: "nonsense" });
    }).not.toThrow();
  });

  it("dispatches frames per stream and tracks nothing for other streams", () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    const app = vi.fn();
    const proj = vi.fn();
    const P = "project:01ARZ3NDEKTSV4RRFFQ69G5FAV";
    c.subscribe("app", null, app);
    c.subscribe(P, 5, proj);
    expect(f.sent.map((e) => e.kind)).toEqual(["subscribe", "subscribe"]);
    const frame = { kind: "frame", stream: P, fromSeq: 6, toSeq: 7, events: [] };
    f.deliver(frame);
    expect(proj).toHaveBeenCalledTimes(1);
    expect(proj.mock.calls[0]![0]).toMatchObject({ fromSeq: 6, toSeq: 7 });
    expect(app).not.toHaveBeenCalled();
  });

  it("unsubscribe stops delivery and posts unsubscribe", () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    const app = vi.fn();
    const off = c.subscribe("app", null, app);
    off();
    expect(f.sent.at(-1)).toMatchObject({ kind: "unsubscribe", stream: "app" });
    f.deliver({ kind: "frame", stream: "app", fromSeq: 1, toSeq: 1, events: [] });
    expect(app).not.toHaveBeenCalled();
  });

  it("port reset rejects pending requests with 'port reset' and resubscribes after last toSeq", async () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    const app = vi.fn();
    c.subscribe("app", 3, app);
    f.deliver({ kind: "frame", stream: "app", fromSeq: 4, toSeq: 9, events: [] });
    const p = c.query("pending", {});
    const assertion = expect(p).rejects.toMatchObject({ code: "internal", message: "port reset" });
    f.sent.length = 0;
    f.reset();
    await assertion;
    expect(f.sent).toHaveLength(1);
    expect(f.sent[0]).toMatchObject({ kind: "subscribe", stream: "app", afterSeq: 9 });
  });

  it("resubscribes with the original afterSeq when no frame arrived; volatile frames (toSeq 0) do not move it", () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    c.subscribe("app", 3, vi.fn());
    f.deliver({ kind: "frame", stream: "app", fromSeq: 0, toSeq: 0, events: [] });
    f.sent.length = 0;
    f.reset();
    expect(f.sent[0]).toMatchObject({ kind: "subscribe", afterSeq: 3 });
  });

  it("stream.reset is forwarded to onReset and clears the cursor", () => {
    const f = fakePort();
    const c = createKineClient(f.port);
    const onReset = vi.fn();
    c.subscribe("app", 3, vi.fn(), onReset);
    f.deliver({ kind: "frame", stream: "app", fromSeq: 4, toSeq: 8, events: [] });
    f.deliver({ kind: "stream.reset", stream: "app", reason: "compacted" });
    expect(onReset).toHaveBeenCalledWith("compacted");
    f.sent.length = 0;
    f.reset();
    expect(f.sent[0]).toMatchObject({ kind: "subscribe", afterSeq: null });
  });
});
