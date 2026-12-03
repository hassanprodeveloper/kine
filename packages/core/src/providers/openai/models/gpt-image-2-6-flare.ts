// OpenAI GPT Image 2.6 Flare manifest (06 §2.1): same as Sunburst, "fast iteration".
import type { ModelManifest } from "@kine/schema";
import { manifest as base } from "./gpt-image-2-6-sunburst";

export const manifest: ModelManifest = {
  ...base,
  id: "gpt-image-2.6-flare",
  providerModelId: "gpt-image-2.6-flare",
  displayName: "GPT Image 2.6 Flare",
  sources: [base.sources[0]!.replace("sunburst", "flare"), ...base.sources.slice(1)],
};
