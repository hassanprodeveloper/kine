// Seedream 5.5 manifest (06 §1 row 5, §2.2, §4; Q-2-1, Q-2-17, Q-2-24, Q-2-63; DL-32, DL-36).
// Model IDs live only in manifests (guard G4).
import type { ModelManifest } from "@kine/schema";

export const manifest: ModelManifest = {
  id: "seedream-5.5",
  provider: "byteplus",
  providerModelId: "dola-seedream-5-5-261028",
  endpoint: "/images/generations",
  displayName: "Seedream 5.5",
  family: "seedream",
  modality: "image",
  status: "ga", // Q-2-63: no lifecycle label on the model list; in unverified[]
  shutdownDate: null,
  successor: null,
  capabilities: {
    durations: null,
    resolutions: ["1K", "1.5K", "2K"], // plus custom WxH, 921,600-8,294,400 px, ratio 1/16-16 (06 §1 row 5; adapter checks it, S1.7 still UNVERIFIED)
    aspectRatios: [], // via the custom size, not a separate field (06 §1 "custom ratio")
    refs: {
      images: 10, // SD-1
      videos: 0,
      audios: 0,
      elements: 0,
      total: 10,
      // Q-2-24 (https://docs.byteplus.com/docs/en/modelark/image-generation-api.md): "Up to 30 MB" = 30 x 1024 x 1024.
      // Aspect 1/16-16, sides > 14 px and total pixels 196-36,000,000 have no manifest field; slice 2 sends no Seedream refs.
      imageMaxBytes: 31_457_280,
      requestMaxBytes: null, // Q-2-24, in unverified[]
      videoTransport: "none",
      imageTransport: "url", // `image` takes a string or an array (R-P4); the transport form is unconfirmed
    },
    frames: { first: false, last: false, lastOnly: false },
    mutuallyExclusiveModes: [],
    nativeAudio: "none",
    draft: { kind: "none" },
    seed: { supported: false }, // SD-2: no seed (production integration sends none)
    negativePrompt: "none",
    prompt: { maxChars: 2000, refSyntax: "none" }, // 06 §2.2: soft cap, UNVERIFIED
    identity: { kind: "none" },
    variants: { max: 1 }, // n takes, one image per call (DL-16)
    lastFrameOutput: false,
  },
  limits: {
    rpm: 500, // IPM; https://docs.byteplus.com/docs/en/modelark/model-list.md (Q-2-24)
    concurrencyDefault: 4, // 07 §5, not backed by provider docs (Q-2-24), in unverified[]
    concurrencyMax: 16, // 07 §5, in unverified[]
    dependsOnAccount: true, // Q-2-24 [B] safe reading of DL-08, in unverified[]
  },
  latency: { baseSec: 20, perOutputSec: 0, byResolution: { "4K": 2 } }, // 06 §4 sync image seed, UNVERIFIED
  params: [
    {
      key: "size",
      type: "string",
      label: "Size",
      help: "1K, 1.5K, 2K or an exact width x height such as 2560x1440.",
      default: "2K",
      options: [
        { value: "1K", label: "1K" },
        { value: "1.5K", label: "1.5K" },
        { value: "2K", label: "2K" },
      ],
      providerField: "size",
      group: "basic",
    },
    {
      key: "output_format",
      type: "enum",
      label: "Output format",
      default: "png",
      options: [
        { value: "png", label: "PNG" },
        { value: "jpeg", label: "JPEG" },
      ],
      providerField: "output_format",
      group: "advanced",
    },
    {
      key: "watermark",
      type: "bool",
      label: "Watermark",
      help: "The API default is on; sheets must be clean.",
      default: false,
      providerField: "watermark",
      group: "advanced",
    },
    {
      key: "response_format",
      type: "enum",
      label: "Response format",
      default: "url",
      options: [
        { value: "url", label: "URL" },
        { value: "b64_json", label: "Base64" },
      ],
      providerField: "response_format",
      fixed: true, // Q-2-1: Kine's choice, the URL is needed for identity registration
    },
    {
      key: "background",
      type: "enum",
      label: "Background",
      default: "opaque", // Kine's own default; the API default is auto on 5.5 (06 §2.2)
      options: [
        { value: "auto", label: "Auto" },
        { value: "opaque", label: "Opaque" },
        { value: "transparent", label: "Transparent" },
      ],
      providerField: "background",
      group: "advanced",
    },
  ],
  rules: [
    {
      id: "SD-1",
      if: { refs: "images", gt: 0 },
      forbid: { refs: "images", gt: 10 },
      severity: "block",
      message: "Seedream 5.5 accepts at most 10 reference images.",
    },
    {
      id: "SD-2",
      if: { param: "seed" },
      forbid: { param: "seed" },
      severity: "warn",
      message: "Seedream 5.5 has no seed; the value is ignored.",
    },
  ],
  customForm: null,
  sources: [
    "https://docs.byteplus.com/docs/en/modelark/image-generation-api.md",
    "https://docs.byteplus.com/docs/en/modelark/model-list.md",
    "https://docs.byteplus.com/en/docs/modelark/image-generation-api",
  ],
  unverified: [
    "status",
    "params.size",
    "params.output_format",
    "params.watermark",
    "limits.concurrencyDefault",
    "limits.concurrencyMax",
    "limits.dependsOnAccount",
    "capabilities.refs.requestMaxBytes",
    "capabilities.refs.imageTransport",
    "capabilities.prompt.maxChars",
    "latency",
  ],
};
