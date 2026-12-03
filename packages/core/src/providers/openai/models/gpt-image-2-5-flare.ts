// OpenAI GPT Image 2.5 Flare manifest (06 §2.1): same IPM by tier as Sunburst, snapshot -2026-09-08, Batch supported.
import type { ModelManifest } from "@kine/schema";
import { manifest as base } from "./gpt-image-2-5-sunburst";

export const manifest: ModelManifest = {
  ...base,
  id: "gpt-image-2.5-flare",
  providerModelId: "gpt-image-2.5-flare",
  displayName: "GPT Image 2.5 Flare",
  sources: [base.sources[0]!.replace("sunburst", "flare"), ...base.sources.slice(1)],
};
