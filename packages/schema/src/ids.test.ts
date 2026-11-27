import { describe, expect, it } from "vitest";
import { LOCAL_DESKTOP_CLIENT_ID, UlidSchema } from "./ids";

describe("UlidSchema", () => {
  it("accepts a valid ULID", () => {
    expect(UlidSchema.safeParse("01ARZ3NDEKTSV4RRFFQ69G5FAV").success).toBe(true);
  });
  it("rejects 25-char, 27-char and strings containing U", () => {
    expect(UlidSchema.safeParse("01ARZ3NDEKTSV4RRFFQ69G5FA").success).toBe(false);
    expect(UlidSchema.safeParse("01ARZ3NDEKTSV4RRFFQ69G5FAVV").success).toBe(false);
    expect(UlidSchema.safeParse("01ARZ3NDEKTSV4RRFFQ69G5FAU").success).toBe(false);
  });
  it("exposes the local client id", () => {
    expect(LOCAL_DESKTOP_CLIENT_ID).toBe("local-desktop");
  });
});
