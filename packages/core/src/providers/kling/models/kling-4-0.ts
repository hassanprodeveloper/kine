// Kling 4.0 manifest (06 §1 row 17, §3.2; docs 2026-12-01). Derived from the 3.0 Omni manifest.
import type { ModelManifest } from "@kine/schema";
import { klingParams, manifest as base } from "./kling-3-0-omni";

const RATIOS = ["21:9", "16:9", "1:1", "9:16", "4:3", "3:4", "adaptive"];

export const manifest: ModelManifest = {
  ...base,
  id: "kling-4.0",
  providerModelId: "kling-4.0",
  endpoint: "/text-to-video/kling-4.0", // I2V /image-to-video/kling-4.0, omni /omni-video/kling-4.0
  displayName: "Kling 4.0",
  capabilities: {
    ...base.capabilities,
    durations: { min: 3, max: 30, auto: false },
    aspectRatios: RATIOS,
    refs: {
      images: 10, // omni images <=10, ref videos <=5, elements <=7 (<=3 video), voices <=3, all <=15 (06 row 17)
      videos: 5,
      audios: 0,
      elements: 7,
      total: 15,
      imageMaxBytes: 30_000_000, // 05 §7: <=30 MB (4.x)
      requestMaxBytes: null,
      videoTransport: "url_or_asset", // mp4/mov <=300 MB (05 §7)
      imageTransport: "url",
    },
    prompt: { maxChars: 26_000, refSyntax: "at_name" }, // EN 26,000 / non-EN 11,000 (KL-4); the adapter enforces the mix
  },
  params: [
    ...klingParams({ resolutions: ["720p", "1080p", "4k"], ratios: RATIOS, min: 3, max: 30, audio: ["native", "original", "off"] }),
    { key: "dynamic_range", type: "enum", label: "Dynamic range", default: "sdr", options: [{ value: "sdr", label: "SDR" }, { value: "hdr", label: "HDR (10-bit)" }], providerField: "settings.dynamic_range", showWhen: { param: "resolution", in: ["1080p", "4k"] }, group: "advanced" }, // hdr only on 1080p/4k (06 §3.2)
  ],
  rules: [
    {
      id: "KL-2",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 10 },
      severity: "block",
      message: "Kling 4.0 accepts at most 10 reference images (count check).",
    },
    {
      id: "KL-2b",
      if: { refs: "videos", gt: 0 },
      forbid: { refs: "videos", gt: 5 },
      severity: "block",
      message: "Kling 4.0 accepts at most 5 reference videos.",
    },
  ],
  sources: [
    "https://kling.ai/document-api/api/video/4-0/text-to-video.md",
    "https://kling.ai/document-api/api/video/4-0/image-to-video.md",
    "https://kling.ai/document-api/api/video/4-0/video-omni.md",
    "https://kling.ai/document-api/api/get-started/concurrency-rules.md",
  ],
  unverified: [...base.unverified, "params.resolution", "params.aspect_ratio", "params.duration", "params.audio", "capabilities.prompt.maxChars"],
};
