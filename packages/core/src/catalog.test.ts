import { ModelManifestSchema, querySchemas } from "@kine/schema";
import { describe, expect, it } from "vitest";
import { createCatalog } from "./catalog";
import catalogModule from "./catalog.module";
import type { EngineContext, EngineServices } from "./modules";
import { manifest as seedance } from "./providers/byteplus/models/seedance-2-5";
import { query } from "./queries/catalog-models";

function ctx(): EngineContext {
  const svc = new Map<string, unknown>();
  return {
    provide: (k: keyof EngineServices, v: unknown) => void svc.set(k, v),
    get: (k: keyof EngineServices) => svc.get(k),
    has: (k: keyof EngineServices) => svc.has(k),
  } as unknown as EngineContext;
}

describe("catalog", () => {
  it("catalog.models returns seedance-2.5 through the module and query", async () => {
    const engine = ctx();
    await catalogModule.init(engine);
    engine.provide("credentials", { list: () => [] } as never);
    engine.provide("settings", { get: () => [] } as never);
    const out = await query.handle(
      { client: { id: "c", permissions: [] }, now: 0, engine },
      {},
    );
    expect(out.models.map((m) => m.id).sort()).toEqual([
      "gemini-3-pro-image",
      "gemini-3.1-flash-image",
      "gemini-nano-banana-2.1",
      "gpt-image-2.5-flare",
      "gpt-image-2.5-sunburst",
      "gpt-image-2.6-flare",
      "gpt-image-2.6-sunburst",
      "kling-3.0",
      "kling-3.0-omni",
      "kling-3.0-turbo",
      "kling-4.0",
      "kling-4.0-flash",
      "kling-o1",
      "minimax-h3",
      "minimax-h3-max",
      "seedance-2.0",
      "seedance-2.0-fast",
      "seedance-2.0-mini",
      "seedance-2.5",
      "seedance-2.5-flash",
      "seedream-5.0-flash",
      "seedream-5.0-lite",
      "seedream-5.0-pro",
      "seedream-5.5",
    ]);
    const contract = querySchemas["catalog.models"];
    expect(() => contract?.result.parse(out)).not.toThrow();
  });
  it("catalog.models availability flips when the key status changes", async () => {
    const engine = ctx();
    await catalogModule.init(engine);
    let status: "untested" | "valid" | "invalid" | "quota" = "untested";
    engine.provide("settings", { get: () => [] } as never);
    engine.provide("credentials", {
      list: () => [
        {
          provider: "byteplus",
          kind: "api_key",
          last4: null,
          status,
          testedAt: null,
        },
      ],
    } as never);
    const run = () =>
      query.handle(
        { client: { id: "c", permissions: [] }, now: 0, engine },
        {},
      );
    const flag = async () =>
      (await run()).availability.find((a) => a.modelId === "seedance-2.5")
        ?.available;
    expect(await flag()).toBe(false);
    status = "valid";
    expect(await flag()).toBe(true);
    // H3: every BytePlus model, new ones included, is available once the key is valid
    const all = (await run()).availability.filter((a) =>
      a.modelId.startsWith("seed"),
    );
    expect(all).toHaveLength(9);
    expect(all.every((a) => a.available)).toBe(true);
    status = "quota";
    expect(await flag()).toBe(false);
    expect(() =>
      querySchemas["catalog.models"]?.result.parse(run()),
    ).not.toThrow();
  });
  it("rejects an invalid manifest at boot with a KineErrorException", () => {
    expect(() =>
      createCatalog({ "./x.ts": { manifest: { id: "x" } } }),
    ).toThrowError(expect.objectContaining({ name: "KineErrorException" }));
  });
  it("rejects duplicate ids", () => {
    expect(() =>
      createCatalog({
        "./a.ts": { manifest: seedance },
        "./b.ts": { manifest: seedance },
      }),
    ).toThrow(/duplicate/);
  });
  it("rejects a manifest whose defaults violate its block rules", () => {
    const bad = ModelManifestSchema.parse({
      ...seedance,
      params: seedance.params.map((p) =>
        p.key === "draft" ? { ...p, default: true } : p,
      ),
    });
    expect(() => createCatalog({ "./bad.ts": { manifest: bad } })).toThrow(
      /defaults violate rule SE-3/,
    );
  });
  it("get() finds by id", () => {
    expect(
      createCatalog({ "./a.ts": { manifest: seedance } }).get("seedance-2.5")
        ?.providerModelId,
    ).toBe(seedance.providerModelId);
  });
  it("availability flips with the provider key status (valid only)", () => {
    const cat = createCatalog({ "./a.ts": { manifest: seedance } });
    const row = (status: "untested" | "valid" | "invalid" | "quota") => ({
      provider: seedance.provider,
      kind: "api_key" as "api_key" | "secret_key",
      status,
    });
    const avail = (rows: ReturnType<typeof row>[]) =>
      cat.availability(rows).map((a) => [a.modelId, a.available]);
    expect(avail([])).toEqual([["seedance-2.5", false]]);
    expect(avail([row("untested")])).toEqual([["seedance-2.5", false]]);
    expect(avail([row("invalid")])).toEqual([["seedance-2.5", false]]);
    expect(avail([row("quota")])).toEqual([["seedance-2.5", false]]);
    expect(avail([row("valid")])).toEqual([["seedance-2.5", true]]);
    expect(avail([{ ...row("valid"), provider: "openai" }])).toEqual([
      ["seedance-2.5", false],
    ]);
    // every saved key of the provider must be valid: an extra untested key kind makes it unavailable
    expect(
      avail([
        row("valid"),
        { ...row("untested"), kind: "secret_key" as const },
      ]),
    ).toEqual([["seedance-2.5", false]]);
    expect(
      avail([row("valid"), { ...row("valid"), kind: "secret_key" as const }]),
    ).toEqual([["seedance-2.5", true]]);
  });
  it("a disabled model is not available; re-enabling restores it; no key stays unavailable (PV2)", () => {
    const cat = createCatalog({ "./a.ts": { manifest: seedance } });
    const valid = [
      {
        provider: seedance.provider,
        kind: "api_key" as const,
        status: "valid" as const,
      },
    ];
    const flag = (creds: typeof valid, off: string[]) =>
      cat.availability(creds, off)[0]?.available;
    expect(flag(valid, [])).toBe(true);
    expect(flag(valid, ["seedance-2.5"])).toBe(false);
    expect(flag(valid, [])).toBe(true);
    expect(flag([], [])).toBe(false);
    expect(flag([], ["other"])).toBe(false);
  });
  it("catalog.models passes models.disabled to availability", async () => {
    const engine = ctx();
    await catalogModule.init(engine);
    let disabled: string[] = ["seedance-2.5"];
    engine.provide("settings", { get: () => disabled } as never);
    engine.provide("credentials", {
      list: () => [
        {
          provider: "byteplus",
          kind: "api_key",
          last4: null,
          status: "valid",
          testedAt: null,
        },
      ],
    } as never);
    const flag = async () =>
      (
        await query.handle(
          { client: { id: "c", permissions: [] }, now: 0, engine },
          {},
        )
      ).availability.find((a) => a.modelId === "seedance-2.5")?.available;
    expect(await flag()).toBe(false);
    disabled = [];
    expect(await flag()).toBe(true);
  });
});
