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
      "dialog.chooseExportFolder",
      "dialog.openDirectory",
      "dialog.openFile",
      "export.abortRender",
      "freesound.download",
      "freesound.search",
      "jobs.inFlight",
      "notify",
      "secrets.decrypt",
      "secrets.encrypt",
      "shell.openExternal",
      "shell.revealPath",
      "shell.showItemInFolder",
      "shell.trashItem",
    ]);
    expect(Object.keys(engineRpcMethods)).toEqual(["media.resolve", "export.renderTarget", "export.renderProgress", "export.renderFinished"]);
  });
});

describe("dialog.openFile (Q-2-52)", () => {
  const m = mainRpcMethods["dialog.openFile"];
  const filters = [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }];
  it("takes filters without dots and answers a path or null", () => {
    expect(m.params.safeParse({ filters }).success).toBe(true);
    expect(m.params.safeParse({ filters: [{ name: "Images", extensions: [".png"] }] }).success).toBe(false);
    expect(m.params.safeParse({ filters: [{ name: "Images", extensions: [] }] }).success).toBe(false);
    expect(m.params.safeParse({ filters, extra: 1 }).success).toBe(false);
    expect(m.params.safeParse({}).success).toBe(false);
    expect(m.result.safeParse({ path: "/a/b.png" }).success).toBe(true);
    expect(m.result.safeParse({ path: null }).success).toBe(true);
    expect(m.result.safeParse({ path: "" }).success).toBe(false);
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
