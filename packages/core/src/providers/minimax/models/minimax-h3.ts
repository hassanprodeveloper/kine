// MiniMax H3 manifest (06 §1 row 23, §3.3; docs 2026-12-01). Model IDs live only in manifests (guard G4).
import type { ModelManifest, ParamSpec } from "@kine/schema";

const opts = (vs: string[]) => vs.map((v) => ({ value: v, label: v }));
export const RATIOS = ["adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];

export const minimaxParams = (o: { resolutions: string[]; min: number; max: number }): ParamSpec[] => [
  { key: "resolution", type: "enum", label: "Resolution", default: "768P", options: opts(o.resolutions), providerField: "resolution", group: "basic" },
  // Default is a Kine fallback for a missing project aspect (06 "project aspect"); T2V needs a concrete value (MM-4).
  { key: "ratio", type: "enum", label: "Aspect ratio", default: "16:9", options: opts(RATIOS), providerField: "ratio", group: "basic" },
  { key: "duration", type: "int", label: "Duration (s)", default: o.min, min: o.min, max: o.max, step: 1, providerField: "duration", group: "basic" },
  { key: "generate_audio", type: "bool", label: "Generate audio", default: true, providerField: "generate_audio", group: "basic" },
];

export const manifest: ModelManifest = {
  id: "minimax-h3",
  provider: "minimax",
  providerModelId: "MiniMax-H3",
  endpoint: "/v2/video_generation",
  displayName: "MiniMax H3",
  family: "minimax",
  modality: "video",
  status: "ga", // no lifecycle label in the docs; in unverified[]
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: { min: 4, max: 15, auto: false },
    resolutions: ["480P", "768P", "2K"],
    aspectRatios: RATIOS,
    refs: {
      images: 9,
      videos: 3,
      audios: 3,
      // MM-2: videos 2-15 s, total <=15 s, <=50 MB; audio wav|mp3 total <=15 s, <=15 MB (06 §3.3). Byte limits read MB as 10^6 (Q-1-65).
      video: { minSec: 2, maxSec: 15, totalMaxSec: 15, maxBytes: 50_000_000 },
      audio: { minSec: 0, maxSec: 15, totalMaxSec: 15, maxBytes: 15_000_000, formats: ["wav", "mp3"] },
      image: { minRatio: 0.4, maxRatio: 2.5, minSidePx: 256, maxSidePx: 5760 },
      elements: 0,
      total: 12, // <=12 mixed (MM-2)
      imageMaxBytes: 30_000_000,
      requestMaxBytes: 64_000_000,
      videoTransport: "url_or_asset", // public URL, mm_file:// or data URI (05 §7)
      imageTransport: "data_uri",
    },
    frames: { first: true, last: true, lastOnly: true }, // 06 row 23: last-only ✓
    mutuallyExclusiveModes: [["first_frame", "first_last", "references"]], // MM-1
    nativeAudio: "optional",
    draft: { kind: "none" },
    seed: { supported: false },
    negativePrompt: "inline",
    prompt: { maxChars: 7000, refSyntax: "image_n_text" }, // MM-3; ref syntax is not in 06 (A-58)
    identity: { kind: "none" },
    variants: { max: 1 },
    lastFrameOutput: false,
  },
  // 06 row 23 and ruling 2026-11-28: default 10 (07 §5), documented max 30, 300 RPM.
  limits: { rpm: 300, concurrencyDefault: 10, concurrencyMax: 30, dependsOnAccount: false },
  latency: { baseSec: 60, perOutputSec: 8, byResolution: { "480P": 0.6, "768P": 1, "2K": 2 } }, // 06 §4 (UNVERIFIED placeholders)
  params: minimaxParams({ resolutions: ["480P", "768P", "2K"], min: 4, max: 15 }),
  rules: [
    {
      id: "MM-1",
      if: { mode: "references" },
      forbid: { any: [{ mode: "first_frame" }, { mode: "first_last" }] },
      severity: "block",
      message: "Frame modes and reference mode cannot be mixed; switch the card to one mode.",
    },
    {
      id: "MM-2",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 9 },
      severity: "block",
      message: "MiniMax H3 accepts at most 9 image references (count check).",
    },
    {
      id: "MM-2b",
      if: { refs: "videos", gt: 0 },
      forbid: { refs: "videos", gt: 3 },
      severity: "block",
      message: "MiniMax H3 accepts at most 3 video references (count check).",
    },
    {
      id: "MM-2c",
      if: { refs: "audios", gt: 0 },
      forbid: { refs: "audios", gt: 3 },
      severity: "block",
      message: "MiniMax H3 accepts at most 3 audio references (count check).",
    },
    {
      id: "MM-5",
      if: { any: [{ mode: "first_frame" }, { mode: "first_last" }] },
      set: { ratio: "adaptive" },
      severity: "warn",
      message: "MiniMax image-to-video only accepts adaptive ratio; ratio was set to adaptive.",
    },
  ],
  customForm: null,
  sources: [
    "https://platform.minimax.io/docs/api-reference/video-generation-v2-create",
    "https://platform.minimax.io/docs/api-reference/video-generation-v2-query.md",
    "https://platform.minimax.io/docs/guides/video-generation.md",
    "https://platform.minimax.io/docs/guides/rate-limits",
  ],
  unverified: [
    "status",
    "latency",
    "limits.concurrencyDefault",
    "capabilities.prompt.refSyntax",
    "capabilities.refs.imageTransport",
    "capabilities.refs.audio.minSec",
  ],
};
