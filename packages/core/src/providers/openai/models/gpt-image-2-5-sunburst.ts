// OpenAI GPT Image 2.5 Sunburst manifest (06 §2.1): IPM 20/150/250 (Build/Launch/Grow), snapshot -2026-09-08, Batch supported.
import type { ModelManifest } from "@kine/schema";
import { manifest as base } from "./gpt-image-2-6-sunburst";

export const manifest: ModelManifest = {
  ...base,
  id: "gpt-image-2.5-sunburst",
  providerModelId: "gpt-image-2.5-sunburst",
  displayName: "GPT Image 2.5 Sunburst",
  // Confirmed for 2.5 (06 §2.1): arbitrary WxH, xhigh/max quality; only limits, latency and ref transport stay UNVERIFIED.
  limits: { rpm: 20, concurrencyDefault: 3, concurrencyMax: null, dependsOnAccount: true }, // 20 IPM at the Build tier; 150/250 at Launch/Grow
  sources: [base.sources[0]!.replace("2.6-sunburst", "2.5-sunburst"), ...base.sources.slice(1)],
  unverified: ["limits.concurrencyDefault", "latency", "capabilities.refs.imageMaxBytes", "capabilities.refs.imageTransport"],
};
