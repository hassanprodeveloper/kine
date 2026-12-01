// Kling 3.0 Turbo manifest (06 §1 row 21, §3.2; docs 2026-12-01). Derived from the 3.0 Omni manifest.
import type { ModelManifest } from "@kine/schema";
import { klingParams, manifest as base } from "./kling-3-0-omni";

export const manifest: ModelManifest = {
  ...base,
  id: "kling-3.0-turbo",
  providerModelId: "kling-3.0-turbo",
  endpoint: "/text-to-video/kling-3.0-turbo",
  displayName: "Kling 3.0 Turbo",
  capabilities: {
    ...base.capabilities,
    resolutions: ["720p", "1080p"],
    refs: { ...base.capabilities.refs, images: 0, videos: 0, elements: 0 }, // KL-5: first frame only; elements UNVERIFIED
    frames: { first: true, last: false, lastOnly: false },
    nativeAudio: "none", // audio UNVERIFIED (capability map says native; no param on the T2V page)
    identity: { kind: "none" }, // elements UNVERIFIED (06 §1 row 21)
  },
  params: klingParams({ resolutions: ["720p", "1080p"], ratios: ["16:9", "9:16", "1:1"], min: 3, max: 15, audio: [] }),
  rules: [
    {
      id: "KL-5",
      if: { mode: "first_last" },
      forbid: { mode: "first_last" },
      severity: "block",
      message: "Kling 3.0 Turbo supports a first frame only.",
    },
  ],
  customForm: null,
  sources: [
    "https://kling.ai/document-api/api/video/3-0-turbo/text-to-video.md",
    "https://kling.ai/document-api/guides/capability-map/video.md",
    "https://kling.ai/document-api/api/get-started/concurrency-rules.md",
  ],
  unverified: [...base.unverified, "capabilities.nativeAudio", "capabilities.identity", "capabilities.refs.elements", "capabilities.prompt.maxChars"],
};
