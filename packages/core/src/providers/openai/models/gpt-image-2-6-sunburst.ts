// OpenAI GPT Image 2.6 Sunburst manifest (06 §2.1; docs accessed 2026-12-01). Model IDs live only in manifests (guard G4).
// The other three GPT Image manifests derive from this one.
import type { ModelManifest, ParamSpec } from "@kine/schema";

const opts = (vs: string[]) => vs.map((v) => ({ value: v, label: v }));

/** 06 §2.1 parameter table. `custom` size and `xhigh`/`max` quality are UNVERIFIED on 2.6 (listed in unverified[]). */
export const gptImageParams = (o: { quality: string[] }): ParamSpec[] => [
  {
    key: "size",
    type: "string",
    label: "Size",
    help: "auto, 1024x1024, 1536x1024, 1024x1536 or custom WxH (edges multiples of 16, ratio 1:3-3:1, <=3840 per edge, 655,360-8,294,400 px).",
    default: "auto",
    options: opts(["auto", "1024x1024", "1536x1024", "1024x1536"]),
    providerField: "size",
    group: "basic",
  },
  { key: "quality", type: "enum", label: "Quality", default: "auto", options: opts(o.quality), providerField: "quality", group: "basic" },
  { key: "complexity", type: "enum", label: "Complexity", default: "high", options: opts(["low", "medium", "high"]), providerField: "complexity", group: "advanced" },
  { key: "n", type: "int", label: "Images", default: 1, min: 1, max: 1, step: 1, providerField: "n", hidden: true, group: "basic" },
  { key: "output_format", type: "enum", label: "Output format", default: "png", options: opts(["png", "jpeg", "webp"]), providerField: "output_format", group: "advanced" },
  { key: "output_compression", type: "int", label: "Compression", help: "jpeg and webp only.", default: 100, min: 0, max: 100, step: 1, providerField: "output_compression", group: "advanced" },
  { key: "safety_identifier", type: "string", label: "Safety identifier", default: "", providerField: "safety_identifier", hidden: true },
  { key: "background", type: "enum", label: "Background", help: "transparent needs png or webp.", default: "opaque", options: opts(["auto", "opaque", "transparent"]), providerField: "background", group: "advanced" },
  { key: "moderation", type: "enum", label: "Moderation", default: "auto", options: opts(["auto", "low"]), providerField: "moderation", group: "advanced" },
];

export const GPT_IMAGE_SOURCES = [
  "https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst",
  "https://developers.openai.com/api/reference/resources/images/methods/generate",
  "https://developers.openai.com/api/reference/resources/images/methods/edit",
  "https://developers.openai.com/api/docs/guides/image-generation",
  "https://developers.openai.com/api/docs/deprecations",
];

export const manifest: ModelManifest = {
  id: "gpt-image-2.6-sunburst",
  provider: "openai",
  providerModelId: "gpt-image-2.6-sunburst",
  endpoint: "/images/generations", // refs > 0 use /images/edits (OA-1, 06 §2.1)
  displayName: "GPT Image 2.6 Sunburst",
  family: "gpt-image",
  modality: "image",
  status: "ga",
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: null,
    resolutions: ["auto", "1024x1024", "1536x1024", "1024x1536"],
    aspectRatios: [], // via size
    refs: {
      images: 16, // OA-1: edits images[] 1-16
      videos: 0,
      audios: 0,
      elements: 0,
      total: 16,
      imageMaxBytes: 50_000_000, // UNVERIFIED: per-file size is not documented for reference images; "<50MB" is the image + mask pair figure (05 §7)
      requestMaxBytes: null,
      videoTransport: "none",
      imageTransport: "data_uri", // data URL <=20,971,520 chars or file_id (05 §7)
    },
    frames: { first: false, last: false, lastOnly: false },
    mutuallyExclusiveModes: [],
    nativeAudio: "none",
    draft: { kind: "none" },
    seed: { supported: false }, // OA-2
    negativePrompt: "none",
    prompt: { maxChars: 32000, refSyntax: "none" },
    identity: { kind: "none" },
    variants: { max: 10 }, // `n` 1-10, each output one take (DL-16)
    lastFrameOutput: false,
  },
  limits: { rpm: null, concurrencyDefault: 3, concurrencyMax: null, dependsOnAccount: true }, // 07 §5 default 3; limits vary by tier
  latency: { baseSec: 20, perOutputSec: 0, byResolution: {} }, // 06 §4 sync image seed, UNVERIFIED
  params: gptImageParams({ quality: ["low", "medium", "high", "auto", "xhigh", "max"] }),
  rules: [
    {
      id: "OA-1",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 16 },
      severity: "block",
      message: "GPT Image accepts at most 16 reference images (edits).",
    },
    {
      id: "OA-2",
      if: { param: "seed" },
      forbid: { param: "seed" },
      severity: "warn",
      message: "GPT Image has no seed; the value is ignored.",
    },
  ],
  customForm: null,
  sources: GPT_IMAGE_SOURCES,
  unverified: [
    "params.size", // custom size on 2.6 (06 §2.1)
    "params.quality", // xhigh/max on 2.6
    "limits",
    "latency",
    "capabilities.refs.imageMaxBytes",
    "capabilities.refs.imageTransport",
  ],
};
