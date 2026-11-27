import { describe, expect, it } from "vitest";
import { EnvelopeSchema, StreamSchema } from "./envelope";

const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const stream = `project:${id}`;
const event = { seq: 1, ts: 2, type: "x.y", entityId: "e1", data: { a: 1 }, causedBy: id };

const samples = {
  command: { kind: "command", id, clientId: "local-desktop", stream, type: "a.b", payload: { k: 1 }, sentAt: 5 },
  query: { kind: "query", id, clientId: "local-desktop", stream: "app", type: "q", payload: null },
  subscribe: { kind: "subscribe", id, stream: "app", afterSeq: null },
  subscribeSeq: { kind: "subscribe", id, stream, afterSeq: 7 },
  unsubscribe: { kind: "unsubscribe", id, stream },
  resultOk: { kind: "result", id, ok: true, data: { z: 1 } },
  resultErr: {
    kind: "result",
    id,
    ok: false,
    error: { code: "locked", message: "m", retryable: false, at: 1 },
  },
  frame: { kind: "frame", stream, fromSeq: 1, toSeq: 1, events: [event] },
  reset: { kind: "stream.reset", stream, reason: "compacted" },
};

describe("EnvelopeSchema", () => {
  for (const [name, sample] of Object.entries(samples)) {
    it(`round-trips ${name}`, () => {
      expect(EnvelopeSchema.parse(sample)).toEqual(sample);
    });
  }
  it("accepts reason schema", () => {
    expect(EnvelopeSchema.safeParse({ ...samples.reset, reason: "schema" }).success).toBe(true);
  });
  it("rejects missing clientId on command", () => {
    const bad: Record<string, unknown> = { ...samples.command };
    delete bad.clientId;
    expect(EnvelopeSchema.safeParse(bad).success).toBe(false);
  });
  it("rejects bad kind", () => {
    expect(EnvelopeSchema.safeParse({ ...samples.command, kind: "nope" }).success).toBe(false);
  });
  it("rejects bad stream", () => {
    expect(EnvelopeSchema.safeParse({ ...samples.command, stream: "project:nope" }).success).toBe(false);
    expect(StreamSchema.safeParse("app").success).toBe(true);
    expect(StreamSchema.safeParse(`project:${id}`).success).toBe(true);
  });
  it("rejects afterSeq string", () => {
    expect(EnvelopeSchema.safeParse({ ...samples.subscribe, afterSeq: "x" }).success).toBe(false);
  });
  it("rejects reason other", () => {
    expect(EnvelopeSchema.safeParse({ ...samples.reset, reason: "other" }).success).toBe(false);
  });
});
