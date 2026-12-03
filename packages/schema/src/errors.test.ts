import { describe, expect, it } from "vitest";
import { ERROR_CODES, ErrorCodeSchema, KineErrorSchema } from "./errors";

describe("ErrorCodeSchema", () => {
  it("has 32 codes and each parses", () => {
    expect(ERROR_CODES).toHaveLength(32);
    for (const c of ERROR_CODES) expect(ErrorCodeSchema.parse(c)).toBe(c);
  });
  it("includes llm_credit, llm_timeout, llm_incompatible (Q-1-14a)", () => {
    for (const c of ["llm_credit", "llm_timeout", "llm_incompatible"]) {
      expect(ErrorCodeSchema.parse(c)).toBe(c);
    }
  });
  it("rejects unknown code", () => {
    expect(ErrorCodeSchema.safeParse("nope").success).toBe(false);
  });
});

describe("KineErrorSchema", () => {
  const minimal = { code: "internal", message: "x", retryable: false, at: 1 };
  const full = {
    code: "rate_limited",
    message: "slow down",
    retryable: true,
    scope: "provider",
    provider: "byteplus",
    providerCode: "429",
    providerMessage: "too many",
    attempt: 2,
    at: 1700000000000,
  };
  it("round-trips minimal and full", () => {
    expect(KineErrorSchema.parse(minimal)).toEqual(minimal);
    expect(KineErrorSchema.parse(full)).toEqual(full);
  });
  it("accepts every code", () => {
    for (const code of ERROR_CODES) {
      expect(KineErrorSchema.safeParse({ ...minimal, code }).success).toBe(true);
    }
  });
  it("accepts every scope and rejects others", () => {
    for (const scope of ["card", "provider", "llm", "app"]) {
      expect(KineErrorSchema.safeParse({ ...minimal, scope }).success).toBe(true);
    }
    expect(KineErrorSchema.safeParse({ ...minimal, scope: "x" }).success).toBe(false);
  });
  it("rejects unknown code, missing at, missing retryable", () => {
    expect(KineErrorSchema.safeParse({ ...minimal, code: "nope" }).success).toBe(false);
    const noAt: Record<string, unknown> = { ...minimal };
    delete noAt.at;
    const noRetry: Record<string, unknown> = { ...minimal };
    delete noRetry.retryable;
    expect(KineErrorSchema.safeParse(noAt).success).toBe(false);
    expect(KineErrorSchema.safeParse(noRetry).success).toBe(false);
  });
});
