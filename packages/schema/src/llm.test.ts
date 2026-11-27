import { describe, expect, it } from "vitest";
import "./commands";
import { commandSchemas } from "./commands";
import { BackendStatusSchema, LlmCapabilitiesSchema } from "./llm";

describe("llm schemas", () => {
  it("BackendStatus parses installed/not_installed/outdated", () => {
    const base = { backend: "claude-cli", version: null, path: null, source: null, elapsedMs: 3 };
    for (const status of ["installed", "not_installed", "outdated"]) {
      expect(BackendStatusSchema.parse({ ...base, status }).missingFlags).toEqual([]);
    }
    expect(BackendStatusSchema.safeParse({ ...base, status: "x" }).success).toBe(false);
    expect(BackendStatusSchema.safeParse({ ...base, status: "installed", source: "nope" }).success).toBe(false);
  });
  it("LlmCapabilities parses the claude-cli shape", () => {
    expect(
      LlmCapabilitiesSchema.safeParse({
        structuredOutput: "native-schema",
        vision: true,
        fileAccess: "tool-read",
        sessions: true,
        streaming: true,
        effortLevels: ["low"],
        models: "free-text",
        usage: "cost-estimate",
      }).success,
    ).toBe(true);
  });
  it("registers exactly the slice-1 llm commands (Q-1-42)", () => {
    const llm = Object.keys(commandSchemas).filter((k) => k.startsWith("llm.")).sort();
    expect(llm).toEqual(["llm.detect", "llm.openLogin", "llm.setPath", "llm.test"]);
    expect(commandSchemas["llm.setPath"]!.payload.safeParse({ path: "/x/claude" }).success).toBe(true);
    expect(commandSchemas["llm.setPath"]!.payload.safeParse({}).success).toBe(false);
    expect(commandSchemas["llm.setPath"]!.payload.safeParse({ path: "" }).success).toBe(false);
  });
});
