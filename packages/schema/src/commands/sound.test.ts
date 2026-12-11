import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";
import { mainRpcMethods } from "../host-rpc";

const row = { soundId: 7, name: "Rain", author: "ann", license: "cc0", licenseName: "Creative Commons 0", durationMs: 1200, url: "https://freesound.org/people/ann/sounds/7/" };
const credit = { source: "freesound", soundId: 7, name: "Rain", author: "ann", license: "cc0", licenseName: "Creative Commons 0", url: row.url };

describe("sound commands (E5-T05a)", () => {
  it("sound.search", () => {
    const c = commandSchemas["sound.search"]!;
    expect(c.payload.parse({ query: "rain" })).toEqual({ query: "rain", page: 1 });
    expect(c.payload.safeParse({ query: "" }).success).toBe(false);
    expect(c.payload.safeParse({ query: "x".repeat(201) }).success).toBe(false);
    expect(c.payload.safeParse({ query: "a", page: 0 }).success).toBe(false);
    expect(c.result.safeParse({ count: 1, next: false, results: [row] }).success).toBe(true);
    expect(c.result.safeParse({ count: 1, next: false, results: [{ ...row, license: "cc-by-nc" }] }).success).toBe(false);
  });
  it("sound.import", () => {
    const c = commandSchemas["sound.import"]!;
    expect(c.payload.safeParse({ soundId: 7 }).success).toBe(true);
    expect(c.payload.safeParse({ soundId: 0 }).success).toBe(false);
    expect(c.result.safeParse({ assetId: "a", durationMs: 10, name: "Rain", credit }).success).toBe(true);
    expect(c.result.safeParse({ assetId: "a", durationMs: 10, name: "Rain" }).success).toBe(false);
  });
  it("main rpc methods", () => {
    const s = mainRpcMethods["freesound.search"];
    expect(s.params.safeParse({ ciphertextB64: "abc", query: "rain", page: 1 }).success).toBe(true);
    expect(s.params.safeParse({ ciphertextB64: "abc", query: "x".repeat(201), page: 1 }).success).toBe(false);
    expect(s.params.safeParse({ ciphertextB64: "abc", query: "r", page: 0 }).success).toBe(false);
    expect(s.params.safeParse({ ciphertextB64: "abc", query: "r", page: 1, key: "plain" }).success).toBe(false);
    expect(s.result.safeParse({ count: 0, next: false, results: [] }).success).toBe(true);
    const d = mainRpcMethods["freesound.download"];
    expect(d.params.safeParse({ ciphertextB64: "abc", soundId: 7, destAbs: "/tmp/x.part" }).success).toBe(true);
    expect(d.params.safeParse({ ciphertextB64: "abc", soundId: 0, destAbs: "/tmp/x.part" }).success).toBe(false);
    expect(d.result.safeParse({ credit }).success).toBe(true);
  });
});
