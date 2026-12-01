// Kling 3.0 manifest (06 §1 row 19, §3.2; docs 2026-12-01). Derived from the 3.0 Omni manifest.
import type { ModelManifest } from "@kine/schema";
import { klingParams, manifest as base } from "./kling-3-0-omni";

export const manifest: ModelManifest = {
  ...base,
  id: "kling-3.0",
  providerModelId: "kling-3.0",
  endpoint: "/text-to-video/kling-3.0", // I2V at /image-to-video/kling-3.0 (06 §3.2 endpoint selection)
  displayName: "Kling 3.0",
  capabilities: {
    ...base.capabilities,
    refs: { ...base.capabilities.refs, images: 0, videos: 0, elements: 3 }, // KL-8: I2V takes frames + <=3 elements
  },
  params: klingParams({ resolutions: ["720p", "1080p", "4k"], ratios: ["16:9", "9:16", "1:1"], min: 3, max: 15, audio: ["native", "off"] }),
  rules: [],
  sources: [
    "https://kling.ai/document-api/api/video/3-0-omni/text-to-video.md",
    "https://kling.ai/document-api/api/video/3-0-omni/image-to-video.md",
    "https://kling.ai/document-api/guides/capability-map/video.md",
    "https://kling.ai/document-api/api/get-started/concurrency-rules.md",
  ],
  unverified: [...base.unverified, "params.resolution", "params.aspect_ratio", "params.duration"], // 06 §3.2 table: param paths
};
