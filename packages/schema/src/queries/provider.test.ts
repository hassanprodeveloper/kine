import { describe, expect, it } from "vitest";
import { commandSchemas } from "../commands/map";
import "../commands";
import { querySchemas } from "./map";
import "./index";
import { ProviderListResultSchema } from "./provider";

const row = {
  id: "byteplus",
  name: "BytePlus",
  modelSummary: "Seedance 2.5, Seedream 5.5",
  state: "connected",
  reason: null,
  last4: "a91f",
  testedAt: 1,
  waitingJobs: 0,
  running: 1,
  spend: null,
  settings: [{ family: "seedance", concurrency: null, accountTier: null, enabled: true, concurrencyDefault: 3, concurrencyMax: 10 }],
};

describe("provider.list schema", () => {
  it("is registered through the queries barrel", () => {
    expect(Object.keys(querySchemas)).toContain("provider.list");
  });
  it("accepts a row for each of the four states and rejects extra keys (strict, no key field)", () => {
    for (const state of ["connected", "paused", "rejected", "not_connected"])
      expect(ProviderListResultSchema.safeParse({ providers: [{ ...row, state }] }).success).toBe(true);
    expect(ProviderListResultSchema.safeParse({ providers: [{ ...row, value: "sk-secret" }] }).success).toBe(false);
    expect(ProviderListResultSchema.safeParse({ providers: [{ ...row, state: "ok" }] }).success).toBe(false);
  });
});

describe("provider.testAndSave schema", () => {
  const s = () => commandSchemas["provider.testAndSave"]!;
  it("is registered; payload is {provider, value}; result is status/last4/testedAt only", () => {
    expect(s().payload.safeParse({ provider: "byteplus", value: "k" }).success).toBe(true);
    expect(s().payload.safeParse({ provider: "byteplus" }).success).toBe(false);
    expect(s().result.safeParse({ status: "valid", last4: null, testedAt: 1 }).success).toBe(true);
    expect(s().result.safeParse({ status: "quota", last4: "ef12", testedAt: 1 }).success).toBe(true);
    expect(s().result.safeParse({ status: "invalid", last4: null, testedAt: 1 }).success).toBe(false);
    expect(s().result.safeParse({ status: "valid", last4: null, testedAt: 1, value: "k" }).success).toBe(false);
  });
});
