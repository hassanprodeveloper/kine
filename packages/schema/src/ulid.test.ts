import { describe, expect, it, vi } from "vitest";
import { UlidSchema } from "./ids";
import { ulid } from "./ulid";

describe("ulid", () => {
  it("produces valid 26-char ULIDs", () => {
    for (let i = 0; i < 50; i++) expect(UlidSchema.safeParse(ulid()).success).toBe(true);
  });

  it("encodes the timestamp in the first 10 chars", async () => {
    vi.resetModules();
    const { ulid } = await import("./ulid");
    expect(ulid(0).slice(0, 10)).toBe("0000000000");
    expect(ulid(1).slice(0, 10)).toBe("0000000001");
    expect(ulid(32).slice(0, 10)).toBe("0000000010");
  });

  it("is strictly increasing within one millisecond", () => {
    const ids = Array.from({ length: 1000 }, () => ulid(1_700_000_000_000));
    for (let i = 1; i < ids.length; i++) expect(ids[i]! > ids[i - 1]!).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sorts by time across milliseconds", () => {
    const a = ulid(1_700_000_000_000);
    const b = ulid(1_700_000_000_001);
    expect(b > a).toBe(true);
  });
});
