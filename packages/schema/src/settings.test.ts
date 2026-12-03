import { describe, expect, it } from "vitest";
import { AppSettingsSchema, AppSettingsSchemas, ClaudeCliSettingsSchema } from "./settings";

describe("AppSettings", () => {
  it("models.disabled defaults to [] when the row is absent", () => {
    expect(AppSettingsSchemas["models.disabled"].parse(undefined)).toEqual([]);
  });
  it("applies defaults for an empty object", () => {
    const s = AppSettingsSchema.parse({});
    expect(s["llm.default"]).toBe("claude-cli");
    expect(s["llm.claude-cli"]).toEqual({ path: "", model: "", effort: "", inheritUserConfig: false, configDir: "" });
    expect(s["dev.flags"]).toEqual({});
    expect(s["tracker.latencyEwma"]).toEqual({});
    expect(s["onboarding.completedAt"]).toBeNull();
  });
  it("defaults the BytePlus asset-library keys (Q-2-67)", () => {
    const s = AppSettingsSchema.parse({});
    expect(s["provider.byteplus.assetProjectName"]).toBe("default");
    expect(s["provider.byteplus.assetTier"]).toBe("entry");
    expect(AppSettingsSchemas["provider.byteplus.assetTier"].parse("premium")).toBe("premium");
    expect(() => AppSettingsSchemas["provider.byteplus.assetTier"].parse("free")).toThrow();
    expect(() => AppSettingsSchemas["provider.byteplus.assetProjectName"].parse("")).toThrow();
  });
  it("has no inheritAuthEnv (DL-28)", () => {
    expect(Object.keys(ClaudeCliSettingsSchema.shape)).not.toContain("inheritAuthEnv");
  });
  it("rejects invalid values", () => {
    expect(() => AppSettingsSchemas["llm.default"].parse("other")).toThrow();
    expect(() => AppSettingsSchemas["tracker.latencyEwma"].parse({ a: "x" })).toThrow();
  });
});

describe('ui.openTabs (V14-T14)', () => {
  it('defaults to no tabs and keeps the order it is given', () => {
    expect(AppSettingsSchemas['ui.openTabs'].parse(undefined)).toEqual([]);
    expect(AppSettingsSchemas['ui.openTabs'].parse(['b', 'a'])).toEqual(['b', 'a']);
  });
});

describe("llm.concurrency (V14-T09, Q-V14-7)", () => {
  it("defaults to 2 and accepts only integers 1 to 4", () => {
    expect(AppSettingsSchema.parse({})["llm.concurrency"]).toBe(2);
    expect(AppSettingsSchemas["llm.concurrency"].parse(4)).toBe(4);
    for (const bad of [0, 5, 1.5]) expect(() => AppSettingsSchemas["llm.concurrency"].parse(bad)).toThrow();
  });
});
