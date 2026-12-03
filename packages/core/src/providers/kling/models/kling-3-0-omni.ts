// Kling 3.0 Omni manifest (06 §1 row 20, §3.2; docs 2026-12-01). Model IDs live only in manifests (guard G4).
import type { ModelManifest, ParamSpec } from "@kine/schema";

const opts = (vs: string[]) => vs.map((v) => ({ value: v, label: v }));

export const klingParams = (o: {
  resolutions: string[];
  ratios: string[];
  min: number;
  max: number;
  audio: string[];
  ratioHelp?: string;
}): ParamSpec[] => [
  { key: "resolution", type: "enum", label: "Resolution", default: o.resolutions.includes("1080p") ? "1080p" : o.resolutions[0], options: opts(o.resolutions), providerField: "settings.resolution", group: "basic" },
  { key: "aspect_ratio", type: "enum", label: "Aspect ratio", default: "16:9", options: opts(o.ratios), providerField: "settings.aspect_ratio", group: "basic" },
  { key: "duration", type: "int", label: "Duration (s)", default: o.min, min: o.min, max: o.max, step: 1, providerField: "settings.duration", group: "basic" },
  ...(o.audio.length > 0
    ? [{ key: "audio", type: "enum" as const, label: "Audio", default: "off", options: opts(o.audio), providerField: "settings.audio", group: "basic" as const }]
    : []),
  { key: "watermark", type: "bool", label: "Watermark", default: false, providerField: "options.watermark_info.enabled", fixed: true },
  { key: "external_task_id", type: "string", label: "External task id", default: "", providerField: "options.external_task_id", hidden: true },
];

export const manifest: ModelManifest = {
  id: "kling-3.0-omni",
  provider: "kling",
  providerModelId: "kling-3.0-omni",
  endpoint: "/omni-video/kling-3.0-omni",
  displayName: "Kling 3.0 Omni",
  family: "kling",
  modality: "video",
  status: "ga",
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: { min: 3, max: 15, auto: false },
    resolutions: ["720p", "1080p", "4k"],
    aspectRatios: ["16:9", "9:16", "1:1"],
    refs: {
      images: 7, // images + elements <=7 with no ref video (KL-2)
      videos: 1,
      audios: 0,
      video: { minSec: 3, maxSec: 15.5, totalMaxSec: 15.5, maxBytes: 200_000_000 }, // KL-2: 3-15.5 s, <=200 MB
      elements: 7,
      total: null, // limits are combined (KL-2), not a sum
      imageMaxBytes: 50_000_000, // <=50 MB (05 §7 Kling row)
      requestMaxBytes: null,
      videoTransport: "url_or_asset", // URL only (05 §7)
      imageTransport: "url", // URL or base64 (05 §7)
    },
    frames: { first: true, last: true, lastOnly: false }, // KL-1
    mutuallyExclusiveModes: [],
    nativeAudio: "optional",
    draft: { kind: "none" },
    seed: { supported: false },
    negativePrompt: "inline", // KL-7
    prompt: { maxChars: 3072, recommendedChars: 2500, refSyntax: "at_name" }, // KL-4
    identity: { kind: "kling_element" },
    variants: { max: 1 },
    lastFrameOutput: false,
  },
  limits: { rpm: null, concurrencyDefault: 3, concurrencyMax: null, dependsOnAccount: true }, // 06 ruling 2026-11-28
  latency: { baseSec: 90, perOutputSec: 10, byResolution: { "720p": 1, "1080p": 1.5, "4k": 3 } },
  params: klingParams({ resolutions: ["720p", "1080p", "4k"], ratios: ["16:9", "9:16", "1:1"], min: 3, max: 15, audio: ["native", "original", "off"] }),
  rules: [
    {
      id: "KL-2",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 7 },
      severity: "block",
      message: "Kling 3.0 Omni accepts at most 7 images and elements together (count check).",
    },
    {
      id: "KL-2b",
      if: { refs: "videos", gt: 0 },
      forbid: { refs: "videos", gt: 1 },
      severity: "block",
      message: "Kling 3.0 Omni accepts at most 1 reference video.",
    },
  ],
  customForm: "kling-elements",
  sources: [
    "https://kling.ai/document-api/api/video/3-0-omni/video-omni.md",
    "https://kling.ai/document-api/api/video/3-0-omni/text-to-video.md",
    "https://kling.ai/document-api/api/video/3-0-omni/image-to-video.md",
    "https://kling.ai/document-api/guides/capability-map/video.md",
    "https://kling.ai/document-api/api/get-started/concurrency-rules.md",
  ],
  unverified: ["latency", "limits.concurrencyDefault", "capabilities.refs.imageTransport", "capabilities.refs.image"],
};
