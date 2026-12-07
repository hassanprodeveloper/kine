import { describe, expect, it } from "vitest";
import "./commands";
import { commandSchemas } from "./commands";
import { LlmStatusSchema } from "./events/llm";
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
  it("BackendStatus carries optional auth fields (Q-1-75)", () => {
    const base = { backend: "claude-cli", status: "installed", version: "2.1.330", path: "/x", source: null, elapsedMs: 3 };
    const r = BackendStatusSchema.parse({
      ...base,
      auth: "limited",
      authMethod: "claude.ai",
      loginExpiresAt: "2026-12-19T19:09:36.273Z",
      resetAt: 1_700_000_000_000,
    });
    expect(r.auth).toBe("limited");
    expect(BackendStatusSchema.parse({ ...base, authMethod: null }).authMethod).toBeNull();
    expect(BackendStatusSchema.safeParse({ ...base, auth: "nope" }).success).toBe(false);
    expect(BackendStatusSchema.safeParse({ ...base, authMethod: "nope" }).success).toBe(false);
  });
  it("LlmStatus carries loginExpiresAt (ms) and loginExpiresSoon (Q-1-80)", () => {
    const ok = LlmStatusSchema.parse({ backend: "claude-cli", installed: true, loginExpiresAt: 1_800_000_000_000, loginExpiresSoon: true });
    expect(ok.loginExpiresSoon).toBe(true);
    expect(LlmStatusSchema.safeParse({ backend: "claude-cli", installed: true, loginExpiresAt: "2026-12-01" }).success).toBe(false);
    expect(LlmStatusSchema.safeParse({ backend: "claude-cli", installed: true, loginExpiresSoon: "yes" }).success).toBe(false);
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
        contextMode: "session",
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
