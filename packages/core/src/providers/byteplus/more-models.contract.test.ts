// Contract tests for the remaining Seedance and Seedream manifests (S5-T16; 06 §1 rows 6-8, 13-16, §2.2, §3.1).
// Fixture is spec-derived, not recorded; no live provider calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ModelManifestSchema, type ModelManifest } from "@kine/schema";
import { MockAgent } from "undici";
import { describe, expect, it } from "vitest";
import { checkManifestConsistency } from "../../catalog";
import type { SecretStore } from "../../host/ports";
import { createBytePlusClient } from "./client";
import { manifest as flash } from "./models/seedance-2-5-flash";
import { manifest as s20 } from "./models/seedance-2-0";
import { manifest as s20fast } from "./models/seedance-2-0-fast";
import { manifest as s20mini } from "./models/seedance-2-0-mini";
import { manifest as pro } from "./models/seedream-5-0-pro";
import { manifest as sdFlash } from "./models/seedream-5-0-flash";
import { manifest as lite } from "./models/seedream-5-0-lite";
import { createSeedanceAdapter } from "./seedance";
import { createSeedreamAdapter } from "./seedream";

const fx = JSON.parse(
  readFileSync(
    join(
      fileURLToPath(new URL(".", import.meta.url)),
      "../../../test/fixtures/byteplus/more-models/requests.json",
    ),
    "utf8",
  ),
) as {
  seedance: Record<string, { model: string }>;
  seedream: Record<string, Record<string, string>>;
};

const secrets: SecretStore = { get: async () => "placeholder-key-do-not-leak" };
const client = () => {
  const agent = new MockAgent();
  agent.disableNetConnect();
  return createBytePlusClient({ secrets, dispatcher: agent });
};
const defaults = (m: ModelManifest): Record<string, unknown> =>
  Object.fromEntries(m.params.map((p) => [p.key, p.default]));
const videos = [flash, s20, s20fast, s20mini];
const images = [pro, sdFlash, lite];

describe.each([...videos, ...images])("$id manifest", (m) => {
  it("is zod-valid and self-consistent", () => {
    expect(checkManifestConsistency(ModelManifestSchema.parse(m))).toEqual([]);
    expect(m.sources.length).toBeGreaterThan(0);
  });
  it("lists the UNVERIFIED values (DL-32)", () => {
    expect(m.unverified).toEqual(expect.arrayContaining(["status", "latency"]));
  });
});

describe("Seedance headline values (06 §1 rows 13-16, §3.1)", () => {
  it("matches the spec table", () => {
    expect(flash.capabilities).toMatchObject({
      resolutions: ["480p", "720p"],
      refs: { images: 10, videos: 5, audios: 5 },
      draft: { kind: "none" },
    });
    expect(flash.capabilities.durations).toEqual({
      min: 4,
      max: 30,
      auto: true,
    });
    expect(s20.capabilities.resolutions).toEqual([
      "480p",
      "720p",
      "1080p",
      "4k",
    ]);
    expect(s20.limits.byResolution?.["4k"]).toEqual({
      rpm: 15,
      concurrency: 1,
    });
    for (const m of [s20, s20fast, s20mini]) {
      expect(m.capabilities.durations).toEqual({ min: 4, max: 15, auto: true });
      expect(m.capabilities.refs).toMatchObject({
        images: 9,
        videos: 3,
        audios: 3,
      });
      expect(m.params.map((p) => p.key)).not.toContain("output_format");
    }
    expect(s20fast.capabilities.resolutions).toEqual(["480p", "720p"]);
    expect(s20mini.limits.byResolution).toBeUndefined();
    for (const m of videos) expect(m.capabilities.seed.supported).toBe(false);
  });
  it.each(videos)(
    "$id builds the golden model body and enforces ref counts",
    (m) => {
      const a = createSeedanceAdapter(m, client(), { secrets });
      const body = a.buildPayload(
        {
          modelId: m.id,
          modes: [],
          params: { ...defaults(m), duration: 5 },
          refs: { images: 0, videos: 0, audios: 0 },
          prompt: "A fox runs",
        } as never,
        [],
      ) as { body?: Record<string, unknown> } & Record<string, unknown>;
      expect((body.body ?? body)["model"]).toBe(fx.seedance[m.id]!.model);
      expect(JSON.stringify(body)).not.toContain('"seed"');
      const over = a.validate({
        modelId: m.id,
        modes: [],
        params: { ...defaults(m), duration: 5 },
        refs: { images: m.capabilities.refs.images + 1, videos: 0, audios: 0 },
      } as never);
      expect(over.some((i) => i.severity === "block")).toBe(true);
    },
  );
  it("SE-4: 2.0 audio refs need an image or video ref", () => {
    const a = createSeedanceAdapter(s20, client(), { secrets });
    const r = (images: number) =>
      ({
        modelId: s20.id,
        modes: [],
        params: { ...defaults(s20), duration: 5 },
        refs: { images, videos: 0, audios: 1 },
      }) as never;
    expect(a.validate(r(0)).some((i) => i.ruleId === "SE-4")).toBe(true);
    expect(a.validate(r(1)).some((i) => i.ruleId === "SE-4")).toBe(false);
  });
});

describe("Seedream headline values (06 §1 rows 6-8, §2.2)", () => {
  it("matches the spec table", () => {
    expect(pro.capabilities.resolutions).toEqual(["1K", "1.5K", "2K"]);
    expect(lite.capabilities.resolutions).toEqual(["2K", "3K", "4K"]);
    expect(lite.capabilities.refs.images).toBe(14);
    expect(pro.capabilities.refs.images).toBe(10);
    expect(lite.params.map((p) => p.key)).not.toContain("background");
    for (const m of images) {
      expect(m.limits.rpm).toBe(500);
      expect(m.capabilities.seed.supported).toBe(false);
    }
  });
  it.each(images)("$id builds the golden body with no seed", (m) => {
    const a = createSeedreamAdapter(m, client(), { secrets });
    const body = a.buildPayload(
      {
        modelId: m.id,
        modes: [],
        params: { ...defaults(m), size: "2560x1440" },
        refs: { images: 0, videos: 0, audios: 0 },
        prompt: "Character sheet",
      } as never,
      [],
    ) as Record<string, unknown>;
    expect(body).toMatchObject(fx.seedream[m.id]!);
    expect(body).not.toHaveProperty("seed");
  });
});
