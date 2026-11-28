import { describe, expect, it } from "vitest";
import { commandSchemas } from "./commands";
import { engineRpcMethods, HostRpcMessageSchema, mainRpcMethods } from "./host-rpc";

describe("host rpc schemas", () => {
  it("accepts a request and both result shapes", () => {
    expect(HostRpcMessageSchema.safeParse({ kind: "rpc", id: "1", method: "secrets.encrypt", params: { plaintext: "x" } }).success).toBe(true);
    expect(HostRpcMessageSchema.safeParse({ kind: "rpc.result", id: "1", ok: true, data: { a: 1 } }).success).toBe(true);
    expect(
      HostRpcMessageSchema.safeParse({
        kind: "rpc.result",
        id: "1",
        ok: false,
        error: { code: "internal", message: "m", retryable: false, at: 1 },
      }).success,
    ).toBe(true);
  });

  it("rejects malformed messages", () => {
    expect(HostRpcMessageSchema.safeParse({ kind: "rpc", id: "", method: "x" }).success).toBe(false);
    expect(HostRpcMessageSchema.safeParse({ kind: "rpc.result", id: "1", ok: false }).success).toBe(false);
    expect(HostRpcMessageSchema.safeParse({ kind: "rpc", id: "1", method: "x", params: 1, extra: 1 }).success).toBe(false);
    expect(HostRpcMessageSchema.safeParse(null).success).toBe(false);
  });

  it("lists the Q-1-29 methods", () => {
    expect(Object.keys(mainRpcMethods).sort()).toEqual([
      "dialog.openDirectory",
      "secrets.decrypt",
      "secrets.encrypt",
      "shell.openExternal",
      "shell.showItemInFolder",
      "shell.trashItem",
    ]);
    expect(Object.keys(engineRpcMethods)).toEqual(["media.resolve"]);
  });
});

describe("provider command schemas", () => {
  it("registers the three provider commands; saveKey result carries last4 only", () => {
    expect(Object.keys(commandSchemas)).toEqual(expect.arrayContaining(["provider.saveKey", "provider.testKey", "provider.removeKey"]));
    const r = commandSchemas["provider.saveKey"]!.result;
    expect(r.safeParse({ last4: "abcd", status: "untested" }).success).toBe(true);
    expect(r.safeParse({ last4: "abcd", status: "untested", value: "secret" }).success).toBe(false);
    expect(commandSchemas["provider.saveKey"]!.payload.safeParse({ provider: "byteplus", kind: "bad", value: "v" }).success).toBe(false);
  });
});
