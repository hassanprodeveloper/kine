// Google Gemini 3 Pro Image manifest (06 §2.3; docs accessed 2026-12-01). Model IDs live only in manifests (guard G4).
// The other two Gemini manifests derive from this one.
import type { ModelManifest, ParamSpec } from "@kine/schema";

const opts = (vs: string[]) => vs.map((v) => ({ value: v, label: v }));

export const BASE_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
export const EXTREME_RATIOS = ["1:4", "4:1", "1:8", "8:1"]; // 3.1 Flash and 2.1 only

/** 06 §2.3 parameter table. `thinkingLevel` is not offered: its generateContent field path is UNVERIFIED (M-7, A-xx). */
export const geminiParams = (o: { ratios: string[]; sizes: string[] }): ParamSpec[] => [
  {
    key: "aspectRatio",
    type: "enum",
    label: "Aspect ratio",
    help: "Unset: the model chooses from the reference images.",
    default: "16:9",
    options: opts(o.ratios),
    providerField: "generationConfig.imageConfig.aspectRatio",
    group: "basic",
  },
  {
    key: "imageSize",
    type: "enum",
    label: "Size",
    help: "Case-sensitive: 1k is rejected.",
    default: "2K",
    options: opts(o.sizes),
    providerField: "generationConfig.imageConfig.imageSize",
    group: "basic",
  },
];

export const GEMINI_SOURCES = [
  "https://aistudio.google.com/docs/models",
  "https://aistudio.google.com/docs/image-generation",
  "https://aistudio.google.com/api-reference/generate-content",
  "https://aistudio.google.com/docs/deprecations",
  "https://aistudio.google.com/docs/rate-limits",
  "https://aistudio.google.com/docs/interactions",
];

export const manifest: ModelManifest = {
  id: "gemini-3-pro-image",
  provider: "google",
  providerModelId: "gemini-3-pro-image",
  endpoint: "/models/gemini-3-pro-image:generateContent", // owner decision 2026-12-01: not Interactions (05 §1, P-3)
  displayName: "Gemini 3 Pro Image",
  family: "gemini-image",
  modality: "image",
  status: "ga", // Stable (06 §2.3)
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: null,
    resolutions: ["1K", "2K", "4K"],
    aspectRatios: BASE_RATIOS,
    refs: {
      images: 14, // GM-2 total <=14 (3 Pro: <=6 object + <=5 character + <=3 style, GM-1)
      videos: 0,
      audios: 0,
      elements: 0,
      total: 14,
      imageMaxBytes: 1_000_000, // UNVERIFIED placeholder: the page defers to Image understanding (05 §7; contract test 1/5/15/25 MB)
      requestMaxBytes: null,
      videoTransport: "none",
      imageTransport: "inline", // `inlineData` base64 parts (05 §1, §7)
    },
    frames: { first: false, last: false, lastOnly: false },
    mutuallyExclusiveModes: [],
    nativeAudio: "none",
    draft: { kind: "none" },
    seed: { supported: false }, // seed determinism UNVERIFIED (M-7); not offered
    negativePrompt: "none",
    prompt: { maxChars: 65_536, refSyntax: "none" }, // UNVERIFIED: the spec gives 65,536 input TOKENS, used as the cap
    identity: { kind: "none" },
    variants: { max: 1 }, // UNVERIFIED `candidateCount` (M-7): one call per take
    lastFrameOutput: false,
  },
  limits: { rpm: null, concurrencyDefault: 3, concurrencyMax: null, dependsOnAccount: true }, // 07 §5 default 3; per-project IPM not on the page
  latency: { baseSec: 20, perOutputSec: 0, byResolution: {} }, // 06 §4 sync image seed, UNVERIFIED
  params: geminiParams({ ratios: BASE_RATIOS, sizes: ["1K", "2K", "4K"] }),
  rules: [
    {
      id: "GM-2",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 14 },
      severity: "block",
      message: "Gemini accepts at most 14 reference images in total.",
    },
  ],
  customForm: null,
  sources: GEMINI_SOURCES,
  unverified: [
    "params.thinkingLevel", // not offered: levels and generateContent field path (M-7)
    "limits",
    "latency",
    "capabilities.seed",
    "capabilities.variants",
    "capabilities.prompt.maxChars",
    "capabilities.refs.imageMaxBytes",
    "capabilities.refs.requestMaxBytes",
  ],
};
