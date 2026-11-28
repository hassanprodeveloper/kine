import { describe, expect, it } from "vitest";
import { ProviderTestKeyPayloadSchema, ProviderTestKeyResultSchema } from "./provider";

describe("provider.testKey payload (Q-2-53)", () => {
  it("accepts the slice-1 shape {provider} unchanged", () => {
    expect(ProviderTestKeyPayloadSchema.parse({ provider: "byteplus" })).toEqual({ provider: "byteplus" });
  });
  it("accepts an optional kind: api_key | access_key", () => {
    expect(ProviderTestKeyPayloadSchema.parse({ provider: "byteplus", kind: "access_key" }).kind).toBe("access_key");
    expect(ProviderTestKeyPayloadSchema.parse({ provider: "byteplus", kind: "api_key" }).kind).toBe("api_key");
  });
  it("rejects secret_key and unknown kinds and extra fields", () => {
    expect(() => ProviderTestKeyPayloadSchema.parse({ provider: "byteplus", kind: "secret_key" })).toThrow();
    expect(() => ProviderTestKeyPayloadSchema.parse({ provider: "byteplus", kind: "x" })).toThrow();
    expect(() => ProviderTestKeyPayloadSchema.parse({ provider: "byteplus", extra: 1 })).toThrow();
  });
});

describe("provider.testKey result reason (Q-2-70)", () => {
  it("is optional and limited to auth_invalid | permission_denied", () => {
    expect(ProviderTestKeyResultSchema.parse({ status: "valid", testedAt: 1 })).toEqual({ status: "valid", testedAt: 1 });
    expect(ProviderTestKeyResultSchema.parse({ status: "invalid", testedAt: 1, reason: "permission_denied" }).reason).toBe("permission_denied");
    expect(() => ProviderTestKeyResultSchema.parse({ status: "invalid", testedAt: 1, reason: "x" })).toThrow();
  });
});
