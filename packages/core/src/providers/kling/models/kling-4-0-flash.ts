// Kling 4.0 Flash manifest (06 §1 row 18, §3.2; docs 2026-12-01). Derived from the 4.0 manifest; omni details UNVERIFIED.
import type { ModelManifest } from "@kine/schema";
import { klingParams } from "./kling-3-0-omni";
import { manifest as base } from "./kling-4-0";

const RATIOS = ["21:9", "16:9", "9:16", "1:1", "4:3", "3:4"];

export const manifest: ModelManifest = {
  ...base,
  id: "kling-4.0-flash",
  providerModelId: "kling-4.0-flash",
  endpoint: "/text-to-video/kling-4.0-flash",
  displayName: "Kling 4.0 Flash",
  capabilities: {
    ...base.capabilities,
    durations: { min: 3, max: 20, auto: false },
    resolutions: ["720p"],
    aspectRatios: RATIOS,
    refs: { ...base.capabilities.refs, images: 0, videos: 0, elements: 0, total: null }, // first frame only (I2V); omni UNVERIFIED
    frames: { first: true, last: false, lastOnly: false },
    nativeAudio: "none", // audio param UNVERIFIED
    prompt: { maxChars: 26_000, refSyntax: "at_name" },
  },
  params: klingParams({ resolutions: ["720p"], ratios: RATIOS, min: 3, max: 20, audio: [] }),
  rules: [
    {
      id: "KL-5",
      if: { mode: "first_last" },
      forbid: { mode: "first_last" },
      severity: "block",
      message: "Kling 4.0 Flash supports a first frame only.",
    },
  ],
  sources: [
    "https://kling.ai/document-api/api/video/4-0-flash/text-to-video.md",
    "https://kling.ai/document-api/api/video/4-0/image-to-video.md",
    "https://kling.ai/document-api/api/get-started/concurrency-rules.md",
  ],
  unverified: [...base.unverified, "capabilities.nativeAudio", "capabilities.refs.images", "capabilities.refs.videos", "capabilities.refs.elements"],
};
