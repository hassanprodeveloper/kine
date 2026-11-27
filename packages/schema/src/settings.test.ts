import { describe, expect, it } from "vitest";
import { AppSettingsSchema, AppSettingsSchemas, ClaudeCliSettingsSchema } from "./settings";

describe("AppSettings", () => {
  it("applies defaults for an empty object", () => {
    const s = AppSettingsSchema.parse({});
    expect(s["llm.default"]).toBe("claude-cli");
    expect(s["llm.claude-cli"]).toEqual({ path: "", model: "", effort: "", inheritUserConfig: false, configDir: "" });
    expect(s["dev.flags"]).toEqual({});
    expect(s["tracker.latencyEwma"]).toEqual({});
    expect(s["onboarding.completedAt"]).toBeNull();
  });
  it("has no inheritAuthEnv (DL-28)", () => {
    expect(Object.keys(ClaudeCliSettingsSchema.shape)).not.toContain("inheritAuthEnv");
  });
  it("rejects invalid values", () => {
    expect(() => AppSettingsSchemas["llm.default"].parse("other")).toThrow();
    expect(() => AppSettingsSchemas["tracker.latencyEwma"].parse({ a: "x" })).toThrow();
  });
});
