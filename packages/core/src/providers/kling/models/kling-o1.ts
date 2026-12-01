// Kling O1 manifest (06 §1 row 22, §3.2; docs 2026-12-01). Derived from the 3.0 Omni manifest.
import type { ModelManifest } from "@kine/schema";
import { klingParams, manifest as base } from "./kling-3-0-omni";

export const manifest: ModelManifest = {
  ...base,
  id: "kling-o1",
  providerModelId: "kling-o1",
  endpoint: "/omni-video/kling-o1",
  displayName: "Kling O1",
  capabilities: {
    ...base.capabilities,
    durations: { min: 3, max: 10, auto: false },
    resolutions: ["720p", "1080p"],
    nativeAudio: "none", // KL-6: audio=native not allowed
    prompt: { maxChars: 2500, refSyntax: "at_name" }, // KL-4: o1 2,500
  },
  params: klingParams({ resolutions: ["720p", "1080p"], ratios: ["16:9", "9:16", "1:1"], min: 3, max: 10, audio: ["original", "off"] }),
  sources: ["https://kling.ai/document-api/api/video/o1/video-omni.md", ...base.sources.slice(3)],
  unverified: [...base.unverified],
};
